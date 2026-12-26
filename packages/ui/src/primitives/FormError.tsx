import { useEffect, useId, useRef, type ReactNode } from 'react'

/**
 * Brings a problem into view as it appears. With the id of the field it is about, the field
 * takes the cursor and is described by the problem; without one the problem itself is shown.
 */
export function useReveal<T extends HTMLElement>(fieldId?: string) {
    const ref = useRef<T>(null)
    const id = useId()
    useEffect(() => {
        const field = fieldId ? document.getElementById(fieldId) : null
        ;(field ?? ref.current)?.scrollIntoView?.({ block: 'center' })
        if (!field) return
        field.focus({ preventScroll: true })
        field.setAttribute('aria-invalid', 'true')
        const before = field.getAttribute('aria-describedby')
        field.setAttribute('aria-describedby', before ? `${before} ${id}` : id)
        return () => {
            field.removeAttribute('aria-invalid')
            if (before) field.setAttribute('aria-describedby', before)
            else field.removeAttribute('aria-describedby')
        }
    }, [fieldId, id])
    return { ref, id }
}

/** A refusal in a form, said where its field is. A new one (a new `key`) is revealed again. */
export function FormError({ field, children }: { field?: string; children: ReactNode }) {
    const { ref, id } = useReveal<HTMLParagraphElement>(field)
    return (
        <p ref={ref} id={id} className="saya-banner" role="alert" data-level="error">
            {children}
        </p>
    )
}
