import type { AvailableCommand } from '@saya/acp-client'
import { activeMention, type ActiveMention } from './mentions'
import { bareName, suggestCommands } from './slash'
import type { SuggestOption } from './SuggestList'
import { useFileSearch, type SearchFiles } from './useFileSearch'

export type Popup =
    | { kind: 'slash'; label: string; options: SuggestOption[]; commands: AvailableCommand[] }
    | { kind: 'file'; label: string; options: SuggestOption[]; mention: ActiveMention }

type Input = {
    value: string
    caret: number
    commands: readonly AvailableCommand[]
    searchFiles: SearchFiles | undefined
}

/** What the composer suggests now: files for an @word (when the host can search), else commands. */
export function usePopup({ value, caret, commands, searchFiles }: Input): Popup | undefined {
    const mention = searchFiles ? activeMention(value, caret) : undefined
    const paths = useFileSearch(searchFiles, mention?.query)
    if (mention) {
        if (paths.length === 0) return undefined
        const options = paths.map(path => ({ id: path, primary: path }))
        return { kind: 'file', label: 'Files', options, mention }
    }
    const matches = suggestCommands(value, commands)
    if (matches.length === 0) return undefined
    const options = matches.map(c => ({
        id: c.name,
        primary: `/${bareName(c)}`,
        secondary: c.description,
        ...(c.kind === 'skill' ? { group: 'Skills' } : {}),
    }))
    return { kind: 'slash', label: 'Commands', options, commands: matches }
}
