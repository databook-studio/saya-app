import type { SetupModels } from '@saya/acp-client'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { modelField } from '../../test/model-field'
import { fakeKeys, v2Api } from '../../test/providers-fakes'
import { ProvidersFlow } from './ProvidersFlow'

const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const LIVE: SetupModels = { live: true, models: [{ id: 'mine-small', source: 'live' }] }
const missing = (why: string): SetupModels => ({
    live: false,
    models: [{ id: 'gpt-4o-mini', source: 'catalogue' }],
    message: `the provider's list could not be read: ${why}`,
})
/** As a server that knows only its own models. */
const strict = async ({ model }: { model: string }) =>
    model === 'mine-small'
        ? { ok: true, code: 'ok' as const, message: 'ok' }
        : { ok: false, code: 'endpoint' as const, message: 'provider probe failed: HTTP 404' }

async function connect(list: SetupModels) {
    const api = v2Api({ models: vi.fn(async () => list), check: vi.fn(strict) })
    render(<ProvidersFlow api={api} keys={fakeKeys()} onSaved={vi.fn()} />)
    await userEvent.click(await screen.findByRole('button', { name: /OpenAI-compatible/ }))
    await userEvent.type(screen.getByLabelText('Name'), 'My machine')
    await userEvent.type(screen.getByLabelText('Base URL'), 'http://127.0.0.1:1439/v1')
    await press('Continue')
    return api
}

describe('adding a service at an address of one’s own', () => {
    it('asks for its list first, and tests with the model that was picked', async () => {
        const api = await connect(LIVE)
        await screen.findByRole('heading', { name: 'Pick a model' })
        expect(api.check).not.toHaveBeenCalled()
        await userEvent.click(await screen.findByRole('button', { name: 'mine-small' }))
        await press('Continue')
        await screen.findByRole('heading', { name: 'Confirm' })
        expect(vi.mocked(api.check!).mock.calls.map(([asked]) => asked.model)).toEqual([
            'mine-small',
        ])
    })

    it('goes on where the service has no list, and offers no other service’s models', async () => {
        const api = await connect(missing('HTTP 404'))
        await screen.findByRole('heading', { name: 'Pick a model' })
        expect(await screen.findByText(/gave no list of its models/)).toBeVisible()
        expect(screen.queryByText('gpt-4o-mini')).toBeNull()
        const field = await modelField()
        expect(field).toHaveValue('')
        await userEvent.type(field, 'typo')
        await press('Continue')
        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent('My machine did not find this model')
        expect(screen.getByRole('button', { name: 'Continue anyway' })).toBeEnabled()
        await userEvent.clear(field)
        await userEvent.type(field, 'mine-small')
        await press('Continue')
        await screen.findByRole('heading', { name: 'Confirm' })
        await waitFor(() => expect(api.plan).toHaveBeenCalled())
    })

    it.each([
        ['HTTP 401', 'The key was not accepted.'],
        ['connection refused', 'SAYA could not reach My machine.'],
    ])('says what is wrong when the list fails with %s', async (why, words) => {
        await connect(missing(why))
        expect(await screen.findByText(words)).toBeVisible()
        expect(screen.queryByRole('heading', { name: 'Pick a model' })).toBeNull()
    })
})
