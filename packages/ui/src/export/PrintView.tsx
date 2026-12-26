import { Fragment } from 'react'
import { createPortal } from 'react-dom'
import { outcomeOf } from '../state/tool-labels'
import type { SessionView, TranscriptItem } from '../state/types'
import { Markdown } from '../transcript/Markdown'
import { SaveTable } from '../transcript/save-table'
import { Printing } from './printing'

const MAX_STEP = 200
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, MAX_STEP)
const stay = () => undefined

type Spoken = Extract<TranscriptItem, { kind: 'user' | 'agent' | 'tool' }>

/** What was said and done; thinking and notices are left out, as in the Markdown export. */
const spoken = (session: SessionView) =>
    session.items.filter(
        (item): item is Spoken =>
            item.kind === 'user' ||
            item.kind === 'agent' ||
            (item.kind === 'tool' && session.tools[item.toolCallId] !== undefined)
    )

function Mine({ item }: { item: Extract<Spoken, { kind: 'user' }> }) {
    const names = item.images ?? []
    const pictures = item.pictures ?? []
    return (
        <>
            <p className="saya-print-mine">{item.text}</p>
            {/* Pictures lead the names they were sent with; other attachments are names only. */}
            {pictures.map((src, i) => (
                <img key={i} src={src} alt={names[names.length - pictures.length + i] ?? ''} />
            ))}
            {names.length > 0 && (
                <p className="saya-print-note">{`Attached: ${names.join(', ')}`}</p>
            )}
        </>
    )
}

/** A chat laid out for paper: no controls, and each step the chat took as one line. */
export function PrintDocument({ title, session }: { title: string; session: SessionView }) {
    const items = spoken(session)
    const blocks: (Spoken | Spoken[])[] = []
    for (const item of items) {
        const last = blocks.at(-1)
        if (item.kind !== 'tool') blocks.push(item)
        else if (Array.isArray(last)) last.push(item)
        else blocks.push([item])
    }
    let speaker: 'You' | 'SAYA' | undefined
    return (
        <Printing.Provider value={true}>
            <SaveTable.Provider value={undefined}>
                <article>
                    <h1>{oneLine(title) || 'Chat'}</h1>
                    {blocks.length === 0 && <p>No messages.</p>}
                    {blocks.map(block => {
                        const first = Array.isArray(block) ? block[0]! : block
                        const who = first.kind === 'user' ? 'You' : 'SAYA'
                        const heading = who === speaker ? null : <h2>{who}</h2>
                        speaker = who
                        return (
                            <Fragment key={first.id}>
                                {heading}
                                {Array.isArray(block) ? (
                                    <ul className="saya-print-steps">
                                        {block.map(step => {
                                            if (step.kind !== 'tool') return null
                                            const call = session.tools[step.toolCallId]!
                                            return (
                                                <li key={step.id}>
                                                    {oneLine(call.title)} ({outcomeOf(call)})
                                                </li>
                                            )
                                        })}
                                    </ul>
                                ) : block.kind === 'user' ? (
                                    <Mine item={block} />
                                ) : block.kind === 'agent' ? (
                                    <Markdown text={block.text} onOpenLink={stay} />
                                ) : null}
                            </Fragment>
                        )
                    })}
                </article>
            </SaveTable.Provider>
        </Printing.Provider>
    )
}

/** The copy that is printed: beside the app, not inside it, so no panel or scroll area cuts it. */
export function PrintView(props: { title: string; session: SessionView }) {
    return createPortal(
        <div className="saya-root saya-print" data-theme="light">
            <PrintDocument {...props} />
        </div>,
        document.body
    )
}
