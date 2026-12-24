/** A small invented file list for the playground's @ mentions. Nothing here is real. */
export const FILES = [
    'AGENTS.md',
    'notes.md',
    'summary.md',
    'launch/plan.md',
    'launch/timeline.md',
    'launch/checklist.md',
    'meetings/2025-03-04.md',
    'meetings/2025-03-11.md',
    'drafts/blog-post.md',
    'drafts/press-release.md',
    'data/budget.csv',
    'data/signups.csv',
]

/** Fuzzy match: the query's letters in order; consecutive and file-name hits rank higher. */
export function fuzzyScore(path: string, query: string): number | undefined {
    const text = path.toLowerCase()
    const name = text.slice(text.lastIndexOf('/') + 1)
    let score = 0
    let from = 0
    for (const ch of query.toLowerCase()) {
        const at = text.indexOf(ch, from)
        if (at < 0) return undefined
        score += at === from ? 3 : 1
        if (at >= text.length - name.length) score += 2
        from = at + 1
    }
    return score - text.length / 100
}

/** Matching paths, best first, at most `limit`. */
export function searchFakeFiles(query: string, limit: number): string[] {
    return FILES.flatMap(path => {
        const score = fuzzyScore(path, query)
        return score === undefined ? [] : [{ path, score }]
    })
        .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
        .slice(0, limit)
        .map(entry => entry.path)
}
