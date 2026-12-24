import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { modelField } from '../../test/model-field'
import { fakeKeys, MODELS, preset, v2Api } from '../../test/providers-fakes'
import { mountDetail } from '../../test/providers-mount'
import { ModelPicker } from './ModelPicker'
import { ProvidersFlow } from './ProvidersFlow'

/** Every place between two keys where an answer can arrive. */
const places = (text: string) => Array.from({ length: text.length + 1 }, (_, i) => i)
const MODEL = 'scripted'
const URL_TEXT = 'http://127.0.0.1:9/v1'

/** The address is asked about once typing has paused: this is that pause ending. */
const pause = () => act(() => vi.advanceTimersByTimeAsync(600))

function clock() {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    return userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
}
afterEach(() => vi.useRealTimers())

/** Types `text` into the focused field, with `between` happening after `at` keys. */
async function typeAround(
    user: ReturnType<typeof userEvent.setup>,
    text: string,
    at: number,
    between: () => unknown
) {
    if (at > 0) await user.keyboard(text.slice(0, at))
    await between()
    if (at < text.length) await user.keyboard(text.slice(at))
}

describe('the model field while the list comes and goes', () => {
    const provider = preset('groq')
    const ready = { state: 'ready' as const, data: MODELS, refresh: () => undefined }
    const loading = { state: 'loading' as const, refresh: () => undefined }
    const failed = { state: 'error' as const, message: 'no', refresh: () => undefined }

    it.each(places(MODEL).flatMap(at => [['loading', at] as const, ['error', at] as const]))(
        'keeps every key when the list turns to %s after %i keys',
        async (to, at) => {
            let typed = ''
            const picker = (models: typeof ready | typeof loading | typeof failed) => (
                <ModelPicker
                    provider={provider}
                    model={typed}
                    onModel={next => {
                        typed = next
                        view.rerender(picker(models))
                    }}
                    models={models}
                />
            )
            const view = render(picker(ready))
            const user = userEvent.setup()
            await user.click(await modelField())
            await typeAround(user, MODEL, at, () =>
                view.rerender(picker(to === 'loading' ? loading : failed))
            )
            expect(screen.getByLabelText('Model')).toHaveValue(MODEL)
            expect(screen.getByLabelText('Model')).toHaveFocus()
        }
    )
})

describe.each([
    ['first run', <p key="w">Welcome</p>],
    ['Settings', undefined],
])('adding a provider by hand, %s', (_name, welcome) => {
    const toModelStep = async (user: ReturnType<typeof userEvent.setup>) => {
        render(
            <ProvidersFlow api={v2Api()} keys={fakeKeys()} welcome={welcome} onSaved={vi.fn()} />
        )
        await user.click(await screen.findByRole('button', { name: /OpenAI-compatible/ }))
        await user.type(screen.getByLabelText('Base URL'), URL_TEXT)
        await user.click(screen.getByRole('button', { name: 'Continue' }))
        await screen.findByRole('heading', { name: 'Pick a model' })
    }

    it.each(places(MODEL))('keeps the whole model id, the pause ending after %i keys', async at => {
        const user = clock()
        await toModelStep(user)
        await user.click(await modelField())
        await typeAround(user, MODEL, at, pause)
        expect(screen.getByLabelText('Model')).toHaveValue(MODEL)
        cleanup()
    })

    it('offers no list for an address it has not asked about yet', async () => {
        const user = clock()
        await toModelStep(user)
        expect(screen.queryByRole('list', { name: 'Models' })).toBeNull()
        await pause()
        expect(await screen.findByRole('list', { name: 'Models' })).toBeInTheDocument()
    })

    it.each([0, 1, 7, URL_TEXT.length - 1])(
        'keeps the whole address and name, the pause ending after %i keys',
        async at => {
            const user = clock()
            render(
                <ProvidersFlow
                    api={v2Api()}
                    keys={fakeKeys()}
                    welcome={welcome}
                    onSaved={vi.fn()}
                />
            )
            await user.click(await screen.findByRole('button', { name: /OpenAI-compatible/ }))
            await user.click(screen.getByLabelText('Base URL'))
            await typeAround(user, URL_TEXT, at, pause)
            await user.click(screen.getByLabelText('Name'))
            await typeAround(user, 'mine', Math.min(at, 4), pause)
            expect(screen.getByLabelText('Base URL')).toHaveValue(URL_TEXT)
            expect(screen.getByLabelText('Name')).toHaveValue('mine')
        }
    )
})

describe('a provider’s page while answers arrive', () => {
    const KEY = 'fake-key'

    it.each(places(KEY))('keeps the whole key when the list answers after %i keys', async at => {
        let answer = (_: typeof MODELS) => undefined as void
        const api = v2Api({
            models: vi.fn(() => new Promise<typeof MODELS>(done => (answer = done))),
        })
        mountDetail({ id: 'mistral', api })
        const user = userEvent.setup()
        const field = () => screen.getByLabelText('API key')
        await user.click(await screen.findByLabelText('API key'))
        await typeAround(user, KEY, at, () => act(async () => answer(MODELS)))
        expect(field()).toHaveValue(KEY)
    })
})
