import { Group, SettingsPage } from '../settings/kit'
import { CheckNotice, keyProblem } from './CheckNotice'
import { ConnectionFields } from './ConnectionFields'
import { cloudNeedsKey } from './cloud'
import { KeyPanel } from './KeyPanel'
import { ModelPicker } from './ModelPicker'
import { ProviderStatus, type Outcome } from './ProviderStatus'
import { RemoveProvider } from './RemoveProvider'
import type { Choice, ProfileDraft } from './types'
import { useKeyFocus } from './useKeyFocus'
import { useCandidate, type CandidateProps } from './useCandidate'

export type DetailProps = CandidateProps & {
    onBack(): void
    onUse(choice: Choice): void
    /** Offered only where profiles are: keeps this provider and model under a name of its own. */
    onSaveAsProfile?: ((draft: ProfileDraft) => void) | undefined
    /** What the engine reports about this provider when it is the one in use. */
    status?:
        | {
              active: boolean
              endpointHost?: string | undefined
              hasKey?: boolean | undefined
              keySource?: string | undefined
              keyName?: string | undefined
          }
        | undefined
    /** What the last test of it said. */
    onTested?(outcome: Outcome): void
}

/** One provider: how it stands, its key, address and model, and "Use this provider". */
export function Detail(props: DetailProps) {
    const { provider, onBack, onUse, onSaveAsProfile, status, onTested } = props
    const c = useCandidate({
        ...props,
        engineKey: { source: status?.keySource, name: status?.keyName },
    })
    useKeyFocus(c)
    const active = status?.active ?? provider.connection?.active === true
    // A key of a provider that is not in use leaves with the provider, at the bottom.
    const removable = c.key.stored && !active

    // Nothing to change: the provider and model are the ones in use, and no address or key is new.
    const asIs =
        active &&
        !c.key.replacing &&
        !c.key.input.hasKey &&
        c.address === (props.prefill?.baseUrl ?? '') &&
        c.label === (props.prefill?.label ?? '') &&
        c.model === props.activeModel
    const why =
        c.ready || asIs
            ? undefined
            : !c.key.ready
              ? 'Add a key to use this provider.'
              : c.model.trim() === ''
                ? 'Pick a model to use this provider.'
                : c.reachable
                  ? undefined
                  : 'Fill in the connection details above.'
    const use = async () => {
        const choice = await c.choose()
        if (choice) onUse(choice)
    }
    const asProfile = async () => {
        const draft = await c.draft()
        if (draft) onSaveAsProfile?.(draft)
    }

    return (
        <SettingsPage
            title={provider.name}
            description="How SAYA reaches it, and the model it answers with."
            back={{ to: 'Providers', onBack }}
            footer={
                <div className="saya-actions">
                    {asIs ? (
                        <p className="saya-help">In use for new chats.</p>
                    ) : (
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="primary"
                            disabled={!c.ready}
                            onClick={() => void use()}
                        >
                            Use this provider
                        </button>
                    )}
                    {onSaveAsProfile && (
                        <button
                            type="button"
                            className="saya-btn"
                            disabled={!c.ready}
                            onClick={() => void asProfile()}
                        >
                            Add to saved models…
                        </button>
                    )}
                    {why && <p className="saya-help">{why}</p>}
                </div>
            }
        >
            <ProviderStatus
                candidate={c}
                active={active}
                host={status?.endpointHost}
                engineHasKey={status?.hasKey}
                onTested={onTested}
            />
            <Group title="Key" card={false}>
                {(!c.cloud || cloudNeedsKey(provider, c.route)) && (
                    <KeyPanel
                        provider={provider}
                        keys={c.keys}
                        keyName={c.keyName}
                        state={c.key}
                        busy={c.busy}
                        removeHere={!removable}
                        onSave={() => void c.save()}
                        problem={keyProblem(c) ? <CheckNotice candidate={c} /> : undefined}
                    />
                )}
                {!keyProblem(c) && <CheckNotice candidate={c} />}
            </Group>
            <ConnectionFields candidate={c} />
            <Group title="Which model" card={false}>
                <ModelPicker
                    provider={provider}
                    model={c.model}
                    onModel={c.setModel}
                    models={c.models}
                />
            </Group>
            {removable && <RemoveProvider candidate={c} onRemoved={onBack} />}
        </SettingsPage>
    )
}
