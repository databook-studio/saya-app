import { AcpClient, createMemoryPair } from '@saya/acp-client'
import { StrictMode, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { DiagramDemo, DiagramPrintDemo } from './diagram-demo'
import { AnswerDemo, PrintDemo } from './print-demo'
import { ChatShell, SetupGate, storeFor } from '../src'
import type { GatePhase, PaneId, ProviderKeys } from '../src'
import { searchFakeFiles } from '../src/dev/fake-files'
import { fakeChatFolders } from './chat-folders'
import { FOLDER, SITE } from '../src/dev/script-data'
import { fakePreview } from '../src/dev/fake-preview'
import {
    createFakeGit,
    createFakeShip,
    createFakeWorktrees,
    fakeFiles,
    fakeTerminal,
} from '../src/dev/fake-workspace'
import { ScriptedAgent } from '../src/dev/scripted-agent'
import { browserAlerts, fakeEngineHost, fakeReachHost, localStore, memoryStore } from './host'

// The scripted engine lives on the agent end of an in-memory transport: no process, no keys.
const pair = createMemoryPair()
// The key names the fake key store holds; the scripted engine reads them as "keys in the key store".
const storedKeys = new Set<string>(['groq'])
if (new URLSearchParams(window.location.search).get('demo') === 'newchat')
    storedKeys.add('anthropic')
const params = new URLSearchParams(window.location.search)
const demo = params.get('demo')
new ScriptedAgent(pair.agent, {
    keys: storedKeys,
    phaseModels: demo === 'phases' || demo === 'escalate' || demo === 'slowreview',
    reviewEscalate: demo === 'escalate' || demo === 'slowreview',
    ...(demo === 'slowreview' ? { slowReviewMs: 45_000 } : {}),
    picker: demo === 'picker',
    newChat: demo === 'newchat',
    bypass: demo === 'bypass',
    tools: demo === 'tools',
    unconfigured: demo === 'firstrun' || demo === 'firstfail',
    probeFails: demo === 'firstfail',
    ...(demo === 'team' || demo === 'team1'
        ? { team: demo === 'team' ? (2 as const) : (1 as const) }
        : {}),
})
const client = new AcpClient({
    transport: pair.client,
    clientInfo: { name: 'saya-ui-playground', version: '0.0.0' },
})

const pane = params.get('pane')
const initialPane = (
    ['changes', 'tasks', 'activity', 'files', 'terminal', 'preview', 'launcher'] as const
).find(p => p === pane)
const theme = params.get('theme')
if (theme === 'dark' || theme === 'light') document.documentElement.dataset.theme = theme

// ?demo=rich sends a research prompt: thinking, a run of reads, a plan, then an approval.
// ?demo=chat opens the recorded chat that replays a whole turn (tools, plan, usage);
// ?demo=approval starts a live turn that stops at an approval card;
// ?demo=multi runs several chats at once in two folders, so every status badge shows:
//   one waits for approval, one is running, one finished unseen, and you are in a fourth;
// ?demo=question, ?demo=plan, ?demo=helper and ?demo=job each start a live turn that shows one
// engine feature: a question card, a plan waiting for approval, a helper chat, a background job
// (open the Jobs pane). The recorded chat (default) has named messages, so fork and rewind work;
// Settings > Hooks lists two invented hooks;
// ?demo=diagrams and ?demo=diagramprint show diagrams in an answer, on screen and on paper.
// ?demo=providers: open Settings (Cmd+,) > Providers for the gallery: Active, Connected (Groq),
//   Key in environment (Gemini) and Not set badges, live and built-in model lists, local runtimes,
//   and a check that fails until a key is stored. Keys go to an in-page fake store, never anywhere else;
// ?demo=phases: the engine advertises model profiles. The model button beside Send holds Plan and Build under "This chat";
//   a plan turn starts at once and moves the chat to the planning model (and back on approval);
//   Settings (Cmd+,) > Models lists profiles from two layers and the roles, with a review before saving;
// ?demo=escalate: as phases, and the engine also has a review model, a fallback list and a stronger
//   model. Review is a plain button under the box; the review and stronger models sit in the model
//   popover under "This chat"; a turn starts at once
//   that falls back, then asks "Switch to claude-x for this task?" (Allow or Keep going);
//   Settings > Models adds the review, fallback and stronger-model rows;
// ?demo=slowreview: as escalate, but Review reads files for 45 s (past the 30 s request timeout):
//   Stop stays shown throughout, a message typed meanwhile waits in the queue and goes out after;
// ?demo=team: the engine advertises a team (version 2). A turn starts two background workers on
//   different models; one asks to edit a file (an approval labelled "From backend"); open "Team (2)"
//   under the title for the cards, the message box and Pause/Resume/Stop. ?demo=team1 is the same
//   with the version 1 surface: cards only, no message box or controls;
// ?demo=picker: the model button beside Send offers Profiles, facts on each model, and an effort select
//   that appears for the reasoning model (Deep) and goes away for the other;
// ?demo=newchat: a new chat already shows the model button, effort (for a reasoning model), the
//   folder and branch menus and the mode, before the first message; choices apply on send;
// ?demo=bypass: the user's opt-in is on. The mode menu lists Bypass permissions last; choosing it
//   asks first, then a warning sits above the box, the mode shows in the warning colour and the
//   chat's sidebar row is marked. Settings (Cmd+,) > Permissions turns the opt-in off, with a review;
// ?demo=nofolder is the start screen where the shell keeps folders for chats without one;
//   ?demo=nofolderchat opens two such chats, and ?demo=nofoldergone one whose files are gone;
// ?demo=firstrun is the setup screen of a new install; ?demo=firstfail fails its connection test;
// ?demo=start is a first launch with no folder; ?demo=restore reopens the last chat from
// localStorage (use the app normally first, then reload).
const DEMO_PROMPTS: Record<string, string> = {
    question: 'Ask me which month the summary should use.',
    plan: 'Draft a plan for the launch.',
    helper: 'Use a helper to look around the notes.',
    job: 'Start a job that watches the build.',
    phases: 'Draft a plan for the launch.',
    escalate: 'Fix the failing test, it keeps failing.',
    slowreview: 'Say hello in one line.',
    team: 'Start a team of workers on the launch notes.',
    team1: 'Start a team of workers on the launch notes.',
}
const providerKeys: ProviderKeys = {
    store: async name => void storedKeys.add(name),
    remove: async name => void storedKeys.delete(name),
    openKeyPage: async () => undefined,
}

/** The desktop app's gate around the chat; the scripted engine needs no restart. */
function FirstRun({ children }: { children: ReactNode }) {
    const [phase, setPhase] = useState<GatePhase>('auto')
    return demo === 'firstrun' || demo === 'firstfail' ? (
        <SetupGate
            client={client}
            keys={providerKeys}
            phase={phase}
            onPhase={setPhase}
            onRestart={() => undefined}
        >
            {children}
        </SetupGate>
    ) : (
        children
    )
}

const terminal = fakeTerminal()
const store = storeFor(client)
const firstLaunch = demo === 'start'
// A new install keeps folders for chats without one, as the desktop app does.
const withoutFolder =
    demo?.startsWith('nofolder') === true || demo === 'firstrun' || demo === 'firstfail'
const noFolder = firstLaunch || demo === 'restore' || withoutFolder
const chats = fakeChatFolders()
if (withoutFolder) store.setChatFolders(chats)

/** Starts a chat in a folder and sends one message, returning once the chat exists. */
async function startChat(cwd: string, text: string): Promise<void> {
    store.newChatIn(cwd)
    void store.send(text)
    await until(() => store.getSnapshot().activeId !== undefined)
}

async function until(check: () => boolean): Promise<void> {
    while (!check()) await new Promise(resolve => setTimeout(resolve, 10))
}

void store.start(noFolder ? '' : FOLDER).then(async () => {
    if (demo === 'nofolderchat' || demo === 'nofoldergone') {
        // Each stops at an approval, so the second does not wait for the first.
        for (const text of ['Draft a note to the team', 'Turn these dates into a plan']) {
            const before = store.getSnapshot().activeId
            store.newChatIn('')
            void store.send(text)
            await until(() => ![undefined, before].includes(store.getSnapshot().activeId))
        }
        const first = Object.keys(store.getSnapshot().sessions)[0]
        if (demo === 'nofoldergone' && first) {
            chats.lose()
            await store.openSession(first)
        }
    } else if (demo === 'approval')
        await store.send('Update the launch summary and tell me what changed.')
    else if (demo === 'multi') {
        await startChat(FOLDER, 'Update the launch summary and tell me what changed.')
        await startChat(SITE, '/help')
        await startChat(SITE, 'Write the weekly report')
        await store.openSession('past-2')
    } else if (demo === 'rich')
        await store.send('Research the launch plan, then update the summary.')
    else if (demo && DEMO_PROMPTS[demo]) await store.send(DEMO_PROMPTS[demo])
    else if (demo !== 'empty' && demo !== 'newchat' && !noFolder) await store.openSession('past-1')
})

if (demo === 'answer' || demo === 'diagrams' || demo === 'diagramprint') {
    document.documentElement.dataset.theme = params.get('theme') ?? 'light'
    const Alone = { answer: AnswerDemo, diagrams: DiagramDemo, diagramprint: DiagramPrintDemo }[
        demo
    ]
    createRoot(document.getElementById('root')!).render(<Alone />)
} else
    createRoot(document.getElementById('root')!).render(
        <StrictMode>
            {demo === 'print' && <PrintDemo />}
            <FirstRun>
                <ChatShell
                    client={client}
                    workspace={noFolder ? undefined : FOLDER}
                    initialPane={initialPane as PaneId | 'launcher' | undefined}
                    host={{
                        openExternal: url => window.open(url, '_blank', 'noopener,noreferrer'),
                        exportCsv: async () => true,
                        printPage: async () => undefined,
                        pickWorkspace: async () => '/work/other',
                        pickProgram: async () => '/usr/local/bin/docs-server',
                        ...(withoutFolder ? { chatFolders: chats } : {}),
                        revealPath: () => undefined,
                        gitBranch: async () => 'main',
                        instructionFiles: async () => ['AGENTS.md'],
                        searchFiles: async (_cwd, query, limit) => searchFakeFiles(query, limit),
                        openInEditor: () => undefined,
                        files: fakeFiles,
                        git: createFakeGit(),
                        ship: createFakeShip(),
                        worktrees: createFakeWorktrees(),
                        terminal,
                        preview: fakePreview(),
                        engine: fakeEngineHost(),
                        // `?reach=blocked` and `?reach=none` show the two ways it can be unusable.
                        reach: fakeReachHost(params.get('reach')),
                        providerKeys,
                        settings:
                            firstLaunch || withoutFolder
                                ? memoryStore({ restoreLastChat: false })
                                : localStore('saya-playground:settings'),
                        banner: { label: 'Relaunch to update', onAction: () => undefined },
                        metadata:
                            firstLaunch || withoutFolder
                                ? memoryStore({ restoreLastChat: false })
                                : localStore('saya-playground:chats'),
                        memory: withoutFolder
                            ? memoryStore({ recent: [FOLDER, SITE] })
                            : firstLaunch
                              ? memoryStore()
                              : localStore('saya-playground:memory'),
                        ...browserAlerts(),
                    }}
                />
            </FirstRun>
        </StrictMode>
    )
