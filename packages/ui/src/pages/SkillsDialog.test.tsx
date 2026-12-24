import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { messageBox, openShell } from '../../test/pages-engine'

const LIST = {
    skills: [
        {
            name: 'tidy',
            description: 'Tidies a parser',
            scope: 'project',
            path: '/w/.saya/skills/tidy/SKILL.md',
        },
        {
            name: 'recap',
            description: 'Writes a recap',
            scope: 'user',
            path: '/cfg/recap/SKILL.md',
        },
    ],
    skipped: [{ path: '/w/.saya/skills/old/SKILL.md', reason: 'the name does not match' }],
}

const skills = { skills: { maxSkills: 50 } }
const button = () => screen.getByRole('button', { name: 'Skills' })

async function opened(list: unknown = LIST, host = {}) {
    const ctx = await openShell(skills, e => e.on('_saya/skills/list', () => list), host)
    await userEvent.click(button())
    return { ...ctx, dialog: await screen.findByRole('dialog', { name: 'Skills' }) }
}

describe('the Skills page', () => {
    it('is off when the engine does not list skills', async () => {
        await openShell({})
        expect(button()).toBeDisabled()
    })

    it('lists each skill with its scope, and what was skipped with the reason', async () => {
        const { dialog } = await opened()
        const tidy = await within(dialog).findByRole('listitem', { name: 'tidy' })
        expect(tidy).toHaveTextContent('Tidies a parser')
        expect(tidy).toHaveTextContent('This project')
        expect(within(dialog).getByRole('listitem', { name: 'recap' })).toHaveTextContent('Yours')
        expect(dialog).toHaveTextContent('the name does not match')
        expect(dialog).toHaveTextContent('/w/.saya/skills/old/SKILL.md')
    })

    it('puts /name before what is typed, closes and focuses the message box', async () => {
        const ctx = await openShell(skills, e => e.on('_saya/skills/list', () => LIST))
        await userEvent.type(messageBox(), 'the parser')
        await userEvent.click(button())
        await userEvent.click(await screen.findByRole('button', { name: 'Use tidy' }))
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(messageBox()).toHaveValue('/tidy the parser')
        await waitFor(() => expect(messageBox()).toHaveFocus())
        expect(ctx.engine.count('session/prompt')).toBe(1)
    })

    it('shows a file of this folder, and offers the path of one outside it', async () => {
        const openInEditor = vi.fn()
        const { dialog } = await opened(LIST, { openInEditor })
        await userEvent.click(await within(dialog).findByRole('button', { name: 'Show file tidy' }))
        expect(openInEditor).toHaveBeenCalledWith('/w/.saya/skills/tidy/SKILL.md')
        expect(within(dialog).queryByRole('button', { name: 'Show file recap' })).toBeNull()
        expect(
            within(dialog).getByRole('button', { name: 'Copy path of recap' })
        ).toBeInTheDocument()
    })

    it('says what a skill is and where to put one when there are none', async () => {
        const { dialog } = await opened({ skills: [], skipped: [] })
        await waitFor(() => expect(dialog).toHaveTextContent('No skills yet'))
        expect(dialog).toHaveTextContent('.saya/skills/<name>/SKILL.md')
    })

    it('says to open a chat first when there is none', async () => {
        await openShell(skills, undefined, {}, { chat: false })
        await userEvent.click(button())
        expect(await screen.findByRole('dialog')).toHaveTextContent('Send a first message')
    })

    it('lists skills under their own heading in the slash list', async () => {
        const ctx = await openShell(skills)
        act(() =>
            ctx.engine.update('s1', {
                sessionUpdate: 'available_commands_update',
                availableCommands: [
                    { name: 'help', description: 'The command list' },
                    { name: 'tidy', description: 'Tidies', _meta: { saya: { kind: 'skill' } } },
                ],
            })
        )
        await userEvent.type(messageBox(), '/')
        const group = await screen.findByRole('group', { name: 'Skills' })
        expect(within(group).getAllByRole('option')).toHaveLength(1)
        expect(within(group).getByRole('option')).toHaveTextContent('/tidy')
    })
})
