/**
 * The engine's notice that it is trying a provider call again. It arrives on the thinking
 * channel, one line each, so only a whole line in that exact shape counts.
 */
const NOTICE =
    /(?:; trying again in \d+ ?s(?: \(\d+ of \d+\))?|^retrying after a stream interruption)\.?$/i
const MAX_LINE = 200

/** Splits retry notices out of a thinking chunk: the latest one, and whatever is left. */
export function takeRetry(chunk: string): { retry?: string; rest: string } {
    let retry: string | undefined
    const rest: string[] = []
    for (const line of chunk.split('\n')) {
        const words = line.trim()
        if (words && words.length <= MAX_LINE && NOTICE.test(words)) {
            retry = words[0]!.toUpperCase() + words.slice(1)
        } else rest.push(line)
    }
    if (retry === undefined) return { rest: chunk }
    const left = rest.join('\n')
    return { retry, rest: left.trim() ? left : '' }
}
