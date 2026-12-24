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
    /** What the engine found wrong, shown on the first step. */
    problems?: string[]
    hosts?: LocalHosts
    /** The key is stored and the settings are written; the owner restarts the engine. */
    onSaved(): void
    onDone(): void
    onSkip?(): void
    /** From a failed test: go back to the settings. */
    onChange?(): void
}

/** Choose a provider (gallery and its page) → review the change → save → test. */
export function SetupFlow(props: SetupFlowProps) {
    const {
        api,
        keys,
        startAt = 'provider',
        problems,
        hosts,
        onSaved,
        onDone,
        onSkip,
        onChange,
    } = props
    const testing = startAt === 'test'
    return (
        <section className="saya-setup" aria-label="Set up SAYA">
            <h2>{testing ? 'Test the connection' : 'Choose a provider'}</h2>
            <CommandsNote />
            {testing ? (
                <TestStep api={api} onDone={onDone} onChange={onChange} />
            ) : (
                <ProvidersFlow
                    api={api}
                    keys={keys}
                    hosts={hosts}
                    problems={problems}
                    onSaved={onSaved}
                    onSkip={onSkip}
                />
            )}
        </section>
    )
}
