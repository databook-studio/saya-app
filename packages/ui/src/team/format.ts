import type { WorkerStatus } from '@saya/acp-client'

/** What a card says for each status. */
export const STATUS_LABEL: Record<WorkerStatus, string> = {
    queued: 'Queued',
    running: 'Running',
    waiting_approval: 'Waiting for approval',
    paused: 'Paused',
    done: 'Done',
    failed: 'Failed',
    cancelled: 'Stopped',
}

/** Time worked, in the two largest units: 42s, 1m 05s, 1h 02m. */
export function elapsedLabel(ms: number): string {
    const total = Math.max(0, Math.floor(ms / 1000))
    const pad = (n: number) => String(n).padStart(2, '0')
    if (total < 60) return `${total}s`
    if (total < 3600) return `${Math.floor(total / 60)}m ${pad(total % 60)}s`
    return `${Math.floor(total / 3600)}h ${pad(Math.floor((total % 3600) / 60))}m`
}

/** The model chip of a card: provider/model, or what is known of it. */
export function modelChip(c: {
    provider?: string | undefined
    model?: string | undefined
    profile?: string | undefined
}): string | undefined {
    if (c.provider && c.model) return `${c.provider}/${c.model}`
    return c.model || c.profile || undefined
}

export const FILES_SHOWN = 5

/** The first few files a worker touched, and how many are left out. */
export function filesSummary(files: readonly string[]): { shown: string[]; more: number } {
    return { shown: files.slice(0, FILES_SHOWN), more: Math.max(0, files.length - FILES_SHOWN) }
}

/** The engine's message limit is in bytes. */
export const utf8Bytes = (text: string): number => new TextEncoder().encode(text).length

const compact = (n: number): string => {
    if (n < 1000) return String(n)
    const [value, unit] = n < 1_000_000 ? [n / 1000, 'k'] : [n / 1_000_000, 'M']
    return `${value.toFixed(1).replace(/\.0$/, '')}${unit}`
}

/** "12.3k in · 1.1k out": a worker's token use; nothing when the engine reported none. */
export function tokensLabel(tokens: { input: number; output: number } | undefined) {
    return tokens ? `${compact(tokens.input)} in · ${compact(tokens.output)} out` : undefined
}
