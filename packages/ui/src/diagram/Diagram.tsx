import { useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Printing } from '../export/printing'
import { useCopy } from '../transcript/useCopy'
import { draw, type Drawn } from './draw'
import type { Drawing } from './engine/svg'
import { addressOf, pngBytes, SavePicture, svgBytes } from './files'
import { LargerView } from './LargerView'
import { useTheme } from './useTheme'

const REASONS = {
    kind: 'SAYA does not draw this kind of diagram, so its code is shown.',
    large: 'This diagram is too large to draw, so its code is shown.',
    time: 'This diagram took too long to draw, so its code is shown.',
    other: 'This diagram could not be drawn, so its code is shown.',
}

function useDrawn(source: string, closed: boolean, ref: React.RefObject<HTMLElement | null>) {
    const printing = useContext(Printing)
    const around = useTheme(ref)
    // Paper is light whatever the screen is.
    const theme = printing ? 'light' : around
    const [drawn, setDrawn] = useState<Drawn>()
    useEffect(() => {
        if (!closed || !theme) return
        let wanted = true
        void draw(source, theme, () => wanted).then(made => wanted && setDrawn(made))
        return () => {
            wanted = false
        }
    }, [source, closed, theme])
    return { drawn: closed ? drawn : undefined, printing }
}

function Bar({ source, drawing, name }: { source: string; drawing: Drawing; name: string }) {
    const save = useContext(SavePicture)
    const { copied, copy } = useCopy(() => source)
    const [failed, setFailed] = useState(false)
    const keep = async (ending: string, bytes: () => Uint8Array | Promise<Uint8Array>) => {
        setFailed(false)
        try {
            await save!(`Diagram.${ending}`, await bytes())
        } catch {
            setFailed(true)
        }
    }
    const button = (words: string, onClick: () => void) => (
        <button type="button" className="saya-btn saya-copy" onClick={onClick}>
            {words}
        </button>
    )
    return (
        <div className="saya-codeblock-head saya-diagram-bar">
            <span className="saya-codeblock-lang">{name}</span>
            <LargerView drawing={drawing} name={name} />
            {button(copied ? 'Copied' : 'Copy code', copy)}
            {save && button('Save SVG', () => void keep('svg', () => svgBytes(drawing)))}
            {save && button('Save PNG', () => void keep('png', () => pngBytes(drawing)))}
            {failed && <span role="alert">Could not save the picture.</span>}
        </div>
    )
}

/**
 * A `mermaid` block: its code until the block is complete and drawn, then the picture with the
 * code folded under it. The picture is only ever an image, so nothing in it can run.
 */
export function Diagram(props: { source: string; closed: boolean; children: ReactNode }) {
    const { source, closed, children } = props
    const ref = useRef<HTMLDivElement>(null)
    const { drawn, printing } = useDrawn(source, closed, ref)
    const waiting = closed && !drawn
    let body: ReactNode = children
    if (drawn?.ok) {
        const name = drawn.kind
        const picture = (
            <img
                src={addressOf(drawn)}
                width={drawn.width}
                alt={printing ? name : `${name}. Its code follows.`}
            />
        )
        body = printing ? (
            picture
        ) : (
            <>
                <Bar source={source} drawing={drawn} name={name} />
                {/* A scrollable box must be reachable by keyboard, so it takes focus. */}
                {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
                <div className="saya-diagram-scroll" tabIndex={0}>
                    {picture}
                </div>
                <details className="saya-diagram-code">
                    <summary className="saya-codeblock-head">Show code</summary>
                    {children}
                </details>
            </>
        )
    } else if (drawn) {
        const why = drawn.why in REASONS ? (drawn.why as keyof typeof REASONS) : 'other'
        body = (
            <>
                <p className="saya-codeblock-head saya-diagram-note">{REASONS[why]}</p>
                {children}
            </>
        )
    }
    return (
        <div ref={ref} className="saya-diagram" data-drawing={waiting || undefined}>
            {body}
        </div>
    )
}
