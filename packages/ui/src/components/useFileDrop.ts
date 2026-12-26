import { useEffect, useRef, type RefObject } from 'react'
import type { DocumentLimits } from '@saya/acp-client'
import { documentEndings } from '../composer/document-kind'
import { hostError } from '../state/worktrees'
import type { ReadFile } from '../composer/useAttachments'
import type { ChatHost } from './types'

const skippedNotice = (count: number) =>
    `${count} ${count === 1 ? 'item was' : 'items were'} not added: only files, or items inside this chat’s folder, can be.`

const outsideNotice = (count: number) =>
    `Only items inside this chat’s folder can be added. ${count} ${
        count === 1 ? 'item outside it was' : 'items outside it were'
    } not added.`

/**
 * Turns files dropped on `area` into @-mentions of paths inside the chat's folder, and into
 * attached files for those outside it that the host read. The host decides which is which.
 * Several composers can listen at once: each reacts only to a drop that lands on it.
 */
export function useFileDrop(args: {
    host: ChatHost | undefined
    area: RefObject<HTMLElement | null>
    cwd: string
    /** Set when documents can be attached: which, and how large. */
    documents?: DocumentLimits | undefined
    onMention: (path: string) => void
    onFiles: (files: ReadFile[]) => void
    onNotice: (message: string) => void
}): void {
    const { host, area, cwd } = args
    const latest = useRef(args)
    useEffect(() => {
        latest.current = args
    })
    const listen = host?.onFilesDropped
    const resolve = host?.resolveDropped
    useEffect(() => {
        if (!listen || !resolve || !cwd) return
        return listen(({ paths, x, y }) => {
            const box = area.current?.getBoundingClientRect()
            if (!box || x < box.left || x > box.right || y < box.top || y > box.bottom) return
            const { onMention, onFiles, onNotice } = latest.current
            const { documents } = latest.current
            const asked = documents
                ? resolve(cwd, paths, {
                      maxBytes: documents.maxBytes,
                      endings: documentEndings(documents),
                  })
                : resolve(cwd, paths)
            void asked.then(
                ({ inside, outside, files }) => {
                    inside.forEach(onMention)
                    if (files?.length) onFiles(files)
                    // A host that reads outside files reports only what it could not take.
                    if (outside > 0) onNotice((files ? skippedNotice : outsideNotice)(outside))
                },
                error => onNotice(hostError(error))
            )
        })
    }, [listen, resolve, cwd, area])
}
