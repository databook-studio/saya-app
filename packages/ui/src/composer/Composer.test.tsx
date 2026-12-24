import type { AvailableCommand } from '@saya/acp-client'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Composer } from './Composer'

const COMMANDS: AvailableCommand[] = [
    { name: 'help', description: 'The command list' },
    { name: 'model', description: 'Switch model' },
    { name: 'mode', description: 'Switch mode' },
]

type Turn = 'idle' | 'running' | 'cancelling'

function Harness(props: {
    turn?: Turn
    initial?: string
    disabledReason?: string
    onSend?: () => void
    onStop?: () => void
}) {
    const [value, setValue] = useState(props.initial ?? '')
    return (
        <Composer
            value={value}
            onChange={setValue}
            onSend={props.onSend ?? (() => undefined)}
            onStop={props.onStop ?? (() => undefined)}
            turn={props.turn ?? 'idle'}
            commands={COMMANDS}
            disabledReason={props.disabledReason}
        />
    )
}

const box = () => screen.getByRole('combobox', { name: 'Message' })

describe('Composer: sending', () => {
    it('Enter sends', async () => {
        const onSend = vi.fn()
        render(<Harness onSend={onSend} />)
        await userEvent.type(box(), 'hello{Enter}')
        expect(onSend).toHaveBeenCalledTimes(1)
    })

    it('Shift+Enter adds a line and does not send', async () => {
        const onSend = vi.fn()
        render(<Harness onSend={onSend} />)
        await userEvent.type(box(), 'a{Shift>}{Enter}{/Shift}b')
        expect(onSend).not.toHaveBeenCalled()
        expect(box()).toHaveValue('a\nb')
    })

    it('does not send an empty or blank message', async () => {
        const onSend = vi.fn()
        render(<Harness onSend={onSend} />)
        await userEvent.type(box(), '   {Enter}')
        expect(onSend).not.toHaveBeenCalled()
        expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
    })

    it('the Send button sends', async () => {
        const onSend = vi.fn()
        render(<Harness initial="hi" onSend={onSend} />)
        await userEvent.click(screen.getByRole('button', { name: 'Send' }))
        expect(onSend).toHaveBeenCalledTimes(1)
    })

    it('hands Enter to the caller while a turn runs, so it can queue the message', async () => {
        const onSend = vi.fn()
        render(<Harness turn="running" initial="next" onSend={onSend} />)
        expect(box()).toHaveAttribute('placeholder', expect.stringContaining('Queue a message'))
        await userEvent.type(box(), '{Enter}')
        expect(onSend).toHaveBeenCalledTimes(1)
    })

    it('does not send while the turn is being stopped', async () => {
        const onSend = vi.fn()
        render(<Harness turn="cancelling" initial="next" onSend={onSend} />)
        await userEvent.type(box(), '{Enter}')
        expect(onSend).not.toHaveBeenCalled()
    })

    it('is disabled, with the reason, when typing is not possible', () => {
        render(<Harness disabledReason="The engine is not ready." />)
        expect(box()).toBeDisabled()
        expect(box()).toHaveAttribute('placeholder', 'The engine is not ready.')
        expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
    })

    it('refuses a message over the size limit and says why', () => {
        render(<Harness initial={'x'.repeat(256 * 1024 + 1)} />)
        expect(screen.getByRole('status')).toHaveTextContent('the limit is 256 KB')
        expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
    })
})

describe('Composer: stopping', () => {
    it('shows Stop while running and calls it', async () => {
        const onStop = vi.fn()
        render(<Harness turn="running" onStop={onStop} />)
        expect(screen.queryByRole('button', { name: 'Send' })).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Stop' }))
        expect(onStop).toHaveBeenCalledTimes(1)
    })

    it('Escape stops a running turn', async () => {
        const onStop = vi.fn()
        render(<Harness turn="running" onStop={onStop} />)
        box().focus()
        await userEvent.keyboard('{Escape}')
        expect(onStop).toHaveBeenCalledTimes(1)
    })

    it('shows Stopping, disabled, while cancelling', () => {
        render(<Harness turn="cancelling" />)
        expect(screen.getByRole('button', { name: 'Stopping' })).toBeDisabled()
    })

    it('Escape does nothing when idle', async () => {
        const onStop = vi.fn()
        render(<Harness onStop={onStop} />)
        box().focus()
        await userEvent.keyboard('{Escape}')
        expect(onStop).not.toHaveBeenCalled()
    })
})

describe('Composer: slash commands', () => {
    it("suggests the engine's commands for a leading slash", async () => {
        render(<Harness />)
        await userEvent.type(box(), '/mo')
        const options = screen.getAllByRole('option')
        expect(options.map(o => o.textContent)).toEqual(['/modelSwitch model', '/modeSwitch mode'])
        expect(box()).toHaveAttribute('aria-expanded', 'true')
    })

    it('suggests nothing when the engine listed no such command, or for ordinary text', async () => {
        render(<Harness />)
        await userEvent.type(box(), '/zzz')
        expect(screen.queryByRole('listbox')).toBeNull()
        await userEvent.clear(box())
        await userEvent.type(box(), 'a /mo')
        expect(screen.queryByRole('listbox')).toBeNull()
    })

    it('arrows move, Enter accepts, and the command is not sent yet', async () => {
        const onSend = vi.fn()
        render(<Harness onSend={onSend} />)
        await userEvent.type(box(), '/mo{ArrowDown}')
        expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true')
        expect(box().getAttribute('aria-activedescendant')).toBe(
            screen.getAllByRole('option')[1]!.id
        )
        await userEvent.keyboard('{Enter}')
        expect(box()).toHaveValue('/mode ')
        expect(onSend).not.toHaveBeenCalled()
        expect(screen.queryByRole('listbox')).toBeNull()
    })

    it('ArrowUp wraps, and Tab accepts', async () => {
        render(<Harness />)
        await userEvent.type(box(), '/{ArrowUp}')
        expect(screen.getAllByRole('option')[2]).toHaveAttribute('aria-selected', 'true')
        await userEvent.keyboard('{Tab}')
        expect(box()).toHaveValue('/mode ')
    })

    it('Escape closes the list, and typing again reopens it', async () => {
        render(<Harness />)
        await userEvent.type(box(), '/h{Escape}')
        expect(screen.queryByRole('listbox')).toBeNull()
        await userEvent.type(box(), 'e')
        expect(screen.getByRole('listbox')).toBeInTheDocument()
    })

    it('a click on a suggestion accepts it', async () => {
        render(<Harness />)
        await userEvent.type(box(), '/h')
        await userEvent.click(screen.getByRole('option', { name: /\/help/ }))
        expect(box()).toHaveValue('/help ')
    })
})

describe('Composer: trailing controls', () => {
    it('draws them in the input row right before Send', () => {
        render(
            <Composer
                value=""
                onChange={() => undefined}
                onSend={() => undefined}
                onStop={() => undefined}
                turn="idle"
                commands={[]}
                trailing={<button type="button">Model: x</button>}
            />
        )
        const trailing = screen.getByRole('button', { name: 'Model: x' })
        const send = screen.getByRole('button', { name: /send/i })
        expect(trailing.compareDocumentPosition(send)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
        expect(trailing.closest('.saya-composer-row')).toBe(send.closest('.saya-composer-row'))
    })
})
