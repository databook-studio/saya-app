export interface PatchLine {
    kind: 'hunk' | 'add' | 'del' | 'ctx'
    text: string
    oldNo: number | undefined
    newNo: number | undefined
}

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/
const QUOTE_MAX = 160
/** What git writes before the first hunk that names the file again. */
const HEADER = /^(diff --git |index |--- |\+\+\+ |new file mode |deleted file mode )/

/** Whether git says only that a file that is not text differs. */
export const isBinaryPatch = (text: string): boolean =>
    /^(Binary files .* differ|GIT binary patch)$/m.test(text) && !/^@@ /m.test(text)

/**
 * A unified diff as lines with their numbers: context and added lines by the new file,
 * removed lines by the old. Headers, hunk lines and "\ No newline" notes carry no number.
 */
export function numberPatch(text: string): PatchLine[] {
    let oldNo: number | undefined
    let newNo: number | undefined
    const lines = text
        .replace(/\r?\n$/, '')
        .split(/\r?\n/)
        .map((line): PatchLine => {
            const hunk = HUNK.exec(line)
            if (hunk) {
                oldNo = Number(hunk[1])
                newNo = Number(hunk[2])
                return { kind: 'hunk', text: line, oldNo: undefined, newNo: undefined }
            }
            if (line.startsWith('diff --git ')) oldNo = newNo = undefined
            if (oldNo === undefined || newNo === undefined || line.startsWith('\\')) {
                return { kind: 'ctx', text: line, oldNo: undefined, newNo: undefined }
            }
            if (line.startsWith('+'))
                return { kind: 'add', text: line, oldNo: undefined, newNo: newNo++ }
            if (line.startsWith('-'))
                return { kind: 'del', text: line, oldNo: oldNo++, newNo: undefined }
            return { kind: 'ctx', text: line, oldNo: oldNo++, newNo: newNo++ }
        })
    // Inside a hunk every line is part of the change, so it has a number and stays.
    const shown = lines.filter(
        line => line.oldNo !== undefined || line.newNo !== undefined || !HEADER.test(line.text)
    )
    if (shown.length > 0) return shown
    return [{ kind: 'ctx', text: 'No lines changed.', oldNo: undefined, newNo: undefined }]
}

/** A comment on a diff line as composer text: a quoted `path:line` and the line, then the comment. */
export function commentText(path: string, line: PatchLine, comment: string): string {
    const where = line.kind === 'del' ? `${path}:${line.oldNo} (removed)` : `${path}:${line.newNo}`
    const flat = line.text.replace(/\s*[\r\n]+\s*/g, ' ')
    const quoted = flat.length > QUOTE_MAX ? `${flat.slice(0, QUOTE_MAX)}…` : flat
    return `> \`${where}\` ${quoted}\n${comment.trim()}`
}
