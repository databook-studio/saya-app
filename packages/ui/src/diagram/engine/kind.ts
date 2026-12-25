/** Which diagram a source is, from its first word. Small: the page uses it too. */
export type Kind = 'flowchart' | 'sequence' | 'state' | 'class' | 'er'

export const KIND_NAMES: Record<Kind, string> = {
    flowchart: 'Flowchart',
    sequence: 'Sequence diagram',
    state: 'State diagram',
    class: 'Class diagram',
    er: 'ER diagram',
}

const HEADERS: [RegExp, Kind][] = [
    [/^(graph|flowchart)(\s|;|$)/, 'flowchart'],
    [/^sequenceDiagram\b/, 'sequence'],
    [/^stateDiagram(-v2)?\b/, 'state'],
    [/^classDiagram(-v2)?\b/, 'class'],
    [/^erDiagram\b/, 'er'],
]

export const kindOfHeader = (line: string): Kind | undefined =>
    HEADERS.find(([pattern]) => pattern.test(line))?.[1]
