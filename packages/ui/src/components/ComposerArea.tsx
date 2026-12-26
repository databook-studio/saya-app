import { offered } from '../composer/slash'
import { useNoGit } from '../composer/useNoGit'
import type { AvailableCommand } from '@saya/acp-client'
import { useContext, useEffect, useMemo, useRef } from 'react'
import {
    AttachMenu,
    AttachmentTray,
    Composer,
    ComposerFooter,
    MentionChips,
    QueueTray,
} from '../composer'
import { ModelControl } from '../composer/ModelControl'
import { ModelModePicker } from '../composer/ModelModePicker'
import { PlaceControls, type Place } from '../composer/PlaceControls'
import { BypassBanner } from '../composer/BypassBanner'
import { useControls } from '../composer/useControls'
import { useModeChoice } from '../composer/useModeChoice'
import { dangerousModeId } from '../state/modes'
import { FileChips } from '../composer/FileChips'
import { PasteChips } from '../composer/PasteChips'
import { promptsOf } from '../composer/history'
import { useAttachments } from '../composer/useAttachments'
import type { ContextSlot } from '../composer/ComposerFooter'
import { useComposerFlow } from '../composer/useComposerFlow'
import { contextFigures } from '../state/selectors'
import { ProviderNeededContext } from '../transcript/provider-settings'
import type { ChatActions } from '../state/chat-actions'
import type { SessionView, StoreState } from '../state/types'
import type { ChatHost } from './types'
import { isChatFolder } from '../utils/format'
import { usePhaseControls } from './usePhaseControls'
import { useFileDrop } from './useFileDrop'
import type { Insertion } from './useReview'

type Props = {
    store: ChatActions
    session: SessionView | undefined
    state: StoreState
    host?: ChatHost
    /** Text to put in the draft and focus, once per `seq` (Edit and resend). */
    fill?: { text: string; seq: number; unlessTyped?: boolean }
    /** The chat's context popover around the ring. */
    context?: ContextSlot
    /** Text to add to the draft once (each new `seq`), after what is already typed. */
    insertion?: Insertion | undefined
    /** Folders and worktrees for the bar under the box. Absent: the folder is only named. */
    place?: Place | undefined
    /** The "/" list of a chat with no session yet. */
    folderCommands?: readonly AvailableCommand[] | undefined
}

