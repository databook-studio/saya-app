import { ChevronDown } from 'lucide-react'
import { effortOption, modelOption, profileOption, providerOption } from '../state/modes'
import type { SessionView } from '../state/types'
import { ModelPopover, type ModelCatalogue, type ModelPopoverProps } from './ModelPopover'

type Props = {
    session: SessionView
    onModel: (value: string) => void
    /** Absent: the profiles are not offered even if the engine lists them. */
    onProfile?: ((value: string) => void) | undefined
    /** Absent: the effort picker is not shown (the host cannot set it). */
    onEffort?: ((value: string) => void) | undefined
    /** Other providers' models and the provider switch. Absent: only the chat's own models. */
    models?: ModelCatalogue | undefined
    /** The "This chat" section of the popover: the model of each phase. */
    thisChat?: ModelPopoverProps['thisChat']
}

/** `vendor/name` reads as `name`: the vendor is in the tooltip and the list. */
export const shortModel = (id: string): string => id.slice(id.lastIndexOf('/') + 1) || id

/**
 * The model and the reasoning effort, drawn in the composer's input row right before Send. The
 * button names the model (with the profile in front when one serves the chat) and opens the list;
 * the effort select appears only when the engine offers `effort` for this model.
 */
export function ModelControl({ session, onModel, onProfile, onEffort, models, thisChat }: Props) {
    const model = modelOption(session.configOptions)
    if (!model) return null
    const profile = onProfile ? profileOption(session.configOptions) : undefined
    const effort = onEffort && effortOption(session.configOptions)
    const busy = session.settingsPending
    const current = model.options.find(o => o.value === model.currentValue)
    const full = current?.name ?? model.currentValue
    const profileName = profile?.options.find(o => o.value === profile.currentValue)?.name
    const label = `${profileName ? `${profileName} · ` : ''}${shortModel(full)}`
    return (
        <span className="saya-model-control">
            <ModelPopover
                model={model}
                provider={providerOption(session.configOptions)}
                profile={profile}
                onProfile={onProfile}
                running={session.turn.status !== 'idle'}
                busy={busy}
                onModel={onModel}
                catalogue={models}
                thisChat={thisChat}
                trigger={{ label, title: profileName ? `${profileName} · ${full}` : full }}
            />
            {effort && (
                <span className="saya-picker">
                    <select
                        aria-label="Reasoning effort"
                        value={effort.currentValue}
                        disabled={busy}
                        onChange={event => onEffort(event.target.value)}
                    >
                        {effort.options.map(choice => (
                            <option
                                key={choice.value}
                                value={choice.value}
                                title={choice.description}
                            >
                                {choice.name}
                            </option>
                        ))}
                    </select>
                    <ChevronDown size={12} aria-hidden="true" />
                </span>
            )}
        </span>
    )
}
