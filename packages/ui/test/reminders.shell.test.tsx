import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { remindersLogFor } from '../src/reminders/log'
import { requestKey } from '../src/reminders/log'
import { box, engine, listed, mount, sidebar, FOLDER } from './no-folder-shell'
import { daily, remindersHost, timer } from './reminders-host'

afterEach(cleanup)

const due = {
    id: 'r7',
    text: 'call the bank',
    kind: 'reminder' as const,
    byModel: true,
    chat: 'past-1',
    due: { at: Date.UTC(2027, 2, 1, 8), missed: true },
}

async function shell(...start: Parameters<typeof remindersHost>) {
    const fake = remindersHost(...start)
    const setup = engine()
    listed(setup, ['past-1', FOLDER, 'Money'])
    const mounted = await mount(setup, { reminders: fake.host })
    return { ...fake, store: mounted.store, setup }
}

const entry = () => within(sidebar()).findByRole('button', { name: /^Reminders/ })

async function openPage() {
    const user = userEvent.setup()
    await user.click(await entry())
    const page = await screen.findByRole('dialog', { name: 'Reminders' })
    return { user, page: within(page) }
}

describe('the sidebar entry', () => {
    it('counts what is waiting', async () => {
        await shell(timer, daily, due)
        await waitFor(async () => expect(await entry()).toHaveAccessibleName('Reminders 2'))
    })

    it('is not there without an app that keeps them', async () => {
        await mount(engine())
        expect(within(sidebar()).queryByRole('button', { name: /^Reminders/ })).toBeNull()
    })
})

describe('many due at once', () => {
    const many = [1, 2, 3, 4].map(n => ({ ...due, id: `r${n}`, text: `burst ${n}` }))

    it('shows two, counts the rest, and can dismiss them all', async () => {
        const { host } = await shell(...many)
        const user = userEvent.setup()
        const page = within(await screen.findByRole('region', { name: 'Due reminders' }))
        expect(await page.findAllByRole('group', { name: /^Reminder: / })).toHaveLength(2)
        await user.click(page.getByRole('button', { name: 'Show 2 more' }))
        expect(page.getAllByRole('group', { name: /^Reminder: / })).toHaveLength(4)
        await user.click(page.getByRole('button', { name: 'Dismiss all' }))
        await waitFor(() => expect(host.done).toHaveBeenCalledTimes(4))
    })
})

describe('a due reminder', () => {
    it('shows a card, announced once, that can be answered', async () => {
        const { host, change, store } = await shell(due)
        const cards = await screen.findByRole('region', { name: 'Due reminders' })
        expect(within(cards).getByText('call the bank')).toBeVisible()
        expect(within(cards).getByText(/Missed/)).toBeVisible()
        const said = () => document.querySelector('.saya-due-said')!.textContent
        expect(said()).toBe('Reminder due: call the bank')
        // Reading the list again changes nothing that would be said again.
        change([due, timer])
        await waitFor(() => expect(host.list.mock.calls.length).toBeGreaterThan(1))
        expect(said()).toBe('Reminder due: call the bank')

        const user = userEvent.setup()
        await user.click(within(cards).getByRole('button', { name: 'Open the chat' }))
        await waitFor(() => expect(store.getSnapshot().activeId).toBe('past-1'))
        await user.click(
            within(cards).getByRole('button', { name: 'Remind me again in 10 minutes' })
        )
        expect(host.snooze).toHaveBeenCalledWith('r7')
        await waitFor(() => expect(screen.queryByText('call the bank')).toBeNull())
    })

    it('offers no chat for one whose chat is gone, and says Done', async () => {
        const { host } = await shell({ ...due, chat: 'deleted-long-ago' })
        const cards = await screen.findByRole('region', { name: 'Due reminders' })
        expect(within(cards).queryByRole('button', { name: 'Open the chat' })).toBeNull()
        await userEvent.setup().click(within(cards).getByRole('button', { name: 'Done' }))
        expect(host.done).toHaveBeenCalledWith('r7')
    })

    it('gets the focus when its notification is clicked', async () => {
        const { click } = await shell(due)
        await screen.findByRole('region', { name: 'Due reminders' })
        click('r7')
        await waitFor(() =>
            expect(document.activeElement).toHaveAccessibleName('Reminder: call the bank')
        )
    })
})

