import type { AvailableCommand } from '@saya/acp-client'
import type { SavedPrompt } from '../prompts/model'
import { matchPrompts } from './prompt-matches'
import { activeMention, type ActiveMention } from './mentions'
import { bareName, suggestCommands } from './slash'
import type { SuggestOption } from './SuggestList'
import { useFileSearch, type SearchFiles } from './useFileSearch'

export type Popup =
    | {
          kind: 'slash'
          label: string
          options: SuggestOption[]
          commands: AvailableCommand[]
          /** Listed after the commands: the engine's names come first. */
          prompts: SavedPrompt[]
      }
    | { kind: 'file'; label: string; options: SuggestOption[]; mention: ActiveMention }

type Input = {
    value: string
    caret: number
    commands: readonly AvailableCommand[]
    searchFiles: SearchFiles | undefined
    prompts: readonly SavedPrompt[]
}

/** What the composer suggests now: files for an @word (when the host can search), else commands. */
export function usePopup({
    value,
    caret,
    commands,
    searchFiles,
    prompts,
}: Input): Popup | undefined {
    const mention = searchFiles ? activeMention(value, caret) : undefined
    const paths = useFileSearch(searchFiles, mention?.query)
    if (mention) {
        if (paths.length === 0) return undefined
        const options = paths.map(path => ({ id: path, primary: path }))
        return { kind: 'file', label: 'Files', options, mention }
    }
    const matches = suggestCommands(value, commands)
    const saved = matchPrompts(value, prompts)
    if (matches.length === 0 && saved.length === 0) return undefined
    // The person's own come first: below a long list of commands they are out of sight.
    const own = saved.map(p => ({ id: `prompt:${p.id}`, primary: p.name, group: 'Saved prompts' }))
    const rest = own.length > 0 ? { group: 'Commands' } : {}
    const options = matches.map(c => ({
        id: c.name,
        primary: `/${bareName(c)}`,
        secondary: c.description,
        ...(c.kind === 'skill' ? { group: 'Skills' } : rest),
    }))
    const all = [...own, ...options]
    return { kind: 'slash', label: 'Commands', options: all, commands: matches, prompts: saved }
}
