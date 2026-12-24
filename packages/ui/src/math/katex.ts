/**
 * KaTeX, loaded the first time an answer has a formula. It builds DOM nodes itself, so no HTML
 * string from model text is ever parsed.
 */
let katex: typeof import('katex').default | undefined
let loading: Promise<void> | undefined

export const loadKatex = (): Promise<void> =>
    (loading ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(
        ([module]) => {
            katex = module.default
        }
    ))

/** False when the text is not a formula KaTeX can draw; the target is left empty. */
export function drawFormula(tex: string, display: boolean, target: HTMLElement): boolean {
    if (!katex) return false
    try {
        katex.render(tex, target, {
            displayMode: display,
            throwOnError: true,
            // No links, pictures, classes or styles from the text.
            trust: false,
            maxSize: 20,
            maxExpand: 200,
            strict: 'ignore',
        })
        return true
    } catch {
        target.replaceChildren()
        return false
    }
}
drawFormula.ready = () => katex !== undefined
