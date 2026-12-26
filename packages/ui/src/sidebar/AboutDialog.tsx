import * as Dialog from '@radix-ui/react-dialog'
import { useRoot } from '../primitives'
import type { EngineState } from '../state/types'

export type AboutMode = 'about' | 'diagnostics'

type Props = {
    mode: AboutMode
    engine: EngineState
    folder: string
    onClose: () => void
}

const STATE_TEXT: Record<EngineState['state'], string> = {
    starting: 'Starting',
    ready: 'Running',
    crashed: 'Stopped',
    incompatible: 'Not compatible with this app',
    missing_key: 'Needs a provider key',
    error: 'Reported a problem',
}

/** What the engine reported about itself. Nothing here is made up: absent values are not shown. */
export function AboutDialog({ mode, engine, folder, onClose }: Props) {
    const container = useRoot()
    const name = engine.state === 'ready' ? engine.name : 'SAYA'
    const version = engine.state === 'ready' ? engine.version : undefined
    const message = 'message' in engine ? engine.message : undefined
    return (
        <Dialog.Root open onOpenChange={open => !open && onClose()}>
            <Dialog.Portal container={container}>
                <Dialog.Overlay className="saya-overlay" />
                <Dialog.Content className="saya-dialog" aria-describedby={undefined}>
                    <Dialog.Title className="saya-dialog-title">
                        {mode === 'about' ? `About ${name}` : 'Engine diagnostics'}
                    </Dialog.Title>
                    <dl className="saya-approval-facts">
                        <dt>Engine</dt>
                        <dd>{name}</dd>
                        {version && (
                            <>
                                <dt>Version</dt>
                                <dd>{version}</dd>
                            </>
                        )}
                        <dt>State</dt>
                        <dd>{STATE_TEXT[engine.state]}</dd>
                        {mode === 'diagnostics' && (
                            <>
                                <dt>Working folder</dt>
                                <dd className="saya-mono">{folder}</dd>
                            </>
                        )}
                        {message && (
                            <>
                                <dt>Message</dt>
                                <dd className="saya-mono">{message}</dd>
                            </>
                        )}
                    </dl>
                    <div className="saya-approval-actions">
                        <Dialog.Close asChild>
                            <button type="button" className="saya-btn">
                                Close
                            </button>
                        </Dialog.Close>
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    )
}
