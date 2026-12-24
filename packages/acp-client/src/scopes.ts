/**
 * Tracks the work an agent request kicked off (an approval prompt, an insert) per session,
 * so cancelling the turn or ending it removes stale prompts instead of leaving them answerable.
 */
export class SessionScopes {
    private readonly scopes = new Map<string, Set<AbortController>>()

    /** A signal that aborts with `parent` or when the session's work is aborted. */
    open(
        sessionId: string,
        parent: AbortSignal
    ): { signal: AbortSignal; abort: () => void; dispose: () => void } {
        const controller = new AbortController()
        const set = this.scopes.get(sessionId) ?? new Set<AbortController>()
        this.scopes.set(sessionId, set)
        set.add(controller)
        const onParent = () => controller.abort()
        if (parent.aborted) controller.abort()
        else parent.addEventListener('abort', onParent, { once: true })
        return {
            signal: controller.signal,
            abort: () => controller.abort(),
            dispose: () => {
                parent.removeEventListener('abort', onParent)
                set.delete(controller)
                if (set.size === 0) this.scopes.delete(sessionId)
            },
        }
    }

    abort(sessionId: string): void {
        for (const controller of [...(this.scopes.get(sessionId) ?? [])]) controller.abort()
    }

    abortAll(): void {
        for (const id of [...this.scopes.keys()]) this.abort(id)
    }
}
