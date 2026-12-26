import {
    CHILD_SESSION_METHOD,
    parseChildSession,
    parseSpendingNotice,
    SPENDING_NOTICE_METHOD,
    type AcpClient,
    type AcpEvent,
} from '@saya/acp-client'
import { cancelChildrenOf, withChild, type ChildMap } from './children'
import { engineKind, LOAD_KIND, turnKind } from '../report/report'
import { classifyEngineError, errorMessage, isEngineFailure } from './engine-status'
import { Observable } from './observable'
import { withNote } from '../spending/notes'
import { withWorker } from './team'
import { withMessage } from './team-talk'
import { sessionReducer, type SessionAction } from './reducer'
import { emptySession } from './session-view'
import { hostError } from './worktrees'
import type { SessionView, StoreState, UnreadKind } from './types'

export type WorktreeMaker = (repo: string, hint: string) => Promise<string>

/** The host only needs the first words of a prompt to name a worktree. */
const MAX_HINT = 200

const initialState = (): StoreState => ({
    engine: { state: 'starting' },
    workspace: '',
    sessions: {},
    activeId: undefined,
    list: { status: 'idle' },
    worktreeFor: undefined,
    opening: false,
    features: {
        list: false,
        load: false,
        close: false,
        image: false,
        jobs: false,
        mcp: false,
        grants: false,
        memory: false,
        skills: false,
        search: false,
        instructions: false,
    },
    children: {},
    talk: {},
    notice: undefined,
    draft: {},
    knownModes: undefined,
})

/** State plumbing shared by the store's actions: patching, per-session dispatch, the event pump. */
export class StoreCore extends Observable<StoreState> {
    private stream: AsyncIterableIterator<AcpEvent> | undefined
    /** Chats deleted for good: nothing that arrives late brings one back. */
    protected readonly gone = new Set<string>()
    /** A second chat in view beside the active one (split view). */
    protected alsoVisible: string | undefined
    private maker: WorktreeMaker | undefined

    constructor(readonly client: AcpClient) {
        super(initialState())
    }

    /** Ends the event stream. The store is not usable afterwards. */
    stop(): void {
        const stream = this.stream
        this.stream = undefined
        void stream?.return?.()
    }

    /** How the host makes a worktree: `(repo, hint)` resolves to its folder or rejects. */
    setWorktreeMaker(maker: WorktreeMaker | undefined): void {
        this.maker = maker
    }

    /**
     * Makes the worktree an empty chat asked for, once, from the first words of its first
     * prompt. False (with a notice) when there is no way to make it or it failed.
     */
    protected async prepareWorktree(prompt: string): Promise<boolean> {
        const repo = this.snapshot.worktreeFor
        if (repo === undefined) return true
        if (!this.maker) return false
        try {
            const path = await this.maker(repo, prompt.slice(0, MAX_HINT))
            this.patch({ workspace: path, worktreeFor: undefined })
            return true
        } catch (error) {
            this.patch({ notice: hostError(error) })
            return false
        }
    }

    /** The user cancelled this chat's turn: its helpers still running are over. */
    protected cancelHelpers(parentId: string): void {
        const children = cancelChildrenOf(this.snapshot.children, parentId)
        if (children !== this.snapshot.children) this.patch({ children })
    }

    dismissNotice(): void {
        this.patch({ notice: undefined })
    }

    /** Dispatches to one session's view, creating it when an update arrives first. */
    dispatch(sessionId: string, action: SessionAction, cwd = this.snapshot.workspace): void {
        if (this.gone.has(sessionId)) return
        const sessions = this.snapshot.sessions
        const current = sessions[sessionId] ?? emptySession(sessionId, cwd)
        this.patch({
            sessions: { ...sessions, [sessionId]: sessionReducer(current, action) },
            ...(action.type === 'prompt_failed' ? { lastError: turnKind(action.reason) } : {}),
            ...(action.type === 'load_failed' ? { lastError: LOAD_KIND } : {}),
        })
    }

