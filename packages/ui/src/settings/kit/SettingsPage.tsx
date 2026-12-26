import { useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { BackButton } from './BackButton'
import { NavBack } from './nav-back'

export type SettingsPageProps = {
    title: string
    /** One sentence on what the page is for. */
    description?: string | undefined
    /** A sub-page: the way to the page above it. */
    back?: { to: string; onBack(): void } | undefined
    /** Above the title, under Back: a step line. */
    above?: ReactNode
    /** The icon of a page that reports an outcome: icon, title and sentence are one block. */
    hero?: ReactNode
    /** The fixed foot of a step. */
    footer?: ReactNode
    /** A step of a flow takes focus even where it has no Back. */
    takesFocus?: boolean
    children: ReactNode
}

/** One page of Settings (and of first run): a fixed header, a scrolling body, a fixed foot. */
export function SettingsPage(props: SettingsPageProps) {
    const { title, description, back, above, hero, footer, takesFocus = false, children } = props
    const navBack = useContext(NavBack)
    const heading = useRef<HTMLHeadingElement>(null)
    const body = useRef<HTMLDivElement>(null)
    const sub = back !== undefined || takesFocus
    useEffect(() => {
        // Never from something on this page that already has it, such as the row come back to.
        const page = heading.current?.closest('.saya-page')
        if (sub && !page?.contains(document.activeElement))
            heading.current?.focus({ preventScroll: true })
    }, [sub, title])
    // A new page starts at its top, whatever was scrolled to reach it: its own body, and the
    // window at first run.
    useLayoutEffect(() => {
        for (let el: HTMLElement | null = body.current; el; el = el.parentElement) el.scrollTop = 0
    }, [title])
    return (
        <div className="saya-page">
            <header className="saya-page-head">
                <div className="saya-page-column">
                    {back ? (
                        <BackButton to={back.to} onClick={back.onBack} />
                    ) : (
                        navBack && (
                            <BackButton
                                to="Settings"
                                onClick={navBack}
                                className="saya-back-narrow"
                            />
                        )
                    )}
                    {above}
                    <div className={hero ? 'saya-page-hero' : 'saya-page-titles'}>
                        {hero}
                        <h2 ref={heading} tabIndex={-1} className="saya-page-title">
                            {title}
                        </h2>
                        {description && (
                            <p className="saya-help" role={hero ? 'status' : undefined}>
                                {description}
                            </p>
                        )}
                    </div>
                </div>
            </header>
            {/* The body scrolls; its controls, or the page itself, are what take focus. */}
            <div ref={body} className="saya-page-body">
                <div className="saya-page-column">{children}</div>
            </div>
            {footer && (
                <div className="saya-page-foot">
                    <div className="saya-page-column">{footer}</div>
                </div>
            )}
        </div>
    )
}
