import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { FakeEngine } from '../../test/fake-engine'
import { openSettings, openShell } from '../../test/pages-engine'

const advertised = {
    sessionDetails: { maxInstructionFiles: 1, maxSkills: 1, maxDescriptionChars: 1 },
    memory: { add: true, forget: true, scopes: ['everywhere', 'project'] },
}

type Item = { id: string; text: string; scope: string }

function memoryEngine(items: Item[], extra: Record<string, unknown> = {}) {
    return (engine: FakeEngine) => {
        engine.on('_saya/sessionDetails', () => ({
            instructionFiles: [],
            skills: [],
            context: null,
            memory: {
                enabled: false,
                mode: 'off',
                choices: true,
                file: '/cfg/MEMORY.md',
                items,
                ...extra,
            },
        }))
        engine.on('_saya/memory/add', p => {
            const item = {
                id: `pp-${items.length + 1}`,
                text: String(p.text),
                scope: p.everywhere ? 'everywhere' : 'project',
            }
            items.push(item)
            return { added: true, item }
        })
        engine.on('_saya/memory/forget', p => {
            items.splice(
                items.findIndex(i => i.id === p.id),
                1
            )
            return { forgotten: true }
        })
    }
}

async function page(items: Item[], extra?: Record<string, unknown>, host = {}) {
    const ctx = await openShell(advertised, memoryEngine(items, extra), host)
    openSettings()
    await userEvent.click(await screen.findByRole('tab', { name: 'Memory' }))
    return ctx
}

const everywhere = () => screen.getByRole('region', { name: 'Everywhere' })
const project = () => screen.getByRole('region', { name: 'This project' })

describe('Settings > Memory with scopes', () => {
    it('lists each scope apart and shows the file', async () => {
        await page([
            { id: 'pp-1', text: 'British spelling', scope: 'everywhere' },
            { id: 'pp-2', text: 'Use tabs', scope: 'project' },
        ])
        await waitFor(() => expect(everywhere()).toHaveTextContent('British spelling'))
        expect(everywhere()).not.toHaveTextContent('Use tabs')
        expect(project()).toHaveTextContent('Use tabs')
        expect(screen.getByRole('tabpanel')).toHaveTextContent('/cfg/MEMORY.md')
    })

    it('adds to the scope whose box was used', async () => {
        const { engine } = await page([])
        const box = await screen.findByRole('textbox', { name: 'Remember everywhere' })
        await userEvent.type(box, 'Use pnpm{Enter}')
        await waitFor(() => expect(everywhere()).toHaveTextContent('Use pnpm'))
        expect(box).toHaveValue('')
        await userEvent.type(
            screen.getByRole('textbox', { name: 'Remember for this project' }),
            'Use tabs'
        )
        await userEvent.click(within(project()).getByRole('button', { name: 'Add' }))
        await waitFor(() => expect(project()).toHaveTextContent('Use tabs'))
        const sent = engine.received.filter(f => f.method === '_saya/memory/add')
        expect(sent.map(f => f.params)).toEqual([
            { sessionId: 's1', text: 'Use pnpm', everywhere: true },
            { sessionId: 's1', text: 'Use tabs' },
        ])
    })

    it('keeps the text and shows the engine words when a line is refused', async () => {
        const ctx = await page([])
        ctx.engine.on('_saya/memory/add', () => {
            throw { code: -32602, message: 'that text is not accepted' }
        })
        const box = await screen.findByRole('textbox', { name: 'Remember everywhere' })
        await userEvent.type(box, 'sk-nope{Enter}')
        expect(await screen.findByRole('alert')).toHaveTextContent('not accepted')
        expect(box).toHaveValue('sk-nope')
    })

    it('forgets after asking', async () => {
        const { engine } = await page([{ id: 'pp-1', text: 'Use tabs', scope: 'project' }])
        await userEvent.click(await screen.findByRole('button', { name: 'Forget Use tabs' }))
        expect(engine.count('_saya/memory/forget')).toBe(0)
        const ask = await screen.findByRole('alertdialog')
        await userEvent.click(within(ask).getByRole('button', { name: 'Forget' }))
        await waitFor(() => expect(project()).not.toHaveTextContent('Use tabs'))
    })

    it('opens MEMORY.md where the host can, and says when chats are not using it', async () => {
        const openEngineFile = vi.fn(async () => 'ready' as const)
        await page([], { choices: false }, { openEngineFile })
        await userEvent.click(await screen.findByRole('button', { name: 'Open MEMORY.md' }))
        expect(openEngineFile).toHaveBeenLastCalledWith('/cfg/MEMORY.md', false)
        expect(screen.getByRole('tabpanel')).toHaveTextContent('not using MEMORY.md')
    })

    it('has no switch when the engine reports no such setting', async () => {
        await page([])
        await screen.findByRole('region', { name: 'Everywhere' })
        expect(screen.queryByRole('switch')).toBeNull()
    })
})
