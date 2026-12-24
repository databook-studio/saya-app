import { memo, useMemo } from 'react'
import { buildDiff, type DiffRow } from '../utils/diff-lines'

const MARK = { add: '+', del: '-', ctx: ' ' } as const
const LABEL = { add: 'Added: ', del: 'Removed: ', ctx: '' } as const

/** Lines shown before a long diff is cut (the Changes pane shows it whole). */
export const DIFF_LINE_LIMIT = 400

type Props = {
    path: string
    oldText: string | null
    newText: string
    /** Most lines shown; more are cut with a note. Pass `Infinity` to show every line. */
    limit?: number
    /** Offered when the diff was cut: shows the whole file's diff somewhere with room. */
    onShowAll?: () => void
}

/** The rows to show: the first `limit` lines (gaps ride along) and how many lines there are. */
function clip(rows: readonly DiffRow[], limit: number) {
    const total = rows.filter(row => row.kind !== 'gap').length
    if (total <= limit) return { shown: rows, total, cut: false }
    const shown: DiffRow[] = []
    let lines = 0
    for (const row of rows) {
        if (row.kind !== 'gap' && ++lines > limit) break
        shown.push(row)
    }
    return { shown, total, cut: true }
}

/** A bounded, read-only line diff. Marks are text, so colour is never the only signal. */
export const DiffView = memo(function DiffView({
    path,
    oldText,
    newText,
    limit = DIFF_LINE_LIMIT,
    onShowAll,
}: Props) {
    const diff = useMemo(() => buildDiff(oldText, newText), [oldText, newText])
    const clipped = useMemo(
        () => (diff.status === 'ok' ? clip(diff.rows, limit) : undefined),
        [diff, limit]
    )
    if (diff.status === 'too_large' || !clipped) {
        return <p className="saya-empty">This change is too large to preview here.</p>
    }
    return (
        <figure className="saya-diff" aria-label={`Changes to ${path}`}>
            <figcaption className="saya-diff-head">
                <span className="saya-mono">{path}</span>
                <span className="saya-badge" data-tone="success">{`+${diff.added}`}</span>
                <span className="saya-badge" data-tone="error">{`-${diff.removed}`}</span>
            </figcaption>
            {clipped.shown.length === 0 ? (
                <p className="saya-empty">No changes.</p>
            ) : (
                // A scrolled box has to take focus to be read with the keyboard.
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                <div className="saya-diff-body" tabIndex={0}>
                    {clipped.shown.map((row, i) =>
                        row.kind === 'gap' ? (
                            <div key={i} className="saya-diff-gap">
                                {`${row.hidden} unchanged lines`}
                            </div>
                        ) : (
                            <div key={i} className="saya-diff-row" data-kind={row.kind}>
                                <span className="saya-diff-no">{row.newNo ?? row.oldNo}</span>
                                <span className="saya-diff-mark" aria-hidden="true">
                                    {MARK[row.kind]}
                                </span>
                                <span className="saya-diff-text">
                                    <span className="saya-sr-only">{LABEL[row.kind]}</span>
                                    {row.text}
                                </span>
                            </div>
                        )
                    )}
                </div>
            )}
            {clipped.cut && (
                <p className="saya-diff-cut">
                    {`Showing the first ${limit} of ${clipped.total} lines.`}
                    {onShowAll && (
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="ghost"
                            onClick={onShowAll}
                        >
                            {`Show all ${clipped.total} lines`}
                        </button>
                    )}
                </p>
            )}
        </figure>
    )
})
