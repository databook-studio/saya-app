/** The scripted engine's answers for the Skills page and the settings pages. Invented data. */
import { PAST } from './script-data'
import type { Params } from './script-details'

export const PAGES_META = {
    skills: { maxSkills: 50 },
    instructions: { maxBytes: 16384 },
    sessionSearch: { minQueryChars: 2, maxQueryChars: 100, maxHits: 50 },
    memory: { add: true, forget: true, scopes: ['everywhere', 'project'] },
}

export const SKILL_COMMAND = {
    name: 'summarise',
    description: 'Summarises notes into a short list',
    _meta: { saya: { kind: 'skill' } },
}

export class PagesScript {
    private lines = [
        { id: 'pp-1', text: 'Use British spelling.', scope: 'everywhere' },
        { id: 'pp-2', text: 'Keep summaries under ten lines.', scope: 'project' },
    ]

    /** The `memory` block of the session details. */
    memory() {
        return {
            enabled: true,
            mode: 'assisted',
            choices: true,
            file: '/home/you/.config/saya/MEMORY.md',
            items: this.lines,
        }
    }

    private instructions = { text: 'Prefer short answers.\n', version: 1 }

    private instructionsFile() {
        return {
            file: '/home/you/.config/saya/instructions.md',
            text: this.instructions.text,
            digest: `d${this.instructions.version}`,
            maxBytes: 16384,
            enabled: true,
        }
    }

    handle(method: string, params: Params): unknown {
        if (method === '_saya/sessions/search') {
            const query = String(params.query).toLowerCase()
            const hits = PAST.filter(p => `${p.user} ${p.agent}`.toLowerCase().includes(query)).map(
                p => ({
                    sessionId: p.sessionId,
                    cwd: p.cwd,
                    title: p.title,
                    snippet: p.agent.slice(0, 160),
                })
            )
            return { hits, truncated: false }
        }
        if (method === '_saya/memory/add') {
            const item = {
                id: `pp-${this.lines.length + 10}`,
                text: String(params.text),
                scope: params.everywhere ? 'everywhere' : 'project',
            }
            this.lines = [...this.lines, item]
            return { added: true, item }
        }
        if (method === '_saya/memory/forget') {
            const before = this.lines.length
            this.lines = this.lines.filter(line => line.id !== params.id)
            return { forgotten: this.lines.length < before }
        }
        if (method === '_saya/instructions/get') return this.instructionsFile()
        if (method === '_saya/instructions/set') {
            if (params.expectedDigest !== `d${this.instructions.version}`)
                throw { code: -32602, message: 'the file changed since it was read' }
            this.instructions = {
                text: String(params.text),
                version: this.instructions.version + 1,
            }
            return this.instructionsFile()
        }
        if (method === '_saya/skills/list')
            return {
                skills: [
                    {
                        name: 'summarise',
                        description: 'Summarises notes into a short list',
                        scope: 'project',
                        path: '/work/notes/.saya/skills/summarise/SKILL.md',
                    },
                    {
                        name: 'tidy',
                        description: 'Tidies a draft without changing its meaning',
                        scope: 'user',
                        path: '/home/you/.config/saya/skills/tidy/SKILL.md',
                    },
                ],
                skipped: [
                    {
                        path: '/work/notes/.saya/skills/old/SKILL.md',
                        reason: 'the name does not match its folder',
                    },
                ],
            }
        return undefined
    }
}
