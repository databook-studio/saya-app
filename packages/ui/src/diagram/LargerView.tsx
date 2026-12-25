import * as Dialog from '@radix-ui/react-dialog'
import { useState } from 'react'
import { useRoot } from '../primitives'
import type { Drawing } from './engine/svg'
import { addressOf } from './files'

/** The picture at its own size, or larger, in a box that scrolls. */
export function LargerView({ drawing, name }: { drawing: Drawing; name: string }) {
    const [zoom, setZoom] = useState(1)
    const root = useRoot()
    return (
        <Dialog.Root onOpenChange={() => setZoom(1)}>
            <Dialog.Trigger className="saya-btn saya-copy">Larger</Dialog.Trigger>
            <Dialog.Portal container={root}>
                <Dialog.Overlay className="saya-diagram-shade" />
                <Dialog.Content className="saya-diagram-large" aria-describedby={undefined}>
                    <div className="saya-diagram-large-head">
                        <Dialog.Title>{name}</Dialog.Title>
                        <button
                            type="button"
                            className="saya-btn saya-copy"
                            disabled={zoom <= 0.5}
                            onClick={() => setZoom(z => z - 0.25)}
                        >
                            Zoom out
                        </button>
                        <button
                            type="button"
                            className="saya-btn saya-copy"
                            disabled={zoom >= 3}
                            onClick={() => setZoom(z => z + 0.25)}
                        >
                            Zoom in
                        </button>
                        <Dialog.Close className="saya-btn saya-copy">Close</Dialog.Close>
                    </div>
                    {/* A scrollable box must be reachable by keyboard, so it takes focus. */}
                    {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
                    <div className="saya-diagram-scroll" tabIndex={0}>
                        <img src={addressOf(drawing)} width={drawing.width * zoom} alt={name} />
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    )
}
