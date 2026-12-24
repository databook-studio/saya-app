import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { RpcError } from '@saya/acp-client'
import { SETTINGS_ROWS, v2Api } from '../../test/providers-fakes'
import type { SetupApiV2 } from '../setup/types'
import { Advanced } from './Advanced'

function mount(over: Partial<SetupApiV2> = {}) {
    const api = v2Api(over as never) as SetupApiV2
    const onSaved = vi.fn()
    render(<Advanced api={api} onSaved={onSaved} />)
    return { api, onSaved }
}

const open = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Advanced settings' }))
    return screen.findByLabelText('Temperature')
}
const row = (label: string) => screen.getByText(label, { selector: 'label' }).closest('li')!
const save = () => screen.getByRole('button', { name: 'Save changes' })

describe('Advanced settings', () => {
    it('is closed until asked, and asks the engine only then', async () => {
        const { api } = mount()
        expect(screen.getByRole('button', { name: 'Advanced settings' })).toHaveAttribute(
            'aria-expanded',
            'false'
        )
        expect(api.settings).not.toHaveBeenCalled()
        await open()
        expect(screen.getByRole('button', { name: 'Advanced settings' })).toHaveAttribute(
            'aria-expanded',
            'true'
        )
        expect(api.settings).toHaveBeenCalledTimes(1)
        await userEvent.click(screen.getByRole('button', { name: 'Advanced settings' }))
        expect(screen.queryByLabelText('Temperature')).toBeNull()
    })

    it('draws all seventeen with the input their type needs', async () => {
        mount()
        await open()
        expect(screen.getAllByRole('listitem')).toHaveLength(17)
        expect(screen.getByLabelText('Temperature')).toHaveAttribute('type', 'number')
        expect(screen.getByLabelText('Temperature')).toHaveValue(0.3)
        expect(screen.getByLabelText('Longest answer (tokens)')).toHaveAttribute('step', '1')
        expect(screen.getByLabelText('Small model')).toHaveValue('tiny')
        const api = screen.getByLabelText('API style') as HTMLSelectElement
        expect(Array.from(api.options).map(o => o.value)).toEqual(['chat', 'responses'])
        expect(api).toHaveValue('chat')
        const effort = screen.getByLabelText('Reasoning effort') as HTMLSelectElement
        expect(Array.from(effort.options).map(o => o.value)).toEqual([
            '',
            'adaptive',
            'low',
            'medium',
            'high',
        ])
        expect(effort).toHaveValue('')
        expect(screen.getByLabelText('Show thinking')).toHaveValue('false')
        expect(screen.getByLabelText('Accepts images')).toHaveValue('')
    })

    it('says which layer set each value', async () => {
        mount()
        await open()
        expect(within(row('Temperature')).getByText('Your config')).toBeInTheDocument()
        expect(within(row('Longest answer (tokens)')).getByText('Default')).toBeInTheDocument()
        expect(within(row('Compaction')).getByText('Environment')).toBeInTheDocument()
        expect(
            within(row('Compact at (percent of context)')).getByText('Project')
        ).toBeInTheDocument()
    })

    it('shows a value another layer owns as read-only, with who set it', async () => {
        mount()
        await open()
        const compaction = row('Compaction')
        expect(within(compaction).queryByRole('combobox')).toBeNull()
        expect(within(compaction).getByText('Set by Environment')).toBeInTheDocument()
        expect(within(compaction).getByText('off')).toBeInTheDocument()
        const project = row('Compact at (percent of context)')
        expect(within(project).queryByRole('spinbutton')).toBeNull()
        expect(within(project).getByText('Set by Project')).toBeInTheDocument()
        expect(within(project).getByText('50')).toBeInTheDocument()
    })

    it('has nothing to save until something changes', async () => {
        mount()
        await open()
        expect(save()).toBeDisabled()
        await userEvent.clear(screen.getByLabelText('Temperature'))
        await userEvent.type(screen.getByLabelText('Temperature'), '0.3')
        expect(save()).toBeDisabled()
    })

    it('plans only the settings that changed, shows the review, then writes it and restarts', async () => {
        const { api, onSaved } = mount()
        await open()
        await userEvent.clear(screen.getByLabelText('Temperature'))
        await userEvent.type(screen.getByLabelText('Temperature'), '0.5')
        await userEvent.type(screen.getByLabelText('Longest answer (tokens)'), '2048')
        await userEvent.selectOptions(screen.getByLabelText('API style'), 'responses')
        await userEvent.selectOptions(screen.getByLabelText('Show thinking'), 'true')
        await userEvent.click(save())
        expect(await screen.findByText(/What will change in your settings/)).toBeInTheDocument()
        expect(api.plan).toHaveBeenCalledWith({
            settings: {
                'ai.temperature': 0.5,
                'ai.max_output_tokens': 2048,
                'ai.api': 'responses',
                'ai.show_thinking': true,
            },
        })
        await userEvent.click(screen.getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(onSaved).toHaveBeenCalled())
        expect(api.apply).toHaveBeenCalledWith('plan-1')
    })

    it('resets a value you set to its default with null', async () => {
        const { api } = mount()
        await open()
        await userEvent.click(
            within(row('Small model')).getByRole('button', { name: 'Reset to default' })
        )
        expect(screen.getByLabelText('Small model')).toHaveValue('')
        await userEvent.click(save())
        await waitFor(() => expect(api.plan).toHaveBeenCalled())
        expect(api.plan).toHaveBeenCalledWith({ settings: { 'ai.small_model': null } })
    })

    it('offers a reset only where the value is in your own config', async () => {
        mount()
        await open()
        expect(
            within(row('Temperature')).getByRole('button', { name: 'Reset to default' })
        ).toBeInTheDocument()
        expect(
            within(row('Longest answer (tokens)')).queryByRole('button', {
                name: 'Reset to default',
            })
        ).toBeNull()
        expect(
            within(row('Compaction')).queryByRole('button', { name: 'Reset to default' })
        ).toBeNull()
    })

    it('says what is wrong with a number and will not save it', async () => {
        mount()
        await open()
        await userEvent.type(screen.getByLabelText('Longest answer (tokens)'), '1.5')
        expect(
            within(row('Longest answer (tokens)')).getByText('Enter a whole number.')
        ).toBeInTheDocument()
        expect(save()).toBeDisabled()
    })

    it('keeps what was typed when Back leaves the review', async () => {
        mount()
        await open()
        await userEvent.clear(screen.getByLabelText('Temperature'))
        await userEvent.type(screen.getByLabelText('Temperature'), '0.9')
        await userEvent.click(save())
        await userEvent.click(await screen.findByRole('button', { name: 'Back' }))
        expect(await screen.findByLabelText('Temperature')).toHaveValue(0.9)
    })

    it('shows the engine refusal in words', async () => {
        mount({
            plan: vi.fn(async () => {
                throw new RpcError(
                    '_saya/setup/plan',
                    -32002,
                    'ai.compaction_trigger_percent must be within 1..=100'
                )
            }),
        })
        await open()
        await userEvent.clear(screen.getByLabelText('Temperature'))
        await userEvent.type(screen.getByLabelText('Temperature'), '0.9')
        await userEvent.click(save())
        expect(await screen.findByRole('alert')).toHaveTextContent(/within 1/)
    })

    it('shows a list that could not load as a message', async () => {
        mount({ settings: vi.fn().mockRejectedValue(new Error('x')) })
        await userEvent.click(screen.getByRole('button', { name: 'Advanced settings' }))
        expect(await screen.findByRole('alert')).toBeInTheDocument()
    })

    it('knows all seventeen rows the engine sends', () => {
        expect(SETTINGS_ROWS).toHaveLength(17)
    })
})
