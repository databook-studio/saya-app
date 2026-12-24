import * as AlertDialog from '@radix-ui/react-alert-dialog'

type Props = {
    url: string
    container?: HTMLElement | null
    onOpen: (url: string) => void
    onCancel: () => void
}

/** Links in model text open only after the user has seen the full address and agreed. */
export function LinkConfirm({ url, container, onOpen, onCancel }: Props) {
    return (
        <AlertDialog.Root open onOpenChange={open => !open && onCancel()}>
            <AlertDialog.Portal container={container}>
                <AlertDialog.Overlay className="saya-overlay" />
                <AlertDialog.Content className="saya-dialog">
                    <AlertDialog.Title className="saya-dialog-title">
                        Open this link?
                    </AlertDialog.Title>
                    <AlertDialog.Description className="saya-dialog-desc">
                        It opens in your browser. Check the address first.
                    </AlertDialog.Description>
                    <p className="saya-mono saya-approval-command">{url}</p>
                    <div className="saya-approval-actions">
                        <AlertDialog.Cancel asChild>
                            <button type="button" className="saya-btn">
                                Cancel
                            </button>
                        </AlertDialog.Cancel>
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="primary"
                            onClick={() => onOpen(url)}
                        >
                            Open link
                        </button>
                    </div>
                </AlertDialog.Content>
            </AlertDialog.Portal>
        </AlertDialog.Root>
    )
}
