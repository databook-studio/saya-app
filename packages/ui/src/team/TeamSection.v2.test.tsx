import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { mountTeam, V2, worker } from './harness'

async function open(workers = [worker()]) {
    const ctx = await mountTeam(V2, workers)
    await userEvent.click(await screen.findByRole('button', { name: /^Team/ }))
    await screen.findByRole('listitem', { name: 'backend' })
    return ctx
}
const sends = (engine: { received: Record<string, unknown>[] }) =>
    engine.received.filter(f => f.method === '_saya/team/send')

describe('TeamSection at version 2: the message box', () => {
    it('reads the workers from the engine when the panel opens', async () => {
        const { engine } = await open()
        expect(engine.count('_saya/team/list')).toBeGreaterThan(0)
    })

    it('sends on Enter, clears the box and says it was sent', async () => {
        const { engine } = await open()
        engine.on('_saya/team/send', () => ({ queued: true }))
        const box = screen.getByRole('textbox', { name: 'Message to backend' })
        await userEvent.type(box, 'use the v2 api{Enter}')
        await waitFor(() => expect(sends(engine)).toHaveLength(1))
        expect(sends(engine)[0]?.params).toEqual({
            sessionId: 's1',
            workerId: 'c1',
            text: 'use the v2 api',
        })
        await waitFor(() => expect(box).toHaveValue(''))
        expect(await screen.findByText('Sent')).toBeInTheDocument()
    })

    it('keeps Shift+Enter for a new line and sends nothing', async () => {
        const { engine } = await open()
        const box = screen.getByRole('textbox', { name: 'Message to backend' })
        await userEvent.type(box, 'one{Shift>}{Enter}{/Shift}two')
        expect(box).toHaveValue('one\ntwo')
        expect(sends(engine)).toHaveLength(0)
    })

    it('does not send an empty message', async () => {
        const { engine } = await open()
        await userEvent.type(
            screen.getByRole('textbox', { name: 'Message to backend' }),
            '   {Enter}'
        )
        expect(sends(engine)).toHaveLength(0)
        expect(screen.getByRole('button', { name: 'Send to backend' })).toBeDisabled()
    })

    it('shows the 2 KiB limit as bytes and refuses a longer message', async () => {
        const { engine } = await open()
        const box = screen.getByRole('textbox', { name: 'Message to backend' })
        expect(screen.getByText('0 / 2048 bytes')).toBeInTheDocument()
        await userEvent.type(box, '日本')
        expect(screen.getByText('6 / 2048 bytes')).toBeInTheDocument()
        await userEvent.clear(box)
        await userEvent.click(box)
        await userEvent.paste('x'.repeat(2049))
        expect(screen.getByText('2049 / 2048 bytes')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Send to backend' })).toBeDisabled()
        await userEvent.keyboard('{Enter}')
        expect(sends(engine)).toHaveLength(0)
    })

    it("shows the engine's sentence when it refuses, and keeps the text", async () => {
        const { engine } = await open()
        engine.on('_saya/team/send', () => {
            throw { code: -32002, message: 'That worker has finished.' }
        })
        const box = screen.getByRole('textbox', { name: 'Message to backend' })
        await userEvent.type(box, 'hello{Enter}')
        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent('That worker has finished.')
        expect(box).toHaveValue('hello')
    })

    it('has no message box for a worker that has finished', async () => {
        await open([worker({ status: 'done' })])
        expect(screen.queryByRole('textbox')).toBeNull()
        expect(screen.getByRole('button', { name: 'Open backend' })).toBeInTheDocument()
    })
})

const teamInfo = (w: object) => ({
    sessionUpdate: 'session_info_update',
    _meta: { saya: { team: { worker: w } } },
})

describe('TeamSection at version 2: token use', () => {
    it('shows the tokens a worker used, and nothing when none were reported', async () => {
        await open([worker({ tokens: { input: 12_300, output: 1100 } })])
        expect(screen.getByText('12.3k in · 1.1k out')).toBeInTheDocument()
    })

    it('shows no token line without tokens', async () => {
        await open()
        expect(screen.queryByText(/ in · /)).toBeNull()
    })
})

describe('TeamSection at version 2: controls', () => {
    it('pauses a running worker, then offers Resume', async () => {
        const { engine } = await open()
        engine.on('_saya/team/control', () => ({ status: 'paused' }))
        await userEvent.click(screen.getByRole('button', { name: 'Pause backend' }))
        expect(engine.received.find(f => f.method === '_saya/team/control')?.params).toEqual({
            sessionId: 's1',
            workerId: 'c1',
            action: 'pause',
        })
        const card = screen.getByRole('listitem', { name: 'backend' })
        await waitFor(() => expect(within(card).getByText('Paused')).toBeInTheDocument())
        engine.on('_saya/team/control', () => ({ status: 'running' }))
        await userEvent.click(screen.getByRole('button', { name: 'Resume backend' }))
        await waitFor(() => expect(within(card).getByText('Running')).toBeInTheDocument())
    })

    it('shows Pausing until the worker update says paused', async () => {
        const { engine } = await open()
        engine.on('_saya/team/control', () => ({ status: 'running' }))
        await userEvent.click(screen.getByRole('button', { name: 'Pause backend' }))
        const pausing = await screen.findByRole('button', { name: 'Pausing backend' })
        expect(pausing).toBeDisabled()
        expect(pausing).toHaveTextContent('Pausing…')
        engine.update('s1', teamInfo(worker({ seq: 2, status: 'paused' })))
        await screen.findByRole('button', { name: 'Resume backend' })
        expect(screen.queryByRole('button', { name: 'Pausing backend' })).toBeNull()
    })

    it('shows Stopping until the worker update says it stopped', async () => {
        const { engine } = await open()
        engine.on('_saya/team/control', () => ({ status: 'running' }))
        await userEvent.click(screen.getByRole('button', { name: 'Stop backend' }))
        const stopping = await screen.findByRole('button', { name: 'Stopping backend' })
        expect(stopping).toBeDisabled()
        expect(stopping).toHaveTextContent('Stopping…')
        engine.update('s1', teamInfo(worker({ seq: 2, status: 'cancelled' })))
        await waitFor(() => expect(screen.queryByRole('button', { name: /Stopping/ })).toBeNull())
    })

    it('stops a worker', async () => {
        const { engine } = await open()
        engine.on('_saya/team/control', () => ({ status: 'cancelled' }))
        await userEvent.click(screen.getByRole('button', { name: 'Stop backend' }))
        expect(engine.received.find(f => f.method === '_saya/team/control')?.params).toMatchObject({
            action: 'cancel',
        })
        await waitFor(() =>
            expect(screen.queryByRole('button', { name: 'Stop backend' })).toBeNull()
        )
    })

    it('offers no controls on a finished worker', async () => {
        await open([worker({ status: 'failed' })])
        expect(screen.queryByRole('button', { name: /^(Pause|Resume|Stop) / })).toBeNull()
    })

    it("shows the engine's sentence when a control is refused", async () => {
        const { engine } = await open()
        engine.on('_saya/team/control', () => {
            throw { code: -32002, message: 'That worker has finished.' }
        })
        await userEvent.click(screen.getByRole('button', { name: 'Pause backend' }))
        expect(await screen.findByRole('alert')).toHaveTextContent('That worker has finished.')
    })

    it('reaches every control with the keyboard', async () => {
        await open()
        await userEvent.tab()
        const names: string[] = []
        for (let i = 0; i < 6; i++) {
            const el = document.activeElement
            names.push(el?.getAttribute('aria-label') ?? el?.textContent ?? '')
            await userEvent.tab()
        }
        expect(names).toEqual(
            expect.arrayContaining(['Open backend', 'Pause backend', 'Stop backend'])
        )
    })
})
