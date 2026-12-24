/** Static content for the scripted engine. All paths are invented; nothing here is real. */
import { SKILL_COMMAND } from './script-pages'

export const FOLDER = '/work/notes'
export const SITE = '/work/launch-site'

export const MODES = [
    { id: 'ask', name: 'Ask' },
    { id: 'accept-edits', name: 'Accept edits' },
    { id: 'read-only', name: 'Read only' },
]

export const MODELS = [
    { value: 'saya-fast', name: 'Fast' },
    { value: 'saya-deep', name: 'Deep' },
]

export const configOptions = (mode: string, model: string) => [
    {
        id: 'mode',
        name: 'Mode',
        type: 'select',
        currentValue: mode,
        options: MODES.map(m => ({ value: m.id, name: m.name })),
    },
    { id: 'model', name: 'Model', type: 'select', currentValue: model, options: MODELS },
]

export const COMMANDS = [
    { name: 'help', description: 'The command list' },
    { name: 'model', description: 'List or switch the model', input: { hint: 'model name' } },
    {
        name: 'mode',
        description: 'Show or switch the mode',
        input: { hint: 'ask, accept-edits or read-only' },
    },
    { name: 'compact', description: 'Summarise older turns now' },
    { name: 'usage', description: 'Token and cost figures' },
    SKILL_COMMAND,
]

const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
const H = 3_600_000

/** Recorded chats in two folders. Only the first one replays a full turn. */
export const PAST = [
    {
        sessionId: 'past-1',
        cwd: FOLDER,
        title: 'Update the launch summary',
        updatedAt: ago(0.2 * H),
        user: 'Update the launch summary and tell me what changed.',
        agent: 'Here is a short summary:\n\n- The launch moved to **March**.\n- Two follow-ups are open.',
    },
    {
        sessionId: 'past-2',
        cwd: FOLDER,
        title: 'Summarise the meeting notes',
        updatedAt: ago(3 * H),
        user: 'Summarise the meeting notes',
        agent: 'Here is a short summary:\n\n- The launch moved to **March**.\n- Two follow-ups are open.',
    },
    {
        sessionId: 'past-3',
        cwd: FOLDER,
        title: 'Rename the draft files',
        updatedAt: ago(26 * H),
        user: 'Rename the draft files',
        agent: 'I renamed `draft-1.md` to `intro.md`.',
    },
    {
        sessionId: 'past-4',
        cwd: SITE,
        title: 'Fix the pricing table on the landing page',
        updatedAt: ago(5 * H),
        user: 'Fix the pricing table on the landing page',
        agent: 'The third column was missing its header, so I added **Team**.',
    },
    {
        sessionId: 'past-5',
        cwd: SITE,
        title: 'Draft the release notes for 1.4',
        updatedAt: ago(30 * H),
        user: 'Draft the release notes for 1.4',
        agent: 'Release notes drafted in `RELEASE.md`.',
    },
    {
        sessionId: 'past-6',
        cwd: SITE,
        title: 'Check for broken links',
        updatedAt: ago(72 * H),
        user: 'Check for broken links',
        agent: 'No broken links were found in the 42 pages checked.',
    },
]

export const NOTES_OLD = '# Notes\n\nLaunch is in February.\nTwo follow-ups are open.\n'
export const NOTES_NEW =
    '# Notes\n\nLaunch moved to March.\nTwo follow-ups are open.\nOwner: the team.\n'

/** A long answer with no approval: it keeps a chat visibly running for a few seconds. */
export const REPORT =
    'Here is the weekly report. ' +
    'Traffic grew in every region, led by the new pricing page. '.repeat(6) +
    'Three follow-ups are open: the broken footer link, the missing alt text, and the slow hero image. '.repeat(
        3
    ) +
    'That is everything for this week.'

export const INTRO = 'I will read the notes first, then update the summary. '

export const SHELL_OUTPUT =
    '$ grep -n "Launch" notes.md\n1:# Launch notes\n3:Launch is in February.\n\n' +
    '2 matches in 1 file'

export const OUTRO =
    '## What changed\n\n' +
    'The summary now says the launch moved to **March**. Three things are worth a look:\n\n' +
    '1. **Date.** The old text said February; `summary.md` now says March.\n' +
    '2. **Owner.** A new line names the team as the owner.\n' +
    '3. **Follow-ups.** The two open follow-ups are unchanged.\n\n' +
    '| File | Change |\n| --- | --- |\n| `summary.md` | launch date and owner |\n\n' +
    'See [the release notes](https://example.com/notes) for the background. To review it yourself:\n\n' +
    '```sh\ncd ~/notes && git diff summary.md\n```\n'

/** The model's reasoning before a reply, streamed in pieces. */
export const THOUGHT = [
    'The notes mention a launch date. ',
    'I should read them and the plan before editing the summary, ',
    'then check the dates agree.',
]
