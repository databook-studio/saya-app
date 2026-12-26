import type { ReactNode } from 'react'
import * as AlertDialog from '@radix-ui/react-alert-dialog'
import { useRoot } from './root-context'

type Props = {
    title: string
    description: string
    /** The thing being changed, shown in monospace so the user sees exactly what it is. */
    detail?: string
    confirmLabel: string
    cancelLabel?: string
    /** The change is risky: the confirm button is drawn as a warning. */
    danger?: boolean
    /** Where focus goes afterwards, for a question opened from a menu that has closed. */
    returnTo?: HTMLElement | null
    onConfirm: () => void
    onCancel: () => void
    /** A further choice, shown above the buttons. */
    children?: ReactNode
}

/** A question in the app itself before something is removed. Nothing happens until it is answered. */
export function ConfirmDialog({
    title,
    description,
    detail,
    confirmLabel,
    cancelLabel = 'Cancel',
    danger = false,
    returnTo,
    onConfirm,
    onCancel,
    children,
}: Props) {
    const container = useRoot()
    return (
        <AlertDialog.Root open onOpenChange={open => !open && onCancel()}>
            <AlertDialog.Portal container={container}>
                <AlertDialog.Overlay className="saya-overlay" />
                <AlertDialog.Content
                    className="saya-dialog"
                    onCloseAutoFocus={event => {
                        if (!returnTo?.isConnected) return
                        event.preventDefault()
                        returnTo.focus()
                    }}
                >
                    <AlertDialog.Title className="saya-dialog-title">{title}</AlertDialog.Title>
                    <AlertDialog.Description className="saya-dialog-desc">
                        {description}
                    </AlertDialog.Description>
                    {detail && <p className="saya-mono saya-approval-command">{detail}</p>}
                    {children}
                    <div className="saya-approval-actions">
                        <AlertDialog.Cancel asChild>
                            <button type="button" className="saya-btn">
                                {cancelLabel}
                            </button>
                        </AlertDialog.Cancel>
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant={danger ? 'danger' : 'primary'}
                            onClick={onConfirm}
                        >
                            {confirmLabel}
                        </button>
                    </div>
                </AlertDialog.Content>
            </AlertDialog.Portal>
        </AlertDialog.Root>
    )
}
