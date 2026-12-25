/** The pictures of code work on one small invented project: a failing test, and a plan. */
import { agent, diff, lines, output, tool, user } from './frames'
import type { Scene } from './scene-types'

const project: Pick<Scene, 'folder' | 'other'> = {
    folder: '/home/recipe-box',
    other: {
        folder: '/home/garden-club',
        chats: [{ sessionId: 'site', title: 'Tidy the events page' }],
    },
}

const DATE_BEFORE = lines(
    "const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun']",
    '',
    '/** The date on a recipe card, for example "3 May". */',
    'export function cardDate(iso) {',
    '    const date = new Date(iso)',
    '    return `${date.getDate()} ${MONTHS[date.getMonth()]}`',
    '}'
)
const DATE_AFTER = DATE_BEFORE.replace(
    '${date.getDate()} ${MONTHS[date.getMonth()]}',
    '${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}'
)

export const test: Scene = {
    ...project,
    chats: [
        { sessionId: 'open', title: 'Fix the failing date test' },
        { sessionId: 'search', title: 'Add search to the recipe list' },
        { sessionId: 'readme', title: 'Explain how to run it' },
    ],
    history: [
        user('The date test is failing. Find out why and fix it.'),
        tool(
            '1',
            'Run npm test',
            'execute',
            output(
                lines(
                    'FAIL  shows the date on a card',
                    '  expected "3 May", got "2 May"',
                    '1 failed, 11 passed'
                )
            ),
            'failed'
        ),
        tool('2', 'Read src/card-date.js', 'read', output(DATE_BEFORE)),
        tool('3', 'Edit src/card-date.js', 'edit', [
            diff('src/card-date.js', DATE_BEFORE, DATE_AFTER),
        ]),
        tool('4', 'Run npm test', 'execute', output(lines('12 passed'))),
        agent(
            'The tests pass now. A date such as `2025-05-03` is read as midnight UTC, but `cardDate` took the day in local time, so west of Greenwich it showed the day before. It now reads the day in UTC.'
        ),
    ],
}

const PLAN = lines(
    '1. Move the colours in `settings.css` into variables.',
    '2. Add a dark set of the same variables, used when the system is dark.',
    '3. Check the page in the preview, light and dark.'
)

export const plan: Scene = {
    ...project,
    chats: [
        { sessionId: 'open', title: 'Add a dark theme to Settings' },
        { sessionId: 'test', title: 'Fix the failing date test' },
        { sessionId: 'search', title: 'Add search to the recipe list' },
    ],
    mode: 'plan',
    history: [],
    prompt: 'Add a dark theme to the settings page. Plan it first.',
    turn({ update, permission }) {
        update(tool('1', 'Read settings.html', 'read'))
        update(agent('I have read the page. Its colours are written into each rule.'))
        update(tool('2', 'Read settings.css', 'read'))
        update(agent(PLAN))
        permission({
            toolCall: {
                toolCallId: 'plan',
                title: 'Approve plan',
                kind: 'switch_mode',
                status: 'pending',
                content: output(PLAN),
            },
            options: [
                { optionId: 'approve_plan', name: 'Approve plan', kind: 'allow_once' },
                { optionId: 'keep_planning', name: 'Keep planning', kind: 'reject_once' },
            ],
        })
    },
}
