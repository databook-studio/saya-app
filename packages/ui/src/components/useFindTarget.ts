import { useCallback, useEffect, useRef, useState } from 'react'
import type { FindSignal } from '../transcript/FindBar'

export interface FindTarget {
    /** Asks to find in the chat pane the user last worked in. */
    find: () => void
    /** Finds `query` in the first pane, where a chat opened from a search is shown. */
    findIn: (query: string) => void
    /** What to hand a pane's transcript: the request if it is the one asked, else 0. */
    signalFor: (pane: 'first' | 'second') => FindSignal
}

/**
 * Which of the chat panes a find belongs to: the one last clicked or focused (the second only
 * while the split is open). One pane at a time, so their highlights never mix.
 */
export function useFindTarget(split: boolean): FindTarget {
    const last = useRef<'first' | 'second'>('first')
    const [asked, setAsked] = useState({
        pane: 'first' as 'first' | 'second',
        seq: 0,
        signal: 0 as FindSignal,
    })

    useEffect(() => {
        const note = (event: Event) => {
            const target = event.target
            const pane = target instanceof Element && target.closest('.saya-chat-pane')
            if (pane)
                last.current = pane.classList.contains('saya-chat-second') ? 'second' : 'first'
        }
        document.addEventListener('pointerdown', note, true)
        document.addEventListener('focusin', note, true)
        return () => {
            document.removeEventListener('pointerdown', note, true)
            document.removeEventListener('focusin', note, true)
        }
    }, [])

    const find = useCallback(
        () =>
            setAsked(a => {
                const seq = a.seq + 1
                return { pane: split ? last.current : 'first', seq, signal: seq }
            }),
        [split]
    )
    const findIn = useCallback(
        (query: string) =>
            setAsked(a => {
                const seq = a.seq + 1
                return { pane: 'first', seq, signal: { seq, query } }
            }),
        []
    )
    const signalFor = (pane: 'first' | 'second') => (asked.pane === pane ? asked.signal : 0)
    return { find, findIn, signalFor }
}
