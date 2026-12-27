import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { INFO, phaseApi } from '../../test/models-fakes'
import { ModelsSection } from './ModelsSection'

function mount(info = INFO) {
    const api = phaseApi({}, info)
    const restart = vi.fn()
    render(<ModelsSection page={{ api, keys: undefined as never, restart }} />)
    return { api, restart }
}

const jobs = async () => screen.findByRole('region', { name: 'Jobs' })

describe('Settings > Models: the jobs', () => {
    it('lists each job with the saved model it uses and "Same as default" when none', async () => {
        mount()
        const t = await jobs()
        expect(within(t).getByLabelText('Planning')).toHaveValue('planner')
        expect(within(t).getByLabelText('Doing the work')).toHaveValue('')
        expect(within(t).getByLabelText('Small jobs')).toHaveValue('')
        expect(within(t).getAllByRole('option', { name: 'Same as default' })).toHaveLength(3)
        expect(within(t).queryByText('user')).toBeNull()
    })

    it('offers only usable profiles for a role', async () => {
        mount()
        const select = within(await jobs()).getByLabelText('Doing the work')
        const offered = within(select)
            .getAllByRole('option')
            .map(o => o.textContent)
        expect(offered).toEqual(['Same as default', 'planner', 'fast'])
    })

    it('saves only what changed through the review, and "Same as default" removes the choice', async () => {
        const { api, restart } = mount()
        const t = await jobs()
        expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
        await userEvent.selectOptions(within(t).getByLabelText('Doing the work'), 'fast')
        await userEvent.selectOptions(within(t).getByLabelText('Planning'), '')
        await userEvent.click(screen.getByRole('button', { name: 'Save' }))
        await waitFor(() =>
            expect(api.plan).toHaveBeenCalledWith({ roles: { plan: null, build: 'fast' } })
        )
        await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
        await waitFor(() => expect(restart).toHaveBeenCalledTimes(1))
    })

    it('shows a role set by a project file as text, not as something to change', async () => {
        mount({
            ...INFO,
            roles: { plan: { profile: 'planner', layer: 'project', editable: false } },
        })
        const t = await jobs()
        expect(within(t).queryByLabelText('Planning')).toBeNull()
        expect(within(t).getByText('planner', { selector: 'span' })).toBeInTheDocument()
        expect(within(t).getByText(/Shared by this project/)).toBeInTheDocument()
        expect(within(t).getByLabelText('Doing the work')).toBeInTheDocument()
    })
})
