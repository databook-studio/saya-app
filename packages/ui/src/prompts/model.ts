/** Text the person types often, kept by the app. The engine knows nothing of it. */
export interface SavedPrompt {
    id: string
    name: string
    text: string
}

export const MAX_PROMPTS = 100
export const MAX_PROMPT_TEXT_BYTES = 16 * 1024
export const MAX_PROMPT_NAME = 80
const MAX_ID = 64

const bytes = (text: string) => new TextEncoder().encode(text).length

/** Line ends as `\n`, and no control characters besides them and tabs. */
export const tidy = (text: string): string =>
    // Control characters are what this removes.
    // eslint-disable-next-line no-control-regex
    text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')

const isPrompt = (value: unknown): value is SavedPrompt => {
    if (typeof value !== 'object' || value === null) return false
    const { id, name, text } = value as Record<string, unknown>
    return (
        typeof id === 'string' &&
        id.length > 0 &&
        id.length <= MAX_ID &&
        typeof name === 'string' &&
        name.trim().length > 0 &&
        name.length <= MAX_PROMPT_NAME &&
        typeof text === 'string' &&
        text.length > 0 &&
        bytes(text) <= MAX_PROMPT_TEXT_BYTES
    )
}

/** Whatever was stored, as a bounded list with no id twice. */
export function cleanPrompts(raw: unknown): SavedPrompt[] {
    const list = (raw as { prompts?: unknown } | null | undefined)?.prompts
    if (!Array.isArray(list)) return []
    const seen = new Set<string>()
    const out: SavedPrompt[] = []
    for (const value of list) {
        if (out.length >= MAX_PROMPTS) break
        if (!isPrompt(value) || seen.has(value.id)) continue
        seen.add(value.id)
        out.push({ id: value.id, name: value.name, text: tidy(value.text) })
    }
    return out
}

/** Why this cannot be saved, in words for the person; `id` names the prompt being edited. */
export function problemWith(
    list: readonly SavedPrompt[],
    { name, text }: { name: string; text: string },
    id?: string
): string | undefined {
    const wanted = name.trim().toLowerCase()
    if (!wanted) return 'Give it a name.'
    if (wanted.length > MAX_PROMPT_NAME) return `A name is ${MAX_PROMPT_NAME} characters at most.`
    if (!tidy(text).trim()) return 'There is no text to save.'
    if (bytes(tidy(text)) > MAX_PROMPT_TEXT_BYTES) {
        return 'This is too long: a saved prompt is 16 KiB at most.'
    }
    if (list.some(p => p.id !== id && p.name.toLowerCase() === wanted)) {
        return 'Another prompt already has this name.'
    }
    if (id === undefined && list.length >= MAX_PROMPTS) {
        return `There are ${MAX_PROMPTS} saved prompts. Delete one first.`
    }
    return undefined
}
