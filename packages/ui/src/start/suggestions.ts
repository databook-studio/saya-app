/** What is open, as far as the start screen cares. */
export type FolderKind = 'code' | 'other' | 'none'

export interface Suggestion {
    label: string
    /** Put in the message box; the person finishes it and sends it. */
    text: string
    /** The words ask for a plan first, so Plan mode is picked too. */
    plan?: true
}

const PROJECT_FILES = new Set([
    'package.json',
    'cargo.toml',
    'pyproject.toml',
    'setup.py',
    'requirements.txt',
    'go.mod',
    'pom.xml',
    'build.gradle',
    'build.gradle.kts',
    'gemfile',
    'composer.json',
    'cmakelists.txt',
    'makefile',
    'package.swift',
    'mix.exs',
    'deno.json',
])
const SOURCE = /\.(c|cc|cpp|cs|csproj|go|h|java|js|jsx|kt|php|py|rb|rs|sh|sln|sql|swift|ts|tsx)$/

/** A folder is a code project when its top level holds a project file or a source file. */
export function folderKind(entries: readonly { name: string; dir: boolean }[]): 'code' | 'other' {
    const code = entries.some(({ name, dir }) => {
        const lower = name.toLowerCase()
        return !dir && (PROJECT_FILES.has(lower) || SOURCE.test(lower))
    })
    return code ? 'code' : 'other'
}

const CODE: readonly Suggestion[] = [
    {
        label: 'Explain this project',
        text: 'Explain this project: what it does, how it is laid out and where to start reading.',
    },
    {
        label: 'Find and fix a failing test',
        text: 'Find a failing test in this project and fix it. Tell me what was wrong.',
    },
    {
        label: 'Plan a change first',
        text: 'First make a plan and wait for my approval. The change I want: ',
        plan: true,
    },
]
const REVIEW: Suggestion = {
    label: 'Review my uncommitted changes',
    text: 'Review my uncommitted changes and point out problems. Do not change any files.',
}
const TIDY: Suggestion = {
    label: 'Tidy this folder',
    text: 'Tidy this folder. First show me a plan of what would be moved or renamed, and wait for my approval.',
    plan: true,
}
const SUM_UP: Suggestion = {
    label: 'Sum up a document',
    text: 'Sum up this document in a few short points: ',
}
const SUM_UP_ATTACHED: Suggestion = {
    label: 'Sum up a document you attach',
    text: 'Sum up the attached document in a few short points, and say where in it each one is.',
}
const CHECK_CODE: Suggestion = {
    label: 'Check the code against a document',
    text: 'The attached document says what this project should do. Compare it with the code and list what is missing or different. Do not change any files.',
}
const LETTER: Suggestion = {
    label: 'Draft a letter',
    text: 'Draft a letter. It is to: \nIt is about: ',
}
const COMPARE: Suggestion = {
    label: 'Compare two web pages',
    text: 'Compare these two web pages and tell me what differs:\n1. \n2. ',
}

/**
 * At most five. None needs a service that has to be set up first. `documents`: the engine reads
 * attached ones.
 */
export function suggestionsFor(kind: FolderKind, git: boolean, documents: boolean): Suggestion[] {
    if (kind === 'code')
        return [...CODE, ...(git ? [REVIEW] : []), ...(documents ? [CHECK_CODE] : [])]
    const sum = documents ? SUM_UP_ATTACHED : SUM_UP
    return kind === 'other' ? [sum, TIDY, LETTER, COMPARE] : [sum, LETTER, COMPARE]
}
