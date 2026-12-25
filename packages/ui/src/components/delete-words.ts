import type { ChatFolder } from './useChatFolders'

/** What deleting a chat takes, in plain words. */
export function deleteWords({ files }: ChatFolder, copy: boolean): string {
    const gone = 'The chat and its history are deleted for good.'
    if (copy) return `${gone} Its separate copy of the project stays on disk.`
    if (files === 'own') return `${gone} So is its folder, which holds no files.`
    if (files === 'shared') return `${gone} Its files stay: another chat uses the same folder.`
    if (files === 'unknown') return `${gone} Its files stay: other chats could not be checked.`
    return `${gone} Files in the project folder stay.`
}
