import type { SetupCheck } from '@saya/acp-client'
import { ProvidersFlow } from '../providers/ProvidersFlow'
import { CommandsNote } from '../settings/CommandsNote'
import type { LocalHosts } from '../providers/types'
import { TestStep } from './TestStep'
import type { ProviderKeys, SetupApi } from './types'

export type SetupFlowProps = {
    api: SetupApi
    keys: ProviderKeys
    /** `test`: the settings are saved and the engine has restarted; only the check remains. */
    startAt?: 'provider' | 'test'
    /** For the test: what the service was called when it was set up. */
    name?: string | undefined
    /** What the engine found wrong, shown on the first step. */
    problems?: string[]
    hosts?: LocalHosts
    /** The key is stored and the settings are written; the owner restarts the engine. */
    onSaved(name: string): void
    onDone(): void
    onSkip?(): void
    /** From a failed test: go back to the settings. */
    onChange?(failed: SetupCheck): void
    /** Back from a failed test: open the provider in use with what was said. */
    failed?: SetupCheck | undefined
}

const welcome = (
    <div className="saya-setup-welcome">
        <p className="saya-help">
            SAYA helps with code and with everyday work. SAYA needs an AI model to work. Pick the
            service you have a key for, or a model running on this computer. You can change this
            later in Settings.
        </p>
        <CommandsNote />
    </div>
)

/** The same three steps as Settings, then a test of what was saved. */
export function SetupFlow(props: SetupFlowProps) {
    const { api, keys, startAt = 'provider', problems, hosts, name } = props
    const { onSaved, onDone, onSkip, onChange, failed } = props
    return (
        <section className="saya-setup" aria-label="Set up SAYA">
            {startAt === 'test' ? (
                <TestStep api={api} name={name} onDone={onDone} onChange={onChange} />
            ) : (
                <ProvidersFlow
                    api={api}
                    keys={keys}
                    hosts={hosts}
                    problems={problems}
                    welcome={welcome}
                    onSaved={choice => onSaved(choice.label ?? choice.provider.name)}
                    onSkip={onSkip}
                    failed={failed}
                />
            )}
        </section>
    )
}
