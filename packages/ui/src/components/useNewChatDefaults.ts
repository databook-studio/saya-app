import { useEffect } from 'react'
import type { AppSettings } from '../settings'
import type { SayaStore } from '../state/store'

/** The mode, model and effort the user wants new chats to start with, handed to the store. */
export function useNewChatDefaults(store: SayaStore, prefs: AppSettings): void {
    useEffect(
        () =>
            store.setNewChatDefaults({
                mode: prefs.defaultMode,
                model: prefs.defaultModel,
                effort: prefs.defaultEffort,
            }),
        [store, prefs.defaultMode, prefs.defaultModel, prefs.defaultEffort]
    )
}
