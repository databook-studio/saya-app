import { renderHook, act } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useSessionHistory } from './useSessionHistory'

const setup = (exists: (id: string) => boolean = () => true) => {
    const open = vi.fn()
    const view = renderHook(({ id }) => useSessionHistory(id, open, exists, id => `Chat ${id}`), {
        initialProps: { id: undefined as string | undefined },
    })
    const visit = (id: string) => view.rerender({ id })
    return { ...view, open, visit }
}

describe('useSessionHistory', () => {
    it('has nothing to go back to before two chats were visited', () => {
        const { result, visit } = setup()
        expect(result.current).toMatchObject({ canBack: false, canForward: false })
        visit('a')
        expect(result.current.canBack).toBe(false)
    })

    it('goes back and forward through the chats visited, without recording the moves', () => {
        const { result, visit, open } = setup()
        visit('a')
        visit('b')
        visit('c')
        expect(result.current).toMatchObject({ canBack: true, canForward: false })
        act(() => result.current.back())
        expect(open).toHaveBeenLastCalledWith('b')
        visit('b')
        expect(result.current).toMatchObject({ canBack: true, canForward: true })
        act(() => result.current.forward())
        expect(open).toHaveBeenLastCalledWith('c')
        visit('c')
        expect(result.current.canForward).toBe(false)
    })

    it('drops the forward trail when the user opens a new chat from the middle', () => {
        const { result, visit } = setup()
        visit('a')
        visit('b')
        act(() => result.current.back())
        visit('a')
        visit('z')
        expect(result.current.canForward).toBe(false)
        act(() => result.current.back())
        expect(result.current.canBack).toBe(false)
    })

    it('skips chats that no longer exist and does nothing at the ends', () => {
        const gone = new Set<string>()
        const { result, visit, open } = setup(id => !gone.has(id))
        visit('a')
        visit('b')
        visit('c')
        gone.add('b')
        act(() => result.current.back())
        expect(open).toHaveBeenLastCalledWith('a')
        open.mockClear()
        visit('a')
        act(() => result.current.back())
        expect(open).not.toHaveBeenCalled()
    })

    it('says which chat each arrow goes to, passing over ones that are gone', () => {
        const gone = new Set<string>()
        const { result, visit, rerender } = setup(id => !gone.has(id))
        visit('a')
        visit('b')
        visit('c')
        expect(result.current).toMatchObject({ backTitle: 'Chat b', forwardTitle: undefined })
        gone.add('b')
        rerender({ id: 'c' })
        expect(result.current.backTitle).toBe('Chat a')
        gone.add('a')
        rerender({ id: 'c' })
        expect(result.current).toMatchObject({ backTitle: undefined, canBack: false })
    })
})
