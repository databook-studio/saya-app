import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ProfilesInfo } from '@saya/acp-client'
import { INFO, INFO_V2, phaseApi } from '../../test/models-fakes'
import { ModelsSection } from './ModelsSection'

function mount(info: ProfilesInfo = INFO_V2, reviewEscalate = true) {
    const api = phaseApi({}, info, reviewEscalate)
    const restart = vi.fn()
    render(<ModelsSection page={{ api, keys: undefined as never, restart }} />)
    return { api, restart }
}

const section = async () => screen.findByRole('region', { name: 'Review and fallback' })

describe('Settings > Models: review, fallback and the stronger model', () => {
    it('is not there for an engine without phase models version 2', async () => {
        mount(INFO, false)
        await screen.findByRole('region', { name: 'Jobs' })
        expect(screen.queryByRole('region', { name: 'Review and fallback' })).toBeNull()
    })

    it('shows the review role, the fallback list, the stronger model, when, and the toggle', async () => {
        mount()
        const s = within(await section())
        expect(s.getByLabelText('Review')).toHaveValue('fast')
        expect(s.getByText('When a model fails')).toBeInTheDocument()
        expect(s.getByRole('list', { name: 'Fallback models' })).toBeInTheDocument()
        expect(s.getByLabelText('Stronger model')).toHaveValue('')
        expect(s.getByLabelText('When stuck')).toHaveValue('ask')
        expect(s.getByRole('switch', { name: 'Review after changes' })).not.toBeChecked()
    })

    it('offers Off, Ask me and Automatically for when', async () => {
        mount()
        const when = within(await section()).getByLabelText('When stuck')
        expect(
            within(when)
                .getAllByRole('option')
                .map(o => o.textContent)
        ).toEqual(['Off', 'Ask me', 'Automatically'])
    })

    it('adds, reorders and removes fallback models, and stops at four', async () => {
        mount()
        const s = within(await section())
        const list = () =>
            within(s.getByRole('list', { name: 'Fallback models' }))
                .getAllByRole('listitem')
                .map(li => li.firstElementChild?.textContent)
        await userEvent.selectOptions(s.getByLabelText('Add a fallback model'), 'planner')
        await userEvent.click(s.getByRole('button', { name: 'Add fallback' }))
        expect(list()).toEqual(['fast', 'planner'])
        await userEvent.click(s.getByRole('button', { name: 'Move planner up' }))
        expect(list()).toEqual(['planner', 'fast'])
        await userEvent.click(s.getByRole('button', { name: 'Remove fast' }))
        expect(list()).toEqual(['planner'])
        await userEvent.selectOptions(s.getByLabelText('Add a fallback model'), 'fast')
        await userEvent.click(s.getByRole('button', { name: 'Add fallback' }))
        await userEvent.selectOptions(s.getByLabelText('Add a fallback model'), 'orchestrator')
        await userEvent.click(s.getByRole('button', { name: 'Add fallback' }))
        expect(list()).toEqual(['planner', 'fast', 'Main model'])
    })

    it('limits the list to four entries', async () => {
        mount({
            ...INFO_V2,
            fallback: {
                profiles: ['planner', 'fast', 'orchestrator', 'x'],
                layer: 'user',
                editable: true,
            },
        })
        const s = within(await section())
        expect(s.getByRole('button', { name: 'Add fallback' })).toBeDisabled()
        expect(s.getByText('Up to 4 models.')).toBeInTheDocument()
    })

    it('saves only what changed through the same review, apply and restart', async () => {
        const { api, restart } = mount()
        const s = within(await section())
        // Nothing to save until something changes.
        expect(s.queryByRole('button', { name: 'Save' })).toBeNull()
        await userEvent.selectOptions(s.getByLabelText('Stronger model'), 'planner')
        await userEvent.selectOptions(s.getByLabelText('When stuck'), 'auto')
        await userEvent.click(s.getByRole('switch', { name: 'Review after changes' }))
        await userEvent.click(s.getByRole('button', { name: 'Save' }))
        await waitFor(() =>
            expect(api.plan).toHaveBeenCalledWith({
                roles: { escalate: 'planner' },
                review: { auto: 'after_changes' },
                escalation: { when: 'auto' },
            })
        )
        await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
        await waitFor(() => expect(restart).toHaveBeenCalledTimes(1))
    })

    it('shows a role or setting a project file set as text', async () => {
        mount({
            ...INFO_V2,
            roles: { review: { profile: 'fast', layer: 'project', editable: false } },
            fallback: { profiles: ['fast'], layer: 'project', editable: false },
            reviewAuto: { value: 'after_changes', layer: 'project', editable: false },
        })
        const s = within(await section())
        expect(s.queryByLabelText('Review')).toBeNull()
        expect(s.queryByRole('button', { name: 'Add fallback' })).toBeNull()
        expect(s.getByRole('switch', { name: 'Review after changes' })).toBeDisabled()
        expect(s.getAllByText(/Shared by this project/).length).toBeGreaterThan(0)
    })

    it('does not offer a profile that cannot be used', async () => {
        mount()
        const add = within(await section()).getByLabelText('Add a fallback model')
        const names = within(add)
            .getAllByRole('option')
            .map(o => o.textContent)
        expect(names).not.toContain('shared')
        expect(names).toContain('Main model')
    })
})
