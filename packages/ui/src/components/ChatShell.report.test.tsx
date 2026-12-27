import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SILENT } from '../../test/fake-engine'
import { box, engine, mount } from '../../test/no-folder-shell'

const ISSUE = 'https://github.com/databook-studio/saya-app/issues/new?template=bug_report.yml'
const PRIVATE = 'https://github.com/databook-studio/saya-app/security/advisories/new'
const about = {
    info: async () => ({
        appVersion: '0.1.1',
        build: 'release' as const,
        system: 'macOS 15.2 (aarch64)',
    }),
}

async function failedChat() {
    const setup = engine()
    setup.engine.on('session/prompt', () => SILENT)
    const mounted = await mount(setup, { about })
    await userEvent.type(await box(), 'my private question{Enter}')
    await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
    await act(async () => {
        const frame = setup.engine.received.find(f => f.method === 'session/prompt')!
        setup.engine.send({
            id: frame.id,
            error: {
                code: -32603,
                message: 'refused /home/me/notes.txt for MY_API_KEY',
                data: { reason: 'key_rejected' },
            },
        })
    })
    return mounted
}

const report = async () => {
    const dialog = within(await screen.findByRole('dialog', { name: 'Report a problem' }))
    return { dialog, text: dialog.getByRole('textbox', { name: 'Report' }) as HTMLTextAreaElement }
}

describe('report a problem', () => {
    it('is beside a failed reply, holding nothing private', async () => {
        await failedChat()
        await userEvent.click(await screen.findByRole('button', { name: 'Report a problem' }))
        const { text } = await report()
        await waitFor(() => expect(text.value).toContain('SAYA 0.1.1'))
        expect(text.value).toContain('Last error: The provider refused the key')
        for (const secret of ['private question', 'notes.txt', 'MY_API_KEY', '/home/me'])
            expect(text.value).not.toContain(secret)
    })

    it('copies the text as edited, and opens GitHub without it in the address', async () => {
        const user = userEvent.setup()
        const { host } = await failedChat()
        await user.click(await screen.findByRole('button', { name: 'Report a problem' }))
        const { dialog, text } = await report()
        await waitFor(() => expect(text.value).toContain('SAYA 0.1.1'))
        await user.type(text, 'It failed twice.')
        const copy = vi.spyOn(navigator.clipboard, 'writeText')
        await user.click(dialog.getByRole('button', { name: 'Copy' }))
        await waitFor(() => expect(copy).toHaveBeenLastCalledWith(text.value))
        expect(host.openExternal).not.toHaveBeenCalled()
        await user.click(dialog.getByRole('button', { name: 'Open GitHub' }))
        await waitFor(() => expect(host.openExternal).toHaveBeenLastCalledWith(ISSUE))
        await user.click(dialog.getByRole('button', { name: 'Report privately' }))
        expect(host.openExternal).toHaveBeenLastCalledWith(PRIVATE)
    })

    it('is on Settings, About', async () => {
        await mount(engine(), { about })
        await box()
        await userEvent.keyboard('{Control>},{/Control}')
        await userEvent.click(await screen.findByRole('tab', { name: 'About' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Report a problem' }))
        const { text } = await report()
        await waitFor(() => expect(text.value).toContain('Last error: none seen'))
    })
})
