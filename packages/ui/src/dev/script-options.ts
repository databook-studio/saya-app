export interface ScriptOptions {
    /** Pause between streamed pieces. 0 in tests. */
    delayMs?: number
    /** The key names the key store holds, shared with the host's fake store. */
    keys?: Set<string>
    /** Advertise model profiles and per-phase roles (`?demo=phases`). */
    phaseModels?: boolean
    /** With phase models: a review model, fallback and escalation too (`?demo=escalate`). */
    reviewEscalate?: boolean
    /** A review that reads files for this many ms before it answers (`?demo=slowreview`). */
    slowReviewMs?: number
    /** Advertise a team at this version and run workers on "team" prompts (`?demo=team`). */
    team?: 1 | 2
    /** Offer a profile option, model facts and a model-dependent effort (`?demo=picker`). */
    picker?: boolean
    /**
     * A new chat shows its model, effort, folder, branch and mode before the first message
     * (`?demo=newchat`): the picker's options and the engine's profiles together.
     */
    newChat?: boolean
    /** The user's opt-in to a bypass mode is on, and can be changed in settings (`?demo=bypass`). */
    bypass?: boolean
    /** MCP servers and web search can be set up. */
    tools?: boolean
    /** A first launch: the setup status says nothing is configured until a change is applied. */
    unconfigured?: boolean
    /** The connection test after a save fails, so the error step can be seen. */
    probeFails?: boolean
}
