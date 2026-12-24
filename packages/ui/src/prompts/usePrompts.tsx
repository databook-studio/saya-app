import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useObservable } from '../state/hooks'
import type { Persistence } from '../state/persisted'
import type { SayaStore } from '../state/store'
import type { PromptsValue } from './context'
import { MAX_PROMPT_NAME } from './model'
import { PromptEditor, type Editing } from './PromptEditor'
import { PromptsDialog } from './PromptsDialog'
import { PromptStore, type SavedPrompts } from './store'

/** A first line, as the name to start from. */
const nameFor = (text: string) =>
    (text.trim().split('\n')[0] ?? '').slice(0, MAX_PROMPT_NAME / 2).trim()

/**
 * The shell's side of saved prompts: the list, the page, and the form. All absent when the host
 * keeps none.
 */
export function usePrompts(
    host: Persistence<SavedPrompts> | undefined,
    store: SayaStore,
    root: HTMLElement | null
): { value: PromptsValue | undefined; open: (() => void) | undefined; view: ReactNode } {
    const [saved] = useState(() => new PromptStore(host))
    const state = useObservable(saved)
    useEffect(() => void saved.hydrate(), [saved])
    const [page, setPage] = useState(false)
    const [editing, setEditing] = useState<Editing>()
    const open = useCallback(() => setPage(true), [])
    const save = useCallback((text: string) => setEditing({ name: nameFor(text), text }), [])
    const value = useMemo(
        () => (host ? { prompts: state.prompts, save, open } : undefined),
        [host, state.prompts, save, open]
    )
    const insert = (text: string) => {
        const id = store.getSnapshot().activeId ?? ''
        store.outbox.book.update(id, draft => ({
            ...draft,
            text: draft.text ? `${draft.text}\n\n${text}` : text,
        }))
        setPage(false)
    }
    const view = (
        <>
            {page && (
                <PromptsDialog
                    state={state}
                    onNew={() => setEditing({ name: '', text: '' })}
                    onEdit={setEditing}
                    onDelete={id => saved.remove(id)}
                    onInsert={insert}
                    onClose={() => setPage(false)}
                    messageBox={() => root?.querySelector<HTMLElement>('.saya-chat-pane textarea')}
                />
            )}
            {editing && (
                <PromptEditor
                    editing={editing}
                    onSave={wish => saved.put(wish, editing.id)}
                    onClose={() => setEditing(undefined)}
                />
            )}
        </>
    )
    return { value, open: host ? open : undefined, view }
}