    /** Tells the store which chat is in view beside the active one, or none. It counts as seen. */
    setAlsoVisible(sessionId: string | undefined): void {
        this.alsoVisible = sessionId
        if (sessionId && this.snapshot.sessions[sessionId]?.unread)
            this.dispatch(sessionId, { type: 'seen' })
    }

    /** A turn ended: a chat the user is not looking at keeps a mark until they open it. */
    protected finished(sessionId: string, kind: UnreadKind): void {
        if (
            this.snapshot.activeId !== sessionId &&
            this.alsoVisible !== sessionId &&
            this.snapshot.sessions[sessionId]
        )
            this.dispatch(sessionId, { type: 'unread', kind })
    }

    active(): SessionView | undefined {
        const { activeId, sessions } = this.snapshot
        return activeId ? sessions[activeId] : undefined
    }

    protected patch(partial: Partial<StoreState>): void {
        const failed = partial.engine && engineKind(partial.engine)
        this.set({ ...this.snapshot, ...partial, ...(failed ? { lastError: failed } : {}) })
    }

    protected forget(sessionId: string): void {
        const { [sessionId]: _gone, ...rest } = this.snapshot.sessions
        const activeId =
            this.snapshot.activeId === sessionId ? Object.keys(rest)[0] : this.snapshot.activeId
        this.patch({ sessions: rest, activeId })
    }

    /** A failure the user must see: an engine problem, or a notice for a failed action. */
    protected fail(error: unknown): void {
        this.noteFailure(error)
        if (!isEngineFailure(error)) this.patch({ notice: errorMessage(error) })
    }

    protected noteFailure(error: unknown): void {
        if (isEngineFailure(error)) this.patch({ engine: classifyEngineError(error) })
    }

    protected startPump(): void {
        void this.pump(this.client.events())
    }

    private async pump(events: AsyncIterableIterator<AcpEvent>): Promise<void> {
        this.stream = events
        const crashed = (message: string) => {
            if (this.stream === events) this.patch({ engine: { state: 'crashed', message } })
        }
        try {
            for await (const event of events) this.onEvent(event)
            crashed('The engine connection closed.')
        } catch (error) {
            crashed(errorMessage(error))
        }
    }

    /** A worker failed just now: a subclass may know more about why. */
    protected workerFailed(_id: string): void {}

    private setChildren(children: ChildMap, id: string): void {
        const before = this.snapshot.children[id]?.status
        this.patch({ children })
        if (children[id]?.status === 'failed' && before !== 'failed') this.workerFailed(id)
    }

    private onEvent(event: AcpEvent): void {
        if (event.type === 'session_update') {
            this.dispatch(event.sessionId, { type: 'update', update: event.update })
            const update = event.update
            if (update.sessionUpdate === 'session_info_update' && update.team) {
                const { team } = update
                if ('worker' in team)
                    this.setChildren(
                        withWorker(this.snapshot.children, event.sessionId, team.worker),
                        team.worker.id
                    )
                else if ((this.snapshot.features.team?.version ?? 0) >= 2)
                    this.patch({
                        talk: withMessage(this.snapshot.talk, event.sessionId, team.message),
                    })
            }
        } else if (event.type === 'notification' && event.method === CHILD_SESSION_METHOD) {
            const notice = parseChildSession(event.params)
            if (notice)
                this.setChildren(withChild(this.snapshot.children, notice), notice.childSessionId)
        } else if (event.type === 'notification' && event.method === SPENDING_NOTICE_METHOD) {
            const notice = parseSpendingNotice(event.params)
            if (notice && this.snapshot.features.spending && !this.gone.has(notice.sessionId))
                this.patch({ spending: withNote(this.snapshot.spending ?? {}, notice) })
        } else if (event.type === 'protocol_error') {
            console.warn('saya ui: protocol error from the engine:', event.error.message)
        }
    }
}
