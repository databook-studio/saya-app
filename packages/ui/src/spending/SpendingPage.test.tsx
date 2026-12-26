import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { RpcError, type SpendingChange, type SpendingReport } from '@saya/acp-client'
import { REPORT } from '../../test/spending-report'
import { SpendingPage } from './SpendingPage'
import type { SpendingConfig } from './types'

/** An engine that keeps what is changed, as the real one does. */
async function open(first: SpendingReport = REPORT, target?: SpendingConfig['target']) {
    let now = first
    const api = {
        ...(target ? { target } : {}),
        read: vi.fn(async () => now),
        change: vi.fn(async ({ limits = {}, prices = [] }: SpendingChange) => {
            const next = structuredClone(now)
            for (const kind of ['chat', 'day', 'month'] as const) {
                const amount = limits[kind]
                if (amount === undefined) continue
                next.limits[kind] = { layer: 'user', editable: true }
                if (amount !== null)
                    next.limits[kind] = { ...next.limits[kind], amount, spent: 4.2, state: 'ok' }
            }
            for (const price of prices) {
                next.prices = next.prices.filter(p => p.model !== price.model)
                if (!('remove' in price)) next.prices.push(price)
            }
            now = next
        }),
    }
    render(<SpendingPage api={api} />)
    await screen.findByRole('heading', { name: 'Limits' })
    return { api, user: userEvent.setup() }
}

const limit = (name: string) => screen.getByRole('form', { name: `Limit for each ${name}` })
const box = (name: string) => within(limit(name)).getByRole('textbox')
const save = (name: string) =>
    screen.getByRole('button', { name: `Save the limit for each ${name}` })

describe('what was spent', () => {
    it('names the estimated part, and what is not counted', async () => {
        await open()
        const spent = screen.getByRole('region', { name: 'Spent' })
        expect(spent).toHaveTextContent('TodayOf that, $0.20 is an estimate')
        expect(spent).toHaveTextContent('Not counted: 2 calls whose cost is not known.$4.20')
        expect(spent).toHaveTextContent('This month')
        expect(spent).toHaveTextContent('$61.00')
    })

    it('says when the record is not whole', async () => {
        await open({ ...REPORT, problem: { code: 'unread', message: 'engine words' } })
        expect(screen.getByText(/What was spent before could not be read/)).toBeInTheDocument()
    })

    it('says why when it cannot be read', async () => {
        const read = vi.fn(async () => Promise.reject(new Error('No answer.')))
        render(<SpendingPage api={{ read, change: vi.fn() }} />)
        expect(await screen.findByRole('alert')).toHaveTextContent('No answer.')
        expect(screen.queryByRole('textbox')).toBeNull()
    })
})

describe('limits', () => {
    it('show how they stand, in words as well as a bar', async () => {
        const reached = { amount: 60, spent: 61, state: 'reached', layer: 'user', editable: true }
        await open({
            ...REPORT,
            limits: { ...REPORT.limits, month: reached as SpendingReport['limits']['month'] },
        })
        expect(limit('day')).toHaveTextContent('Spent today: $4.20 of $5.00')
        expect(limit('day')).toHaveTextContent('Close to the limit.')
        // The limit is weaker than it looks: said beside it.
        expect(limit('day')).toHaveTextContent('Not counted: 2 calls whose cost is not known.')
        const bar = within(limit('day')).getByRole('meter', { name: 'Spent today' })
        expect(bar).toHaveAttribute('aria-valuetext', '$4.20 of $5.00, 84 percent')
        expect(limit('month')).toHaveTextContent('Reached. SAYA is paused until you raise it')
        expect(limit('chat')).toHaveTextContent('No limit.')
        expect(box('day')).toHaveAccessibleDescription(/Close to the limit/)
    })

    it('are written only on Save, as the amount that was meant', async () => {
        const { api, user } = await open()
        expect(save('chat')).toBeDisabled()
        await user.type(box('chat'), '2,50')
        expect(api.change).not.toHaveBeenCalled()
        await user.click(save('chat'))
        expect(api.change).toHaveBeenCalledExactlyOnceWith({ limits: { chat: 2.5 } })
        expect(await screen.findByText('The limit for each chat is $2.50.')).toBeInTheDocument()
        expect(box('chat')).toHaveValue('2.50')
        expect(box('chat')).toHaveFocus()
    })

    it('ask when an amount can be read two ways, and send nothing', async () => {
        const { api, user } = await open()
        await user.clear(box('day'))
        await user.type(box('day'), '1,500{Enter}')
        expect(await screen.findByRole('alert')).toHaveTextContent('Write 1500 or 1.50.')
        expect(box('day')).toHaveFocus()
        expect(box('day')).toBeInvalid()
        await user.clear(box('day'))
        await user.type(box('day'), '€5{Enter}')
        expect(await screen.findByRole('alert')).toHaveTextContent('only US dollars')
        expect(api.change).not.toHaveBeenCalled()
    })

    it('are removed by the person, not by an empty box', async () => {
        const { api, user } = await open()
        await user.clear(box('day'))
        expect(save('day')).toBeDisabled()
        await user.click(screen.getByRole('button', { name: 'Remove the limit for each day' }))
        expect(api.change).toHaveBeenCalledExactlyOnceWith({ limits: { day: null } })
        expect(await screen.findByText('There is no limit for each day now.')).toBeInTheDocument()
        expect(box('day')).toHaveValue('')
    })

    it('set elsewhere are shown with the reason, and cannot be edited', async () => {
        const month = { ...REPORT.limits.month, layer: 'env' as const, editable: false }
        await open({ ...REPORT, limits: { ...REPORT.limits, month } })
        expect(within(limit('month')).queryByRole('textbox')).toBeNull()
        expect(within(limit('month')).queryByRole('button')).toBeNull()
        expect(limit('month')).toHaveTextContent('$100.00')
        expect(limit('month')).toHaveTextContent('It is set by an environment variable')
    })

    it('keep what was typed when the engine refuses, and say why in plain words', async () => {
        const { api, user } = await open()
        const words = 'limits.session_cost_usd is set by the env layer; change it there'
        api.change.mockRejectedValueOnce(new RpcError('_saya/setup/plan', -32002, words))
        await user.type(box('chat'), '3{Enter}')
        expect(await screen.findByRole('alert')).toHaveTextContent(
            'It is set by an environment variable on this computer, so it cannot be changed here.'
        )
        expect(box('chat')).toHaveValue('3')
    })

    it('start in the box a chat led to', async () => {
        await open(REPORT, { limit: 'day' })
        await waitFor(() => expect(box('day')).toHaveFocus())
    })
})

