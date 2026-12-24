import { useEffect, useRef, useState } from 'react'
import { highlight, MAX_HIGHLIGHT_CHARS, type Segment } from './highlight'

/** How long growing code (a streaming reply) must rest before it is coloured again. */
const REST_MS = 250

type Coloured = { code: string; language: string; segments: Segment[] }

/**
 * The code as coloured runs. While it grows, what was already coloured stays and the new tail
 * is plain until the text rests, so a long block is not coloured again for every chunk.
 */
export function useHighlighted(code: string, language: string | undefined): Segment[] {
    const [done, setDone] = useState<Coloured>()
    const has = useRef(false)
    useEffect(() => {
        if (!language || code.length > MAX_HIGHLIGHT_CHARS) return
        let current = true
        const timer = setTimeout(
            () => {
                highlight(code, language).then(
                    segments => {
                        if (!current || !segments) return
                        has.current = true
                        setDone({ code, language, segments })
                    },
                    () => console.warn('saya ui: could not colour a code block')
                )
            },
            has.current ? REST_MS : 0
        )
        return () => {
            current = false
            clearTimeout(timer)
        }
    }, [code, language])

    if (!done || done.language !== language || !code.startsWith(done.code)) return [{ text: code }]
    const tail = code.slice(done.code.length)
    return tail ? [...done.segments, { text: tail }] : done.segments
}
