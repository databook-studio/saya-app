import { isChatFolder } from '../utils/format'
import type { ChatHost } from './types'

const plain = new WeakMap<ChatHost, ChatHost>()

/**
 * The host as a chat without a folder sees it: no git, branch, worktree or pull request, even
 * where a repository lies somewhere above the shell's folder.
 */
export function hostFor(host: ChatHost, folder: string): ChatHost {
    if (!isChatFolder(folder)) return host
    let cut = plain.get(host)
    if (!cut) {
        const { git: _git, ship: _ship, worktrees: _worktrees, gitBranch: _branch, ...rest } = host
        plain.set(host, (cut = rest))
    }
    return cut
}
