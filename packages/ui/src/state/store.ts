import { isChatFolder } from '../utils/format'
import { classifyEngineError, errorMessage } from './engine-status'
import { StoreTurns } from './store-turns'
import type { AcpClient, SessionSummary } from '@saya/acp-client'
import { historyFeatures } from './features'
import { DraftBook } from './draft-book'
import { Outbox } from './outbox'

/**
 * The view model over one AcpClient: folds the engine's events into per-session views and
 * runs the user's actions. It decides nothing; every change shown comes from the engine.
 */
export class SayaStore extends StoreTurns {
    private started = false
    /** The message boxes and queues of this client's chats. */
    readonly outbox: Outbox

    /** The longest request the engine reads, in bytes. */
    get requestLimit(): number {
        return this.client.requestLimit
    }

    constructor(client: AcpClient, book?: DraftBook) {
        super(client)
        this.outbox = new Outbox(this, book)
    }

    protected get book(): DraftBook {
        return this.outbox.book
    }

    override setAlsoVisible(sessionId: string | undefined): void {
        if (sessionId) this.slots.touch(sessionId)
        super.setAlsoVisible(sessionId)
    }

    override stop(): void {
        this.outbox.stop()
        super.stop()
    }

    /**
     * Idempotent: connects and lists every folder's sessions. The folder is optional: with none,
     * the app waits for the user to choose one and no session is opened.
     */
    async start(workspace = ''): Promise<void> {
        if (this.started) {
            if (workspace && workspace !== this.snapshot.workspace)
                await this.setWorkspace(workspace)
            return
        }
        this.started = true
        this.patch({ workspace })
        this.startPump()
        await this.boot()
    }

    /** Starts an empty chat in `repo` that works in its own worktree, made on the first send. */
    newWorktreeChat(repo: string): void {
        this.patch({ workspace: repo, worktreeFor: repo, activeId: undefined, notice: undefined })
    }

    async retry(): Promise<void> {
        await this.boot()
    }

    async setWorkspace(workspace: string): Promise<void> {
        this.patch({ workspace, worktreeFor: undefined, notice: undefined, activeId: undefined })
        await this.refreshList()
    }

    /** Shows a short message above the composer, for an action the host refused. */
    showNotice(text: string): void {
        this.patch({ notice: text })
    }

    /** Leaves the open chat for an empty one. The session itself is created on the first send. */
    newChat(): void {
        this.patch({
            activeId: undefined,
            worktreeFor: undefined,
            notice: undefined,
            note: undefined,
            draft: {},
            openFailed: false,
        })
    }

    /**
     * Starts an empty chat that will open in `cwd` on its first send; with no folder (or one of
     * the shell's own) it gets a new folder then.
     */
    newChatIn(cwd: string): void {
        const workspace = isChatFolder(cwd) ? '' : cwd
        // A mode chosen for a folder does not follow the person to a chat without one.
        if (!workspace) this.patch({ draft: { ...this.snapshot.draft, mode: undefined } })
        this.patch({
            workspace,
            note: undefined,
            worktreeFor: undefined,
            activeId: undefined,
            notice: undefined,
            openFailed: false,
        })
    }

    /** Brings an open chat into view. Other chats keep running and keep streaming into their own view. */
    select(sessionId: string): void {
        if (!this.snapshot.sessions[sessionId]) return
        this.slots.touch(sessionId)
        this.patch({ activeId: sessionId, worktreeFor: undefined, note: undefined })
        void this.readyFolder(this.snapshot.sessions[sessionId]!.cwd)
        this.dispatch(sessionId, { type: 'seen' })
    }

    async refreshList(): Promise<void> {
        if (!this.snapshot.features.list)
            return this.patch({ list: { status: 'ready', items: [] } })
        if (this.snapshot.list.status !== 'ready') this.patch({ list: { status: 'loading' } })
        try {
            // Every folder's sessions: the sidebar groups them by working folder.
            const items = await this.client.listSessions()
            this.patch({ list: { status: 'ready', items } })
            this.outbox.book.recorded(new Set(items.map(item => item.sessionId)))
        } catch (error) {
            this.patch({ list: { status: 'error', message: errorMessage(error) } })
            this.noteFailure(error)
        }
    }

    /** The engine's recorded chats of one folder, asked afresh: the list holds only the newest. */
    chatsIn(cwd: string): Promise<SessionSummary[]> {
        return this.client.listSessions({ cwd })
    }

