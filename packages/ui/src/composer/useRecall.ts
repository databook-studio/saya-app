import { useState } from 'react'
import { NO_RECALL, recall, type RecallState } from './history'

/** Arrow-key recall of the chat's earlier prompts. Returns true when it handled the key. */
export function useRecall(
    prompts: readonly string[],
    value: string,
    onChange: (value: string) => void
) {
    const [state, setState] = useState<RecallState>(NO_RECALL)
    // An edit (or a clear) ends the recall.
    const current = value === state.shown ? state : NO_RECALL
    return (direction: 'up' | 'down'): boolean => {
        const step = recall(prompts, current, value, direction)
        if (!step) return false
        setState(step.state)
        onChange(step.value)
        return true
    }
}
