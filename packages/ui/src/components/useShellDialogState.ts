import { useCallback, useState } from 'react'
import type { AboutMode } from '../sidebar'
import type { SpendingTarget } from '../transcript/provider-settings'
import { safeHttpsUrl } from '../transcript/Markdown'

/** The pages the shell itself opens Settings on. */
export type OpenOn = 'Providers' | 'About' | 'MCP servers' | 'Spending'

/**
 * Which of the shell's dialogs is open, and the counters that ask the sidebar to focus its
 * search or start a chat. State of the window, not of any chat.
 */
export function useShellDialogState() {
    const [link, setLink] = useState<string | null>(null)
    const [about, setAbout] = useState<AboutMode | null>(null)
    const [skillsOpen, setSkillsOpen] = useState(false)
    const [settingsOpen, setSettingsOpen] = useState(false)
    const [settingsSection, setSettingsSection] = useState<OpenOn>()
    const [spendingTarget, setSpendingTarget] = useState<SpendingTarget>()
    const [searchSignal, setSearchSignal] = useState(0)
    const [newChatSignal, setNewChatSignal] = useState(0)

    const openLink = useCallback((url: string) => {
        const https = safeHttpsUrl(url)
        if (https) setLink(https)
    }, [])
    const openSettings = useCallback((section?: OpenOn) => {
        setSettingsSection(section)
        setSettingsOpen(true)
    }, [])
    const closeSettings = useCallback(() => {
        setSettingsOpen(false)
        setSettingsSection(undefined)
        setSpendingTarget(undefined)
    }, [])
    const openSpending = useCallback(
        (target?: SpendingTarget) => {
            setSpendingTarget(target)
            openSettings('Spending')
        },
        [openSettings]
    )
    // Settings > About has the app's version; without it there is only what the engine says.
    const openAbout = useCallback(
        (mode: AboutMode, appKnown: boolean) =>
            mode === 'about' && appKnown ? openSettings('About') : setAbout(mode),
        [openSettings]
    )
    const search = useCallback(() => setSearchSignal(n => n + 1), [])
    const newChat = useCallback(() => setNewChatSignal(n => n + 1), [])

    return {
        link,
        openLink,
        closeLink: useCallback(() => setLink(null), []),
        about,
        setAbout,
        openAbout,
        skillsOpen,
        openSkills: useCallback(() => setSkillsOpen(true), []),
        closeSkills: useCallback(() => setSkillsOpen(false), []),
        settingsOpen,
        settingsSection,
        openSettings,
        closeSettings,
        openSpending,
        spendingTarget,
        searchSignal,
        search,
        newChatSignal,
        newChat,
    }
}
