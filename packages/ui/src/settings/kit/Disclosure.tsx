import { ChevronRight } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'

type Props = {
    label: string
    /** Open at first, when something inside already has a value. */
    open?: boolean
    children: ReactNode
}

/** Rare things behind a labelled button with a chevron. Closed, its content is not there. */
export function Disclosure({ label, open: start = false, children }: Props) {
    const [open, setOpen] = useState(start)
    const id = useId()
    return (
        <div className="saya-disclosure">
            <button
                type="button"
                className="saya-disclosure-button"
                aria-expanded={open}
                aria-controls={open ? id : undefined}
                onClick={() => setOpen(o => !o)}
            >
                <ChevronRight size={16} aria-hidden="true" />
                {label}
            </button>
            {open && (
                <div id={id} className="saya-disclosure-body">
                    {children}
                </div>
            )}
        </div>
    )
}

/** Longer help than two lines. */
export function More({ children }: { children: ReactNode }) {
    return (
        <Disclosure label="Learn more">
            <p className="saya-help">{children}</p>
        </Disclosure>
    )
}
