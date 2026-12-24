import { diffLines } from 'diff'

export type DiffRow =
    | {
          kind: 'add' | 'del' | 'ctx'
          text: string
          oldNo: number | undefined
          newNo: number | undefined
      }
    | { kind: 'gap'; hidden: number }

export type DiffResult =
    { status: 'ok'; rows: DiffRow[]; added: number; removed: number } | { status: 'too_large' }

/** Beyond this the preview is skipped: the diff is the user's to read in their own editor. */
export const MAX_DIFF_CHARS = 200_000
const CONTEXT = 3

const splitLines = (value: string): string[] => {
    const lines = value.split(/\r?\n/)
    if (lines[lines.length - 1] === '') lines.pop()
    return lines
}

/** A bounded line diff with three lines of context and collapsed unchanged runs. */
export function buildDiff(oldText: string | null, newText: string): DiffResult {
    if ((oldText?.length ?? 0) + newText.length > MAX_DIFF_CHARS) return { status: 'too_large' }
    const parts = diffLines(oldText ?? '', newText, { stripTrailingCr: true })
    const all: DiffRow[] = []
    let oldNo = 1
    let newNo = 1
    let added = 0
    let removed = 0
    for (const part of parts) {
        for (const text of splitLines(part.value)) {
            if (part.added) {
                all.push({ kind: 'add', text, oldNo: undefined, newNo: newNo++ })
                added++
            } else if (part.removed) {
                all.push({ kind: 'del', text, oldNo: oldNo++, newNo: undefined })
                removed++
            } else {
                all.push({ kind: 'ctx', text, oldNo: oldNo++, newNo: newNo++ })
            }
        }
    }
    return { status: 'ok', rows: collapse(all), added, removed }
}

function collapse(rows: DiffRow[]): DiffRow[] {
    const keep = rows.map(() => false)
    rows.forEach((row, i) => {
        if (row.kind === 'ctx') return
        for (let j = Math.max(0, i - CONTEXT); j <= Math.min(rows.length - 1, i + CONTEXT); j++) {
            keep[j] = true
        }
    })
    const out: DiffRow[] = []
    let hidden = 0
    rows.forEach((row, i) => {
        if (keep[i]) {
            if (hidden) out.push({ kind: 'gap', hidden })
            hidden = 0
            out.push(row)
        } else hidden++
    })
    if (hidden && out.length) out.push({ kind: 'gap', hidden })
    return out
}
