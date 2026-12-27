import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

type Props = {
    icon?: LucideIcon | undefined
    title: string
    /** Why it is empty, or what will appear here. */
    children?: ReactNode
}

/** A page or group with nothing in it says so, and what would fill it. */
export function EmptyState({ icon: Icon, title, children }: Props) {
    return (
        <div className="saya-empty-state">
            {Icon && <Icon size={24} aria-hidden="true" />}
            <p className="saya-label">{title}</p>
            {children && <p className="saya-help">{children}</p>}
        </div>
    )
}
