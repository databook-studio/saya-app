import { CopiesGroup, type CopiesApi } from './CopiesGroup'
import type { SessionMode } from '@saya/acp-client'
import type { SelectOption } from '../state/modes'
import { Group, Row, SelectRow, SettingsPage, SwitchRow } from './kit'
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
    copies?: CopiesApi | undefined
}

const NOT_YET = 'Open a chat once to see the choices here.'

/** Starting values for new chats. The lists are the engine's; nothing here is made up. */
export function ChatsSection({ settings, choices, onChange, titles, copies }: Props) {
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
                    <option value="">Default</option>
                    {modes.map(mode => (
                        <option key={mode.id} value={mode.id} title={mode.description ?? undefined}>
                            {mode.name}
                        </option>
                    ))}
                </SelectRow>
                <SelectRow
                    label="Model"
                    help={
                        model
                            ? 'Default is the model set on the Models page.'
                            : none
                              ? undefined
                              : 'There is no model choice here.'
                    }
                    value={settings.defaultModel ?? ''}
                    disabled={!model}
                    onChange={value => onChange({ defaultModel: value || undefined })}
                >
                    <option value="">Default</option>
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
                    <option value="">Default</option>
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
                    />
                    {changed && (
                        <Row
                            label="Restart to apply"
                            help="Restarting stops a reply that is running."
                        >
                            {titles.restart && (
                                <button type="button" className="saya-btn" onClick={titles.restart}>
                                    Restart now
                                </button>
                            )}
                        </Row>
                    )}
                </Group>
            )}
            {copies && <CopiesGroup api={copies} />}
        </SettingsPage>
    )
}
