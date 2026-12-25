import { useCallback, useState } from 'react'
import type { AboutMode } from '../sidebar'
import { safeHttpsUrl } from '../transcript/Markdown'

/**
 * Which of the shell's dialogs is open, and the counters that ask the sidebar to focus its
 * search or start a chat. State of the window, not of any chat.
 */
export function useShellDialogState() {
    const [link, setLink] = useState<string | null>(null)
    const [about, setAbout] = useState<AboutMode | null>(null)
    const [skillsOpen, setSkillsOpen] = useState(false)
    const [settingsOpen, setSettingsOpen] = useState(false)
    const [settingsSection, setSettingsSection] = useState<'Providers' | 'About' | 'MCP servers'>()
    const [searchSignal, setSearchSignal] = useState(0)
    const [newChatSignal, setNewChatSignal] = useState(0)

    const openLink = useCallback((url: string) => {
        const https = safeHttpsUrl(url)
        if (https) setLink(https)
    }, [])
    const openSettings = useCallback((section?: 'Providers' | 'About' | 'MCP servers') => {
        setSettingsSection(section)
        setSettingsOpen(true)
    }, [])
    const closeSettings = useCallback(() => {
        setSettingsOpen(false)
        setSettingsSection(undefined)
    }, [])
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
        searchSignal,
        search,
        newChatSignal,
        newChat,
    }
}
