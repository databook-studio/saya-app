import type { LucideIcon } from 'lucide-react'
import { cx } from '../utils/format'
import { forwardRef, type ButtonHTMLAttributes } from 'react'

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'title'> & {
    /** Required: an icon alone is not a name. Also the tooltip. */
    label: string
    icon: LucideIcon
    /** Shortcut shown in the tooltip, e.g. "⌘B". */
    shortcut?: string
    /** More tooltip text after the label. */
    hint?: string
    active?: boolean
    size?: number
}

/** A square icon button. The label is mandatory so every icon has an accessible name. */
export const IconButton = forwardRef<HTMLButtonElement, Props>(function IconButton(
    { label, icon: Icon, shortcut, hint, active, size = 16, type = 'button', className, ...rest },
    ref
) {
    return (
        <button
            ref={ref}
            type={type}
            className={cx('saya-icon-btn', className)}
            aria-label={label}
            title={`${label}${shortcut ? ` (${shortcut})` : ''}${hint ? `. ${hint}` : ''}`}
            data-active={active ? 'true' : undefined}
            {...rest}
        >
            <Icon size={size} aria-hidden="true" />
        </button>
    )
})
