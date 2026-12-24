/** A minimal external store: `subscribe` and `getSnapshot` for `useSyncExternalStore`. */
export class Observable<T> {
    private readonly listeners = new Set<() => void>()

    constructor(protected snapshot: T) {}

    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener)
        return () => {
            this.listeners.delete(listener)
        }
    }

    getSnapshot = (): T => this.snapshot

    protected set(next: T): void {
        if (next === this.snapshot) return
        this.snapshot = next
        for (const listener of [...this.listeners]) listener()
    }
}
