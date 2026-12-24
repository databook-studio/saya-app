import { loadKatex } from '../math/katex'

/** Waits until the copy's pictures and fonts are in, or they would print blank. */
export async function printReady(): Promise<void> {
    const pictures = Array.from(document.querySelectorAll<HTMLImageElement>('.saya-print img'))
    await Promise.all(pictures.map(img => img.decode?.().catch(() => undefined)))
    if (document.querySelector('.saya-print .saya-math')) await mathReady()
    await document.fonts?.ready
}

/** Formulas drawn and their fonts in: a copy that is not on screen asks for neither by itself. */
async function mathReady(): Promise<void> {
    await loadKatex()
    await new Promise(done => setTimeout(done, 50))
    const fonts: Promise<unknown>[] = []
    document.fonts?.forEach(font => {
        if (font.family.includes('KaTeX')) fonts.push(font.load().catch(() => undefined))
    })
    await Promise.all(fonts)
}
