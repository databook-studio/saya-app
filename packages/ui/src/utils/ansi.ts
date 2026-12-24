// Terminal output as plain words: colours, cursor moves and title or link sequences removed.
// Each pattern starts at one escape character and has no nested quantifier, so a hostile run of
// escapes costs one pass over the text.
// eslint-disable-next-line no-control-regex -- matching the escape character is the point
const OSC = /\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g
// eslint-disable-next-line no-control-regex -- matching the escape character is the point
const CSI = /\u001b\[[0-?]*[ -/]*[@-~]/g
// eslint-disable-next-line no-control-regex -- matching the escape character is the point
const LONE = /\u001b[@-Z\\-_]?/g

export function stripAnsi(text: string): string {
    return text.replace(OSC, '').replace(CSI, '').replace(LONE, '').replace(/\r\n/g, '\n')
}
