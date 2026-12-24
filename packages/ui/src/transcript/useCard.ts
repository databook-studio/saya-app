import { useEffect, useRef, useState } from 'react'

/** Focus that is nowhere in particular: nothing is being typed and no control was chosen. */
const nowhere = () => document.activeElement === null || document.activeElement === document.body

/** A dialog or menu is open: what the person is doing is there. */
const overlayOpen = (card: Element) =>
    Array.from(
        document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"]')
    ).some(other => other !== card && !card.contains(other))

/**
 * The keyboard behaviour of a card that waits on the person. Escape answers it only from
 * inside it. It takes focus (itself, never a button) only when focus was nowhere useful;
 * otherwise it is announced to screen readers and stays reachable with Tab.
 */
export function useCard(id: number, what: string, onEscape: () => void) {
    const ref = useRef<HTMLElement>(null)
    const escape = useRef(onEscape)
    const [said, setSaid] = useState('')
    useEffect(() => {
        escape.current = onEscape
    })

    useEffect(() => {
        const card = ref.current
        if (!card) return
        if (nowhere() && !overlayOpen(card)) card.focus({ preventScroll: true })
        card.scrollIntoView?.({ block: 'nearest' })
        setSaid(`${what}. Waiting for you.`)
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented) return
            event.preventDefault()
            event.stopPropagation()
            escape.current()
        }
        card.addEventListener('keydown', onKey)
        return () => card.removeEventListener('keydown', onKey)
    }, [id, what])

    return { ref, said }
}
