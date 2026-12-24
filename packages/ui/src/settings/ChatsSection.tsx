import type { SessionMode } from '@saya/acp-client'
import type { SelectOption } from '../state/modes'
import { Field } from './fields'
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
    return (
        <>
            <p className="saya-field-hint">
                New chats start in the mode and model chosen here. Every action that changes a file
                or runs a command still asks you first.
            </p>
            <Field label="Permission mode" hint={modes.length === 0 ? NOT_YET : undefined}>
                <select
                    value={settings.defaultMode ?? ''}
                    disabled={modes.length === 0}
                    onChange={event => onChange({ defaultMode: event.target.value || undefined })}
                >
                    <option value="">The engine's choice</option>
                    {modes.map(mode => (
                        <option key={mode.id} value={mode.id} title={mode.description ?? undefined}>
                            {mode.name}
                        </option>
                    ))}
                </select>
            </Field>
            <Field
                label="Model"
                hint={!model && !none ? 'The engine has no model choice.' : undefined}
            >
                <select
                    value={settings.defaultModel ?? ''}
                    disabled={!model}
                    onChange={event => onChange({ defaultModel: event.target.value || undefined })}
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
                </select>
            </Field>
            <Field
                label="Reasoning effort"
                hint={
                    effort
                        ? undefined
                        : 'Shown when the chosen model has the control. Open a chat with such a model first.'
                }
            >
                <select
                    value={settings.defaultEffort ?? ''}
                    disabled={!effort}
                    onChange={event => onChange({ defaultEffort: event.target.value || undefined })}
                >
                    <option value="">The engine's choice</option>
                    {effort?.options.map(choice => (
                        <option key={choice.value} value={choice.value}>
                            {choice.name}
                        </option>
                    ))}
                </select>
            </Field>
            {titles && (
                <div className="saya-field">
                    <label className="saya-field-main">
                        <span className="saya-field-label">Short chat titles</span>
                        <input
                            type="checkbox"
                            role="switch"
                            checked={settings.shortTitles}
                            onChange={event => onChange({ shortTitles: event.target.checked })}
                        />
                    </label>
                    <p className="saya-field-hint">
                        One small extra model request for each new chat. A name you give always
                        wins.
                    </p>
                    {settings.shortTitles !== titles.inUse && (
                        <p className="saya-field-hint" role="status">
                            Applies when the engine next starts.
                            {titles.restart && ' Restarting stops a reply that is running.'}
                        </p>
                    )}
                    {settings.shortTitles !== titles.inUse && titles.restart && (
                        <button type="button" className="saya-btn" onClick={titles.restart}>
                            Restart the engine now
                        </button>
                    )}
                </div>
            )}
        </>
    )
}
