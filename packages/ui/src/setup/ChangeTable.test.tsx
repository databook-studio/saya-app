import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ChangeTable } from './ChangeTable'

describe('ChangeTable: review and escalation rows', () => {
    it('names the new roles and settings in words, not as config keys', () => {
        render(
            <ChangeTable
                plan={{
                    planId: 'p',
                    file: '/h/config.toml',
                    created: false,
                    changes: [
                        { path: 'ai.roles.review', after: 'fast' },
                        { path: 'ai.roles.fallback', after: 'a, b' },
                        { path: 'ai.roles.escalate', before: 'x', after: null },
                        { path: 'ai.review.auto', after: 'after_changes' },
                        { path: 'ai.escalation.when', after: 'auto' },
                    ],
                }}
            />
        )
        for (const label of [
            'Review model',
            'Fallback models',
            'Stronger model',
            'Review after changes',
            'When stuck',
        ])
            expect(screen.getByRole('rowheader', { name: label })).toBeInTheDocument()
    })
})
