import { ProtocolError } from './errors'

export type Obj = Record<string, unknown>

export const isObj = (value: unknown): value is Obj =>
    typeof value === 'object' && value !== null && !Array.isArray(value)

/** Required-shape readers. Each failure names the method and the offending path. */
export class Reader {
    constructor(private readonly method: string) {}

    fail(path: string, expected: string): never {
        throw new ProtocolError(`${path} must be ${expected}`, this.method)
    }

    obj(value: unknown, path: string): Obj {
        return isObj(value) ? value : this.fail(path, 'an object')
    }

    str(o: Obj, key: string, path: string): string {
        const v = o[key]
        return typeof v === 'string' ? v : this.fail(`${path}.${key}`, 'a string')
    }

    num(o: Obj, key: string, path: string): number {
        const v = o[key]
        return typeof v === 'number' && Number.isFinite(v)
            ? v
            : this.fail(`${path}.${key}`, 'a number')
    }

    arr(o: Obj, key: string, path: string): unknown[] {
        const v = o[key]
        return Array.isArray(v) ? v : this.fail(`${path}.${key}`, 'an array')
    }

    optStr(o: Obj, key: string, path: string): string | undefined {
        const v = o[key]
        if (v === undefined || v === null) return undefined
        return typeof v === 'string' ? v : this.fail(`${path}.${key}`, 'a string')
    }

    optNum(o: Obj, key: string, path: string): number | undefined {
        const v = o[key]
        if (v === undefined || v === null) return undefined
        return typeof v === 'number' && Number.isFinite(v)
            ? v
            : this.fail(`${path}.${key}`, 'a number')
    }

    optArr(o: Obj, key: string, path: string): unknown[] | undefined {
        const v = o[key]
        if (v === undefined || v === null) return undefined
        return Array.isArray(v) ? v : this.fail(`${path}.${key}`, 'an array')
    }

    oneOf<T extends string>(o: Obj, key: string, path: string, allowed: readonly T[]): T {
        const v = this.str(o, key, path)
        return (allowed as readonly string[]).includes(v)
            ? (v as T)
            : this.fail(`${path}.${key}`, `one of ${allowed.join(', ')}`)
    }
}
