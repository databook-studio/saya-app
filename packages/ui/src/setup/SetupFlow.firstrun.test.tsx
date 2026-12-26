import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SetupFlow } from './SetupFlow'
import type { SetupApi } from './types'

const api: SetupApi = {
    status: vi.fn(async () => ({ configured: false, keySource: 'none' as const, problems: [] })),
    providers: vi.fn(async () => [{ id: 'alpha', name: 'Alpha AI', needsBaseUrl: false }]),
    plan: vi.fn(async () => ({ planId: 'p', file: '/h/c.toml', created: false, changes: [] })),
    apply: vi.fn(async () => ({ written: [] })),
    probe: vi.fn(async () => ({ ok: true, message: 'Connected.' })),
}
const keys = { store: vi.fn(), remove: vi.fn() }
const mount = (onSkip?: () => void) =>
    render(
        <SetupFlow
            api={api}
            keys={keys}
            onSaved={vi.fn()}
            onDone={vi.fn()}
            {...(onSkip ? { onSkip } : {})}
        />
    )

describe('SetupFlow on a first run', () => {
    it('says what to do first and that it can be changed', async () => {
        mount(vi.fn())
        expect(screen.getByRole('heading', { name: 'Choose a provider' })).toBeInTheDocument()
        expect(await screen.findByText(/SAYA needs an AI model/)).toHaveTextContent(
            'You can change this later in Settings.'
        )
    })

    it('offers to skip in the foot of the page, not among the choices', async () => {
        mount(vi.fn())
        const skip = await screen.findByRole('button', { name: 'Skip for now' })
        const search = screen.getByLabelText('Search providers')
        expect(search.compareDocumentPosition(skip)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
        expect(skip.closest('.saya-page-foot')).not.toBeNull()
    })

    it('starts each step at the top, however far the one before was scrolled', async () => {
        mount(vi.fn())
        await screen.findByLabelText('Search providers')
        const page = document.documentElement
        page.scrollTop = 240
        await userEvent.click(screen.getByText('Alpha AI'))
        expect(page.scrollTop).toBe(0)
    })
})

const engine = (problems: string[], names = ['Alpha AI']): SetupApi => ({
    ...api,
    status: vi.fn(async () => ({ configured: false, keySource: 'none' as const, problems })),
    providers: vi.fn(async () => names.map(name => ({ id: name, name, needsBaseUrl: false }))),
})
const show = (problems: string[], setup = engine(problems)) =>
    render(
        <SetupFlow
            api={setup}
            keys={keys}
            problems={problems}
            onSaved={vi.fn()}
            onDone={vi.fn()}
            onSkip={vi.fn()}
        />
    )

describe('SetupFlow problems and names', () => {
    it('does not repeat that nothing is configured: the first run already says so', async () => {
        show(['no AI provider is configured yet'])
        await screen.findByLabelText('Search providers')
        expect(screen.queryByRole('list', { name: 'What needs fixing' })).toBeNull()
    })

    it('keeps real problems, as sentences, without touching a setting name', async () => {
        show([
            'no AI provider is configured yet',
            'the API key was rejected',
            'ai.model names an unknown model',
        ])
        const list = await screen.findByRole('list', { name: 'What needs fixing' })
        expect(Array.from(list.querySelectorAll('li')).map(li => li.textContent)).toEqual([
            'The API key was rejected',
            'ai.model names an unknown model',
        ])
    })

    it('spells a provider the engine sends by its id', async () => {
        show([], engine([], ['bedrock', 'Azure OpenAI']))
        expect(await screen.findByText('Amazon Bedrock')).toBeInTheDocument()
        expect(screen.getByText('Azure OpenAI')).toBeInTheDocument()
        expect(screen.queryByText('bedrock')).toBeNull()
    })
})
