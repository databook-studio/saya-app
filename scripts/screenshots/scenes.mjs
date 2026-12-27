/**
 * What each picture shows once it is ready, what a reader then does with the app's own
 * controls, and the size of the window. The content is in `scene.tsx`.
 */
import { click, shows, tap, type } from './steps.mjs'

/** Settings, on one of its pages. */
const settings = page => [
    tap('.saya-sidebar button.saya-nav-row', 'More'),
    tap('[role="menuitem"]', 'Settings'),
    click('.saya-dialog.saya-settings button', page),
]

export const SCENES = [
    { name: 'chat', height: 880, ready: shows('Add a date if it matters') },
    { name: 'ask', width: 900, height: 700, ready: shows('Allow once') },
    {
        name: 'changes',
        height: 880,
        // The file's diff opens when its row is chosen.
        steps: [click('.saya-panel button', 'summary.md')],
        // A line of the file, in the panel: Git's own header lines are not shown.
        ready: `document.querySelector('.saya-panel')?.innerText.includes('Book the boiler service')`,
    },
    {
        name: 'test',
        height: 860,
        // The edit and both test runs are opened, to show the change and what the runs printed.
        steps: [
            click('main button.saya-tool-head', 'Edit src/card-date.js'),
            `[...document.querySelectorAll('main button.saya-tool-head')].filter(b => b.textContent.includes('npm test')).map(b => b.click()).length === 2`,
        ],
        ready: `${shows('12 passed')} && ${shows('getUTCDate')}`,
    },
    { name: 'plan', width: 900, height: 700, ready: shows('Keep planning') },
    {
        name: 'team',
        height: 1160,
        steps: [click('button', 'Team (2)'), click('button', 'Review changes')],
        ready: shows('adds up eggs'),
    },
    {
        name: 'pr',
        // The message from the chat, typed into the commit box.
        steps: [
            type('textarea[aria-label="Commit message"]', 'fix: read recipe card dates in UTC'),
        ],
        ready: shows('Create PR'),
    },
    {
        name: 'diagram',
        width: 1100,
        height: 760,
        // The picture itself, drawn and decoded.
        ready: `[...document.querySelectorAll('.saya-diagram-scroll img')].some(i => i.complete && i.naturalWidth > 0)`,
    },
    {
        name: 'reminders',
        width: 1000,
        height: 820,
        steps: [tap('button.saya-nav-row', 'Reminders')],
        ready: shows('Water the tomatoes'),
    },
    {
        name: 'providers',
        width: 1000,
        height: 700,
        steps: settings('Providers'),
        ready: shows('Add a provider'),
    },
    {
        name: 'mcp',
        width: 1000,
        height: 860,
        steps: [
            ...settings('MCP servers'),
            click('.saya-dialog.saya-settings button', 'Add a server'),
            type('#saya-mcp-name', 'weather'),
            type('#saya-mcp-command', 'weather-server'),
            click('.saya-dialog.saya-settings button', 'Add an argument'),
            type('input[aria-label="Argument 1"]', '--units=metric'),
            click('.saya-dialog.saya-settings button', 'Continue'),
        ],
        ready: shows('Nothing has been started or saved yet'),
    },
]
