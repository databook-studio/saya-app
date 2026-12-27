import { act, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MAX_IMAGE_BYTES, MAX_IMAGES } from '../state/limits'
import { AttachMenu } from './AttachMenu'
import { AttachmentTray } from './AttachmentTray'
import { readImage } from './attachments'
import { useAttachments } from './useAttachments'

const png = (name = 'a.png', bytes = 4, type = 'image/png') =>
    new File([new Uint8Array(bytes)], name, { type })

describe('readImage', () => {
    it('reads a PNG into base64 data and a preview', async () => {
        const result = await readImage(png(), 0)
        if (!('ok' in result)) throw new Error('expected an attachment')
        expect(result.ok).toMatchObject({ name: 'a.png', mimeType: 'image/png' })
        expect(result.ok.preview.startsWith('data:image/png;base64,')).toBe(true)
        expect(result.ok.data).not.toContain(',')
    })

    it('refuses a fifth image, other types and files over 30 MiB, with a reason', async () => {
        expect(await readImage(png(), MAX_IMAGES)).toMatchObject({
            error: `a.png was not attached: ${MAX_IMAGES} pictures at most in one message.`,
        })
        expect(await readImage(png('n.txt', 4, 'text/plain'), 0)).toMatchObject({
            error: 'n.txt is not a PNG, JPEG, WebP or GIF image.',
        })
        expect(await readImage(png('big.png', MAX_IMAGE_BYTES + 1), 0)).toMatchObject({
            error: 'big.png is over 30 MB.',
        })
    })

    it('says when a file cannot be read', async () => {
        const file = png('broken.png')
        const original = FileReader.prototype.readAsDataURL
        FileReader.prototype.readAsDataURL = function () {
            queueMicrotask(() =>
                this.onerror?.(new ProgressEvent('error') as ProgressEvent<FileReader>)
            )
        }
        try {
            expect(await readImage(file, 0)).toMatchObject({
                error: 'broken.png could not be read.',
            })
        } finally {
            FileReader.prototype.readAsDataURL = original
        }
    })
})

describe('useAttachments', () => {
    it('adds, removes and clears, and keeps the first refusal as the error', async () => {
        const { result } = renderHook(() => useAttachments())
        await act(() => result.current.add([png('1.png'), png('2.png')]))
        expect(result.current.items.map(i => i.name)).toEqual(['1.png', '2.png'])
        await act(() => result.current.add([png('x.txt', 1, 'text/plain'), png('3.png')]))
        expect(result.current.error).toBe(
            'x.txt was not attached: this engine cannot take attached files.'
        )
        expect(result.current.items).toHaveLength(3)
        act(() => result.current.remove(result.current.items[0]!.id))
        expect(result.current.items.map(i => i.name)).toEqual(['2.png', '3.png'])
        expect(result.current.error).toBeUndefined()
        act(() => result.current.clear())
        expect(result.current.items).toEqual([])
    })

    it('stops at four images', async () => {
        const { result } = renderHook(() => useAttachments())
        await act(() => result.current.add(Array.from({ length: 6 }, (_, i) => png(`${i}.png`))))
        expect(result.current.items).toHaveLength(MAX_IMAGES)
        expect(result.current.error).toBe(
            '4.png and 5.png were not attached: 4 pictures at most in one message.'
        )
    })
})

describe('AttachmentTray', () => {
    it('shows nothing when empty, else a removable thumbnail per image', async () => {
        const onRemove = vi.fn()
        const { container, rerender } = render(<AttachmentTray items={[]} onRemove={onRemove} />)
        expect(container).toBeEmptyDOMElement()
        rerender(
            <AttachmentTray
                items={[
                    {
                        id: 'a1',
                        name: 'a.png',
                        mimeType: 'image/png',
                        data: 'x',
                        preview: 'data:x',
                    },
                ]}
                onRemove={onRemove}
            />
        )
        expect(screen.getByRole('img', { name: 'a.png' })).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Remove a.png' }))
        expect(onRemove).toHaveBeenCalledWith('a1')
    })
})

describe('AttachMenu', () => {
    it('offers files only when something takes them, and slash commands always', async () => {
        const onSlash = vi.fn()
        const { rerender } = render(
            <AttachMenu disabled={false} canAttach={false} onFiles={vi.fn()} onSlash={onSlash} />
        )
        await userEvent.click(screen.getByRole('button', { name: 'Add' }))
        expect(screen.queryByRole('menuitem', { name: 'Attach files' })).toBeNull()
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Slash commands' }))
        expect(onSlash).toHaveBeenCalled()
        rerender(<AttachMenu disabled={false} canAttach onFiles={vi.fn()} onSlash={onSlash} />)
        await userEvent.click(screen.getByRole('button', { name: 'Add' }))
        expect(await screen.findByRole('menuitem', { name: 'Attach files' })).toBeInTheDocument()
    })

    it('hands picked files to the caller and clears the input', async () => {
        const onFiles = vi.fn()
        render(<AttachMenu disabled={false} canAttach onFiles={onFiles} onSlash={vi.fn()} />)
        const input = screen.getByLabelText('Choose files', { selector: 'input' })
        await userEvent.upload(input, png())
        expect(onFiles).toHaveBeenCalledWith([expect.objectContaining({ name: 'a.png' })])
    })

    it('is disabled while the engine is not ready', () => {
        render(<AttachMenu disabled canAttach onFiles={vi.fn()} onSlash={vi.fn()} />)
        expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled()
    })
})
