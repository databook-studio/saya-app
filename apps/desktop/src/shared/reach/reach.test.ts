import { invoke } from '@tauri-apps/api/core'
import { describe, expect, it, vi } from 'vitest'
import { reachHost } from './reach'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => undefined) }))

describe('the reach host', () => {
    it('calls the four commands of the shell and no plugin', async () => {
        await reachHost.status()
        await reachHost.setShortcut(null)
        await reachHost.setOpenAtLogin(true)
        await reachHost.setKeepRunning!(true)
        expect(vi.mocked(invoke).mock.calls).toEqual([
            ['reach_status'],
            ['reach_set_shortcut', { shortcut: null }],
            ['reach_set_login', { enabled: true }],
            ['reach_set_keep_running', { enabled: true }],
        ])
    })
})
