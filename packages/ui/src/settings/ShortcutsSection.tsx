import type { ShortcutGroup } from '../composer/shortcuts'

/** The same tables the keys are handled from, read-only. */
export function ShortcutsSection({ groups }: { groups: readonly ShortcutGroup[] }) {
    return (
        <>
            {groups.map(group => (
                <section key={group.title} aria-label={group.title}>
                    <h3 className="saya-shortcuts-heading">{group.title}</h3>
                    <dl className="saya-approval-facts">
                        {group.rows.map(row => (
                            <div key={row.keys} className="saya-shortcut-row">
                                <dt>
                                    <kbd>{row.keys}</kbd>
                                </dt>
                                <dd>{row.label}</dd>
                            </div>
                        ))}
                    </dl>
                </section>
            ))}
        </>
    )
}
