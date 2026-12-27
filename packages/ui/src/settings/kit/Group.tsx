import { useId, type ReactNode } from 'react'

type Props = {
    title?: string | undefined
    description?: string | undefined
    /** False: the children bring their own card (a list) or need none. */
    card?: boolean
    children: ReactNode
}

/** A heading, an optional sentence and a card of rows divided by lines. */
export function Group({ title, description, card = true, children }: Props) {
    const id = useId()
    return (
        <section className="saya-group" aria-labelledby={title ? id : undefined}>
            {title && (
                <h3 id={id} className="saya-heading">
                    {title}
                </h3>
            )}
            {description && <p className="saya-help">{description}</p>}
            {card ? <div className="saya-settings-rows">{children}</div> : children}
        </section>
    )
}
