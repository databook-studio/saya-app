import type { ChatFolder } from './useChatFolders'

type CopyWords = { stays: string; takes?: string | undefined }

/** What deleting a chat takes, in plain words. */
export function deleteWords(folder: ChatFolder, copy?: CopyWords, reminds = false): string {
    const words = whatGoes(folder, copy)
    return reminds ? `${words} Reminders it set stay.` : words
}

function whatGoes({ files }: ChatFolder, copy?: CopyWords): string {
    const gone = 'The chat and its history are deleted for good.'
    if (copy) {
        const kept = `${gone} Its separate copy of the project stays on disk`
        if (copy.stays) return `${kept}. ${copy.stays}`
        return [`${kept} unless you remove it.`, copy.takes].filter(Boolean).join(' ')
    }
    if (files === 'own') return `${gone} So is its folder, which holds no files.`
    if (files === 'shared') return `${gone} Its files stay: another chat uses the same folder.`
    if (files === 'unknown') return `${gone} Its files stay: other chats could not be checked.`
    return `${gone} Files in the project folder stay.`
}
