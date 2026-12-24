import { useId, useState, type ReactNode } from 'react'
import type { ProviderPreset } from '@saya/acp-client'
import { badgeOf, GROUPS, groupOf, matching } from './model'

export type GalleryProps = {
    providers: readonly ProviderPreset[]
    activeId: string | undefined
    onSelect(provider: ProviderPreset): void
    /** The detected local runtimes, drawn inside the Local group. */
    renderLocal?(query: string): ReactNode
}

function Row({
    provider,
    activeId,
    onSelect,
}: {
    provider: ProviderPreset
    activeId: string | undefined
    onSelect(provider: ProviderPreset): void
}) {
    const badge = badgeOf(provider, activeId)
    const body = (
        <>
            <span className="saya-provider-name">{provider.name}</span>
            {badge && (
                <span
                    className="saya-badge"
                    data-tone={badge.tone === 'neutral' ? undefined : badge.tone}
                >
                    {badge.label}
                </span>
            )}
        </>
    )
    return (
        <li>
            <button type="button" className="saya-provider-row" onClick={() => onSelect(provider)}>
                {body}
            </button>
        </li>
    )
}

function Group({ id, title, children }: { id: string; title: string; children: ReactNode }) {
    return (
        <section aria-labelledby={id} className="saya-provider-group">
            <h3 id={id} className="saya-section-title">
                {title}
            </h3>
            {children}
        </section>
    )
}

/** Every provider the engine knows, in groups, with a search box and one state badge each. */
export function Gallery({ providers, activeId, onSelect, renderLocal }: GalleryProps) {
    const [query, setQuery] = useState('')
    const prefix = useId()
    const found = matching(providers, query)
    return (
        <div className="saya-provider-gallery">
            <input
                type="search"
                className="saya-input"
                aria-label="Search providers"
                placeholder="Search providers"
                value={query}
                spellCheck={false}
                onChange={event => setQuery(event.target.value)}
            />
            {found.length === 0 && !renderLocal && (
                <p className="saya-empty">No provider matches “{query.trim()}”.</p>
            )}
            {GROUPS.map(({ id, title }) => {
                const rows = found.filter(p => groupOf(p) === id)
                const local = id === 'local' && renderLocal !== undefined
                if (rows.length === 0 && !local) return null
                return (
                    <Group key={id} id={`${prefix}-${id}`} title={title}>
                        {rows.length > 0 && (
                            <ul className="saya-provider-list">
                                {rows.map(p => (
                                    <Row
                                        key={p.id}
                                        provider={p}
                                        activeId={activeId}
                                        onSelect={onSelect}
                                    />
                                ))}
                            </ul>
                        )}
                        {local && renderLocal(query)}
                    </Group>
                )
            })}
        </div>
    )
}
