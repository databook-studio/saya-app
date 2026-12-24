import { useContext, useRef, useState, type ComponentProps } from 'react'
import { toCsv } from '../export/csv'
import { SaveTable } from './save-table'

/** A cell's words as shown, with a formula as it was written rather than as it was drawn. */
function wordsOf(cell: HTMLTableCellElement): string {
    const copy = cell.cloneNode(true) as HTMLTableCellElement
    copy.querySelectorAll('[data-source]').forEach(math =>
        math.replaceWith(math.getAttribute('data-source')!)
    )
    return copy.textContent?.trim() ?? ''
}

const rowsOf = (table: HTMLTableElement) =>
    Array.from(table.rows, row => Array.from(row.cells, wordsOf))

/** A table in its own scrolling block, with a quiet way to keep it as a file. */
export function TableBlock({ children }: ComponentProps<'table'>) {
    const save = useContext(SaveTable)
    const table = useRef<HTMLTableElement>(null)
    const [failed, setFailed] = useState(false)
    const keep = async () => {
        if (!save || !table.current) return
        setFailed(false)
        await save('Table.csv', toCsv(rowsOf(table.current))).catch(() => setFailed(true))
    }
    return (
        <div className="saya-md-table-block">
            <div className="saya-md-table">
                <table ref={table}>{children}</table>
            </div>
            {save && (
                <div className="saya-md-table-foot">
                    {failed && <span role="alert">Could not save the table.</span>}
                    <button
                        type="button"
                        className="saya-btn saya-copy"
                        onClick={() => void keep()}
                    >
                        Save as CSV
                    </button>
                </div>
            )}
        </div>
    )
}
