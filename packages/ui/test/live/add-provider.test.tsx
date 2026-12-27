import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { startEngine, type LiveEngine } from '../../../acp-client/test/live/engine'
import { startProvider, type FakeProvider } from '../../../acp-client/test/support/fake-provider'
import { ProvidersFlow } from '../../src/providers/ProvidersFlow'
import { modelField } from '../model-field'

/**
 * The three steps of adding a provider against a real engine: `SAYA_BIN=/path/to/saya npm run
 * test:live --workspace @saya/ui`. Throwaway home, a scripted model on the loopback interface,
 * no key stored.
 */
const bin = process.env.SAYA_BIN
const WAIT = { timeout: 20_000 }

describe.skipIf(!bin)('live engine: adding a provider (needs SAYA_BIN)', () => {
    let provider: FakeProvider
    let engine: LiveEngine

    beforeAll(async () => {
        provider = await startProvider()
        engine = startEngine(bin as string, 'add-provider')
        await engine.client.initialize()
    })
    afterAll(async () => {
        await engine?.stop()
        await provider?.stop()
    })

    it('chooses, connects, picks a model, reviews and saves what the engine then reports', async () => {
        const onSaved = vi.fn()
        const keys = { store: vi.fn(), remove: vi.fn() }
        render(<ProvidersFlow api={engine.client.saya.setup} keys={keys} onSaved={onSaved} />)
        const user = userEvent.setup()

        await user.click(await screen.findByRole('button', { name: /OpenAI-compatible/ }, WAIT))
        await user.type(screen.getByLabelText('Base URL'), provider.baseUrl)
        await user.click(screen.getByRole('button', { name: 'Continue' }))
        // The engine may or may not list models here: the field is put away only when it does.
        await screen.findByRole('heading', { name: 'Pick a model' }, WAIT)
        const model = await modelField()
        await user.clear(model)
        await user.type(model, 'scripted')
        await user.click(screen.getByRole('button', { name: 'Continue' }))
        // Off until the engine has said what the change is, which a busy machine takes a while over.
        const save = await screen.findByRole('button', { name: 'Save' }, WAIT)
        await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(false), WAIT)
        await user.click(save)
        await waitFor(() => expect(onSaved).toHaveBeenCalled(), WAIT)

        expect(keys.store).not.toHaveBeenCalled()
        await engine.restart()
        await engine.client.initialize()
        expect(await engine.client.saya.setup.status()).toMatchObject({
            configured: true,
            provider: 'openai_compatible',
            model: 'scripted',
        })
        expect(
            await engine.client.saya.setup.check({
                provider: 'openai_compatible',
                model: 'scripted',
                baseUrl: provider.baseUrl,
            })
        ).toMatchObject({ ok: true })
    })
})
