import type { Segment } from './highlight'

/** Coloured runs as elements. The text is only ever a text node. */
export function Segments({ segments }: { segments: readonly Segment[] }) {
    return segments.map((segment, i) =>
        segment.className ? (
            <span key={i} className={segment.className}>
                {segment.text}
            </span>
        ) : (
            segment.text
        )
    )
}

/** The runs cut at line ends, for a view that draws one row per line. */
export function splitLines(segments: readonly Segment[]): Segment[][] {
    const lines: Segment[][] = [[]]
    for (const { text, className } of segments) {
        text.split('\n').forEach((part, i) => {
            if (i > 0) lines.push([])
            if (part) lines[lines.length - 1]!.push({ text: part, className })
        })
    }
    return lines
}
