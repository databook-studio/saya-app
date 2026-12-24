import { PAST } from './script-data'

/** One answered turn the scripted engine can replay, fork at and rewind to. */
export interface Recorded {
    /** `msg-<n>`, as the engine names a turn. */
    id: string
    user: string
    agent: string
    /** The first recorded chat replays a whole turn: tools, a plan and usage. */
    rich?: boolean
    /** The turn edited a file, so a files rewind has something to put back. */
    edited?: boolean
}

export interface RewindOutcome {
    dryRun: boolean
    files: string[]
    skipped: string[]
    turnsRemoved: number
    commandsRan: boolean
}

const EDITED_FILE = 'summary.md'

/** The turns of every chat the scripted engine knows. Recorded chats are seeded on first use. */
export class History {
    private readonly chats = new Map<string, Recorded[]>()
    private forks = 0

    turns(sessionId: string): Recorded[] {
        let turns = this.chats.get(sessionId)
        if (!turns) {
            const past = PAST.find(p => p.sessionId === sessionId)
            turns = past
                ? [
                      {
                          id: 'msg-1',
                          user: past.user,
                          agent: past.agent,
                          rich: sessionId === 'past-1',
                          edited: sessionId === 'past-1',
                      },
                  ]
                : []
            this.chats.set(sessionId, turns)
        }
        return turns
    }

    /** Records an answered turn and returns the id the engine names it with. */
    add(sessionId: string, turn: Omit<Recorded, 'id'>): string {
        const turns = this.turns(sessionId)
        const id = `msg-${turns.length + 1}`
        turns.push({ id, ...turn })
        return id
    }

    /** A new chat id holding the turns up to and including `messageId` (all when it is unknown). */
    fork(sessionId: string, messageId: string | undefined): string {
        const turns = this.turns(sessionId)
        const at = messageId ? turns.findIndex(t => t.id === messageId) : -1
        const id = `fork-${++this.forks}`
        this.chats.set(
            id,
            turns.slice(0, at < 0 ? turns.length : at + 1).map(t => ({ ...t }))
        )
        return id
    }

    /** Puts a chat back to the end of a message. A dry run changes nothing. */
    rewind(sessionId: string, messageId: string, scope: string, dryRun: boolean): RewindOutcome {
        const turns = this.turns(sessionId)
        // `msg-0` is the state before the first message; an unknown id changes nothing.
        const first = messageId === 'msg-0'
        const at = turns.findIndex(t => t.id === messageId)
        const known = first || at >= 0
        const later = known ? turns.slice(at + 1) : []
        const cuts = scope !== 'files'
        const files = scope !== 'conversation' && later.some(t => t.edited) ? [EDITED_FILE] : []
        if (!dryRun && cuts && known) turns.length = at + 1
        const commandsRan = later.some(t => t.rich)
        return { dryRun, files, skipped: [], turnsRemoved: cuts ? later.length : 0, commandsRan }
    }
}
