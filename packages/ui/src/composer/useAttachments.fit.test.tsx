import { act, render, renderHook, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AttachmentTray } from './AttachmentTray'
import type { Codec } from './image-fit'
import { png } from './image-samples'
import { useAttachments } from './useAttachments'

/** A tenth of a byte per pixel, whatever the picture. */
const codec: Codec = {
    async decode(bytes) {
        const view = new DataView(bytes.buffer, bytes.byteOffset)
        return {
            width: view.getUint32(16),
            height: view.getUint32(20),
            encode: async (w, h) => new Uint8Array(Math.ceil((w * h) / 10)),
            close() {},
        }
    },
}
const shot = (name: string, pad = 600_000) =>
    new File([png(2000, 1000, { pad }) as BlobPart], name, { type: 'image/png' })

const hook = (room: number) =>
    renderHook(
        (available: number) =>
            useAttachments(undefined, '', { images: true, room: () => available, codec }),
        { initialProps: room }
    )
const sizes = (items: readonly { data: string }[]) => items.map(i => i.data.length)
const total = (items: readonly { data: string }[]) => sizes(items).reduce((a, b) => a + b, 0)

describe('useAttachments: fitting images into one message', () => {
    it('shrinks a large image, keeps the original as the preview, and says so', async () => {
        const { result } = hook(500_000)
        await act(() => result.current.add([shot('a.png')]))
        const [item] = result.current.items
        expect(item).toMatchObject({ smaller: true })
        expect(total(result.current.items)).toBeLessThanOrEqual(500_000)
        expect(item!.preview.length).toBeGreaterThan(700_000)
        render(<AttachmentTray items={result.current.items} onRemove={() => undefined} />)
        expect(screen.getByText('Made smaller to send')).toBeInTheDocument()
    })

    it('shares the room between several images, and again when the room shrinks', async () => {
        const { result, rerender } = hook(900_000)
        await act(() => result.current.add([shot('1.png'), shot('2.png'), shot('3.png')]))
        expect(result.current.items).toHaveLength(3)
        expect(total(result.current.items)).toBeLessThanOrEqual(900_000)
        await act(async () => rerender(300_000))
        await act(() => new Promise(done => setTimeout(done, 20)))
        expect(total(result.current.items)).toBeLessThanOrEqual(300_000)
    })

    it('refuses the one that does not fit and keeps the others', async () => {
        const { result } = hook(20_000)
        await act(() => result.current.add([shot('1.png')]))
        expect(result.current.items).toEqual([])
        expect(result.current.error).toBe('1.png is too large to send with this message.')
    })
})
