import { useContext, useRef, useState, type ComponentProps } from 'react'
import { toCsv } from '../export/csv'
import { SaveTable } from './save-table'

/** The words of each cell, as shown. */
const rowsOf = (table: HTMLTableElement) =>
    Array.from(table.rows, row => Array.from(row.cells, cell => cell.textContent?.trim() ?? ''))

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
