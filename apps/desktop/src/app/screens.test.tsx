import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Failure } from './screens'

describe('Failure', () => {
    it('lets the keyboard reach the engine output, which scrolls on its own', () => {
        render(
            <Failure
                failure={{
                    status: 'failed',
                    phase: 'start',
                    message: 'The engine exited.',
                    stderr: ['one', 'two'],
                }}
                onRestart={vi.fn()}
            />
        )
        expect(screen.getByRole('region', { name: 'Engine output' })).toHaveAttribute(
            'tabindex',
            '0'
        )
    })
})
