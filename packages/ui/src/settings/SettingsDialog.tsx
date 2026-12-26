import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useRoot } from '../primitives'
import type { ProfileDraft } from '../providers/types'
import { isPhased, isV2 } from '../setup/types'
import { NavBack } from './kit'
import { sectionGroups, type Section } from './sections'
import { SettingsContent, type ContentProps } from './SettingsContent'
import { SettingsNav, tabId } from './SettingsNav'

type Props = ContentProps & {
    /** The page shown on opening; General when absent. */
    initialSection?: Section | undefined
}

/** Preferences in a dialog over the chat. Every change applies at once and is saved. */
export function SettingsDialog(props: Props) {
    const { initialSection, pages, providers, onClose } = props
    const container = useRoot()
    /** What had the focus when Settings opened: it is given back. */
    const [opener] = useState(() => document.activeElement)
    const [section, setSection] = useState<Section>(initialSection ?? 'General')
    /** Only a narrow window shows the list and the page one at a time. */
    const [view, setView] = useState<'nav' | 'page'>(initialSection ? 'page' : 'nav')
    const [draft, setDraft] = useState<ProfileDraft>()
    const [providerId, setProviderId] = useState<string>()
    const groups = sectionGroups({
        pages,
        providers: providers !== undefined,
        models: providers !== undefined && isPhased(providers.api),
        bypass: providers !== undefined && isV2(providers.api),
        servers: props.servers !== undefined,
        search: props.search !== undefined,
        spending: props.spending !== undefined,
    })
    const body = useRef<HTMLDivElement>(null)
    const select = (name: Section, open: boolean) => {
        setDraft(undefined)
        setProviderId(undefined)
        setSection(name)
        if (open) setView('page')
    }
    // A narrow window shows one of the two: the focus follows whichever has just appeared.
    const last = useRef(view)
    useEffect(() => {
        if (last.current === view) return
        last.current = view
        if (view === 'nav') document.getElementById(tabId(section))?.focus()
        else {
            const list = body.current?.querySelector('.saya-settings-nav')
            if (list && getComputedStyle(list).display === 'none')
                body.current?.querySelector<HTMLElement>('h2')?.focus()
        }
    }, [view, section])
    const toList = () => setView('nav')
    return (
        <Dialog.Root open onOpenChange={open => !open && onClose()}>
            <Dialog.Portal container={container}>
                <Dialog.Overlay className="saya-overlay" />
                <Dialog.Content
                    className="saya-dialog saya-settings"
                    aria-describedby={undefined}
                    onCloseAutoFocus={event => {
                        if (!(opener instanceof HTMLElement) || !opener.isConnected) return
                        event.preventDefault()
                        opener.focus()
                    }}
                >
                    <div ref={body} className="saya-settings-body" data-view={view}>
                        <div className="saya-settings-nav">
                            <Dialog.Title className="saya-settings-title">Settings</Dialog.Title>
                            <SettingsNav groups={groups} current={section} onSelect={select} />
                        </div>
                        <Dialog.Close asChild>
                            <button
                                type="button"
                                className="saya-icon-btn saya-settings-close"
                                aria-label="Close settings"
                                title="Close settings (Esc)"
                            >
                                <X size={18} aria-hidden="true" />
                            </button>
                        </Dialog.Close>
                        <div
                            id="saya-settings-panel"
                            role="tabpanel"
                            aria-labelledby={tabId(section)}
                            className="saya-settings-panel"
                        >
                            <NavBack.Provider value={toList}>
                                <SettingsContent
                                    key={section}
                                    {...props}
                                    section={section}
                                    draft={draft}
                                    openProvider={providerId}
                                    onOpenProviders={id => {
                                        select('Providers', true)
                                        setProviderId(id)
                                    }}
                                    onSaveAsProfile={next => {
                                        setDraft(next)
                                        setSection('Models')
                                    }}
                                />
                            </NavBack.Provider>
                        </div>
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    )
}
