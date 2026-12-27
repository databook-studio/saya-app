import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Composer } from './Composer'

afterEach(() => vi.restoreAllMocks())

describe('an empty message box', () => {
    it('is as tall as its placeholder, and stays empty', () => {
        // As WebKit does: the height is the value's alone.
        vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
            this: HTMLTextAreaElement
        ) {
            return this.value.length > 10 ? 60 : 30
        })
        const nothing = () => undefined
        render(
            <Composer
                value=""
                turn="idle"
                commands={[]}
                onChange={nothing}
                onSend={nothing}
                onStop={nothing}
                placeholder="A placeholder long enough to wrap"
            />
        )
        const box = screen.getByRole('textbox', { name: 'Message' })
        expect(box.style.height).toBe('60px')
        expect(box).toHaveValue('')
    })
})
