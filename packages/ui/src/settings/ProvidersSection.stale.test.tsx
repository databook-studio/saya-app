import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { modelField } from '../../test/model-field'
import { fakeKeys, v2Api } from '../../test/providers-fakes'
import type { SetupApi } from '../setup/types'
import { ProvidersFlow } from '../providers/ProvidersFlow'
import { ProvidersSection } from './ProvidersSection'

/** An engine that says what is in use only when `answer` is called. */
async function slowStatus() {
    const status = await v2Api().status()
    let answer = () => undefined as void
    const api: SetupApi = v2Api({
        status: vi.fn(
            () =>
                new Promise<typeof status>(done => {
                    answer = () => done({ ...status, model: 'gpt-y' })
                })
        ),
    })
    return { api, answer: () => act(async () => answer()) }
}

describe('a provider’s page opened before the engine said what is in use', () => {
    it('offers the model in use, not the provider’s usual one', async () => {
        const { api, answer } = await slowStatus()
        render(
            <ProvidersSection
                page={{ api, keys: fakeKeys(), restart: vi.fn() }}
                openOn="openai"
                onStartChat={vi.fn()}
            />
        )
        // The list of providers is here; what is in use is not yet.
        await act(async () => undefined)
        await answer()
        expect(await modelField()).toHaveValue('gpt-y')
        expect(screen.getByRole('heading', { name: 'OpenAI' })).toBeInTheDocument()
    })

    it('does the same when picked from the list while adding one', async () => {
        const { api, answer } = await slowStatus()
        render(<ProvidersFlow api={api} keys={fakeKeys()} onSaved={vi.fn()} />)
        await userEvent.click(await screen.findByRole('button', { name: /^OpenAI\b(?!-)/ }))
        await answer()
        await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
        expect(await modelField()).toHaveValue('gpt-y')
    })
})
