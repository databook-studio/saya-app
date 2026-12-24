import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { openShell } from '../../test/pages-engine'

const advertised = {
    sessionDetails: { maxInstructionFiles: 1, maxSkills: 1, maxDescriptionChars: 1 },
}

async function saved(output: string, status = 'completed') {
    const items = [{ id: 'pp-7', text: 'Use pnpm', scope: 'project' }]
    const ctx = await openShell(advertised, engine => {
        engine.on('_saya/sessionDetails', () => ({
            instructionFiles: [],
            skills: [],
            context: null,
            memory: { enabled: false, mode: 'off', items },
        }))
        engine.on('_saya/memory/forget', () => ({ forgotten: true }))
    })
    act(() => {
        ctx.engine.update('s1', {
            sessionUpdate: 'tool_call',
            toolCallId: 'c1',
            title: 'remember',
            kind: 'other',
            status: 'pending',
            rawInput: { text: 'Use pnpm', user_words: 'always use pnpm' },
        })
        ctx.engine.update('s1', {
            sessionUpdate: 'tool_call_update',
            toolCallId: 'c1',
            status,
            content: [{ type: 'content', content: { type: 'text', text: output } }],
        })
    })
    return ctx
}

describe('a saved choice in the chat', () => {
    it('reads as Remembered and is forgotten after asking', async () => {
        const { engine } = await saved('Remembered: Use pnpm (this project)')
        expect(await screen.findByText('Remembered: Use pnpm')).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Forget Use pnpm' }))
        expect(engine.count('_saya/memory/forget')).toBe(0)
        const ask = await screen.findByRole('alertdialog')
        await userEvent.click(within(ask).getByRole('button', { name: 'Forget' }))
        await waitFor(() =>
            expect(screen.getByRole('button', { name: 'Forget Use pnpm' })).toHaveTextContent(
                'Forgotten'
            )
        )
        const call = engine.received.find(f => f.method === '_saya/memory/forget')
        expect(call?.params).toEqual({ sessionId: 's1', id: 'pp-7' })
    })

    it('says so when the line is no longer there', async () => {
        const { engine } = await saved('Remembered: Something else (this project)')
        await userEvent.click(await screen.findByRole('button', { name: 'Forget Something else' }))
        await userEvent.click(
            within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Forget' })
        )
        expect(await screen.findByText(/not in MEMORY\.md/)).toBeInTheDocument()
        expect(engine.count('_saya/memory/forget')).toBe(0)
    })

    it('says what was not saved, with nothing to forget', async () => {
        await saved('nothing was saved: this session is read-only', 'failed')
        expect(await screen.findByText('Not remembered: Use pnpm')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /^Forget/ })).toBeNull()
    })

    it('forgets the very line the engine names, without looking it up', async () => {
        const ctx = await saved('Remembered: whatever the words are (this project)')
        act(() => {
            ctx.engine.update('s1', {
                sessionUpdate: 'tool_call_update',
                toolCallId: 'c1',
                _meta: {
                    saya: {
                        memory: { id: 'pp-99', scope: 'everywhere', text: 'Named', added: true },
                    },
                },
            })
        })
        await userEvent.click(await screen.findByRole('button', { name: 'Forget Named' }))
        const ask = await screen.findByRole('alertdialog')
        expect(ask).toHaveTextContent('every chat')
        const before = ctx.engine.count('_saya/sessionDetails')
        await userEvent.click(within(ask).getByRole('button', { name: 'Forget' }))
        await waitFor(() => expect(ctx.engine.count('_saya/memory/forget')).toBe(1))
        const call = ctx.engine.received.find(f => f.method === '_saya/memory/forget')
        expect(call?.params).toEqual({ sessionId: 's1', id: 'pp-99' })
        // Only the refresh afterwards reads the details again.
        expect(ctx.engine.count('_saya/sessionDetails')).toBeLessThanOrEqual(before + 1)
    })
})
