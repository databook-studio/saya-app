/**
 * Request options for a call that waits for the person (an approval is raised inside it) or for
 * long engine work the engine bounds itself (a review, a restore, a provider check). The client
 * does not give up on these: the engine answers, or the caller's AbortSignal ends the wait.
 */
export const UNTIMED = { timeoutMs: 0 } as const
