import { useEffect } from 'react'
import { SavePicture } from '../src/diagram/files'
import { printReady } from '../src/export/print-ready'
import { PrintView } from '../src/export/PrintView'
import { emptySession } from '../src/state/session-view'
import { Markdown } from '../src/transcript/Markdown'

const block = (source: string) => `\`\`\`mermaid\n${source}\n\`\`\``

const FLOW = `flowchart TD
    A[New request] --> B{Signed in?}
    B -->|yes| C[(Orders store)]
    B -- no --> D([Show sign-in])
    D -.-> A
    subgraph Work
      C ==> E[Build the report<br/>and send it]
      E --> F((Done))
    end`

const ANSWER = [
    'How a request moves:',
    block(FLOW),
    'Who says what:',
    block(`sequenceDiagram
    autonumber
    participant U as User
    participant A as App
    participant S as Service
    U->>+A: Ask for the report
    A->>S: Fetch the orders
    alt found
      S-->>A: 42 orders
    else none
      Note over A,S: Nothing to show
    end
    A-->>-U: Report`),
    'The states, the classes and the tables:',
    block(`stateDiagram-v2
    direction LR
    [*] --> Draft
    Draft --> Review : submit
    Review --> Draft : changes
    Review --> Published : approve
    Published --> [*]`),
    block(`classDiagram
    class Report {
      +String title
      +render() void
    }
    Report <|-- Weekly
    Report "1" *-- "many" Section`),
    block(`erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER {
      int id PK
      date placed
    }`),
    'A kind that is not drawn:',
    block(`gantt\n    title Launch\n    section Writing\n    Draft :a1, 2026-03-01, 7d`),
].join('\n\n')

/** `?demo=diagrams`: one answer with each kind of diagram. `&writing`: one still arriving. */
export function DiagramDemo() {
    const writing = new URLSearchParams(window.location.search).has('writing')
    const text = writing
        ? 'How a request moves:\n\n```mermaid\nflowchart TD\n    A[New req'
        : ANSWER
    return (
        <div className="saya-root" style={{ display: 'block', overflow: 'auto' }}>
            <div style={{ maxWidth: '46rem', margin: '0 auto', padding: '1rem' }}>
                <SavePicture.Provider value={async () => true}>
                    <Markdown text={text} onOpenLink={() => undefined} />
                </SavePicture.Provider>
            </div>
        </div>
    )
}

/** `?demo=diagramprint`: the printed copy of that answer. */
export function DiagramPrintDemo() {
    useEffect(() => void printReady().then(() => (document.body.dataset.ready = 'yes')), [])
    const session = {
        ...emptySession('print'),
        items: [{ kind: 'agent' as const, id: 'a', text: ANSWER }],
    }
    return <PrintView title="How a request moves" session={session} />
}
