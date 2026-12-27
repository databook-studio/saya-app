import type { ChatFolderHost, SavedFiles } from '@saya/ui'
import { invoke } from '@tauri-apps/api/core'

/** The folders of chats without one: the shell names them and asks before anything is lost. */
export const chatFolders: ChatFolderHost = {
    root: () => invoke<string>('chats_root'),
    create: () => invoke<string>('chat_folder_create'),
    open: folder => invoke<boolean>('chat_folder_open', { folder }),
    save: folder => invoke<SavedFiles | null>('chat_folder_save', { folder }),
    remove: folder => invoke<'deleted' | 'kept' | 'cancelled'>('chat_folder_delete', { folder }),
    confirmRemove: (folder, title, reminds) =>
        invoke<'delete' | 'keep' | 'cancel' | 'empty'>('chat_folder_confirm_delete', {
            folder,
            title,
            reminds,
        }),
}
