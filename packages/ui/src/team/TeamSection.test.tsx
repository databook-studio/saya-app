import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { mountTeam, V1, V2, worker } from './harness'

describe('TeamSection', () => {
    it('shows nothing at all when the engine has no team support', async () => {
        const { container } = await mountTeam(undefined)
        expect(container).toBeEmptyDOMElement()
    })

    it('shows nothing until the chat has a worker', async () => {
        const { container } = await mountTeam(V1, [])
        expect(container).toBeEmptyDOMElement()
    })

    it('counts only the background workers of the chat on a collapsed button', async () => {
        await mountTeam(V1, [worker(), worker({ id: 'c2', label: 'docs' })])
        const button = screen.getByRole('button', { name: /^Team \(2\)/ })
        expect(button).toHaveAttribute('aria-expanded', 'false')
        expect(screen.queryByRole('region', { name: 'Team' })).toBeNull()
    })

    it('opens a panel with a card per worker: name, model, skills, status, time', async () => {
        await mountTeam(V1, [worker({ status: 'done' })])
        const button = screen.getByRole('button', { name: /^Team \(1\)/ })
        await userEvent.click(button)
        expect(button).toHaveAttribute('aria-expanded', 'true')
        const region = screen.getByRole('region', { name: 'Team' })
        const card = within(region).getByRole('listitem', { name: 'backend' })
        expect(within(card).getByText('openai/gpt-x-mini')).toBeInTheDocument()
        expect(within(card).getByText('review')).toBeInTheDocument()
        expect(within(card).getByText('tidy')).toBeInTheDocument()
        expect(within(card).getByText('Done')).toBeInTheDocument()
        expect(within(card).getByText(/^\d+s$/)).toBeInTheDocument()
    })

    it('marks a worker that can write', async () => {
        await mountTeam(V1)
        await userEvent.click(screen.getByRole('button', { name: /^Team/ }))
        expect(screen.getByText('Can edit files')).toBeInTheDocument()
    })

    it('offers only "Open" at version 1: no message box, no controls', async () => {
        await mountTeam(V1)
        await userEvent.click(screen.getByRole('button', { name: /^Team/ }))
        expect(screen.getByRole('button', { name: 'Open backend' })).toBeInTheDocument()
        expect(screen.queryByRole('textbox')).toBeNull()
        expect(screen.queryByRole('button', { name: /^(Pause|Resume|Stop)/ })).toBeNull()
    })

    it('opens the worker record in the read-only chat view', async () => {
        const { store, engine } = await mountTeam(V1)
        engine.on('session/load', () => ({
            _meta: { saya: { readOnly: true, parentSessionId: 's1' } },
        }))
        await userEvent.click(screen.getByRole('button', { name: /^Team/ }))
        await userEvent.click(screen.getByRole('button', { name: 'Open backend' }))
        await vi.waitFor(() => expect(store.getSnapshot().activeId).toBe('c1'), { timeout: 2000 })
    })

    it('says so on the button and the card when a worker waits for approval', async () => {
        await mountTeam(V2, [worker({ status: 'waiting_approval' })])
        const button = await screen.findByRole('button', {
            name: /^Team \(1\), 1 waiting for approval/,
        })
        await userEvent.click(button)
        const card = screen.getByRole('listitem', { name: 'backend' })
        expect(within(card).getByText('Waiting for approval')).toBeInTheDocument()
    })

    it('lists the files of a version 2 worker: five, then how many more', async () => {
        const files = ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts', 'f.ts', 'g.ts']
        await mountTeam(V2, [worker({ files })])
        await userEvent.click(await screen.findByRole('button', { name: /^Team/ }))
        const card = await screen.findByRole('listitem', { name: 'backend' })
        expect(within(card).getByText('a.ts')).toBeInTheDocument()
        expect(within(card).getByText('e.ts')).toBeInTheDocument()
        expect(within(card).queryByText('f.ts')).toBeNull()
        expect(within(card).getByText('2 more')).toBeInTheDocument()
        expect(within(card).getByText('Reading a.ts')).toBeInTheDocument()
    })
})
