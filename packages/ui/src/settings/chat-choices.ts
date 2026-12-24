import { effortOption, modelOption, selectableModes } from '../state/modes'
import type { StoreState } from '../state/types'
import type { ChatChoices } from './ChatsSection'

/** What the engine offers for modes and models, from the chat in view or any other open chat. */
export function chatChoices(state: StoreState): ChatChoices {
    const views = [
        ...(state.activeId && state.sessions[state.activeId]
            ? [state.sessions[state.activeId]!]
            : []),
        ...Object.values(state.sessions),
    ]
    const withModes = views.find(view => view.modes)
    const withModel = views.find(view => modelOption(view.configOptions))
    const withEffort = views.find(view => effortOption(view.configOptions))
    return {
        modes: selectableModes(withModes?.modes),
        model: withModel && modelOption(withModel.configOptions),
        effort: withEffort && effortOption(withEffort.configOptions),
    }
}
