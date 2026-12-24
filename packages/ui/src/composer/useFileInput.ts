import type { ClipboardEvent, DragEvent } from 'react'

/** Paste and drop handlers that hand files over. Without `onFiles` they do nothing. */
export function useFileInput(onFiles: ((files: File[]) => void) | undefined) {
    const take = (list: FileList | undefined | null, event: { preventDefault(): void }) => {
        const files = Array.from(list ?? [])
        if (!onFiles || files.length === 0) return
        event.preventDefault()
        onFiles(files)
    }
    return {
        onPaste: (event: ClipboardEvent<HTMLTextAreaElement>) =>
            take(event.clipboardData?.files, event),
        onDragOver: (event: DragEvent<HTMLDivElement>) => {
            if (onFiles) event.preventDefault()
        },
        onDrop: (event: DragEvent<HTMLDivElement>) => take(event.dataTransfer?.files, event),
    }
}
