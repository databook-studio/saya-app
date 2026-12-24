import type { SessionMode } from '@saya/acp-client'
import type { SelectOption } from '../state/modes'
import { Group, SelectRow, SettingsPage, SwitchRow } from './kit'
import type { AppSettings } from './settings-store'

export interface ChatChoices {
    /** The modes the engine reported, without any that would skip an approval. */
    modes: readonly SessionMode[]
    /** The engine's `model` option, when it has one. */
    model: SelectOption | undefined
    /** The engine's `effort` option: only some models have it, so it may be missing. */
    effort?: SelectOption | undefined
}

type Props = {
    settings: AppSettings
    choices: ChatChoices
    onChange: (patch: Partial<AppSettings>) => void
    /** What the running engine was started with, and how to start it again. */
    titles?: { inUse: boolean; restart?: (() => void) | undefined } | undefined
}

const NOT_YET = 'Open a chat once and the engine will tell this page what it offers.'

/** Starting values for new chats. The lists are the engine's; nothing here is made up. */
export function ChatsSection({ settings, choices, onChange, titles }: Props) {
    const { modes, model, effort } = choices
    const none = modes.length === 0 && !model
    const changed = titles !== undefined && settings.shortTitles !== titles.inUse
    return (
        <SettingsPage title="Chats" description="What a new chat starts with.">
            <Group
                title="New chats"
                description="Every action that changes a file or runs a command still asks you first."
            >
                <SelectRow
                    label="Permission mode"
                    help={modes.length === 0 ? NOT_YET : undefined}
                    value={settings.defaultMode ?? ''}
                    disabled={modes.length === 0}
                    onChange={value => onChange({ defaultMode: value || undefined })}
                >
                    <option value="">The engine's choice</option>
                    {modes.map(mode => (
                        <option key={mode.id} value={mode.id} title={mode.description ?? undefined}>
                            {mode.name}
                        </option>
                    ))}
                </SelectRow>
                <SelectRow
                    label="Model"
                    help={!model && !none ? 'The engine has no model choice.' : undefined}
                    value={settings.defaultModel ?? ''}
                    disabled={!model}
                    onChange={value => onChange({ defaultModel: value || undefined })}
                >
                    <option value="">The engine's choice</option>
                    {model?.options
                        .filter(c => c.facts?.chat !== false || c.value === settings.defaultModel)
                        .map(choice => (
                            <option key={choice.value} value={choice.value}>
                                {choice.facts?.chat === false
                                    ? `${choice.name} (cannot chat)`
                                    : choice.name}
                            </option>
                        ))}
                </SelectRow>
                <SelectRow
                    label="Reasoning effort"
                    help={
                        effort
                            ? undefined
                            : 'Only some models have this. Open a chat with such a model first.'
                    }
                    value={settings.defaultEffort ?? ''}
                    disabled={!effort}
                    onChange={value => onChange({ defaultEffort: value || undefined })}
                >
                    <option value="">The engine's choice</option>
                    {effort?.options.map(choice => (
                        <option key={choice.value} value={choice.value}>
                            {choice.name}
                        </option>
                    ))}
                </SelectRow>
            </Group>
            {titles && (
                <Group title="Chat list">
                    <SwitchRow
                        label="Short chat titles"
                        help="One small extra model request for each new chat. A name you give always wins."
                        checked={settings.shortTitles}
                        onChange={shortTitles => onChange({ shortTitles })}
                        extra={
                            changed && (
                                <>
                                    <p className="saya-help" role="status">
                                        Applies when the engine next starts.
                                        {titles.restart &&
                                            ' Restarting stops a reply that is running.'}
                                    </p>
                                    {titles.restart && (
                                        <button
                                            type="button"
                                            className="saya-btn"
                                            onClick={titles.restart}
                                        >
                                            Restart the engine now
                                        </button>
                                    )}
                                </>
                            )
                        }
                    />
                </Group>
            )}
        </SettingsPage>
    )
}