describe('the page', () => {
    it('lists what is waiting, soonest first, and removes one', async () => {
        const { host } = await shell(daily, timer)
        const { user, page } = await openPage()
        const rows = within(await page.findByRole('list', { name: 'Waiting' })).getAllByRole(
            'listitem'
        )
        expect(rows.map(r => r.textContent)).toEqual([
            expect.stringContaining('tea'),
            expect.stringContaining('stand up'),
        ])
        expect(rows[0]!.textContent).toContain('4:59')
        expect(rows[1]!.textContent).toContain('Tomorrow 09:00')
        expect(rows[1]!.textContent).toContain('Every day')
        await user.click(page.getByRole('button', { name: 'Remove tea' }))
        expect(host.cancel).toHaveBeenCalledWith('r1')
    })

    it('gives the focus back to the sidebar entry when it closes', async () => {
        await shell(timer)
        const { user } = await openPage()
        await user.keyboard('{Escape}')
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
        await waitFor(async () => expect(document.activeElement).toBe(await entry()))
    })

    it('starts a timer from a button or from a number of minutes', async () => {
        const { host } = await shell()
        const { user, page } = await openPage()
        await user.click(page.getByRole('button', { name: '10 minutes' }))
        expect(host.add).toHaveBeenLastCalledWith({ inSeconds: 600 })
        await user.type(page.getByRole('spinbutton', { name: 'Minutes' }), '90')
        await user.type(page.getByRole('textbox', { name: 'Label (optional)' }), 'bread')
        await user.click(page.getByRole('button', { name: 'Start timer' }))
        expect(host.add).toHaveBeenLastCalledWith({ inSeconds: 5400, text: 'bread' })
    })

    it('adds a reminder, and shows why one was refused', async () => {
        const { host } = await shell()
        const { user, page } = await openPage()
        await user.click(page.getByRole('radio', { name: 'Reminder' }))
        await user.type(page.getByRole('textbox', { name: 'What to remind you of' }), 'water')
        const date = page.getByLabelText('Date')
        expect(date).toHaveValue('2027-03-01')
        await user.clear(date)
        await user.type(date, '2027-03-04')
        await user.clear(page.getByLabelText('Time'))
        await user.type(page.getByLabelText('Time'), '18:30')
        await user.selectOptions(page.getByRole('combobox', { name: 'Repeat' }), 'weekly')
        host.add.mockRejectedValueOnce({ kind: 'denied', message: 'The list is full.' })
        await user.click(page.getByRole('button', { name: 'Add reminder' }))
        expect(host.add).toHaveBeenLastCalledWith({
            text: 'water',
            at: '2027-03-04T18:30',
            repeat: 'weekly',
        })
        expect(await page.findByRole('alert')).toHaveTextContent('The list is full.')
        await user.click(page.getByRole('button', { name: 'Add reminder' }))
        await waitFor(() => expect(page.queryByRole('alert')).toBeNull())
    })

    it('says that SAYA must be open, and nothing about the model on an older engine', async () => {
        await shell()
        const { page } = await openPage()
        expect(page.getByText(/only while SAYA is running/)).toBeVisible()
        expect(page.getByText(/Closing its window quits it/)).toBeVisible()
        expect(page.queryByText(/ask SAYA/i)).toBeNull()
        expect(page.queryByRole('switch')).toBeNull()
    })

    it('says closing keeps it running when that is set', async () => {
        const reach = {
            status: async () => ({
                shortcutAvailable: false,
                shortcut: null,
                shortcutWorking: false,
                suggested: '',
                login: null,
                keepRunning: true,
            }),
            setShortcut: vi.fn(),
            setOpenAtLogin: vi.fn(),
        }
        await mount(engine(), { reminders: remindersHost().host, reach })
        const { page } = await openPage()
        expect(await page.findByText(/Closing its window keeps it running/)).toBeVisible()
        expect(page.queryByText(/Closing its window quits it/)).toBeNull()
    })

    it('says when the list cannot be used', async () => {
        const fake = remindersHost()
        fake.state.readable = false
        fake.state.elsewhere = true
        await mount(engine(), { reminders: fake.host })
        const { page } = await openPage()
        expect(await page.findByText(/Another SAYA that is open/)).toBeVisible()
    })
})

