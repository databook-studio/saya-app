/**
 * A document the engine would not read. Its own sentence names the file and says why; the app
 * adds what to do, since the same file sent again is refused again.
 */
const LESS = 'Remove it, or attach a smaller part of it.'
const FRESH = 'Remove it, or open it in the program it was made with and save a new copy.'

const ADVICE: readonly [RegExp, string][] = [
    [/took too long to read|was stopped/, 'Try again, or remove it.'],
    [/password/, 'Remove it, or attach a copy without the password.'],
    [/is locked/, 'Remove it, or attach a copy that is not locked.'],
    [/larger than|more than \d+ |more text than|unpacks to|made of more parts/, LESS],
    [/pictures, not text|no text in/, 'Remove it, or attach a copy that holds text.'],
    [/letters of this document|part twice|could not be read/, FRESH],
    // These say themselves what can be attached.
    [/not a kind of document|Office format/, 'Remove it, or attach another copy.'],
]

/** Whether sending the same message again could work, by why it was refused. */
export const mayWorkAgain = (detail: string): boolean => ADVICE[0]![0].test(detail)

/** The engine's sentence with what to do about it, when it is about one of these documents. */
export function documentRefusalText(detail: string, names: readonly string[]): string {
    const name = names.find(n => detail.startsWith(`${n}: `))
    if (name === undefined) return detail
    const why = detail.slice(name.length)
    const advice = ADVICE.find(([shape]) => shape.test(why))?.[1] ?? 'Remove it to send the rest.'
    return `${detail.replace(/\.$/, '')}. ${advice}`
}
