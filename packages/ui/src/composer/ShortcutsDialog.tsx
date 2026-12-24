import * as Dialog from '@radix-ui/react-dialog'
import { useEffect, useState } from 'react'
import { useRoot } from '../primitives'
import { isHelpShortcut, type ShortcutGroup } from './shortcuts'

/** Opens on Cmd or Ctrl and slash; returns the open state for the dialog. */
export function useShortcutsHelp() {
    const [open, setOpen] = useState(false)
    useEffect(() => {
        const handler = (event: KeyboardEvent) => {
            if (event.defaultPrevented || !isHelpShortcut(event)) return
            event.preventDefault()
            setOpen(value => !value)
        }
        window.addEventListener('keydown', handler)
        return () => window.removeEventListener('keydown', handler)
    }, [])
    return { open, setOpen }
}

type Props = {
    open: boolean
    onOpenChange: (open: boolean) => void
    groups: readonly ShortcutGroup[]
}

/** Every shortcut, grouped. The rows come from the tables the keys are handled from. */
export function ShortcutsDialog({ open, onOpenChange, groups }: Props) {
    const container = useRoot()
    return (
        <Dialog.Root open={open} onOpenChange={onOpenChange}>
            <Dialog.Portal container={container}>
                <Dialog.Overlay className="saya-overlay" />
                <Dialog.Content className="saya-dialog" aria-describedby={undefined}>
                    <Dialog.Title className="saya-dialog-title">Keyboard shortcuts</Dialog.Title>
                    {groups.map(group => (
                        <section key={group.title} aria-label={group.title}>
                            <h3 className="saya-shortcuts-heading">{group.title}</h3>
                            <dl className="saya-approval-facts">
                                {group.rows.map(row => (
                                    <div key={row.keys} className="saya-shortcut-row">
                                        <dt>
                                            <kbd>{row.keys}</kbd>
                                        </dt>
                                        <dd>{row.label}</dd>
                                    </div>
                                ))}
                            </dl>
                        </section>
                    ))}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    )
}
