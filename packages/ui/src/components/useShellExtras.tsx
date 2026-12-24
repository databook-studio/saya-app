import { useMemo } from 'react'
import { useShellDocuments } from '../composer/useShellDocuments'
import { usePrompts } from '../prompts/usePrompts'
import { useShellReminders } from '../reminders/useShellReminders'
import { useReport } from '../report/useReport'

type Reminders = Parameters<typeof useShellReminders>
type Documents = Parameters<typeof useShellDocuments>

/**
 * The parts of the shell that are the app's own and not the engine's: reminders, saved prompts
 * and the problem report.
 */
export function useShellExtras(
    host: Reminders[0],
    store: Reminders[1],
    state: Parameters<typeof useReport>[1],
    known: Reminders[2],
    local: {
        settings: Reminders[3]
        meta: Documents[2]
        metaMap: Documents[3]
    },
    prefs: Reminders[4],
    root: HTMLElement | null
) {
    const reminders = useShellReminders(host, store, known, local.settings, prefs)
    const prompts = usePrompts(host.prompts, store, root)
    const report = useReport(host, state)
    const documents = useShellDocuments(store, state, local.meta, local.metaMap)
    const view = useMemo(
        () => (
            <>
                {reminders.view}
                {prompts.view}
                {report.view}
            </>
        ),
        [reminders.view, prompts.view, report.view]
    )
    return { reminders, prompts, report, documents, view }
}