/** The composer with its "+" menu, chips, queue and footer. Drafts are kept per chat. */
export function ComposerArea({
    store,
    session,
    state,
    host,
    fill,
    context,
    insertion,
    place,
    folderCommands,
}: Props) {
    const flow = useComposerFlow(store.outbox, session)
    const setUp = useContext(ProviderNeededContext)
    const { text: draft, setDraft } = flow
    // "Edit and resend" and a comment from the Changes pane each apply once; one made before
    // this mounted belongs to whoever was showing then.
    const filled = useRef(fill?.seq ?? 0)
    const applied = useRef(insertion?.seq ?? 0)
    useEffect(() => {
        if (fill && fill.seq !== filled.current) {
            filled.current = fill.seq
            const typed = fill.unlessTyped && store.outbox.book.get(flow.id).text.trim()
            if (!typed) setDraft(fill.text)
        }
        if (insertion && insertion.seq !== applied.current) {
            applied.current = insertion.seq
            const typed = store.outbox.book.get(flow.id).text
            setDraft(typed ? `${typed}\n\n${insertion.text}` : insertion.text)
        }
    })
    const attachments = useAttachments(store.outbox.book, flow.id, {
        images: state.features.image,
        files: state.features.attach,
        documents: state.features.documents,
        room: () => store.outbox.imageRoom(flow.id),
    })
    const cwd = session?.cwd || state.workspace
    const noFolder = cwd ? isChatFolder(cwd) : Boolean(state.chatsRoot)
    const noGit = useNoGit(host?.git, noFolder ? '' : cwd, session?.turn.status ?? 'idle')
    const wrap = useRef<HTMLDivElement>(null)
    useFileDrop({
        host,
        area: wrap,
        // Before its first message a chat without a folder has none to drop into yet.
        cwd: cwd || state.chatsRoot || '',
        documents: state.features.documents?.maxBytes,
        onMention: flow.addMention,
        onFiles: attachments.addRead,
        onNotice: attachments.refuse,
    })
    const history = useMemo(() => promptsOf(session?.items), [session?.items])
    const search = cwd ? host?.searchFiles : undefined
    const searchFiles = useMemo(
        () => (search ? (query: string, limit: number) => search(cwd, query, limit) : undefined),
        [search, cwd]
    )
    const disabledReason = state.engine.state !== 'ready' ? 'The engine is not ready.' : undefined
    const { image, attach, documents } = state.features
    const canAttach = image || attach !== undefined || documents !== undefined
    const models = useMemo(
        () => ({
            facts: (provider?: string) => store.modelFacts(provider),
            choose: (provider: string, model: string) =>
                void store.setProviderModel(provider, model),
        }),
        [store]
    )

    const phase = usePhaseControls(store, session, state.features)
    const controls = useControls(store, session, state, cwd)
    const bypass = state.features.bypass === true && !noFolder
    const choice = useModeChoice(controls.view, bypass, controls.onMode)

    return (
        <div className="saya-composer-wrap" ref={wrap}>
            {bypass && dangerousModeId(controls.view.modes) && (
                <BypassBanner onAsk={() => controls.onMode('ask')} />
            )}
            {choice.dialog}
            <Composer
                value={draft}
                onChange={setDraft}
                onSend={flow.send}
                onStop={() => void store.cancel()}
                focusSignal={fill?.seq}
                startHere={!state.activeId && Boolean(state.chatsRoot)}
                turn={session?.turn.status ?? 'idle'}
                commands={offered(session?.commands ?? folderCommands ?? [], noFolder, noGit)}
                history={history}
                searchFiles={searchFiles}
                onMention={flow.addMention}
                onLargePaste={flow.addPaste}
                onFiles={files => void attachments.add(files)}
                disabledReason={disabledReason}
                setUp={setUp}
                holdSend={state.opening || session?.load !== undefined || attachments.preparing}
                hasAttachments={
                    attachments.items.length > 0 ||
                    attachments.files.length > 0 ||
                    flow.mentions.length > 0 ||
                    flow.pastes.length > 0
                }
                error={attachments.error}
                tray={
                    <>
                        <QueueTray
                            items={flow.queue}
                            idle={!flow.running}
                            onEdit={flow.edit}
                            onRemove={flow.removeQueued}
                            onSendNow={flow.sendNow}
                        />
                        <MentionChips paths={flow.mentions} onRemove={flow.removeMention} />
                        <PasteChips texts={flow.pastes} onRemove={flow.removePaste} />
                        <AttachmentTray items={attachments.items} onRemove={attachments.remove} />
                        {attachments.preparing && (
                            <p role="status" className="saya-composer-hint">
                                Reading the attachment…
                            </p>
                        )}
                        <FileChips files={attachments.files} onRemove={attachments.remove} />
                    </>
                }
                trailing={
                    <ModelControl
                        session={controls.view}
                        onModel={controls.onModel}
                        onProfile={controls.onProfile}
                        onEffort={controls.onEffort}
                        models={controls.draft ? undefined : models}
                        thisChat={phase.thisChat}
                    />
                }
                leading={
                    <AttachMenu
                        disabled={disabledReason !== undefined}
                        canAttach={canAttach}
                        onFiles={files => void attachments.add(files)}
                        onSlash={() => setDraft('/')}
                        text={draft}
                    />
                }
            />
            <ComposerFooter
                session={session}
                figures={contextFigures(session?.usage)}
                place={
                    <PlaceControls
                        place={place}
                        host={host}
                        folder={cwd}
                        noFolder={noFolder}
                        started={session !== undefined}
                        running={session !== undefined && session.turn.status !== 'idle'}
                    />
                }
                mode={
                    <ModelModePicker session={controls.view} onMode={choice.pick} bypass={bypass} />
                }
                phaseChips={noFolder ? undefined : phase.review}
                context={context}
                onReadSpending={
                    session && state.features.spending
                        ? () => store.readSpending(session.sessionId)
                        : undefined
                }
                onCompact={() => void store.send('/compact')}
            />
        </div>
    )
}
