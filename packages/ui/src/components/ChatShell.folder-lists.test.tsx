import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { messageBox, openShell } from '../../test/pages-engine'

const byFolder = { skills: { maxSkills: 50, byFolder: true }, commands: { byFolder: true } }

const shell = (saya: Record<string, unknown>) =>
    openShell(
        saya,
        engine => {
            engine.on('_saya/commands/list', () => ({
                availableCommands: [
                    { name: 'compact', description: 'Shorten' },
                    { name: 'tidy', description: 'Tidies', _meta: { saya: { kind: 'skill' } } },
                ],
            }))
            engine.on('_saya/skills/list', () => ({
                skills: [{ name: 'tidy', description: 'Tidies a draft', scope: 'user' }],
                skipped: [],
            }))
        },
        {},
        { chat: false }
    )

describe('a new chat before its first message', () => {
    it('suggests the folder’s commands and skills without opening a session', async () => {
        const { engine } = await shell(byFolder)
        await userEvent.type(messageBox(), '/')
        expect(await screen.findByRole('option', { name: /\/compact/ })).toBeInTheDocument()
        expect(screen.getByRole('option', { name: /\/tidy/ })).toBeInTheDocument()
        expect(engine.count('session/new')).toBe(0)
        const asked = engine.received.find(f => f.method === '_saya/commands/list')
        expect(asked?.params).toEqual({ cwd: '/w' })
    })

    it('fills the Skills page and starts one in the draft', async () => {
        await shell(byFolder)
        await userEvent.click(screen.getByRole('button', { name: 'Skills' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Use tidy' }))
        await waitFor(() => expect(messageBox()).toHaveValue('/tidy '))
    })

    it('asks nothing of an engine without it', async () => {
        const { engine } = await shell({ skills: { maxSkills: 50 } })
        await userEvent.type(messageBox(), '/')
        expect(screen.queryByRole('listbox')).toBeNull()
        expect(engine.count('_saya/commands/list')).toBe(0)
        await userEvent.click(screen.getByRole('button', { name: 'Skills' }))
        expect(await screen.findByText(/Send a first message/)).toBeInTheDocument()
    })
})
