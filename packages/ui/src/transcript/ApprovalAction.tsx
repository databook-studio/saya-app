import { plainPath } from '@saya/acp-client'
import type { McpTarget, ToolCallFields } from '@saya/acp-client'
import { mcpCall } from '../state/mcp-call'
import { visible } from '../utils/visible'
import { DiffView } from './DiffView'
import { InView } from './InView'
import { McpNote, onlyFacts } from './McpFacts'

const UNSAID = 'SAYA did not say what this will do.'

/** An older engine's shell title is only the folder (`in: .`): it names no action. */
const saysNothing = (title: string | undefined) => !title || /^in: /.test(title)

type Input = Record<string, unknown>

const objectOf = (input: unknown): Input =>
    typeof input === 'object' && input !== null ? (input as Input) : {}

/** The engine's shell facts: `in: <folder>` over `$ <command>`. */
const SHELL_TEXT = /(^|\n)in: [^\n]*\n\$ /

const CUT_TITLE = '… (cut, full command below)'

/** True when the title only repeats the command: whole, or its first line or start. */
const repeats = (title: string, command: string) => {
    if (title === command) return true
    const whole = command.trim()
    if (title.endsWith(CUT_TITLE)) return whole.startsWith(title.slice(0, -CUT_TITLE.length))
    const [first = '', ...more] = whole.split('\n')
    const lines = more.length === 1 ? 'line' : 'lines'
    return more.length > 0 && title === `${first.trimEnd()} … (+${more.length} more ${lines})`
}

/** Never bounded: what is approved is shown whole. */
const inFull = (input: unknown) => {
    if (input === undefined || input === null) return ''
    return typeof input === 'string' ? input : JSON.stringify(input, null, 2)
}

/** Arguments the lines above do not already show. */
const othersOf = (input: Input, sandboxed: boolean) => {
    const others = Object.entries(input).filter(
        ([key, value]) =>
            !(sandboxed && key === 'sandbox') &&
            (!['command', 'cwd', 'description'].includes(key) || typeof value !== 'string')
    )
    return others.length ? inFull(Object.fromEntries(others)) : ''
}

/** The arguments are only the names of the files whose changes are drawn. */
const repeatsPaths = (input: Input, diffs: readonly { path: string }[]) => {
    const values = Object.entries(input)
    return (
        values.length > 0 &&
        values.every(([key, value]) => key === 'path' && diffs.some(d => d.path === value))
    )
}

