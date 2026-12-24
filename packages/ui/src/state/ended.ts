import type { TurnEnded } from '@saya/acp-client'

const LEAD: Record<TurnEnded['how'], string> = {
    cancelled: 'Stopped',
    paused: 'Paused',
    limit: 'Stopped at a limit',
    failed: 'Failed',
}

/** The line under a reopened turn that did not finish. */
export function endedText({ how, reason, files, moreFiles }: TurnEnded): string {
    const lead = reason ? `${LEAD[how]}: ${reason}` : `${LEAD[how]}.`
    if (files.length === 0) return lead
    const more = moreFiles > 0 ? ` and ${moreFiles} more` : ''
    const sentence = /[.!?]$/.test(lead) ? lead : `${lead}.`
    return `${sentence} Files it had changed: ${files.join(', ')}${more}.`
}
