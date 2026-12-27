import type { ChatFolderHost } from '../src'

const ROOT = '/app-data/chats'

/** The shell's folders for chats without one, without a shell: names only, no files. */
export function fakeChatFolders(): ChatFolderHost & { lose(): void } {
    let made = 0
    let gone = false
    return {
        /** From now on the first chat's files are gone. */
        lose: () => void (gone = true),
        root: async () => ROOT,
        create: async () => `${ROOT}/2026-01-0${++made}-0a1b2c3d`,
        open: async folder => gone && folder.includes('/2026-01-01-'),
        save: async () => ({ destination: '/work/other', copied: 3, kept: 1, skipped: 0 }),
        remove: async () => 'kept',
    }
}
