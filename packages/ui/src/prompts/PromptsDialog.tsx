import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useRef, useState } from 'react'
import { ConfirmDialog, useRoot } from '../primitives'
import { EmptyState, Group, Row, SettingsPage } from '../settings/kit'
import type { SavedPrompt } from './model'
import type { PromptsState } from './store'

type Props = {
    state: PromptsState
    onNew: () => void
    onEdit: (prompt: SavedPrompt) => void
    onDelete: (id: string) => void
    /** Puts the text in the message box. Nothing is sent. */
    onInsert: (text: string) => void
    onClose: () => void
    /** Where the focus goes after an insert: the message box. */
    messageBox: () => HTMLElement | null | undefined
}

/** The Saved prompts page. */
export function PromptsDialog(props: Props) {
    const { state, onNew, onEdit, onDelete, onInsert, onClose, messageBox } = props
    const container = useRoot()
    const [deleting, setDeleting] = useState<SavedPrompt>()
    const [opener] = useState(() => document.activeElement)
    const inserted = useRef(false)
    return (
        <Dialog.Root open onOpenChange={open => !open && onClose()}>
            <Dialog.Portal container={container}>
                <Dialog.Overlay className="saya-overlay" />
                <Dialog.Content
                    className="saya-dialog saya-prompts-dialog"
                    aria-describedby={undefined}
                    onCloseAutoFocus={event => {
                        event.preventDefault()
                        const back = inserted.current ? messageBox() : (opener as HTMLElement)
                        back?.focus()
                    }}
                >
                    <Dialog.Title className="saya-sr-only">Saved prompts</Dialog.Title>
                    <SettingsPage
                        title="Saved prompts"
                        description="Text you type often, kept on this computer. For instructions SAYA should follow by itself, use skills."
                    >
                        {state.broken && (
                            <p className="saya-banner saya-problem" role="status">
                                Your saved prompts could not be read. The file was left as it is.
                            </p>
                        )}
                        <Group card={false}>
                            {state.prompts.length === 0 ? (
                                <EmptyState title="No saved prompts yet." />
                            ) : (
                                <ul className="saya-settings-rows" aria-label="Saved prompts">
                                    {state.prompts.map(prompt => (
                                        <li key={prompt.id}>
                                            <Row
                                                label={prompt.name}
                                                help={
                                                    <span className="saya-prompt-preview">
                                                        {prompt.text}
                                                    </span>
                                                }
                                            >
                                                <button
                                                    type="button"
                                                    className="saya-btn"
                                                    aria-label={`Insert ${prompt.name}`}
                                                    onClick={() => {
                                                        inserted.current = true
                                                        onInsert(prompt.text)
                                                    }}
                                                >
                                                    Insert
                                                </button>
                                                <button
                                                    type="button"
                                                    className="saya-btn"
                                                    data-variant="ghost"
                                                    aria-label={`Edit ${prompt.name}`}
                                                    onClick={() => onEdit(prompt)}
                                                >
                                                    Edit
                                                </button>
                                                <button
                                                    type="button"
                                                    className="saya-btn"
                                                    data-variant="ghost"
                                                    aria-label={`Delete ${prompt.name}`}
                                                    onClick={() => setDeleting(prompt)}
                                                >
                                                    Delete
                                                </button>
                                            </Row>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Group>
                        {!state.broken && (
                            <p>
                                <button type="button" className="saya-btn" onClick={onNew}>
                                    New prompt
                                </button>
                            </p>
                        )}
                    </SettingsPage>
                    <Dialog.Close className="saya-icon-btn saya-prompts-close" aria-label="Close">
                        <X size={16} aria-hidden="true" />
                    </Dialog.Close>
                    {deleting && (
                        <ConfirmDialog
                            title="Delete this prompt?"
                            description={`"${deleting.name}" is removed from this computer.`}
                            confirmLabel="Delete"
                            danger
                            onConfirm={() => {
                                onDelete(deleting.id)
                                setDeleting(undefined)
                            }}
                            onCancel={() => setDeleting(undefined)}
                        />
                    )}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    )
}
