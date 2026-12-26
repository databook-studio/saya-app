import { ChevronDown } from 'lucide-react'
import { useEffect, useState } from 'react'
import { KEYS } from '../frame'
import { Menu } from '../primitives'
import type { AboutHost } from '../settings/host-types'
import type { EngineState } from '../state/types'
import type { AboutMode } from './AboutDialog'

export interface SidebarBanner {
    label: string
    onAction: () => void
}

type Props = {
    engine: EngineState
    /** Says the app's own version; absent: none is shown. The engine's is in About. */
    about?: AboutHost | undefined
    banner: SidebarBanner | undefined
    onAbout: (mode: AboutMode) => void
    onSettings: (() => void) | undefined
}

/** The sidebar's foot: an optional banner, then the engine row with its menu. */
export function ProfileFooter({ engine, about, banner, onAbout, onSettings }: Props) {
    const name = engine.state === 'ready' ? engine.name : 'SAYA'
    const [version, setVersion] = useState<string>()
    useEffect(() => {
        let live = true
        void about?.info().then(
            info => live && setVersion(info.appVersion),
            () => undefined
        )
        return () => {
            live = false
        }
    }, [about])
    return (
        <div className="saya-sidebar-foot">
            {banner && (
                <button type="button" className="saya-side-banner" onClick={banner.onAction}>
                    {banner.label}
                </button>
            )}
            <Menu
                side="top"
                trigger={
                    <button
                        type="button"
                        className="saya-profile"
                        // The name holds the words on the button, so it can be asked for by them.
                        aria-label={version ? `${name} · ${version} menu` : `${name} menu`}
                    >
                        <span
                            className="saya-avatar"
                            data-letter={name.slice(0, 1).toUpperCase()}
                            aria-hidden="true"
                        />
                        <span className="saya-profile-name">
                            {name}
                            {version && <small>{` · ${version}`}</small>}
                        </span>
                        <ChevronDown size={14} aria-hidden="true" />
                    </button>
                }
                items={[
                    {
                        label: 'Settings',
                        shortcut: onSettings ? KEYS.settings : undefined,
                        disabled: !onSettings,
                        hint: onSettings ? undefined : 'Settings are not available here yet.',
                        onSelect: onSettings ?? (() => undefined),
                    },
                    { label: 'Engine diagnostics', onSelect: () => onAbout('diagnostics') },
                    { label: 'About SAYA', onSelect: () => onAbout('about') },
                ]}
            />
        </div>
    )
}
