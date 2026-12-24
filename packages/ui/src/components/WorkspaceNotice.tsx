import type { WorkspaceAccess } from '@saya/acp-client'

const LEADS = {
    'read-only': 'This chat can read files but not change them',
    none: 'This chat has no folder to work in',
}

/** Above the composer of a chat that cannot change its folder. Unknown or writable: nothing. */
export function WorkspaceNotice({ workspace }: { workspace: WorkspaceAccess | undefined }) {
    if (!workspace || workspace.access === 'writable') return null
    const lead = LEADS[workspace.access]
    const reason = workspace.reason?.replace(/[.\s]+$/, '')
    return (
        <p className="saya-banner" role="status" data-level="info">
            {reason ? `${lead}: ${reason}.` : `${lead}.`}
        </p>
    )
}
