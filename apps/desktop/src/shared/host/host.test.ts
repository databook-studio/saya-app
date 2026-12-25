import { beforeEach, describe, expect, it, vi } from 'vitest'

const openUrl = vi.fn()
const invoke = vi.fn()
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...a: unknown[]) => invoke(...a) }))
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }))
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: (...a: unknown[]) => openUrl(...a) }))

const { createHost, isOpenableUrl, pickFolder } = await import('./host')

beforeEach(() => {
    openUrl.mockReset().mockResolvedValue(undefined)
    invoke.mockReset().mockResolvedValue(undefined)
})

describe('host', () => {
    it('picks a folder through the shell command, never a webview dialog', async () => {
        invoke.mockResolvedValueOnce('/work/notes')
        await expect(pickFolder()).resolves.toBe('/work/notes')
        expect(invoke).toHaveBeenCalledWith('pick_workspace')
        invoke.mockResolvedValueOnce(null)
        await expect(pickFolder()).resolves.toBeNull()
    })

    it('exports text through the shell save dialog, sending a name and the text but no path', async () => {
        invoke.mockResolvedValueOnce(true)
        await expect(createHost().exportText?.('Plan.md', '# Plan')).resolves.toBe(true)
        expect(invoke).toHaveBeenCalledWith('export_markdown', { name: 'Plan.md', text: '# Plan' })
    })

    it('saves a diagram as bytes through its own command, with no path', async () => {
        await createHost().exportPicture?.('Diagram.png', new Uint8Array([137, 80]))
        expect(invoke).toHaveBeenCalledWith('export_picture', {
            name: 'Diagram.png',
            data: [137, 80],
        })
    })

    it('saves a table through its own command, so the dialog asks for a .csv file', async () => {
        invoke.mockResolvedValueOnce(false)
        await expect(createHost().exportCsv?.('Table.csv', 'a\r\n')).resolves.toBe(false)
        expect(invoke).toHaveBeenCalledWith('export_csv', { name: 'Table.csv', text: 'a\r\n' })
    })

    it('asks the shell to open the print panel, sending nothing', async () => {
        invoke.mockResolvedValueOnce(undefined)
        await createHost().printPage?.()
        expect(invoke).toHaveBeenCalledWith('print_window')
    })

    it('offers no keep-awake switch where the shell cannot hold one', () => {
        const agent = vi.spyOn(navigator, 'userAgent', 'get')
        agent.mockReturnValue('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/130')
        expect(createHost().keepAwake).toBeUndefined()
        agent.mockRestore()
        expect(createHost().keepAwake).toBeDefined()
    })

    it('holds and releases the keep-awake assertion through the shell command, ignoring a refusal', () => {
        const host = createHost()
        host.keepAwake?.(true)
        host.keepAwake?.(false)
        expect(invoke).toHaveBeenNthCalledWith(1, 'keep_awake', { active: true })
        expect(invoke).toHaveBeenNthCalledWith(2, 'keep_awake', { active: false })
        invoke.mockRejectedValue(new Error('no'))
        expect(() => host.keepAwake?.(true)).not.toThrow()
    })

    it('opens https links only', () => {
        const host = createHost()
        host.openExternal('https://example.com/a')
        host.openExternal('http://example.com')
        host.openExternal('file:///etc/passwd')
        host.openExternal('javascript:alert(1)')
        host.openExternal('not a url')
        expect(openUrl).toHaveBeenCalledTimes(1)
        expect(openUrl).toHaveBeenCalledWith('https://example.com/a')
        expect(isOpenableUrl('https://x')).toBe(true)
    })

    it('offers no command that lets the page add a workspace root without the shell asking', () => {
        const host = createHost() as unknown as Record<string, unknown>
        expect(host.allowWorkspace).toBeUndefined()
        expect(host.pickWorkspace).toBe(pickFolder)
    })

    it('provides the workspace members the side panes use, with stable identities', () => {
        const a = createHost()
        const b = createHost()
        for (const key of [
            'files',
            'git',
            'worktrees',
            'ship',
            'terminal',
            'revealPath',
            'openEngineFile',
            'openInEditor',
            'searchFiles',
            'gitBranch',
            'instructionFiles',
        ] as const) {
            expect(a[key]).toBeDefined()
            expect(a[key]).toBe(b[key])
        }
    })
})
