/** A picture as a file, or as the address an `<img>` shows it from. */
import { createContext } from 'react'
import type { Drawing } from './engine/svg'

/** Saves a picture where the user says, in a native dialog; absent: the host cannot. */
export const SavePicture = createContext<
    ((suggestedName: string, bytes: Uint8Array) => Promise<boolean>) | undefined
>(undefined)

/** Shown only through `<img>`, where a picture runs nothing and loads nothing. */
export const addressOf = (drawing: Drawing): string =>
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawing.svg)}`

export const svgBytes = (drawing: Drawing): Uint8Array => new TextEncoder().encode(drawing.svg)

const MOST_SIDE = 8192
const MOST_PIXELS = 16_000_000

/** The scale a PNG is drawn at: twice the size, less when that would be too many pixels. */
export const scaleFor = (width: number, height: number): number =>
    Math.min(2, MOST_SIDE / Math.max(width, height), Math.sqrt(MOST_PIXELS / (width * height)))

export async function pngBytes(drawing: Drawing): Promise<Uint8Array> {
    const image = new Image()
    image.src = addressOf(drawing)
    await image.decode()
    const scale = scaleFor(drawing.width, drawing.height)
    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(drawing.width * scale)
    canvas.height = Math.floor(drawing.height * scale)
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/png'))
    if (!blob) throw new Error('no picture')
    return new Uint8Array(await blob.arrayBuffer())
}
