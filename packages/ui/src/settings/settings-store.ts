import { isBypassId } from '../state/modes'
import { loopbackBaseUrl } from '../setup/key-name'
import { PersistedStore, type Persistence } from '../state/persisted'

export type ThemeChoice = 'system' | 'light' | 'dark'

/** The user's preferences. They only choose among things the engine offers; none skips an approval. */
export interface AppSettings {
    theme: ThemeChoice
    /** Text and layout size, as a percentage: 80 to 160 in steps of 10. */
    textSize: number
    /** Native notifications for chats that finish or need approval out of view. */
    notifications: boolean
    /** Bring the last chat back on launch. */
    restoreLastChat: boolean
    /** Look for a newer version of the app at start and once a day. */
    checkUpdates: boolean
    /** Keep the Mac awake while a chat runs. */
    keepAwake: boolean
    /** A few things to start with on the empty screen. */
    startSuggestions: boolean
    /** Ask GitHub for the branch's pull request by itself. Off until the user turns it on. */
    checkPullRequests: boolean
    /** Ask the engine for a short written title per new chat. Read when the engine starts. */
    shortTitles: boolean
    /** Whether the model may set reminders when asked. */
    modelReminders: boolean
    /** Show the menu-bar icon (where the host has one). */
    menuBarIcon: boolean
    /** A mode id new chats start in. Never a bypass mode; applied only if the engine offers it. */
    defaultMode: string | undefined
    /** A model value new chats start with. Applied only if the engine offers it. */
    defaultModel: string | undefined
    /** A reasoning effort new chats start with. Applied only if the model offers it. */
    defaultEffort: string | undefined
    /** Extra hosts (http or https addresses) to look for local model runtimes on. At most four. */
    localHosts: string[]
    /** Models starred in the composer's picker, as `provider/model`. Kept here, never sent to the engine. */
    favouriteModels: string[]
    /** Models left out of the picker, as `provider/model`. The engine still offers them. */
    hiddenModels: string[]
}

export const DEFAULT_SETTINGS: AppSettings = {
    theme: 'system',
    textSize: 100,
    notifications: true,
    restoreLastChat: true,
    checkUpdates: true,
    keepAwake: true,
    startSuggestions: true,
    checkPullRequests: false,
    menuBarIcon: true,
    shortTitles: true,
    modelReminders: true,
    defaultMode: undefined,
    defaultModel: undefined,
    defaultEffort: undefined,
    localHosts: [],
    favouriteModels: [],
    hiddenModels: [],
}

export const TEXT_SIZES: readonly number[] = [80, 90, 100, 110, 120, 130, 140, 150, 160]

/** The next size up or down, staying within the list. */
export function stepTextSize(size: number, by: 1 | -1): number {
    const next = TEXT_SIZES.indexOf(size) + by
    return TEXT_SIZES[Math.min(TEXT_SIZES.length - 1, Math.max(0, next))]!
}

const MAX_CHOICE = 200
const THEMES: readonly ThemeChoice[] = ['system', 'light', 'dark']

const MAX_HOSTS = 4

/** Up to four distinct http(s) addresses on this computer; anything else is dropped. */
function hostList(raw: unknown): string[] {
    if (!Array.isArray(raw)) return []
    const out: string[] = []
    for (const item of raw) {
        if (typeof item !== 'string' || item.length > MAX_CHOICE || !loopbackBaseUrl(item)) continue
        if (!out.includes(item)) out.push(item)
    }
    return out.slice(0, MAX_HOSTS)
}

const MAX_MODELS = 100

/** Up to one hundred distinct `provider/model` entries; anything else is dropped. */
function modelList(raw: unknown): string[] {
    if (!Array.isArray(raw)) return []
    const out: string[] = []
    for (const item of raw) {
        if (typeof item !== 'string' || item.length > MAX_CHOICE) continue
        const at = item.indexOf('/')
        if (at < 1 || at === item.length - 1 || out.includes(item)) continue
        out.push(item)
    }
    return out.slice(0, MAX_MODELS)
}

const choice = (raw: unknown): string | undefined =>
    typeof raw === 'string' && raw !== '' && raw.length <= MAX_CHOICE ? raw : undefined

/** Keeps only well-formed values; anything else falls back to the default. */
export function cleanSettings(raw: unknown): AppSettings {
    const v = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
    const mode = choice(v['defaultMode'])
    return {
        theme: THEMES.find(t => t === v['theme']) ?? DEFAULT_SETTINGS.theme,
        textSize: TEXT_SIZES.find(s => s === v['textSize']) ?? DEFAULT_SETTINGS.textSize,
        notifications:
            typeof v['notifications'] === 'boolean'
                ? v['notifications']
                : DEFAULT_SETTINGS.notifications,
        restoreLastChat:
            typeof v['restoreLastChat'] === 'boolean'
                ? v['restoreLastChat']
                : DEFAULT_SETTINGS.restoreLastChat,
        checkUpdates:
            typeof v['checkUpdates'] === 'boolean'
                ? v['checkUpdates']
                : DEFAULT_SETTINGS.checkUpdates,
        startSuggestions:
            typeof v['startSuggestions'] === 'boolean'
                ? v['startSuggestions']
                : DEFAULT_SETTINGS.startSuggestions,
        keepAwake:
            typeof v['keepAwake'] === 'boolean' ? v['keepAwake'] : DEFAULT_SETTINGS.keepAwake,
        checkPullRequests: v['checkPullRequests'] === true,
        shortTitles:
            typeof v['shortTitles'] === 'boolean' ? v['shortTitles'] : DEFAULT_SETTINGS.shortTitles,
        modelReminders:
            typeof v['modelReminders'] === 'boolean'
                ? v['modelReminders']
                : DEFAULT_SETTINGS.modelReminders,
        menuBarIcon:
            typeof v['menuBarIcon'] === 'boolean' ? v['menuBarIcon'] : DEFAULT_SETTINGS.menuBarIcon,
        defaultMode: mode && !isBypassId(mode) ? mode : undefined,
        defaultModel: choice(v['defaultModel']),
        defaultEffort: choice(v['defaultEffort']),
        localHosts: hostList(v['localHosts']),
        favouriteModels: modelList(v['favouriteModels']),
        hiddenModels: modelList(v['hiddenModels']),
    }
}

/** What a saved settings object says about written titles, for the host to read at start. */
export const shortTitlesWanted = (saved: unknown): boolean => cleanSettings(saved).shortTitles

export class SettingsStore extends PersistedStore<AppSettings> {
    constructor(host: Persistence<AppSettings> | undefined) {
        super(DEFAULT_SETTINGS, host)
    }

    protected clean(raw: unknown): AppSettings {
        return cleanSettings(raw)
    }

    /** What was saved, except for anything the user already changed before the load finished. */
    protected combine(loaded: AppSettings, current: AppSettings): AppSettings {
        const merged: Record<string, unknown> = { ...loaded }
        for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[])
            if (JSON.stringify(current[key]) !== JSON.stringify(DEFAULT_SETTINGS[key]))
                merged[key] = current[key]
        return cleanSettings(merged)
    }

    update(patch: Partial<AppSettings>): void {
        this.change(cleanSettings({ ...this.snapshot, ...patch }))
    }
}

export const modelRemindersWanted = (saved: unknown): boolean => cleanSettings(saved).modelReminders
