/**
 * Control, zero-width and text-direction characters (and other characters drawn as nothing),
 * except tab and newline. In a command or a path they make what is read differ from what runs.
 */
const HIDDEN = /(?![\t\n])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u034f\u115f\u1160\u3164\uffa0]/gu

const written = (char: string) =>
    `⟨U+${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}⟩`

/** `text` with every hidden character written out as its code, so it can be seen. */
export const visible = (text: string): string =>
    text.replaceAll('\r\n', '\n').replace(HIDDEN, written)
