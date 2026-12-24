import * as Dialog from '@radix-ui/react-dialog'
import { useState } from 'react'
import { useRoot } from '../primitives'

type Props = {
    /** The title to start from (the last commit's subject), once it is known. */
    suggested: string | undefined
    onCreate: (title: string, body: string) => void
    onCancel: () => void
}

/**
 * The pull request's title and description, editable. Creating it is still asked once more by
 * the host in a native dialog that names the remote and the branch.
 */
export function PrDialog({ suggested, onCreate, onCancel }: Props) {
    const container = useRoot()
    const [typed, setTyped] = useState<string>()
    const [body, setBody] = useState('')
    // The suggestion arrives after the dialog opens; it never overwrites what the user typed.
    const title = typed ?? suggested ?? ''
    return (
        <Dialog.Root open onOpenChange={open => !open && onCancel()}>
            <Dialog.Portal container={container}>
                <Dialog.Overlay className="saya-overlay" />
                <Dialog.Content className="saya-dialog" aria-describedby="saya-pr-note">
                    <Dialog.Title className="saya-dialog-title">Create a pull request</Dialog.Title>
                    <form
                        className="saya-git-form"
                        onSubmit={event => {
                            event.preventDefault()
                            onCreate(title, body)
                        }}
                    >
                        <label>
                            <span className="saya-field-label">Title</span>
                            <input
                                type="text"
                                aria-label="Title"
                                value={title}
                                maxLength={256}
                                onChange={event => setTyped(event.target.value)}
                            />
                        </label>
                        <label>
                            <span className="saya-field-label">Description</span>
                            <textarea
                                aria-label="Description"
                                rows={6}
                                value={body}
                                maxLength={60000}
                                onChange={event => setBody(event.target.value)}
                            />
                        </label>
                        <p id="saya-pr-note" className="saya-git-note">
                            If both are left blank, they are filled from your commits. You are asked
                            once more, naming the remote and the branch, before anything is created.
                        </p>
                        <div className="saya-approval-actions">
                            <button type="button" className="saya-btn" onClick={onCancel}>
                                Cancel
                            </button>
                            <button type="submit" className="saya-btn" data-variant="primary">
                                Create pull request
                            </button>
                        </div>
                    </form>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    )
}
