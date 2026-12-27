import * as Dropdown from '@radix-ui/react-dropdown-menu'
import { useRef, type ReactNode } from 'react'
import { useRoot } from './root-context'

export interface MenuItem {
    label: string
    onSelect: () => void
    disabled?: boolean
    /** Shown as the item's tooltip: why it is unavailable, or a longer name such as a path. */
    hint?: string
    /** A second, smaller line under the label. */
    note?: string
    shortcut?: string
    /** The item moves focus itself (an inline editor): the menu does not give it back to its button. */
    takesFocus?: boolean
}

type Props = {
    /** The element that opens the menu; it must forward its ref and props (a button). */
    trigger: ReactNode
    items: readonly MenuItem[]
    align?: 'start' | 'end'
    side?: 'top' | 'bottom' | 'right'
    /** Controlled open state, for a shortcut that opens the menu. Omit for the usual behaviour. */
    open?: boolean
    onOpenChange?: (open: boolean) => void
}

/** A dropdown menu on Radix: roving focus, typeahead, Escape closes and restores focus. */
export function Menu({
    trigger,
    items,
    align = 'start',
    side = 'bottom',
    open,
    onOpenChange,
}: Props) {
    const container = useRoot()
    const takesFocus = useRef(false)
    return (
        <Dropdown.Root open={open} onOpenChange={onOpenChange}>
            <Dropdown.Trigger asChild>{trigger}</Dropdown.Trigger>
            <Dropdown.Portal container={container}>
                <Dropdown.Content
                    className="saya-menu"
                    align={align}
                    side={side}
                    sideOffset={4}
                    onCloseAutoFocus={event => {
                        if (!takesFocus.current) return
                        takesFocus.current = false
                        event.preventDefault()
                    }}
                >
                    {items.map((item, index) => (
                        <Dropdown.Item
                            key={`${index}:${item.label}`}
                            className="saya-menu-item"
                            disabled={item.disabled}
                            title={item.hint}
                            onSelect={() => {
                                takesFocus.current = item.takesFocus === true
                                item.onSelect()
                            }}
                        >
                            {item.note ? (
                                <span>
                                    {item.label}
                                    <span className="saya-menu-note">{item.note}</span>
                                </span>
                            ) : (
                                item.label
                            )}
                            {item.shortcut && <span className="saya-kbd">{item.shortcut}</span>}
                        </Dropdown.Item>
                    ))}
                </Dropdown.Content>
            </Dropdown.Portal>
        </Dropdown.Root>
    )
}
