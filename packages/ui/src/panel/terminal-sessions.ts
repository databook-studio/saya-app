import { baseName } from '../utils/format'
import type { TerminalHost } from './host-types'

export interface TerminalTab {
    id: string
    label: string
    exited: boolean
}

/** Output kept for a tab whose view has not attached yet (or is detached), per tab. */
const MAX_BUFFER = 256 * 1024

/**
 * The terminal tabs of one panel: opens and closes them through the host, and holds output
 * that arrives before a view is attached so nothing the shell prints first is lost.
 */
export class TerminalSessions {
    private tabs: readonly TerminalTab[] = []
    private readonly watchers = new Set<() => void>()
    private readonly sinks = new Map<string, (data: string) => void>()
    private readonly buffers = new Map<string, string>()
    private readonly closed = new Set<string>()
    private opening = false
    private stops: Array<() => void> = []

    constructor(private readonly host: TerminalHost) {}

    /** Starts listening to the host. Safe to call again after `stop`. */
    start(): void {
        if (this.stops.length > 0) return
        this.stops = [
            this.host.onData((id, data) => this.output(id, data)),
            this.host.onExit(id => this.exited(id)),
        ]
    }

    /** Stops listening and kills every tab. */
    stop(): void {
        this.stops.forEach(stop => stop())
        this.stops = []
        this.tabs.forEach(tab => this.host.close(tab.id))
        this.sinks.clear()
        this.buffers.clear()
        this.set([])
    }

    snapshot = (): readonly TerminalTab[] => this.tabs

    subscribe = (watcher: () => void): (() => void) => {
        this.watchers.add(watcher)
        return () => this.watchers.delete(watcher)
    }

    async open(cwd: string): Promise<string> {
        const id = await this.host.open(cwd, 80, 24)
        this.set([...this.tabs, { id, label: baseName(cwd), exited: false }])
        return id
    }

    /** Opens a first tab when there is none and none is being opened. */
    async ensure(cwd: string): Promise<void> {
        if (this.tabs.length > 0 || this.opening) return
        this.opening = true
        try {
            await this.open(cwd)
        } finally {
            this.opening = false
        }
    }

    close(id: string): void {
        this.closed.add(id)
        this.host.close(id)
        this.sinks.delete(id)
        this.buffers.delete(id)
        this.set(this.tabs.filter(tab => tab.id !== id))
    }

    /** Routes a tab's output to a view, first replaying what was held back. */
    attach(id: string, sink: (data: string) => void): () => void {
        const held = this.buffers.get(id)
        this.buffers.delete(id)
        if (held) sink(held)
        this.sinks.set(id, sink)
        return () => {
            if (this.sinks.get(id) === sink) this.sinks.delete(id)
        }
    }

    private output(id: string, data: string): void {
        const sink = this.sinks.get(id)
        if (sink) return sink(data)
        if (this.closed.has(id)) return
        // No view yet (output can beat the `open` reply): hold it until one attaches.
        this.buffers.set(id, ((this.buffers.get(id) ?? '') + data).slice(-MAX_BUFFER))
    }

    private exited(id: string): void {
        this.sinks.get(id)?.('\r\n[process exited]\r\n')
        this.set(this.tabs.map(tab => (tab.id === id ? { ...tab, exited: true } : tab)))
    }

    private set(tabs: readonly TerminalTab[]): void {
        this.tabs = tabs
        this.watchers.forEach(watch => watch())
    }
}
