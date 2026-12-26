import type { PermissionOption } from '@saya/acp-client'
import { isChatFolder } from '../utils/format'
import { useId } from 'react'
import type { PendingApproval } from '../state/approvals'
import { visible } from '../utils/visible'
import { actionOf, ApprovalAction } from './ApprovalAction'
import { useCard } from './useCard'

type Props = {
    approval: PendingApproval
    /** How many more requests wait behind this one. */
    waiting: number
    /** The session's working folder, shown as the scope of the request. */
    folder: string
    /** The names of the chat's MCP servers. */
    servers?: readonly string[] | undefined
    onChoose: (id: number, optionId: string) => void
    onDeny: (id: number) => void
}

const DOES: Partial<Record<string, string>> = {
    read: 'Reads files',
    edit: 'Changes a file',
    delete: 'Deletes something',
    move: 'Moves or renames something',
    search: 'Searches',
    execute: 'Runs a command',
    fetch: 'Gets a web page',
    switch_mode: 'Changes the mode',
}

const isAllow = (o: PermissionOption) => o.kind === 'allow_once' || o.kind === 'allow_always'
const isReject = (o: PermissionOption) => o.kind === 'reject_once' || o.kind === 'reject_always'

/**
 * The engine's approval request as a card at the end of the conversation. Only an explicit
 * choice allows. Escape inside the card and Reject deny; the shell denies it if it goes
 * away. Nothing here remembers an answer for a later request.
 */
export function ApprovalCard(props: Props) {
    const { approval, waiting, folder, servers, onChoose, onDeny } = props
    const { id, request } = approval
    const { toolCall, options } = request
    const titleId = useId()
    const descId = useId()
    const allows = options.filter(isAllow)
    const reject = options.find(isReject)
    const action = actionOf(toolCall, servers)

    const deny = () => (reject ? onChoose(id, reject.optionId) : onDeny(id))

    const { ref, said } = useCard(id, 'Approval needed', () => onDeny(id))

    return (
        <section
            ref={ref}
            tabIndex={-1}
            role="alertdialog"
            aria-labelledby={titleId}
            aria-describedby={descId}
            className="saya-approval"
        >
            <span className="saya-sr-only" aria-live="assertive">
                {said}
            </span>
            <h2 id={titleId} className="saya-approval-title">
                Approval needed
            </h2>
            <p id={descId} className="saya-approval-desc">
                {request.worker && (
                    <span className="saya-approval-from">
                        {`From ${visible(request.worker.label || 'a worker')}`}
                    </span>
                )}
                {action.summary}
            </p>
            <dl className="saya-approval-facts">
                <dt>Working folder</dt>
                <dd className="saya-mono">
                    {isChatFolder(folder) ? 'This chat’s own folder' : visible(folder)}
                </dd>
                {toolCall.kind && (
                    <>
                        <dt>Action</dt>
                        <dd>
                            {toolCall.kind === 'edit' && action.creates
                                ? 'Makes a new file'
                                : (DOES[toolCall.kind] ?? 'Uses a tool')}
                        </dd>
                    </>
                )}
                {action.mcp && (
                    <>
                        <dt>Tool</dt>
                        <dd className="saya-mono">{action.mcp}</dd>
                    </>
                )}
            </dl>
            <ApprovalAction action={action} />
            {waiting > 0 && (
                <p className="saya-empty">{`${waiting} more waiting after this one.`}</p>
            )}
            {action.sandboxed && allows.some(o => o.kind === 'allow_always') && (
                <p className="saya-approval-note">
                    “For this chat” applies only to sandboxed commands that start the same way.
                </p>
            )}
            <div className="saya-approval-actions">
                {allows.map(option => (
                    <button
                        key={option.optionId}
                        type="button"
                        className="saya-btn"
                        data-variant={option.kind === 'allow_once' ? 'primary' : undefined}
                        onClick={() => onChoose(id, option.optionId)}
                    >
                        {action.sandboxed && option.kind === 'allow_always'
                            ? 'Allow for this chat'
                            : option.name}
                    </button>
                ))}
                <button type="button" className="saya-btn" onClick={deny}>
                    Reject
                </button>
            </div>
        </section>
    )
}
