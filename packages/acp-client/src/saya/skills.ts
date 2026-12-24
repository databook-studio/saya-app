import { Reader } from '../protocol/guards'

export const SKILLS_LIST_METHOD = '_saya/skills/list'

export interface Skill {
    name: string
    description: string
    /** `project` when the chat's folder (or a package it asked for) brought it. */
    scope: 'user' | 'project'
    /** The skill's file, when the engine says. */
    path?: string
    /** `name@commit` of the installed package it came from. */
    package?: string
}

/** Something the engine's loader left out, and why. */
export interface SkippedSkill {
    path?: string
    reason: string
}

export interface SkillsList {
    skills: Skill[]
    skipped: SkippedSkill[]
}

export function parseSkillsList(value: unknown): SkillsList {
    const r = new Reader(SKILLS_LIST_METHOD)
    const o = r.obj(value, 'result')
    return {
        skills: r.arr(o, 'skills', 'result').map((item, i) => {
            const at = `result.skills[${i}]`
            const s = r.obj(item, at)
            const skill: Skill = {
                name: r.str(s, 'name', at),
                description: r.optStr(s, 'description', at) ?? '',
                scope: r.oneOf(s, 'scope', at, ['user', 'project'] as const),
            }
            const path = r.optStr(s, 'path', at)
            const from = r.optStr(s, 'package', at)
            if (path !== undefined) skill.path = path
            if (from !== undefined) skill.package = from
            return skill
        }),
        skipped: r.arr(o, 'skipped', 'result').map((item, i) => {
            const at = `result.skipped[${i}]`
            const s = r.obj(item, at)
            const path = r.optStr(s, 'path', at)
            return { reason: r.str(s, 'reason', at), ...(path === undefined ? {} : { path }) }
        }),
    }
}
