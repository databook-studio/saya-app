export interface SuggestOption {
    id: string
    primary: string
    secondary?: string
    /** Options that share a group are listed together under its name. */
    group?: string
}

type Props = {
    /** Prefix for the option ids; the textarea points at the active one. */
    listId: string
    label: string
    options: readonly SuggestOption[]
    active: number
    onPick: (index: number) => void
}

/** Runs of neighbouring options with the same group, keeping each option's index. */
function sections(options: readonly SuggestOption[]) {
    const out: { group: string | undefined; rows: [SuggestOption, number][] }[] = []
    options.forEach((option, i) => {
        const last = out.at(-1)
        if (last && last.group === option.group) last.rows.push([option, i])
        else out.push({ group: option.group, rows: [[option, i]] })
    })
    return out
}

/** The popup above the composer: a listbox whose active option the textarea announces. */
export function SuggestList({ listId, label, options, active, onPick }: Props) {
    const item = ([option, i]: [SuggestOption, number]) => (
        <li
            key={option.id}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            className="saya-suggest-item"
            data-active={i === active}
            ref={el => {
                if (i === active) el?.scrollIntoView?.({ block: 'nearest' })
            }}
            onMouseDown={event => {
                event.preventDefault()
                onPick(i)
            }}
        >
            <span className="saya-mono saya-suggest-primary">{option.primary}</span>
            {option.secondary && <span className="saya-suggest-meta">{option.secondary}</span>}
        </li>
    )
    return (
        <ul id={listId} role="listbox" aria-label={label} className="saya-suggest">
            {sections(options).map(({ group, rows }) =>
                group === undefined ? (
                    rows.map(item)
                ) : (
                    <li key={`group-${group}`} role="presentation">
                        <span className="saya-suggest-group" aria-hidden="true">
                            {group}
                        </span>
                        <ul role="group" aria-label={group}>
                            {rows.map(item)}
                        </ul>
                    </li>
                )
            )}
        </ul>
    )
}