/** What the request says: the line above the facts, and everything that will happen. */
export function actionOf(
    toolCall: ToolCallFields,
    servers: readonly string[] = [],
    target?: McpTarget
) {
    const content = toolCall.content ?? []
    const input = objectOf(toolCall.rawInput)
    const string = (key: string) => {
        const value = input[key]
        return typeof value === 'string' && value ? value : undefined
    }
    const command = string('command')
    const cwd = command === undefined ? undefined : string('cwd')
    const description = command === undefined ? undefined : string('description')
    const exact = `in: ${cwd ?? '.'}\n$ ${command}`
    const textOf = (c: (typeof content)[number]) =>
        c.type === 'content' && c.content.type === 'text' ? c.content.text : undefined
    const isEcho = (t: string) => command !== undefined && (t === command || t === exact)
    // What the engine says ahead of the command or the change is about it ("shown below"):
    // it is drawn ahead of it, as words.
    const subject = content.findIndex(c => {
        const t = textOf(c)
        if (t === undefined) return c.type === 'diff'
        return command !== undefined && (isEcho(t) || SHELL_TEXT.test(t))
    })
    const textsIn = (part: typeof content) =>
        part.map(textOf).filter(t => t !== undefined && !isEcho(t)) as string[]
    const notes = textsIn(content.slice(0, Math.max(subject, 0)))
    const texts = textsIn(content.slice(Math.max(subject, 0)))
    const title = toolCall.title
    const mcp =
        command === undefined
            ? mcpCall(title, target ? [target.server, ...servers] : servers)
            : undefined
    // Said in words and as arguments below: the engine's line says it a third time.
    const repeated = texts.findIndex(t => t === title || (target && onlyFacts(t, title!)))
    if (mcp && toolCall.rawInput !== undefined && repeated >= 0) texts.splice(repeated, 1)
    // Its arguments are nowhere else.
    else if (mcp && title !== mcp.name && repeated < 0) texts.push(title!)
    const shell = command === undefined ? [] : texts.filter(t => SHELL_TEXT.test(t))
    // The engine cut the input, or says something else: show all it sent.
    const cut = input.truncated === true
    const differs = shell.some(t => !`${t}\n`.includes(`${exact}\n`))
    const block = shell.length > 0 || (cut && texts.length > 0) ? undefined : command
    const diffs = content.flatMap(c => (c.type === 'diff' ? [c] : []))
    // Only the engine's own flag says so: never words in a command or its text.
    const sandboxed = toolCall.kind === 'execute' && command !== undefined && input.sandbox === true
    const args =
        mcp && Object.keys(input).length === 0
            ? ''
            : command === undefined || cut || differs
              ? inFull(toolCall.rawInput)
              : othersOf(input, sandboxed)
    const said =
        command !== undefined || notes.length + texts.length + diffs.length > 0 || args !== ''
    const summary = mcp
        ? `SAYA wants to use “${target?.tool ?? mcp.tool}” of the MCP server ${target?.server ?? mcp.server}.`
        : command !== undefined && title !== undefined && repeats(title, command)
          ? 'SAYA wants to run a command.'
          : saysNothing(title)
            ? said
                ? 'The agent wants to run a tool.'
                : UNSAID
            : title
    const folder = cwd === undefined || cwd === '.' ? undefined : plainPath(cwd)
    // Everything drawn from the request has its hidden characters written out.
    const seen = (value: string | undefined) => (value === undefined ? undefined : visible(value))
    return {
        summary: visible(summary ?? UNSAID),
        description: seen(description),
        folder: seen(folder),
        notes: notes.map(visible),
        command: seen(block),
        texts: texts.map(visible),
        diffs: diffs.map(d => ({
            path: visible(d.path),
            oldText: typeof d.oldText === 'string' ? visible(d.oldText) : null,
            newText: visible(d.newText),
        })),
        args: visible(args),
        argsRepeat: repeatsPaths(input, diffs),
        mcp: mcp && visible(mcp.name),
        target: mcp && target,
        creates: diffs.length > 0 && diffs.every(d => typeof d.oldText !== 'string'),
        sandboxed,
        unsandboxed: toolCall.kind === 'execute' && !sandboxed,
    }
}

/** The command and text in full (scrolling, never cut), then diffs and other arguments. */
export function ApprovalAction({ action }: { action: ReturnType<typeof actionOf> }) {
    const { description, folder, notes, command, texts, diffs, args } = action
    const { sandboxed, unsandboxed, argsRepeat, mcp, target } = action
    return (
        <>
            {mcp && <McpNote target={target} more={args !== '' || texts.length > 0} />}
            {unsandboxed && <p className="saya-approval-note">Runs on your computer</p>}
            {sandboxed && (
                <p className="saya-approval-note">
                    Runs in a sandbox: it can change files in this project and has no network.
                </p>
            )}
            {description && (
                // The model's own words: named, so they are not read as the app's.
                <p className="saya-approval-note">
                    <strong>SAYA says</strong> {description}
                </p>
            )}
            {folder && (
                <p className="saya-approval-note">
                    Runs in <code>{folder}</code>
                </p>
            )}
            {notes.map((note, i) => (
                <p key={i} className="saya-approval-note">
                    {note}
                </p>
            ))}
            {[...(command === undefined ? [] : [command]), ...texts].map((block, i) => (
                <InView key={i} lines={block.split('\n').length}>
                    {/* A block that scrolls has to be reachable from the keyboard. */}
                    {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
                    <pre tabIndex={0} className="saya-code saya-approval-command">
                        {block}
                    </pre>
                </InView>
            ))}
            {diffs.map((d, i) => (
                <InView key={`${d.path}:${i}`}>
                    <DiffView path={d.path} oldText={d.oldText} newText={d.newText} />
                </InView>
            ))}
            {args && (
                <details className="saya-tool-args" open={!argsRepeat}>
                    <summary>Arguments</summary>
                    <InView lines={args.split('\n').length}>
                        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
                        <pre tabIndex={0} className="saya-code">
                            {args}
                        </pre>
                    </InView>
                </details>
            )}
        </>
    )
}