describe('prices', () => {
    const price = () => screen.getByRole('form', { name: 'Price of new-model' })

    it('are entered for a model that has none', async () => {
        const { api, user } = await open()
        const unknown = screen.getByRole('region', { name: 'Cost not known' })
        expect(unknown).toHaveTextContent('neither the sums nor the limits count them')
        expect(unknown).toHaveTextContent('OpenAI-compatible · 2 calls this month')
        await user.click(screen.getByRole('button', { name: 'Enter the price of new-model' }))
        const form = within(price())
        expect(form.getByLabelText('Input')).toHaveFocus()
        await user.type(form.getByLabelText('Input'), '0,27')
        await user.click(form.getByRole('button', { name: 'Save price' }))
        expect(await screen.findByRole('alert')).toHaveTextContent('Output: Write an amount')
        expect(form.getByLabelText('Output')).toHaveFocus()
        await user.type(form.getByLabelText('Output'), '$1.10{Enter}')
        expect(api.change).toHaveBeenCalledExactlyOnceWith({
            prices: [{ model: 'new-model', input: 0.27, output: 1.1 }],
        })
        expect(await screen.findByText(/It counts from the next message on\.$/)).toBeVisible()
        const yours = await screen.findByRole('region', { name: 'Your prices' })
        expect(yours).toHaveTextContent('$0.27 for input, $1.10 for output, per million tokens.')
        expect(yours).toHaveTextContent('2 calls this month could not be counted.')
        expect(screen.queryByRole('region', { name: 'Cost not known' })).toBeNull()
        const change = screen.getByRole('button', { name: 'Change the price of new-model' })
        await waitFor(() => expect(change).toHaveFocus())
    })

    it('are changed and removed', async () => {
        const { api, user } = await open()
        await user.click(screen.getByRole('button', { name: 'Change the price of my-model' }))
        const form = within(screen.getByRole('form', { name: 'Price of my-model' }))
        // Three decimals are written so that they are read back as the same amount.
        expect(form.getByLabelText('Input')).toHaveValue('1.3750')
        await user.click(form.getByRole('button', { name: 'Save price' }))
        expect(api.change).toHaveBeenLastCalledWith({
            prices: [{ model: 'my-model', input: 1.375, output: 4.4 }],
        })
        await user.click(await screen.findByRole('button', { name: /^Remove the price of my/ }))
        expect(api.change).toHaveBeenLastCalledWith({
            prices: [{ model: 'my-model', remove: true }],
        })
        await waitFor(() => expect(screen.queryByText('my-model')).toBeNull())
    })

    it('open on the model a chat led to, and show hidden characters in a name', async () => {
        const model = 'odd\u202emodel'
        const unpricedModels = [{ provider: 'p', model, calls: 1 }]
        await open({ ...REPORT, unpricedModels, more: 3 }, { model })
        expect(await screen.findByRole('form', { name: 'Price of odd⟨U+202E⟩model' })).toBeVisible()
        expect(screen.getByText('3 more models are not listed here.')).toBeVisible()
        await act(async () => undefined)
    })
})
