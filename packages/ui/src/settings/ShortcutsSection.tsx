import type { ShortcutGroup } from '../composer/shortcuts'
import { Group, SettingsPage } from './kit'

/** The same tables the keys are handled from, read-only. */
export function ShortcutsSection({ groups }: { groups: readonly ShortcutGroup[] }) {
    return (
        <SettingsPage title="Shortcuts" description="Keys that work while SAYA is in front.">
            {groups.map(group => (
                <Group key={group.title} title={group.title} card={false}>
                    <dl className="saya-settings-rows saya-keys">
                        {group.rows.map(row => (
                            <div key={row.keys} className="saya-settings-row">
                                <dd>{row.label}</dd>
                                <dt>
                                    <kbd>{row.keys}</kbd>
                                </dt>
                            </div>
                        ))}
                    </dl>
                </Group>
            ))}
        </SettingsPage>
    )
}
