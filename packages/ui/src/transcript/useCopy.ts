import { useEffect, useRef, useState } from 'react'

/** Copies text to the clipboard and reports "copied" for a moment. Does nothing without one. */
export function useCopy(text: () => string) {
    const [copied, setCopied] = useState(false)
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    useEffect(() => () => clearTimeout(timer.current), [])
    const copy = () => {
        void navigator.clipboard?.writeText(text()).then(() => {
            setCopied(true)
            clearTimeout(timer.current)
            timer.current = setTimeout(() => setCopied(false), 1500)
        })
    }
    return { copied, copy }
}
