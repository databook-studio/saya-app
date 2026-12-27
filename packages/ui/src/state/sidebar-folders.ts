import { isChatFolder } from '../utils/format'
import type { WorkspaceGroup } from './selectors'

const time = (iso: string | undefined) => (iso ? Date.parse(iso) || 0 : 0)

/**
 * Chats without a folder each work in one of the shell's own, which means nothing to the
 * person: they are one group, "No folder", newest first.
 */
export function foldChatFolders(folders: WorkspaceGroup[], root: string | undefined) {
    if (!root) return folders
    const own = folders.filter(group => isChatFolder(group.cwd))
    if (own.length === 0) return folders
    const sessions = own
        .flatMap(group => group.sessions)
        .sort((a, b) => time(b.updatedAt) - time(a.updatedAt))
    const together = { cwd: root, name: 'No folder', sessions }
    return folders.flatMap(group =>
        group === own[0] ? [together] : isChatFolder(group.cwd) ? [] : [group]
    )
}
