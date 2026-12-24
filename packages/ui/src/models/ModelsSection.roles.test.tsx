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

const table = async () => screen.findByRole('table', { name: 'Roles' })

describe('Settings > Models: the roles', () => {
    it('lists Plan, Build and Summaries with the profile each uses and "Main model" when none', async () => {
        mount()
        const t = await table()
        expect(within(t).getByLabelText('Plan profile')).toHaveValue('planner')
        expect(within(t).getByLabelText('Build profile')).toHaveValue('')
        expect(within(t).getByLabelText('Summaries profile')).toHaveValue('')
        expect(within(t).getAllByRole('option', { name: 'Main model' })).toHaveLength(3)
        expect(within(t).getByText('user')).toBeInTheDocument()
    })

    it('offers only usable profiles for a role', async () => {
        mount()
        const select = within(await table()).getByLabelText('Build profile')
        const offered = within(select)
            .getAllByRole('option')
            .map(o => o.textContent)
        expect(offered).toEqual(['Main model', 'planner', 'fast'])
    })

    it('saves only what changed through the review, and "Main model" removes a role', async () => {
        const { api, restart } = mount()
        const t = await table()
        const save = screen.getByRole('button', { name: 'Save roles' })
        expect(save).toBeDisabled()
        await userEvent.selectOptions(within(t).getByLabelText('Build profile'), 'fast')
        await userEvent.selectOptions(within(t).getByLabelText('Plan profile'), '')
        await userEvent.click(save)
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
        const t = await table()
        expect(within(t).queryByLabelText('Plan profile')).toBeNull()
        const planRow = within(t).getByRole('rowheader', { name: 'Plan' }).closest('tr')!
        expect(within(planRow).getByText('planner')).toBeInTheDocument()
        expect(within(planRow).getByText('project')).toBeInTheDocument()
        expect(within(t).getByLabelText('Build profile')).toBeInTheDocument()
    })
})
