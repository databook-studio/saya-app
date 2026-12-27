import { visible } from '../utils/visible'

/** A file that was not attached. */
export interface LeftOut {
    name: string
    /** The whole sentence, naming the file. */
    error: string
    /** What a message has no more room for: files with the same reason are named together. */
    why?: string
}

const MAX_NAMES = 5
const MAX_SENTENCES = 3

/** The names as they are said: "a, b and 3 more". */
export function namesInWords(names: readonly string[]): string {
    const shown = names.length > MAX_NAMES ? names.slice(0, MAX_NAMES - 1) : names
    const rest = names.length - shown.length
    const said = [...shown.map(visible), ...(rest > 0 ? [`${rest} more`] : [])]
    const last = said.pop() ?? ''
    return said.length > 0 ? `${said.join(', ')} and ${last}` : last
}

const together = (names: readonly string[], why: string) =>
    `${namesInWords(names)} ${names.length === 1 ? 'was' : 'were'} not attached: ${why}`

/** One file left out for a reason other files can share. */
export const leftOut = (name: string, why: string): LeftOut => ({
    name,
    why,
    error: together([name], why),
})

/** Which files were left out and why, in a few sentences. */
export function leftOutText(files: readonly LeftOut[]): string {
    const groups = new Map<string, LeftOut[]>()
    for (const file of files) {
        const key = file.why ?? `${file.name}\n${file.error}`
        groups.set(key, [...(groups.get(key) ?? []), file])
    }
    const all = [...groups.values()]
    const shown = all.slice(0, MAX_SENTENCES)
    const rest = all.slice(MAX_SENTENCES).flat().length
    const said = shown.map(group => {
        const { why, error } = group[0]!
        return why === undefined
            ? visible(error)
            : together(
                  group.map(file => file.name),
                  why
              )
    })
    if (rest > 0)
        said.push(
            rest === 1 ? '1 more file was not attached.' : `${rest} more files were not attached.`
        )
    return said.join(' ')
}
