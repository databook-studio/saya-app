import type { System } from '../utils/platform'

type Key = Pick<KeyboardEvent, 'type' | 'code' | 'ctrlKey' | 'shiftKey' | 'altKey'>

/**
 * Keys the terminal must not take, off the Mac: Ctrl+V pastes, and Ctrl+C copies when text is
 * selected (without a selection it stays the interrupt). On the Mac these are Cmd keys already.
 */
export function browserOwns(event: Key, selected: boolean, system: System): boolean {
    if (system === 'mac' || !event.ctrlKey || event.altKey) return false
    if (event.code === 'KeyV') return true
    return event.code === 'KeyC' && selected
}
