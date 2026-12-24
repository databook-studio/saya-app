import { MAX_KEPT_PICTURES } from './limits'
import type { TranscriptItem } from './types'

/** Keeps the newest sent pictures up to the limit; older messages keep their names only. */
export function trimPictures(items: TranscriptItem[]): TranscriptItem[] {
    let room = MAX_KEPT_PICTURES
    const out = [...items]
    for (let i = out.length - 1; i >= 0; i--) {
        const item = out[i]!
        if (item.kind !== 'user' || !item.pictures) continue
        room -= item.pictures.reduce((sum, picture) => sum + picture.length, 0)
        if (room < 0) {
            const { pictures: _, ...rest } = item
            out[i] = rest
        }
    }
    return out
}
