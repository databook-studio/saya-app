import { Observable } from './observable'

/** Where the host keeps a value between launches. Absent: the value lives in memory only. */
export interface Persistence<T> {
    /** Whatever the host stored: validated here, never trusted. */
    load(): Promise<unknown>
    save(value: T): Promise<void>
}

/**
 * A small app-owned value that survives restarts: validated on the way in, written whole on
 * every change, never written before the first load finished (so it cannot clobber the file).
 */
export abstract class PersistedStore<T> extends Observable<T> {
    private chain: Promise<void> = Promise.resolve()
    private loaded = false
    private dirty = false

    constructor(
        initial: T,
        private readonly host: Persistence<T> | undefined
    ) {
        super(initial)
    }

    /** Keeps only well-formed, bounded values from whatever the host returned. */
    protected abstract clean(raw: unknown): T
    /** Loaded values underneath, changes made before the load finished on top. */
    protected abstract combine(loaded: T, current: T): T

    async hydrate(): Promise<void> {
        if (this.loaded) return
        let raw: unknown = undefined
        try {
            raw = await this.host?.load()
        } catch (error) {
            console.warn('saya ui: could not read the saved state', error)
        }
        this.loaded = true
        if (raw !== undefined) this.set(this.combine(this.clean(raw), this.snapshot))
        if (this.dirty) this.persist()
    }

    /** Resolves once every write queued so far has finished. */
    flush(): Promise<void> {
        return this.chain
    }

    protected change(next: T): void {
        this.set(next)
        this.dirty = true
        if (this.loaded) this.persist()
    }

    private persist(): void {
        const host = this.host
        if (!host) return
        this.chain = this.chain
            .then(() => host.save(this.snapshot))
            .catch(error => console.warn('saya ui: could not save the state', error))
    }
}
