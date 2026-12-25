import type { ChatFolder } from './useChatFolders'

/** What deleting a chat takes, in plain words. */
export function deleteWords(folder: ChatFolder, copy?: { stays: string }, reminds = false): string {
    const words = whatGoes(folder, copy)
    return reminds ? `${words} Reminders it set stay.` : words
}

function whatGoes({ files }: ChatFolder, copy?: { stays: string }): string {
    const gone = 'The chat and its history are deleted for good.'
    if (copy) {
        const kept = `${gone} Its separate copy of the project stays on disk`
        return copy.stays ? `${kept}. ${copy.stays}` : `${kept} unless you remove it.`
    }
    if (files === 'own') return `${gone} So is its folder, which holds no files.`
    if (files === 'shared') return `${gone} Its files stay: another chat uses the same folder.`
    if (files === 'unknown') return `${gone} Its files stay: other chats could not be checked.`
    return `${gone} Files in the project folder stay.`
}
