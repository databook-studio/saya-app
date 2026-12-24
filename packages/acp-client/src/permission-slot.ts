import type { PermissionHandler } from './protocol/permission'
import type { Unsubscribe } from './transport/types'

export interface PermissionRegistration {
    readonly handler: PermissionHandler
    /** Aborts when this registration is unsubscribed or replaced. */
    readonly signal: AbortSignal
}

/**
 * The one approval handler of a client. Empty means every approval is denied. A new
 * registration replaces the old one, and ending a registration cancels the prompts it still
 * had open, so a prompt nobody can answer any more is never left waiting or answered late.
 */
export class PermissionSlot {
    private current:
        { registration: PermissionRegistration; controller: AbortController } | undefined

    constructor(initial?: PermissionHandler) {
        if (initial) this.set(initial)
    }

    get registration(): PermissionRegistration | undefined {
        return this.current?.registration
    }

    set(handler: PermissionHandler): Unsubscribe {
        this.current?.controller.abort()
        const controller = new AbortController()
        const entry = { registration: { handler, signal: controller.signal }, controller }
        this.current = entry
        return () => {
            if (this.current === entry) this.current = undefined
            controller.abort()
        }
    }
}
