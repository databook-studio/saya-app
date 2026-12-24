import { Fragment } from 'react'
import type { ChatRow } from '../state/sidebar-model'
import { ChildRows } from './ChildRows'
import { SessionRowItem } from './SessionRowItem'
import type { RowActions } from './types'

type Props = {
    rows: readonly ChatRow[]
    activeId: string | undefined
    /** The engine is not ready: nothing can be opened. */
    disabled: boolean
    canLoad: boolean
    canClose: boolean
    showFolder?: boolean
    /** Text for an empty list; omit to render nothing. */
    empty?: string
    actions: RowActions
}

/** The chats of one section. */
export function SessionList({
    rows,
    activeId,
    disabled,
    canLoad,
    canClose,
    showFolder,
    empty,
    actions,
}: Props) {
    return (
        <ul className="saya-session-list">
            {rows.map(row => (
                <Fragment key={row.sessionId}>
                    <SessionRowItem
                        row={row}
                        active={row.sessionId === activeId}
                        disabled={disabled || (!row.isOpen && !canLoad)}
                        canClose={canClose}
                        showFolder={showFolder === true}
                        actions={actions}
                    />
                    {row.children && (
                        <ChildRows
                            parentTitle={row.title}
                            rows={row.children}
                            disabled={disabled || !canLoad}
                            onOpen={actions.onOpen}
                        />
                    )}
                </Fragment>
            ))}
            {rows.length === 0 && empty && <li className="saya-empty">{empty}</li>}
        </ul>
    )
}
