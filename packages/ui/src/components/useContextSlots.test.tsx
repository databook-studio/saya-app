import { render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptySession } from '../state/session-view'
import { setChatsRoot } from '../utils/format'
import type { ChatHost } from './types'
import { useContextSlots } from './useContextSlots'

afterEach(() => setChatsRoot(undefined))

describe('useContextSlots', () => {
    it('asks git about a folder chat, and never about one without a folder', async () => {
        setChatsRoot('/data/chats')
        const gitBranch = vi.fn(async () => 'main')
        const host: ChatHost = { openExternal: vi.fn(), gitBranch }
        const { result } = renderHook(() => useContextSlots(host, null, vi.fn()))
        const actions = { refreshDetails: vi.fn(async () => undefined) } as never
        for (const [folder, asked] of [
            ['/data/chats/2026-01-02-0a1b2c3d', 0],
            ['/w/site', 1],
        ] as const) {
            const slot = result.current.slot(emptySession('s', folder), actions, folder, false)
            const shown = render(<>{slot(<button type="button">Context</button>)}</>)
            await userEvent.click(screen.getByRole('button', { name: 'Context' }))
            await screen.findByRole('dialog')
            expect(gitBranch).toHaveBeenCalledTimes(asked)
            shown.unmount()
        }
    })
})
