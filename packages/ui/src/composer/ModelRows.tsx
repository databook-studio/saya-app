import { Check, Eye, EyeOff, Star } from 'lucide-react'
import type { ModelPrefs } from './model-prefs'
import type { PickerGroup, PickerRow } from './picker-model'

type Props = {
    group: PickerGroup
    idFor(row: PickerRow): string
    active: string | undefined
    /** A row that cannot be chosen now (another provider while a turn runs). */
    disabled(row: PickerRow): boolean
    prefs: ModelPrefs | undefined
    onChoose(row: PickerRow): void
    onActive(row: PickerRow): void
}

function Row({
    row,
    id,
    active,
    off,
    prefs,
    onChoose,
    onActive,
}: {
    row: PickerRow
    id: string
    active: boolean
    off: boolean
    prefs: ModelPrefs | undefined
    onChoose(): void
    onActive(): void
}) {
    return (
        <div
            className="saya-model-row"
            data-active={active || undefined}
            data-hidden={row.hidden || undefined}
        >
            <div
                id={id}
                role="option"
                aria-selected={row.current}
                aria-disabled={off || undefined}
                className="saya-model-option"
                tabIndex={-1}
                onMouseDown={event => event.preventDefault()}
                onMouseMove={off ? undefined : onActive}
                onClick={off ? undefined : onChoose}
                onKeyDown={event => {
                    if (!off && (event.key === 'Enter' || event.key === ' ')) onChoose()
                }}
            >
                <span className="saya-model-check" aria-hidden="true">
                    {row.current && <Check size={12} />}
                </span>
                <span className="saya-model-name">{row.label}</span>
                {row.badges.map(fact => (
                    <span key={fact} className="saya-badge">
                        {fact}
                    </span>
                ))}
            </div>
            {prefs && row.kind !== 'profile' && (
                <>
                    <button
                        type="button"
                        className="saya-model-act"
                        aria-label={`Favourite ${row.label}`}
                        aria-pressed={row.favourite}
                        onClick={() => prefs.toggleFavourite(row.key)}
                    >
                        <Star
                            size={12}
                            fill={row.favourite ? 'currentColor' : 'none'}
                            aria-hidden="true"
                        />
                    </button>
                    {row.hidden ? (
                        <button
                            type="button"
                            className="saya-model-act"
                            aria-label={`Unhide ${row.label}`}
                            onClick={() => prefs.toggleHidden(row.key)}
                        >
                            <Eye size={12} aria-hidden="true" />
                        </button>
                    ) : (
                        !row.current && (
                            <button
                                type="button"
                                className="saya-model-act"
                                aria-label={`Hide ${row.label}`}
                                onClick={() => prefs.toggleHidden(row.key)}
                            >
                                <EyeOff size={12} aria-hidden="true" />
                            </button>
                        )
                    )}
                </>
            )}
        </div>
    )
}

/** One provider's models: a labelled group, or why it has none to show yet. */
export function ModelGroup({ group, idFor, active, disabled, prefs, onChoose, onActive }: Props) {
    return (
        <div role="group" aria-label={group.name} className="saya-model-group">
            <h4 className="saya-model-group-name">{group.name}</h4>
            {group.status === 'loading' && <p className="saya-empty">Loading models…</p>}
            {group.status === 'none' && (
                <p className="saya-empty">{`No model list for ${group.name}.`}</p>
            )}
            {group.rows.map(row => (
                <Row
                    key={row.key}
                    row={row}
                    id={idFor(row)}
                    active={idFor(row) === active}
                    off={disabled(row)}
                    prefs={prefs}
                    onChoose={() => onChoose(row)}
                    onActive={() => onActive(row)}
                />
            ))}
        </div>
    )
}
