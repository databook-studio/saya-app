import type { SetupApiV2 } from '../setup/types'
import { SettingSwitch } from './SettingSwitch'

export const BYPASS_SETTING_HINT =
    'Saya edits files and runs commands without asking you first. Deny rules and privacy rules still apply. Turn on only for folders you trust.'

/** "Allow Bypass permissions in chats": the opt-in, off unless the user turns it on. */
export function BypassSetting(props: { api: SetupApiV2; restart(): void }) {
    return (
        <SettingSwitch
            {...props}
            field="allowBypassInEditors"
            label="Allow Bypass permissions in chats"
            hint={BYPASS_SETTING_HINT}
            danger
        />
    )
}
