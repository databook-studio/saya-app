import { describe, expect, it } from 'vitest'
import { meet } from './ends'
import { render } from './render'

const box = { x: 0, y: 0, width: 100, height: 60 }

/** The corners of each line in the picture. */
const lines = (source: string) => {
    const result = render(source, 'light')
    if (!result.ok) throw new Error(result.why)
    return [
        ...result.svg.matchAll(/<path d="(M[\d.-]+ [\d.-]+(?:L[\d.-]+ [\d.-]+)+)" fill="none"/g),
    ]
        .map(m => m[1]!.slice(1).split('L'))
        .map(points => points.map(p => p.split(' ').map(Number) as [number, number]))
}

describe('where a line meets a shape', () => {
    it.each([
        ['diamond', (x: number, y: number) => Math.abs(x) / 50 + Math.abs(y) / 30],
        ['circle', (x: number, y: number) => Math.hypot(x / 50, y / 30)],
    ] as const)('lies on the outline of a %s from any side', (shape, onOne) => {
        for (const toward of [
            { x: 80, y: 90 },
            { x: -200, y: 10 },
            { x: 1, y: -90 },
        ]) {
            const at = meet(shape, box, toward)
            expect(onOne(at.x, at.y)).toBeCloseTo(1, 2)
            expect(at.x * toward.y).toBeCloseTo(at.y * toward.x, 1)
        }
    })

    it('follows the round ends of a stadium, the lid of a cylinder and a plain box', () => {
        const corner = meet('stadium', box, { x: 500, y: 300 })
        expect(Math.hypot(corner.x - 20, corner.y)).toBeCloseTo(30, 0)
        expect(meet('cylinder', box, { x: 0, y: -90 }).y).toBeCloseTo(-29.75, 1)
        expect(meet('rect', box, { x: 200, y: 0 })).toEqual({ x: 50, y: 0 })
        expect(meet('rect', box, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 })
    })

    it('starts the lines out of a decision on the diamond itself', () => {
        const source = 'graph TD\n q{Is it so?} -->|no| a[Alpha]\n q -->|yes| b[Beta]'
        const [first, second] = lines(source)
        const picture = render(source, 'light') as { svg: string }
        const [cx, top, right, mid] = picture.svg
            .match(/M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)L[\d.]+ [\d.]+L[\d.]+ [\d.]+Z/)!
            .slice(1)
            .map(Number) as [number, number, number, number]
        const [a, b] = [right - cx, mid - top]
        for (const line of [first!, second!]) {
            const [x, y] = line[0]!
            expect(Math.abs(x - cx) / a + Math.abs(y - mid) / b).toBeCloseTo(1, 1)
        }
    })

    it.each(['TD', 'BT', 'LR', 'RL'])('ends a line that goes back square to its box (%s)', way => {
        for (const name of ['A first box', 'A']) {
            const back = lines(`graph ${way}\n a[${name}] --> b --> c --> d\n d -.-> a`).at(-1)!
            for (const [p, q] of [back.slice(0, 2), back.slice(-2)] as const)
                expect(Math.min(Math.abs(p![0] - q![0]), Math.abs(p![1] - q![1]))).toBeLessThan(
                    0.11
                )
        }
    })
})
