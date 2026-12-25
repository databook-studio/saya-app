import type { AvailableCommand } from '@saya/acp-client'

const MAX_SUGGESTIONS = 8

/** A command name without its slash, however the engine spelled it. */
export const bareName = (command: AvailableCommand): string => command.name.replace(/^\/+/, '')

/** The draft with `/name` in front; a command already there is replaced. */
export function withCommand(draft: string, name: string): string {
    const rest = draft.replace(/^\s*\/\S*/, '').replace(/^\s+/, '')
    return `/${name} ${rest}`
}

/** What choosing a command puts in the composer. */
export const commandInsert = (command: AvailableCommand): string => `/${bareName(command)} `

/**
 * Commands to suggest while the draft is a single slash word ("/mo"). The engine's list is
 * the only source; nothing is invented, and a draft with text after the word gets none.
 */
export function suggestCommands(
    draft: string,
    commands: readonly AvailableCommand[]
): AvailableCommand[] {
    const match = /^\/(\S*)$/.exec(draft)
    if (!match) return []
    const query = (match[1] ?? '').toLowerCase()
    const found = commands.filter(c => bareName(c).toLowerCase().startsWith(query))
    // Commands and skills are bounded apart: a long command list never hides the skills.
    return [
        ...found.filter(c => c.kind !== 'skill').slice(0, MAX_SUGGESTIONS),
        ...found.filter(c => c.kind === 'skill').slice(0, MAX_SUGGESTIONS),
    ]
}

/** The engine's input hint for a command that was just inserted and not yet typed after. */
export function hintFor(draft: string, commands: readonly AvailableCommand[]): string | undefined {
    const match = /^\/(\S+) $/.exec(draft)
    if (!match) return undefined
    return commands.find(c => bareName(c) === match[1])?.inputHint
}

/** The commands that work on a folder; a chat without one has nothing for them to act on. */
export function offered(
    commands: readonly AvailableCommand[],
    noFolder: boolean
): readonly AvailableCommand[] {
    return noFolder ? commands.filter(c => !['commit', 'pr'].includes(bareName(c))) : commands
}
