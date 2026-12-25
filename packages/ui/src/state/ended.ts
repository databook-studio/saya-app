import type { TurnEnded } from '@saya/acp-client'
import { guardStop, inAppWords, PAUSED } from './engine-words'

const LEAD: Record<TurnEnded['how'], string> = {
    cancelled: 'Stopped',
    paused: 'Paused',
    limit: 'Stopped at a limit',
    failed: 'Failed',
}

/** The line under a reopened turn that did not finish. */
export function endedText({ how, reason, stopped, files, moreFiles }: TurnEnded): string {
    // A pause is saved in the terminal's words: say it as the live chat does.
    const held = how === 'paused' || how === 'limit'
    const known = held ? (stopped ? PAUSED[stopped] : guardStop(reason)) : undefined
    const words = held ? inAppWords(reason.replace(/^stopped: /, '')) : reason
    const lead = known?.text ?? (reason ? `${LEAD[how]}: ${words}` : `${LEAD[how]}.`)
    if (files.length === 0) return lead
    const more = moreFiles > 0 ? ` and ${moreFiles} more` : ''
    const sentence = /[.!?]$/.test(lead) ? lead : `${lead}.`
    return `${sentence} Files it had changed: ${files.join(', ')}${more}.`
}
