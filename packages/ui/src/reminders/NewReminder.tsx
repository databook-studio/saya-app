import { useId, useState, type FormEvent } from 'react'
import type { ReminderRepeat } from '@saya/acp-client'
import { Group } from '../settings/kit'
import { REPEAT_WORDS } from './words'
import type { ReminderWish } from './types'

const QUICK = [5, 10, 25, 60]
const MAX_TEXT = 200

type Props = {
    /** The wall time now, for the date and time first shown. */
    now: string
    /** Answers whether it was added. */
    onAdd: (wish: ReminderWish) => Promise<boolean>
}

/** A timer or a reminder, set by hand. */
export function NewReminder({ now, onAdd }: Props) {
    const [kind, setKind] = useState<'timer' | 'reminder'>('timer')
    return (
        <Group title="New" card={false}>
            <div className="saya-reminder-kinds" role="radiogroup" aria-label="What to add">
                {(['timer', 'reminder'] as const).map(k => (
                    <label key={k} data-checked={kind === k || undefined}>
                        <input
                            type="radio"
                            name="reminder-kind"
                            checked={kind === k}
                            onChange={() => setKind(k)}
                        />
                        {k === 'timer' ? 'Timer' : 'Reminder'}
                    </label>
                ))}
            </div>
            {kind === 'timer' ? <TimerForm onAdd={onAdd} /> : <AtForm now={now} onAdd={onAdd} />}
        </Group>
    )
}

function TimerForm({ onAdd }: Pick<Props, 'onAdd'>) {
    const [minutes, setMinutes] = useState('')
    const [text, setText] = useState('')
    const id = useId()
    const label = text.trim() ? { text: text.trim() } : {}
    const submit = async (event: FormEvent) => {
        event.preventDefault()
        const inSeconds = Math.round(Number(minutes) * 60)
        if (await onAdd({ inSeconds, ...label })) {
            setMinutes('')
            setText('')
        }
    }
    return (
        <form className="saya-reminder-form" onSubmit={e => void submit(e)}>
            <div className="saya-reminder-quick">
                {QUICK.map(n => (
                    <button
                        key={n}
                        type="button"
                        className="saya-btn"
                        onClick={() => void onAdd({ inSeconds: n * 60, ...label })}
                    >
                        {n} minutes
                    </button>
                ))}
            </div>
            <label htmlFor={`${id}-m`}>Minutes</label>
            <input
                id={`${id}-m`}
                type="number"
                min={0.1}
                max={1440}
                step="any"
                required
                value={minutes}
                onChange={e => setMinutes(e.target.value)}
            />
            <label htmlFor={`${id}-t`}>Label (optional)</label>
            <input
                id={`${id}-t`}
                type="text"
                maxLength={MAX_TEXT}
                value={text}
                onChange={e => setText(e.target.value)}
            />
            <button type="submit" className="saya-btn" data-variant="primary">
                Start timer
            </button>
        </form>
    )
}

function AtForm({ now, onAdd }: Props) {
    const [text, setText] = useState('')
    const [date, setDate] = useState(now.slice(0, 10))
    const [time, setTime] = useState(now.slice(11, 16))
    const [repeat, setRepeat] = useState<ReminderRepeat | ''>('')
    const id = useId()
    const submit = async (event: FormEvent) => {
        event.preventDefault()
        const wish = { text: text.trim(), at: `${date}T${time}`, ...(repeat ? { repeat } : {}) }
        if (await onAdd(wish)) setText('')
    }
    return (
        <form className="saya-reminder-form" onSubmit={e => void submit(e)}>
            <label htmlFor={`${id}-t`}>What to remind you of</label>
            <input
                id={`${id}-t`}
                type="text"
                required
                maxLength={MAX_TEXT}
                value={text}
                onChange={e => setText(e.target.value)}
            />
            <label htmlFor={`${id}-d`}>Date</label>
            <input
                id={`${id}-d`}
                type="date"
                required
                value={date}
                onChange={e => setDate(e.target.value)}
            />
            <label htmlFor={`${id}-h`}>Time</label>
            <input
                id={`${id}-h`}
                type="time"
                required
                value={time}
                onChange={e => setTime(e.target.value)}
            />
            <label htmlFor={`${id}-r`}>Repeat</label>
            <select
                id={`${id}-r`}
                value={repeat}
                onChange={e => setRepeat(e.target.value as ReminderRepeat | '')}
            >
                <option value="">Once</option>
                {Object.entries(REPEAT_WORDS).map(([value, words]) => (
                    <option key={value} value={value}>
                        {words}
                    </option>
                ))}
            </select>
            <button type="submit" className="saya-btn" data-variant="primary">
                Add reminder
            </button>
        </form>
    )
}
