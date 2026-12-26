import { Fragment, type KeyboardEvent } from 'react'
import { ICONS, type Section, type SectionGroup } from './sections'

export const tabId = (name: Section) => `saya-settings-tab-${name}`

type Props = {
    groups: readonly SectionGroup[]
    current: Section
    /** The page asked for; `open` is false when the arrows only move along the list. */
    onSelect(name: Section, open: boolean): void
}

/** The list of pages: one tab list, with a small heading over each group. */
export function SettingsNav({ groups, current, onSelect }: Props) {
    const all = groups.flatMap(g => g.sections)
    const move = (event: KeyboardEvent, from: Section) => {
        const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
        if (step === 0) return
        event.preventDefault()
        const next = all[(all.indexOf(from) + step + all.length) % all.length]!
        onSelect(next, false)
        document.getElementById(tabId(next))?.focus()
    }
    return (
        <div role="tablist" aria-orientation="vertical" className="saya-settings-tabs">
            {groups.map(group => (
                <Fragment key={group.title}>
                    <div role="presentation" aria-hidden="true" className="saya-settings-group">
                        {group.title}
                    </div>
                    {group.sections.map(name => {
                        const Icon = ICONS[name]
                        return (
                            <button
                                key={name}
                                id={tabId(name)}
                                type="button"
                                role="tab"
                                aria-selected={current === name}
                                aria-controls="saya-settings-panel"
                                tabIndex={current === name ? 0 : -1}
                                onClick={() => onSelect(name, true)}
                                onKeyDown={event => move(event, name)}
                            >
                                <Icon size={16} aria-hidden="true" />
                                {name}
                            </button>
                        )
                    })}
                </Fragment>
            ))}
        </div>
    )
}
