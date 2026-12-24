import * as Popover from '@radix-ui/react-popover'
import { ChevronDown } from 'lucide-react'
import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useRoot } from '../primitives'
import type { SelectOption } from '../state/modes'
import { useModelPrefs } from './model-prefs'
import { ModelGroup } from './ModelRows'
import { buildGroups, selectable, type PickerRow } from './picker-model'
import { useModelFacts, type FactsSource } from './useModelFacts'

/** What the picker needs beyond the session's own options: other providers' models and the switch. */
export interface ModelCatalogue {
    facts: FactsSource
    /** A model of another provider: the provider first, then the model. */
    choose(provider: string, model: string): void
}

export type ModelPopoverProps = {
    model: SelectOption
    /** Present only when this chat can switch provider. */
    provider: SelectOption | undefined
    /** The configured profiles, when the engine offers them; choosing one sets it. */
    profile?: SelectOption | undefined
    onProfile?: ((value: string) => void) | undefined
    /** A turn is running: the provider cannot be switched now. */
    running: boolean
    /** A change waits for the engine to confirm it. */
    busy: boolean
    onModel(value: string): void
    catalogue?: ModelCatalogue | undefined
    /** The button's text (short) and tooltip (full); absent: the model's own name. */
    trigger?: { label: string; title: string } | undefined
    /** The "This chat" section under the list (per-phase models); given a way to close the popover. */
    thisChat?: ((close: () => void) => ReactNode) | undefined
}

const nameOf = (option: SelectOption) =>
    option.options.find(o => o.value === option.currentValue)?.name ?? option.currentValue

/**
 * The model, as a searchable list grouped by provider. The chat's own provider lists the engine's
 * models; each other provider it can switch to lists what the engine knows of it, and choosing
 * one of those switches the provider first. Favourites and hidden models are the app's own.
 */
export function ModelPopover({
    model,
    provider,
    profile,
    onProfile,
    running,
    busy,
    onModel,
    catalogue,
    trigger,
    thisChat,
}: ModelPopoverProps) {
    const container = useRoot()
    const prefs = useModelPrefs()
    const listId = useId()
    const search = useRef<HTMLInputElement>(null)
    const [open, setOpen] = useState(false)
    const [query, setQuery] = useState('')
    const [showHidden, setShowHidden] = useState(false)
    const [cursor, setCursor] = useState<string>()
    const current = provider?.currentValue ?? ''
    const others = provider ? provider.options.map(o => o.value).filter(v => v !== current) : []
    const facts = useModelFacts(catalogue?.facts, provider ? [current, ...others] : [''], open)
    const groups = useMemo(
        () =>
            buildGroups({
                model,
                provider,
                profile,
                facts,
                currentProvider: current,
                favourites: prefs?.favourites ?? new Set(),
                hidden: prefs?.hidden ?? new Set(),
                showHidden,
                query,
            }),
        [
            model,
            provider,
            profile,
            facts,
            current,
            prefs?.favourites,
            prefs?.hidden,
            showHidden,
            query,
        ]
    )
    // Only the provider switch is refused during a turn; the chat's own models stay choosable.
    const off = (row: PickerRow) =>
        running && provider !== undefined && row.kind !== 'profile' && row.provider !== current
    const rows = selectable(groups).filter(r => !off(r))
    const idFor = (row: PickerRow) => `${listId}-${row.key}`
    const active = rows.find(r => idFor(r) === cursor) ?? rows.find(r => r.current) ?? rows[0]
    const shown = new Set(groups.map(g => g.provider))
    const hiddenCount = prefs
        ? [...prefs.hidden].filter(k => shown.has(k.split('/')[0] ?? '')).length
        : 0

    const choose = (row: PickerRow) => {
        if (off(row) || row.current) return setOpen(false)
        setOpen(false)
        if (row.kind === 'profile') onProfile?.(row.id)
        else if (row.provider === current || !catalogue) onModel(row.id)
        else catalogue.choose(row.provider, row.id)
    }
    const move = (to: PickerRow | undefined) => to && setCursor(idFor(to))
    const onKey = (event: KeyboardEvent) => {
        const at = active ? rows.indexOf(active) : -1
        const go = (index: number) => {
            event.preventDefault()
            move(rows[Math.max(0, Math.min(rows.length - 1, index))])
        }
        if (event.key === 'ArrowDown') go(at + 1)
        else if (event.key === 'ArrowUp') go(at - 1)
        else if (event.key === 'Home') go(0)
        else if (event.key === 'End') go(rows.length - 1)
        else if (event.key === 'Enter' && active) {
            event.preventDefault()
            choose(active)
        }
    }

    return (
        <Popover.Root
            open={open}
            onOpenChange={next => {
                setOpen(next)
                if (!next) setQuery('')
            }}
        >
            <Popover.Trigger asChild>
                <button
                    type="button"
                    className="saya-picker-button"
                    aria-label={`Model: ${trigger?.label ?? nameOf(model)}`}
                    title={trigger?.title ?? nameOf(model)}
                    disabled={busy}
                >
                    <span>{trigger?.label ?? nameOf(model)}</span>
                    <ChevronDown size={12} aria-hidden="true" />
                </button>
            </Popover.Trigger>
            <Popover.Portal container={container}>
                <Popover.Content
                    onOpenAutoFocus={event => {
                        event.preventDefault()
                        search.current?.focus()
                    }}
                    className="saya-popover saya-model-popover"
                    align="start"
                    side="top"
                    sideOffset={6}
                    aria-label="Choose a model"
                >
                    <input
                        type="search"
                        role="combobox"
                        className="saya-input"
                        aria-label="Search models"
                        aria-expanded="true"
                        aria-controls={listId}
                        aria-activedescendant={active ? idFor(active) : undefined}
                        placeholder="Search models"
                        value={query}
                        spellCheck={false}
                        ref={search}
                        onChange={event => setQuery(event.target.value)}
                        onKeyDown={onKey}
                    />
                    {running && provider && (
                        <p role="status" className="saya-field-hint">
                            Wait for the turn to finish
                        </p>
                    )}
                    <div
                        id={listId}
                        role="listbox"
                        aria-label="Models"
                        className="saya-model-list-pop"
                    >
                        {groups.map(group => (
                            <ModelGroup
                                key={group.provider}
                                group={group}
                                idFor={idFor}
                                active={active ? idFor(active) : undefined}
                                disabled={off}
                                prefs={prefs}
                                onChoose={choose}
                                onActive={row => move(row)}
                            />
                        ))}
                        {query.trim() !== '' && groups.length === 0 && (
                            <p className="saya-empty">{`No model matches “${query.trim()}”.`}</p>
                        )}
                    </div>
                    {thisChat?.(() => setOpen(false))}
                    {hiddenCount > 0 && (
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="ghost"
                            onClick={() => setShowHidden(s => !s)}
                        >
                            {showHidden ? 'Hide hidden' : `Show hidden (${hiddenCount})`}
                        </button>
                    )}
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>
    )
}
