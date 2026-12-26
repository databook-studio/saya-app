import type { AvailableCommand } from '@saya/acp-client'
import {
    useContext,
    useEffect,
    useId,
    useRef,
    useState,
    type KeyboardEvent,
    type ReactNode,
} from 'react'
import { TextScaleContext } from '../primitives/text-scale'
import { PromptsContext } from '../prompts/context'
import { MAX_PROMPT_BYTES } from '../state/limits'
import { dropMention } from './mentions'
import { isLargePaste } from './pastes'
import { commandInsert, hintFor } from './slash'
import { SendButton } from './SendButton'
import { SuggestList } from './SuggestList'
import type { SearchFiles } from './useFileSearch'
import { useFileInput } from './useFileInput'
import { usePopup } from './usePopup'
import { useRecall } from './useRecall'

type Props = {
    value: string
    onChange: (value: string) => void
    /** Enter. While a turn runs the caller queues the message instead of sending it. */
    onSend: () => void
    onStop: () => void
    turn: 'idle' | 'running' | 'cancelling'
    commands: readonly AvailableCommand[]
    /** This chat's earlier prompts, oldest first, for the arrow keys. */
    history?: readonly string[]
    /** Absent: typing @ suggests nothing. Present: files of the folder matching the query. */
    searchFiles?: SearchFiles
    /** A file was chosen from the @ list; the caller shows it as a chip. */
    onMention?: (path: string) => void
    /** Text over 2,000 characters was pasted: the caller keeps it as a chip. Absent: it is pasted as usual. */
    onLargePaste?: (text: string) => void
    /** Files pasted or dropped. Absent: the composer leaves pastes and drops alone. */
    onFiles?: (files: File[]) => void
    /** Typing works but sending waits (the chat is still opening). */
    holdSend?: boolean
    /** Why typing is unavailable (engine not ready), shown instead of the placeholder. */
    disabledReason?: string
    /** No model provider is set up: nothing is sent, and this opens the place to set one up. */
    setUp?: (() => void) | undefined
    /** Left of the text: the "+" menu. */
    leading?: ReactNode
    /** Right of the text, before Send: the model and effort controls. */
    trailing?: ReactNode
    /** Above the text: queued messages, mention chips, the attachment tray. */
    tray?: ReactNode
    /** True when something besides text (an image, a file) is ready to send. */
    hasAttachments?: boolean
    placeholder?: string
    /** Focuses the text (caret at the end) whenever this number changes. */
    focusSignal?: number
    /** The start screen: take the cursor as soon as the box can, unless something else has it. */
    startHere?: boolean
    /** A problem with the attachments, shown under the text. */
    error?: string
}

const NO_PROMPTS: never[] = []
/**
 * As tall as what the box shows. An empty one is measured with its placeholder, which WebKit
 * leaves out of the height, so that a large text size does not clip it.
 */
function fitHeight(el: HTMLTextAreaElement) {
    const empty = el.value === ''
    if (empty) el.value = el.placeholder
    el.style.height = 'auto'
    // The cap grows with the text size (the root font size; 16 px is 100%).
    const root = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
    el.style.height = `${Math.min(el.scrollHeight, (200 * root) / 16)}px`
    if (empty) el.value = ''
}

const byteLength = (text: string) => new TextEncoder().encode(text).length
/**
 * Multiline input: Enter sends (or queues), Shift+Enter adds a line, Escape stops a running turn,
 * a leading slash suggests the engine's commands, @ suggests files, and the arrow keys walk the
 * chat's earlier prompts. The draft is the caller's, so a failed send can give it back.
 */
