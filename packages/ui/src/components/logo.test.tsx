import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AboutSection } from '../settings/AboutSection'
import { Transcript } from '../transcript/Transcript'
import { StartChoices } from './StartChoices'
import { StartScreen } from './StartScreen'

describe('the logo', () => {
    it.each([
        ['the start screen', <StartScreen onChooseFolder={undefined} />, 'stacked'],
        [
            'the start screen that takes a message at once',
            <StartChoices recent={[]} onFolder={() => undefined} />,
            'stacked',
        ],
        [
            'Settings > About',
            <AboutSection engine={{ state: 'starting' }} host={undefined} updates={undefined} />,
            'horizontal',
        ],
    ])('is on %s, hidden from screen readers', (_, page, shape) => {
        const { container } = render(page)
        const logo = container.querySelector(`.saya-logo[data-shape="${shape}"]`)
        expect(logo?.getAttribute('aria-hidden')).toBe('true')
    })

    it('is not repeated in an empty chat', () => {
        const { container } = render(
            <Transcript session={undefined} onOpenLink={() => undefined} />
        )
        expect(container.querySelector('.saya-logo')).toBeNull()
    })
})
