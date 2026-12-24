import * as AlertDialog from '@radix-ui/react-alert-dialog'
import { useState } from 'react'
import { useRoot } from '../primitives'

type Props = {
    onCreate: (name: string) => void
    onCancel: () => void
}

/** Asks for the name of a new branch; git validates it in the host, not here. */
export function NameBranchDialog({ onCreate, onCancel }: Props) {
    const container = useRoot()
    const [name, setName] = useState('')
    return (
        <AlertDialog.Root open onOpenChange={open => !open && onCancel()}>
            <AlertDialog.Portal container={container}>
                <AlertDialog.Overlay className="saya-overlay" />
                <AlertDialog.Content className="saya-dialog">
                    <AlertDialog.Title className="saya-dialog-title">New branch</AlertDialog.Title>
                    <AlertDialog.Description className="saya-dialog-desc">
                        Creates the branch from the current commit and switches to it.
                    </AlertDialog.Description>
                    <form
                        onSubmit={event => {
                            event.preventDefault()
                            if (name.trim()) onCreate(name.trim())
                        }}
                    >
                        <input
                            type="text"
                            className="saya-input"
                            aria-label="Branch name"
                            placeholder="feature/name"
                            value={name}
                            maxLength={200}
                            spellCheck={false}
                            onChange={event => setName(event.target.value)}
                        />
                        <div className="saya-approval-actions">
                            <AlertDialog.Cancel asChild>
                                <button type="button" className="saya-btn">
                                    Cancel
                                </button>
                            </AlertDialog.Cancel>
                            <button
                                type="submit"
                                className="saya-btn"
                                data-variant="primary"
                                disabled={!name.trim()}
                            >
                                Create branch
                            </button>
                        </div>
                    </form>
                </AlertDialog.Content>
            </AlertDialog.Portal>
        </AlertDialog.Root>
    )
}
