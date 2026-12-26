/** Every bound on a diagram, and the graph the flowchart-like kinds are read into. */
export const LIMITS = {
    source: 20_000,
    lines: 500,
    line: 2_000,
    nodes: 150,
    edges: 300,
    groups: 30,
    rows: 60,
    participants: 30,
    events: 250,
    output: 1_000_000,
    side: 16_000,
} as const

export type Why = 'large' | 'kind' | 'syntax'

export class Refused extends Error {
    constructor(readonly why: Why) {
        super(why)
    }
}

export const refuse = (why: Why): never => {
    throw new Refused(why)
}

export type Shape =
    | 'rect'
    | 'round'
    | 'stadium'
    | 'subroutine'
    | 'cylinder'
    | 'circle'
    | 'diamond'
    | 'hexagon'
    | 'start'
    | 'end'
    | 'bar'
    | 'note'

export type Marker =
    | 'none'
    | 'arrow'
    | 'circle'
    | 'cross'
    | 'triangle'
    | 'diamond'
    | 'filled-diamond'
    | 'one'
    | 'zero-one'
    | 'many'
    | 'zero-many'

export interface Node {
    label: string[]
    shape: Shape
    /** Compartments under the title: a class's members, an entity's attributes. */
    rows: string[][]
    group?: string | undefined
}

export interface Edge {
    from: string
    to: string
    label: string[]
    line: 'solid' | 'dotted' | 'thick' | 'hidden'
    tail: Marker
    head: Marker
    tailText?: string | undefined
    headText?: string | undefined
}

export interface Group {
    title: string[]
    parent?: string | undefined
}

export type Direction = 'TB' | 'BT' | 'LR' | 'RL'

/** A graph being read. Names are the model's text, so they are only ever keys of a `Map`. */
export class Graph {
    direction: Direction = 'TB'
    readonly nodes = new Map<string, Node>()
    readonly edges: Edge[] = []
    readonly groups = new Map<string, Group>()
    private readonly open: string[] = []

    /** The node of this name, made on first sight inside whatever group is open. */
    node(id: string, shape: Shape = 'rect'): Node {
        let node = this.nodes.get(id)
        if (!node) {
            if (this.nodes.size >= LIMITS.nodes) refuse('large')
            node = { label: [id], shape, rows: [], group: this.open.at(-1) }
            this.nodes.set(id, node)
        }
        return node
    }

    link(edge: Partial<Edge> & Pick<Edge, 'from' | 'to'>): void {
        if (this.edges.length >= LIMITS.edges) refuse('large')
        this.edges.push({ label: [], line: 'solid', tail: 'none', head: 'arrow', ...edge })
    }

    enter(id: string, title: string[]): void {
        if (this.groups.size >= LIMITS.groups) refuse('large')
        if (!this.groups.has(id)) this.groups.set(id, { title, parent: this.open.at(-1) })
        this.open.push(id)
    }

    leave(): void {
        if (this.open.pop() === undefined) refuse('syntax')
    }

    get group(): string | undefined {
        return this.open.at(-1)
    }

    /** A link to a group's name goes to the group's first node: the layout links nodes. */
    finish(): void {
        const first = new Map<string, string>()
        const linked = new Set(this.groups.keys())
        for (const [id, node] of this.nodes)
            for (let g = node.group; g; g = this.groups.get(g)?.parent)
                if (!first.has(g) && !linked.has(id)) first.set(g, id)
        for (const edge of this.edges) {
            edge.from = first.get(edge.from) ?? edge.from
            edge.to = first.get(edge.to) ?? edge.to
        }
        for (const id of this.groups.keys()) if (first.has(id)) this.nodes.delete(id)
        if (this.nodes.size === 0) refuse('syntax')
    }
}
