import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useRoot } from '../primitives'
import { EmptyState, Group, Row, SettingsPage, SwitchRow } from '../settings/kit'
import { sentenceOf, waitingFirst } from './answers'
import { NewReminder } from './NewReminder'
import { countdown, REPEAT_WORDS, whenWords } from './words'
import type { ReachHost } from '../settings/ReachSettings'
import type { RemindersHost, ReminderListing, ReminderView, ReminderWish } from './types'

type Props = {
    host: RemindersHost
    listing: ReminderListing | undefined
    /** Reads the list again. */
    refresh: () => void
    /** The setting for the model; absent with an engine that has no such tool. */
    model:
        | {
              allowed: boolean
              onChange: (allowed: boolean) => void
              /** Present when the engine started without it and has to start again. */
              restart?: (() => void) | undefined
          }
        | undefined
    /** Says whether closing the window keeps SAYA running. */
    reach: ReachHost | undefined
    onClose: () => void
}

const RUNNING = 'Reminders go off only while SAYA is running.'
const QUITS =
    'Closing its window quits it: minimise or hide it instead, or turn on "Keep SAYA running when its window is closed" in Settings.'
const STAYS = 'Closing its window keeps it running; Quit ends it.'
const LOGIN = '"Open at login" in Settings starts it again with the computer.'
const NOTIFICATIONS =
    'A due one shows a card here and a system notification. If your system has notifications for SAYA turned off, or Do Not Disturb on, only the card shows.'

function problemOf(listing: ReminderListing): string | undefined {
    if (listing.elsewhere) return 'Another SAYA that is open is keeping your reminders.'
    if (!listing.readable) return 'Your reminders file could not be read. It was left as it is.'
    if (listing.damaged) {
        return 'Some reminders could not be read. The file was kept as reminders.damaged.json in the app’s data folder.'
    }
    return undefined
}

/** The Reminders page: what is waiting, and a form for a new one. */
export function RemindersDialog({ host, listing, refresh, model, reach, onClose }: Props) {
    const container = useRoot()
    const [error, setError] = useState<string>()
    // Opened without a trigger of its own: the focus goes back to what had it.
    const [opener] = useState(() => document.activeElement)
    const [stays, setStays] = useState(false)
    useEffect(() => {
        void reach?.status().then(
            status => setStays(status.keepRunning === true),
            () => undefined
        )
    }, [reach])
    const waiting = waitingFirst(listing?.reminders ?? [])
    // Countdowns move while the page is open; the app holds the time.
    const counting = waiting.some(r => r.kind === 'timer')
    useEffect(() => {
        if (!counting) return
        const tick = setInterval(refresh, 1000)
        return () => clearInterval(tick)
    }, [counting, refresh])
    const add = async (wish: ReminderWish) => {
        try {
            await host.add(wish)
            setError(undefined)
            return true
        } catch (failed) {
            setError(sentenceOf(failed))
            return false
        }
    }
    const problem = listing && problemOf(listing)
    return (
        <Dialog.Root open onOpenChange={open => !open && onClose()}>
            <Dialog.Portal container={container}>
                <Dialog.Overlay className="saya-overlay" />
                <Dialog.Content
                    className="saya-dialog saya-reminders-dialog"
                    aria-describedby={undefined}
                    onCloseAutoFocus={event => {
                        event.preventDefault()
                        ;(opener as HTMLElement | null)?.focus()
                    }}
                >
                    <Dialog.Title className="saya-sr-only">Reminders</Dialog.Title>
                    <SettingsPage
                        title="Reminders"
                        description={
                            model?.allowed
                                ? 'Set one here, or ask SAYA in a chat.'
                                : 'Timers and reminders on this computer.'
                        }
                    >
                        {problem && (
                            <p className="saya-banner saya-problem" role="status">
                                {problem}
                            </p>
                        )}
                        <Group title="Waiting" card={false}>
                            {waiting.length === 0 ? (
                                <EmptyState title="Nothing is waiting." />
                            ) : (
                                <ul className="saya-settings-rows" aria-label="Waiting">
                                    {waiting.map(r => (
                                        <li key={r.id}>
                                            <Waiting
                                                item={r}
                                                now={listing!.now}
                                                onRemove={() =>
                                                    void host
                                                        .cancel(r.id)
                                                        .catch(failed =>
                                                            setError(sentenceOf(failed))
                                                        )
                                                }
                                            />
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Group>
                        {listing && <NewReminder now={listing.now} onAdd={add} />}
                        {error && (
                            <p className="saya-settings-row-error" role="alert">
                                {error}
                            </p>
                        )}
                        {model && (
                            <Group>
                                <SwitchRow
                                    label="Let the model set reminders"
                                    help="When you ask in a chat."
                                    checked={model.allowed}
                                    onChange={model.onChange}
                                />
                                {model.allowed && model.restart && (
                                    <Row
                                        label="Restart to apply"
                                        help="The engine learns of this when it starts. Restarting stops a reply that is running."
                                    >
                                        <button
                                            type="button"
                                            className="saya-btn"
                                            onClick={model.restart}
                                        >
                                            Restart now
                                        </button>
                                    </Row>
                                )}
                            </Group>
                        )}
                        <p className="saya-help">{`${RUNNING} ${stays ? STAYS : QUITS} ${LOGIN}`}</p>
                        <p className="saya-help">{NOTIFICATIONS}</p>
                    </SettingsPage>
                    <Dialog.Close className="saya-icon-btn saya-reminders-close" aria-label="Close">
                        <X size={16} aria-hidden="true" />
                    </Dialog.Close>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    )
}

function Waiting({
    item,
    now,
    onRemove,
}: {
    item: ReminderView
    now: string
    onRemove: () => void
}) {
    const name = item.text || 'Timer'
    const when =
        item.kind === 'timer' ? (
            <span role="timer">{countdown(item.remainingMs ?? 0)}</span>
        ) : (
            whenWords(item.nextAt!, now)
        )
    return (
        <Row
            label={name}
            help={
                <>
                    {when}
                    {item.repeat && ` · ${REPEAT_WORDS[item.repeat]}`}
                </>
            }
        >
            <button
                type="button"
                className="saya-btn"
                aria-label={`Remove ${name}`}
                onClick={onRemove}
            >
                Remove
            </button>
        </Row>
    )
}