    /** Opens a session in the folder and makes it the active one. False when the engine refused. */
    async newSession(
        opened?: (sessionId: string) => void,
        cwd = this.snapshot.workspace
    ): Promise<boolean> {
        this.patch({ opening: true, openFailed: false, note: undefined })
        try {
            const made = await this.withSlot(() => this.client.newSession({ cwd }))
            this.slots.opened(made.sessionId)
            this.folderTaken(cwd)
            // What is typed while the chat opens stays with it.
            this.outbox.book.markUnrecorded(made.sessionId)
            this.outbox.book.move('', made.sessionId)
            opened?.(made.sessionId)
            this.dispatch(made.sessionId, { type: 'opened', cwd, ...made }, cwd)
            this.patch({
                activeId: made.sessionId,
                notice: undefined,
                opening: false,
                ...(made.modes ? { knownModes: made.modes } : {}),
            })
            void this.refreshList()
            await this.applyDefaults(made.sessionId)
            return await this.applyDraft(made.sessionId)
        } catch (error) {
            this.patch({ opening: false, openFailed: true })
            this.fail(error)
            return false
        }
    }

    /** Selects an open session, or loads a recorded one (its history replays as updates). */
    async openSession(sessionId: string, activate = true, folder?: string): Promise<void> {
        const view = this.snapshot.sessions[sessionId]
        if (view && !this.slots.wasEvicted(sessionId))
            return activate ? this.select(sessionId) : undefined
        const recorded = this.snapshot.list.status === 'ready' ? this.snapshot.list.items : []
        // A helper that is not listed yet works in its parent's folder.
        const parent = this.snapshot.children[sessionId]?.parentId
        const cwd =
            view?.cwd ??
            recorded.find(s => s.sessionId === sessionId)?.cwd ??
            folder ??
            (parent ? this.snapshot.sessions[parent]?.cwd : undefined) ??
            this.snapshot.workspace
        await this.replay(sessionId, cwd, activate)
    }

    /** Ends a live chat in the engine and drops it here. False when the engine refused. */
    async closeSession(sessionId: string): Promise<boolean> {
        // A recorded chat that was never opened in this engine has nothing to close.
        if (!this.snapshot.sessions[sessionId]) return true
        if (this.slots.wasEvicted(sessionId)) {
            this.forget(sessionId)
            return true
        }
        try {
            await this.client.closeSession(sessionId)
        } catch (error) {
            this.fail(error)
            return false
        }
        this.forget(sessionId)
        void this.refreshList()
        return true
    }

    private async boot(): Promise<void> {
        this.patch({ engine: { state: 'starting' } })
        try {
            const init = await this.client.initialize()
            const caps = init.capabilities
            this.patch({
                engine: {
                    state: 'ready',
                    name: init.agentInfo?.title ?? init.agentInfo?.name ?? 'Saya',
                    version: init.agentInfo?.version,
                    protocol: init.protocolVersion,
                },
                features: {
                    list: caps.sessions.list,
                    load: caps.loadSession,
                    close: caps.sessions.close,
                    image: caps.prompt.image,
                    ...(caps.saya.contextAttach ? { attach: caps.saya.contextAttach } : {}),
                    ...(caps.saya.documents ? { documents: caps.saya.documents } : {}),
                    ...historyFeatures(caps),
                    ...(caps.saya.bypass?.allowed ? { bypass: true as const } : {}),
                    ...(caps.saya.phaseModels ? { phaseModels: true as const } : {}),
                    ...((caps.saya.phaseModels?.version ?? 0) >= 2
                        ? { reviewEscalate: true as const }
                        : {}),
                    ...(caps.saya.team
                        ? {
                              team: {
                                  version: caps.saya.team.version,
                                  maxMessageBytes: caps.saya.team.maxMessageBytes ?? 2048,
                              },
                          }
                        : {}),
                    jobs: caps.saya.jobs !== undefined,
                    mcp: caps.saya.mcp !== undefined,
                    grants: caps.saya.grants !== undefined,
                    memory: caps.saya.sessionDetails !== undefined,
                    skills: caps.saya.skills !== undefined,
                    search: caps.saya.sessionSearch !== undefined,
                    instructions: caps.saya.instructions !== undefined,
                },
            })
        } catch (error) {
            return this.patch({ engine: classifyEngineError(error) })
        }
        await this.refreshList()
        const { list } = this.snapshot
        if (list.status === 'ready')
            this.outbox.book.reconcile(new Set(list.items.map(item => item.sessionId)))
    }
}
