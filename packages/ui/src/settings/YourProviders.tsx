import { ChevronRight, Plug } from 'lucide-react'
import type { ProviderPreset, SetupStatus } from '@saya/acp-client'
import type { Outcome } from '../providers/ProviderStatus'
import { EmptyState, StatusText } from './kit'
import { cardStatus, inUse, keyPlace } from './provider-card'

type Props = {
    providers: readonly ProviderPreset[]
    status: SetupStatus | undefined
    tested: ReadonlyMap<string, Outcome>
    onOpen(provider: ProviderPreset): void
}

/** One card for each provider that is set up: how it stands, where its key is, what it uses. */
export function YourProviders({ providers, status, tested, onOpen }: Props) {
    if (providers.length === 0)
        return (
            <EmptyState icon={Plug} title="No provider yet.">
                Providers you add appear here. SAYA needs one before it can answer you.
            </EmptyState>
        )
    return (
        <ul className="saya-settings-rows" aria-label="Your providers">
            {providers.map(p => {
                const { tone, words } = cardStatus(p, status, tested.get(p.id))
                const active = inUse(p, status)
                return (
                    <li key={p.id}>
                        <button
                            type="button"
                            className="saya-provider-card"
                            data-return={p.id}
                            onClick={() => onOpen(p)}
                        >
                            <span className="saya-settings-row-main">
                                <span className="saya-actions">
                                    <span className="saya-label saya-provider-name">{p.name}</span>
                                    {active && (
                                        <span className="saya-badge" data-tone="success">
                                            In use
                                        </span>
                                    )}
                                </span>
                                <span className="saya-actions">
                                    <StatusText tone={tone}>{words}</StatusText>
                                    <span className="saya-help">{keyPlace(p, status)}</span>
                                    {active && status?.model && (
                                        <span className="saya-help saya-mono">{status.model}</span>
                                    )}
                                </span>
                            </span>
                            <ChevronRight size={16} aria-hidden="true" />
                        </button>
                    </li>
                )
            })}
        </ul>
    )
}
