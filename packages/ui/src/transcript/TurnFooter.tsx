import type { TurnRecord } from '../state/turn-log'
import { footerText } from './rows'

/** One quiet line after a finished turn. */
export function TurnFooter({ turn }: { turn: TurnRecord }) {
    return <p className="saya-row saya-turn-footer">{footerText(turn)}</p>
}
