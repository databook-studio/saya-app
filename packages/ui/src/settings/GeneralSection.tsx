import { machineWords } from '../utils/platform'
import { Group, SelectRow, SettingsPage, SwitchRow } from './kit'
import { ReachSettings, type ReachHost } from './ReachSettings'
import { TEXT_SIZES, type AppSettings, type ThemeChoice } from './settings-store'

type Props = {
    settings: AppSettings
    onChange: (patch: Partial<AppSettings>) => void
    /** Absent when the host cannot show notifications. */
    canNotify: boolean
    /** Absent when the host cannot hold a power assertion. */
    canKeepAwake: boolean
    /** Absent when the host has no menu-bar icon. */
    canTray: boolean
    /** Absent when the host cannot read pull requests. */
    canCheckPrs: boolean
    /** Absent when the host has no system-wide shortcut or login entry. */
    reach?: ReachHost | undefined
}

const THEMES: readonly { value: ThemeChoice; label: string }[] = [
    { value: 'system', label: 'Follow the system' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
]

export function GeneralSection(props: Props) {
    const { settings, onChange, canNotify, canKeepAwake, canTray, canCheckPrs } = props
    const words = machineWords()
    const background = canNotify || canKeepAwake || canTray
    return (
        <SettingsPage title="General" description="How SAYA looks and behaves on this computer.">
            <Group title="Appearance">
                <SelectRow
                    label="Theme"
                    value={settings.theme}
                    onChange={theme => onChange({ theme: theme as ThemeChoice })}
                >
                    {THEMES.map(t => (
                        <option key={t.value} value={t.value}>
                            {t.label}
                        </option>
                    ))}
                </SelectRow>
                <SelectRow
                    label="Text size"
                    value={settings.textSize}
                    onChange={size => onChange({ textSize: Number(size) })}
                >
                    {TEXT_SIZES.map(size => (
                        <option key={size} value={size}>
                            {size === 100 ? '100% (default)' : `${size}%`}
                        </option>
                    ))}
                </SelectRow>
            </Group>
            {background && (
                <Group title="While chats run">
                    {canNotify && (
                        <SwitchRow
                            label="Notifications"
                            help="When a chat you are not looking at finishes or needs approval. The message never includes the chat's text."
                            checked={settings.notifications}
                            onChange={notifications => onChange({ notifications })}
                        />
                    )}
                    {canKeepAwake && (
                        <SwitchRow
                            label={`Keep the ${words.machine} awake while a chat runs`}
                            help={`Stops the ${words.machine} sleeping on its own until no chat is running.`}
                            checked={settings.keepAwake}
                            onChange={keepAwake => onChange({ keepAwake })}
                        />
                    )}
                    {canTray && (
                        <SwitchRow
                            label={`Show SAYA in the ${words.tray}`}
                            help="Shows when a chat is running or needs you, with a menu to start or stop chats."
                            checked={settings.menuBarIcon}
                            onChange={menuBarIcon => onChange({ menuBarIcon })}
                        />
                    )}
                </Group>
            )}
            <Group title="Chats and folders">
                <SwitchRow
                    label="Reopen the last chat on launch"
                    checked={settings.restoreLastChat}
                    onChange={restoreLastChat => onChange({ restoreLastChat })}
                />
                <SwitchRow
                    label="Suggest things to start with"
                    help="Shown on an empty chat until you type."
                    checked={settings.startSuggestions}
                    onChange={startSuggestions => onChange({ startSuggestions })}
                />
                {canCheckPrs && (
                    <SwitchRow
                        label="Check pull requests on GitHub"
                        help="SAYA asks GitHub, through the GitHub CLI, for the branch's pull request: when a chat opens, when you return and once a minute."
                        checked={settings.checkPullRequests}
                        onChange={checkPullRequests => onChange({ checkPullRequests })}
                    />
                )}
            </Group>
            {props.reach && (
                <ReachSettings
                    host={props.reach}
                    tray={
                        canTray
                            ? {
                                  shown: settings.menuBarIcon,
                                  show: () => onChange({ menuBarIcon: true }),
                              }
                            : undefined
                    }
                />
            )}
        </SettingsPage>
    )
}
