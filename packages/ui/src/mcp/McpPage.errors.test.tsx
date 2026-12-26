import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { McpPage } from './McpPage'
import type { McpConfig } from './types'

const refusing = (message: string) =>
    ({
        key: {},
        keys: { store: vi.fn(async () => {}), remove: vi.fn(async () => {}) },
        list: vi.fn(async () => ({ servers: [], truncated: false })),
        test: vi.fn(),
        plan: vi.fn(async () => {
            throw { code: -32602, message }
        }),
        apply: vi.fn(),
    }) as unknown as McpConfig

async function send(message: string, name: string) {
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    render(<McpPage api={refusing(message)} cwd="/work" />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Add a server' }))
    await user.type(screen.getByLabelText('Name'), name)
    await user.type(screen.getByLabelText('Program'), 'python3')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('alert')
    return { scrolled, user }
}

afterEach(() => {
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
})

describe('a refused server', () => {
    it('brings the field the refusal quotes into view, focuses it and describes it', async () => {
        const why = '"Dead Server" is not a server name: use lowercase letters.'
        const { scrolled } = await send(why, 'Dead Server')
        const name = screen.getByLabelText('Name')
        expect(name).toHaveFocus()
        expect(name).toHaveAttribute('aria-invalid', 'true')
        expect(name).toHaveAccessibleDescription(expect.stringContaining(why))
        expect(scrolled).toHaveBeenCalled()
    })

    it('says what is wrong with a name beside the name', async () => {
        await send('That name cannot be used. Use up to 32 lowercase letters.', 'my notes')
        const name = screen.getByLabelText('Name')
        expect(name).toHaveFocus()
        const alert = screen.getByRole('alert')
        expect(alert.previousElementSibling).toContainElement(name)
    })

    it('brings a refusal about no one field into view', async () => {
        const { scrolled } = await send('Too many servers.', 'docs')
        expect(scrolled.mock.contexts).toContain(screen.getByRole('alert'))
        expect(screen.getByLabelText('Name')).not.toHaveAttribute('aria-invalid')
    })
})
