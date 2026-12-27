import { plainError } from '../state/plain-error'
import * as AlertDialog from '@radix-ui/react-alert-dialog'
import type { RewindResult, RewindScope } from '@saya/acp-client'
import { useEffect, useState } from 'react'
import { useRoot } from '../primitives'
import { RewindScopes } from './RewindScopes'

export type RewindDialogProps = {
    /** The scopes the engine advertised. */
    scopes: readonly RewindScope[]
    /** Files made after the message, relative to the chat's folder. */
    created?: ReadonlySet<string>
    /** Asks the engine: a dry run changes nothing. Rejects with the engine's words when refused. */
    onRewind: (scope: RewindScope, dryRun: boolean) => Promise<RewindResult>
    onDone: (scope: RewindScope, result: RewindResult) => void
    onClose: () => void
}

const NONE: ReadonlySet<string> = new Set()

const messageOf = (error: unknown) => plainError(error) ?? String(error)

/**
 * "Rewind to here": pick what goes back, see what would change, then confirm. The files list is
 * the engine's own dry run; a scope it refuses (an older run kept no checkpoint) stays off with
 * its reason.
 */
export function RewindDialog(props: RewindDialogProps) {
    const { scopes, created = NONE, onRewind, onDone, onClose } = props
    const withFiles = scopes.includes('both') || scopes.includes('files')
    const [scope, setScope] = useState<RewindScope>(scopes.includes('both') ? 'both' : scopes[0]!)
    const [preview, setPreview] = useState<RewindResult | undefined>()
    const [filesRefused, setFilesRefused] = useState<string | undefined>()
    const [busy, setBusy] = useState(false)
    const [failure, setFailure] = useState<string | undefined>()
    const root = useRoot()

    useEffect(() => {
        let live = true
        const first = scopes.includes('both') ? 'both' : 'files'
        const asking = withFiles ? onRewind(first, true) : onRewind(scopes[0]!, true)
        asking.then(
            result => live && setPreview(result),
            error => {
                if (!live) return
                // Without files the dialog is still useful: the conversation can go back.
                setFilesRefused(messageOf(error))
                if (!scopes.includes('conversation')) return setFailure(messageOf(error))
                setScope('conversation')
                onRewind('conversation', true).then(
                    result => live && setPreview(result),
                    next => live && setFailure(messageOf(next))
                )
            }
        )
        return () => {
            live = false
        }
        // The dry run is asked once, when the dialog opens.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const confirm = async () => {
        setBusy(true)
        setFailure(undefined)
        try {
            onDone(scope, await onRewind(scope, false))
        } catch (error) {
            setFailure(messageOf(error))
            setBusy(false)
        }
    }

    return (
        <AlertDialog.Root open onOpenChange={open => !open && !busy && onClose()}>
            <AlertDialog.Portal container={root}>
                <AlertDialog.Overlay className="saya-overlay" />
                <AlertDialog.Content className="saya-dialog">
                    <AlertDialog.Title className="saya-dialog-title">
                        Rewind to here
                    </AlertDialog.Title>
                    <AlertDialog.Description className="saya-dialog-desc">
                        Go back to before this message. Choose what goes back.
                    </AlertDialog.Description>
                    <RewindScopes
                        scopes={scopes}
                        scope={scope}
                        onScope={setScope}
                        preview={preview}
                        created={created}
                        filesRefused={filesRefused}
                    />
                    {failure && (
                        <p role="alert" className="saya-banner" data-level="error">
                            {failure}
                        </p>
                    )}
                    <div className="saya-approval-actions">
                        <AlertDialog.Cancel asChild>
                            <button type="button" className="saya-btn" disabled={busy}>
                                Cancel
                            </button>
                        </AlertDialog.Cancel>
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="primary"
                            disabled={busy || preview === undefined}
                            onClick={() => void confirm()}
                        >
                            Rewind
                        </button>
                    </div>
                </AlertDialog.Content>
            </AlertDialog.Portal>
        </AlertDialog.Root>
    )
}