export function Composer({
    value,
    onChange,
    onSend,
    onStop,
    turn,
    commands,
    history = [],
    searchFiles,
    onMention,
    onFiles,
    onLargePaste,
    disabledReason,
    holdSend = false,
    setUp,
    leading,
    trailing,
    tray,
    hasAttachments = false,
    placeholder = 'Ask Saya…',
    focusSignal,
    startHere,
    error,
}: Props) {
    const area = useRef<HTMLTextAreaElement>(null)
    const caretAfter = useRef<number | undefined>(undefined)
    const listId = useId()
    const [caret, setCaret] = useState(0)
    const [active, setActive] = useState(0)
    const [dismissed, setDismissed] = useState(false)
    const prompts = useContext(PromptsContext)?.prompts ?? NO_PROMPTS
    const popup = usePopup({ value, caret, commands, searchFiles, prompts })
    const shown = dismissed ? undefined : popup
    const stepHistory = useRecall(history, value, onChange)
    const scale = useContext(TextScaleContext)
    const bytes = byteLength(value)
    const tooLong = bytes > MAX_PROMPT_BYTES
    const idle = turn === 'idle'
    const canSend =
        turn !== 'cancelling' &&
        !disabledReason &&
        !holdSend &&
        !setUp &&
        !tooLong &&
        (value.trim().length > 0 || hasAttachments)
    const hint = hintFor(value, commands)
    const idleHint = idle ? placeholder : 'Queue a message… (Esc stops the reply)'
    const shownPlaceholder = disabledReason ?? hint ?? idleHint

    useEffect(() => {
        const el = area.current
        if (!el) return
        fitHeight(el)
        if (caretAfter.current !== undefined) {
            el.setSelectionRange(caretAfter.current, caretAfter.current)
            caretAfter.current = undefined
        }
    }, [value, scale, shownPlaceholder])

    useEffect(() => {
        const el = area.current
        if (!el || focusSignal === undefined) return
        el.focus()
        el.setSelectionRange(el.value.length, el.value.length)
    }, [focusSignal])

    useEffect(() => {
        const held = document.activeElement
        if (startHere && !disabledReason && (!held || held === document.body)) area.current?.focus()
    }, [startHere, disabledReason])

    const edit = (next: string, at: number) => {
        setActive(0)
        setDismissed(false)
        setCaret(at)
        onChange(next)
    }

    const pick = (index: number) => {
        if (!shown) return
        if (shown.kind === 'slash') {
            const saved = shown.prompts[index]
            const command = shown.commands[index - shown.prompts.length]
            if (command) edit(commandInsert(command), commandInsert(command).length)
            else if (saved) edit(saved.text, saved.text.length)
        } else {
            const path = shown.options[index]?.id
            if (path === undefined) return
            const next = dropMention(value, shown.mention, caret)
            caretAfter.current = next.caret
            onMention?.(path)
            edit(next.text, next.caret)
        }
        area.current?.focus()
    }

    const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.nativeEvent.isComposing) return
        const count = shown?.options.length ?? 0
        if (shown && event.key === 'ArrowDown') {
            event.preventDefault()
            setActive(index => (index + 1) % count)
        } else if (shown && event.key === 'ArrowUp') {
            event.preventDefault()
            setActive(index => (index + count - 1) % count)
        } else if (shown && (event.key === 'Enter' || event.key === 'Tab')) {
            event.preventDefault()
            pick(active)
        } else if (shown && event.key === 'Escape') {
            event.preventDefault()
            setDismissed(true)
        } else if (event.key === 'Escape' && turn === 'running') {
            event.preventDefault()
            onStop()
        } else if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()
            if (canSend) onSend()
        } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            const handled = stepHistory(event.key === 'ArrowUp' ? 'up' : 'down')
            if (handled) event.preventDefault()
        }
    }

    const dropped = useFileInput(onFiles)

    return (
        // The wrapper only receives drops; typing, pasting and sending happen in the textarea.
        <div className="saya-composer" onDragOver={dropped.onDragOver} onDrop={dropped.onDrop}>
            {shown && (
                <SuggestList
                    listId={listId}
                    label={shown.label}
                    options={shown.options}
                    active={active}
                    onPick={pick}
                />
            )}
            {tray}
            <div className="saya-composer-row">
                {leading}
                <textarea
                    ref={area}
                    className="saya-input"
                    aria-label="Message"
                    placeholder={shownPlaceholder}
                    rows={1}
                    value={value}
                    disabled={disabledReason !== undefined}
                    aria-controls={shown ? listId : undefined}
                    aria-activedescendant={shown ? `${listId}-${active}` : undefined}
                    aria-autocomplete="list"
                    onChange={event => edit(event.target.value, event.target.selectionStart)}
                    onSelect={event => setCaret(event.currentTarget.selectionStart)}
                    onKeyDown={onKeyDown}
                    onPaste={event => {
                        dropped.onPaste(event)
                        if (event.defaultPrevented || !onLargePaste) return
                        const text = event.clipboardData?.getData('text/plain') ?? ''
                        if (!isLargePaste(text)) return
                        event.preventDefault()
                        onLargePaste(text)
                    }}
                />
                {trailing}
                <SendButton turn={turn} canSend={canSend} onSend={onSend} onStop={onStop} />
            </div>
            {setUp && (
                <p role="status" className="saya-composer-hint">
                    No model provider is set up yet, so nothing can be sent. What you type is kept.{' '}
                    <button type="button" className="saya-link" onClick={setUp}>
                        Set up a provider
                    </button>
                </p>
            )}
            {error && (
                <p role="status" className="saya-composer-hint" data-level="error">
                    {error}
                </p>
            )}
            {tooLong && (
                <p role="status" className="saya-composer-hint" data-level="error">
                    {`This message is ${Math.ceil(bytes / 1024)} KB; the limit is ${MAX_PROMPT_BYTES / 1024} KB.`}
                </p>
            )}
        </div>
    )
}
