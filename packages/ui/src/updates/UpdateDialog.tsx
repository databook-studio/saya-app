import * as Dialog from '@radix-ui/react-dialog'
import { JOB_BLOCKER } from './blockers'
import type { UpdateOffer } from './types'

export type UpdatePhase =
    | { at: 'idle'; job?: boolean }
    | { at: 'downloading' }
    | { at: 'installing' }
    | { at: 'failed'; step: 'downloaded and verified' | 'installed' }

type Props = {
    offer: UpdateOffer
    phase: UpdatePhase
    /** What is at work now; a relaunch waits for all of it. */
    waiting: readonly string[]
    onRelaunch(): void
    onNotes(url: string): void
    onClose(): void
    container: HTMLElement | null
}

/** One newer version: what changed, what it waits for, and the one button that installs it. */
export function UpdateDialog({ offer, phase, waiting, ...on }: Props) {
    const working = phase.at === 'downloading' || phase.at === 'installing'
    const lines = phase.at === 'idle' && phase.job ? [...waiting, JOB_BLOCKER] : waiting
    const url = offer.notesUrl
    return (
        <Dialog.Root open onOpenChange={open => !open && on.onClose()}>
            <Dialog.Portal container={on.container}>
                <Dialog.Overlay className="saya-overlay" />
                <Dialog.Content className="saya-dialog" aria-describedby={undefined}>
                    <Dialog.Title className="saya-dialog-title">
                        {`SAYA ${offer.version} is available`}
                    </Dialog.Title>
                    <p className="saya-field-hint">
                        SAYA downloads it, checks its signature, closes and opens again. Your chats
                        and drafts are kept. Terminals are closed. If a terminal is running a
                        program, SAYA asks first.
                    </p>
                    <div role="status">
                        {phase.at === 'downloading' && <p>Downloading…</p>}
                        {phase.at === 'installing' && <p>Installing…</p>}
                        {!working && lines.map(line => <p key={line}>{line}</p>)}
                    </div>
                    {phase.at === 'failed' && (
                        <p className="saya-banner" role="alert" data-level="error">
                            {`The update could not be ${phase.step}. Nothing was changed.`}
                        </p>
                    )}
                    <div className="saya-approval-actions">
                        {url && (
                            <button
                                type="button"
                                className="saya-btn"
                                onClick={() => on.onNotes(url)}
                            >
                                What changed
                            </button>
                        )}
                        <Dialog.Close asChild>
                            <button type="button" className="saya-btn">
                                Later
                            </button>
                        </Dialog.Close>
                        <button
                            type="button"
                            className="saya-btn"
                            disabled={working || waiting.length > 0}
                            onClick={on.onRelaunch}
                        >
                            Relaunch to update
                        </button>
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    )
}