describe('the model’s setting', () => {
    it('is on the page only with an engine that has the tool, and is kept by the app', async () => {
        const fake = remindersHost()
        const setup = engine()
        setup.engine.on('initialize', () => ({
            protocolVersion: 1,
            authMethods: [],
            agentCapabilities: {
                sessionCapabilities: { close: {}, list: {} },
                _meta: { saya: { reminders: { version: 1 } } },
            },
        }))
        await mount(setup, { reminders: fake.host })
        const { user, page } = await openPage()
        const allow = await page.findByRole('switch', { name: 'Let the model set reminders' })
        expect(allow).toBeChecked()
        expect(page.getByText(/ask SAYA in a chat/)).toBeVisible()
        await user.click(allow)
        expect(allow).not.toBeChecked()
        await waitFor(() => expect(fake.host.allowModel).toHaveBeenCalledWith(false))
    })
})

describe('turning the model’s reminders on', () => {
    // The engine learns that the app can set reminders only when it starts.
    async function switched(modelMay: boolean) {
        const fake = remindersHost()
        fake.state.modelMay = modelMay
        const setup = engine()
        setup.engine.on('initialize', () => ({
            protocolVersion: 1,
            authMethods: [],
            agentCapabilities: {
                sessionCapabilities: { close: {}, list: {} },
                _meta: { saya: { reminders: { version: 1 } } },
            },
        }))
        const restart = vi.fn()
        const facts = { info: vi.fn(), diagnostics: vi.fn(), restart }
        await mount(setup, { reminders: fake.host, engine: facts })
        const opened = await openPage()
        const allow = await opened.page.findByRole('switch', {
            name: 'Let the model set reminders',
        })
        return { ...opened, allow, restart }
    }

    it('says what is needed, with a button, where the engine started without it', async () => {
        const { user, page, allow, restart } = await switched(false)
        expect(page.queryByRole('button', { name: 'Restart now' })).toBeNull()
        await user.click(allow)
        expect(await page.findByText('Restart to apply')).toBeVisible()
        expect(page.getByText(/Restarting stops a reply that is running/)).toBeVisible()
        await user.click(page.getByRole('button', { name: 'Restart now' }))
        expect(restart).toHaveBeenCalled()
    })
})

describe('in the chat', () => {
    it('shows what the model set as a card with Undo, not as a tool row', async () => {
        const { host, setup, store } = await shell({ ...timer, chat: 's1', byModel: true })
        const request = { sessionId: 's1', action: 'set' as const, text: 'tea', inSeconds: 300 }
        setup.engine.on('session/prompt', () => {
            remindersLogFor(setup.client).add({
                sessionId: 's1',
                key: requestKey(request),
                action: 'set',
                item: { id: 'r1', text: 'tea', kind: 'timer', nextAt: '2027-03-01T09:05:00' },
            })
            setup.engine.update('s1', {
                sessionUpdate: 'tool_call',
                toolCallId: 't1',
                title: 'reminder',
                kind: 'other',
                status: 'completed',
                rawInput: { action: 'set', text: 'tea', in_seconds: 300 },
            })
            return { stopReason: 'end_turn' }
        })
        const user = userEvent.setup()
        await user.type(await box(), 'time my tea{Enter}')
        const card = await screen.findByRole('group', { name: 'Timer set: tea' })
        expect(card).toHaveTextContent('09:05')
        const log = within(screen.getByRole('log'))
        expect(log.queryByRole('button', { name: /reminder/i })).toBeNull()
        await user.click(within(card).getByRole('button', { name: 'Undo' }))
        expect(host.cancel).toHaveBeenCalledWith('r1')
        await waitFor(() => expect(card).toHaveTextContent('Removed'))
        expect(store.getSnapshot().activeId).toBe('s1')
    })
})
