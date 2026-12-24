import { useLayoutEffect, useRef, useState } from 'react'
import { drawFormula, loadKatex } from './katex'

/** A formula, drawn once the drawing code has loaded; its source shows until then or if it cannot. */
export function Formula(props: { tex: string; source: string; display: boolean }) {
    const { tex, source, display } = props
    const target = useRef<HTMLSpanElement>(null)
    const [loaded, setLoaded] = useState(false)
    const [drawn, setDrawn] = useState(false)
    useLayoutEffect(() => {
        let current = true
        const draw = () => setDrawn(drawFormula(tex, display, target.current!))
        if (drawFormula.ready()) draw()
        else void loadKatex().then(() => current && setLoaded(true))
        return () => {
            current = false
        }
    }, [tex, display, loaded])
    return (
        <span className="saya-math" data-source={source} data-display={display || undefined}>
            <span ref={target} hidden={!drawn} />
            {!drawn && <code>{source}</code>}
        </span>
    )
}
