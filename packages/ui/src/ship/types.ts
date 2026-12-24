/** Where a pull request's checks stand, summed up by the host. */
export type PrChecks = 'none' | 'pending' | 'passing' | 'failing'

/** The pull request of a folder's branch, as the host read it from the GitHub CLI. */
export interface PrStatus {
    state: 'OPEN' | 'MERGED' | 'CLOSED'
    url: string
    checks: PrChecks
}

/**
 * Publishing the chat's branch. The host runs `git push` and `gh` itself, asks the user in its
 * own native dialog (naming the remote and the branch) before either, and never lets a
 * credential reach this code. Absent: the Changes pane has no such buttons and the header no chip.
 */
export interface ShipHost {
    /** Pushes the folder's current branch to its remote. `pushed` is false when the user said no. */
    push(cwd: string): Promise<{ pushed: boolean; branch: string; remote: string }>
    /** Opens a pull request; a blank title and body let the host fill them from the commits. */
    createPr(
        cwd: string,
        title: string,
        body: string
    ): Promise<{ created: boolean; url: string | null }>
    /** The pull request of the folder's branch, or null (none, or no GitHub CLI). */
    prStatus(cwd: string): Promise<PrStatus | null>
    /** Opens a pull request address in the user's browser (the host allows github.com only). */
    openPr(url: string): void
}
