import { ChevronDown } from 'lucide-react'
import { KEYS } from '../frame'
import { Menu } from '../primitives'
import type { EngineState } from '../state/types'
import type { AboutMode } from './AboutDialog'

export interface SidebarBanner {
    label: string
    onAction: () => void
}

type Props = {
    engine: EngineState
    banner: SidebarBanner | undefined
    onAbout: (mode: AboutMode) => void
    onSettings: (() => void) | undefined
}

/** The sidebar's foot: an optional banner, then the engine row with its menu. */
export function ProfileFooter({ engine, banner, onAbout, onSettings }: Props) {
    const name = engine.state === 'ready' ? engine.name : 'Saya'
    const version = engine.state === 'ready' ? engine.version : undefined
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
                    <button type="button" className="saya-profile" aria-label="Saya menu">
                        <span className="saya-avatar" aria-hidden="true">
                            {name.slice(0, 1).toUpperCase()}
                        </span>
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
                    { label: 'About Saya', onSelect: () => onAbout('about') },
                ]}
            />
        </div>
    )
}
