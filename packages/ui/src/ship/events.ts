const listeners = new Set<() => void>()

/** The user pushed or opened a pull request: anything showing its state should read it again. */
export function notifyShipped(): void {
    for (const listener of [...listeners]) listener()
}

export function onShipped(listener: () => void): () => void {
    listeners.add(listener)
    return () => void listeners.delete(listener)
}
