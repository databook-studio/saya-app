/** The pictures of what is new: a diagram, the reminders page and two Settings pages. */
import { SetupScript } from '../../packages/ui/src/dev/script-setup'
import { agent, lines, output, tool, user } from './frames'
import type { Scene } from './scene-types'

export const diagram: Scene = {
    folder: '/home/recipe-box',
    chats: [
        { sessionId: 'open', title: 'How the parts fit together' },
        { sessionId: 'test', title: 'Fix the failing date test' },
        { sessionId: 'search', title: 'Add search to the recipe list' },
    ],
    history: [
        user('Show me, as a diagram, how the parts of this project depend on each other.'),
        tool('1', 'Read src/recipe-list.js', 'read', output('')),
        tool('2', 'Read src/recipe-card.js', 'read', output('')),
        agent(
            lines(
                'The list page draws one card for each recipe and filters them with the search. The card formats its date, and the shopping list reads the same recipes as the search.',
                '',
                '```mermaid',
                'flowchart LR',
                '  list[Recipe list] --> card[Recipe card]',
                '  list --> search[Search]',
                '  card --> date[Card date]',
                '  card --> shop[Shopping list]',
                '  search --> data[recipes.json]',
                '  shop --> data',
                '```'
            )
        ),
    ],
}

const at = (date: string, time: string) => `${date}T${time}:00`

const LISTING = {
    now: '2025-05-05T08:30',
    readable: true,
    damaged: false,
    elsewhere: false,
    modelMay: true,
    reminders: [
        {
            id: 'tomatoes',
            text: 'Water the tomatoes',
            kind: 'reminder' as const,
            repeat: 'daily' as const,
            byModel: false,
            nextAt: at('2025-05-05', '18:00'),
        },
        {
            id: 'plumber',
            text: 'Call the plumber about the kitchen tap',
            kind: 'reminder' as const,
            byModel: true,
            nextAt: at('2025-05-06', '09:00'),
        },
        {
            id: 'rent',
            text: 'Pay the rent',
            kind: 'reminder' as const,
            repeat: 'monthly' as const,
            byModel: false,
            nextAt: at('2025-06-01', '09:00'),
        },
    ],
}

/** What the desktop app always offers, so every picture's sidebar and answers have it. */
export const appReminders: NonNullable<NonNullable<Scene['host']>['reminders']> = {
    list: async () => ({ ...LISTING, reminders: [] }),
    add: async () => LISTING.reminders[0]!,
    cancel: async () => true,
    listFor: async () => ({ ...LISTING, reminders: [] }),
    cancelFor: async () => true,
    allowModel: async () => undefined,
    done: async () => true,
    snooze: async () => true,
    onChange: () => () => undefined,
}

export const reminders: Scene = {
    folder: '/home/Household',
    chats: [
        { sessionId: 'open', title: 'Plan next week’s meals' },
        { sessionId: 'note', title: 'Draft a note to the neighbours' },
    ],
    history: [
        user('What could we cook on Thursday?'),
        agent('There are leeks and potatoes to use up, so a soup would do well.'),
    ],
    host: { reminders: { ...appReminders, list: async () => LISTING } },
}

/** The host's key store and restart, which the Settings pages ask for. */
const keys = new Set(['anthropic', 'openai'])
const keyHost = {
    providerKeys: {
        store: async () => undefined,
        remove: async () => undefined,
        openKeyPage: async () => undefined,
    },
    engine: {
        info: async () => ({ path: '/Applications/SAYA.app/engine', args: ['acp'] }),
        diagnostics: async () => ({ running: true, generation: 1, stderr: [], lastExit: null }),
        restart: () => undefined,
    },
}

const setup = new SetupScript(keys)

export const providers: Scene = {
    ...reminders,
    host: keyHost,
    // The scripted setup's placeholder model, given a real name.
    handle: (method, params) => {
        const answer = setup.handle(method, params)
        return (
            answer && JSON.parse(JSON.stringify(answer).replaceAll('claude-x', 'claude-sonnet-4-5'))
        )
    },
}

/** What the engine says it would do with the server typed into the form: nothing yet. */
const plan = {
    planId: 'plan-1',
    file: '/home/.config/saya/config.toml',
    changes: [],
    mcp: [
        {
            name: 'weather',
            kind: 'program',
            command: 'weather-server',
            args: ['--units=metric'],
            folder: '/home',
            foundAt: '/usr/local/bin/weather-server',
            alsoPassed: ['HOME', 'PATH'],
            env: [],
            warnings: [],
            digest: 'weather-1',
        },
    ],
}

export const mcp: Scene = {
    ...reminders,
    host: keyHost,
    handle: (method, params) => {
        if (method === '_saya/mcp/list') return { servers: [], truncated: false }
        if (method === '_saya/setup/plan') return plan
        return setup.handle(method, params)
    },
}
