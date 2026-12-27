import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EmptyState, Group, Row, SelectRow, SettingsPage, StatusText, SwitchRow } from '.'
import { More, StepFooter, Steps } from '.'

describe('SettingsPage', () => {
    it('names the page and says what it is for', () => {
        render(
            <SettingsPage title="General" description="How it looks.">
                body
            </SettingsPage>
        )
        expect(screen.getByRole('heading', { level: 2, name: 'General' })).toBeInTheDocument()
        expect(screen.getByText('How it looks.')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /^Back/ })).toBeNull()
    })

    it('says where Back goes, in words, and moves focus to the sub-page title', async () => {
        const onBack = vi.fn()
        render(
            <SettingsPage title="Groq" back={{ to: 'Providers', onBack }}>
                body
            </SettingsPage>
        )
        const back = screen.getByRole('button', { name: 'Back to Providers' })
        expect(back).toHaveTextContent('Providers')
        expect(screen.getByRole('heading', { name: 'Groq' })).toHaveFocus()
        await userEvent.click(back)
        expect(onBack).toHaveBeenCalled()
    })

    it('starts at the top, however far the page before was scrolled', () => {
        const view = render(<SettingsPage title="One">body</SettingsPage>)
        document.documentElement.scrollTop = 90
        view.rerender(<SettingsPage title="Two">body</SettingsPage>)
        expect(document.documentElement.scrollTop).toBe(0)
    })
})

describe('rows', () => {
    it('names a switch by its label and describes it with its help', async () => {
        const onChange = vi.fn()
        render(<SwitchRow label="Awake" help="Stays up." checked={false} onChange={onChange} />)
        const toggle = screen.getByRole('switch', { name: 'Awake' })
        expect(toggle).toHaveAccessibleDescription('Stays up.')
        await userEvent.click(toggle)
        expect(onChange).toHaveBeenCalledWith(true)
    })

    it('names a select by its label', async () => {
        const onChange = vi.fn()
        render(
            <SelectRow label="Theme" value="a" onChange={onChange}>
                <option value="a">A</option>
                <option value="b">B</option>
            </SelectRow>
        )
        await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Theme' }), 'b')
        expect(onChange).toHaveBeenCalledWith('b')
    })

    it('puts a group under its heading', () => {
        render(
            <Group title="Appearance" description="Colours.">
                <Row label="Theme">x</Row>
            </Group>
        )
        const group = screen.getByRole('region', { name: 'Appearance' })
        expect(group).toHaveTextContent('Colours.')
        expect(group).toHaveTextContent('Theme')
    })
})

describe('states and steps', () => {
    it('says what an empty page will hold', () => {
        render(<EmptyState title="Nothing yet.">It fills up as you go.</EmptyState>)
        expect(screen.getByText('Nothing yet.')).toBeInTheDocument()
        expect(screen.getByText('It fills up as you go.')).toBeInTheDocument()
    })

    it('says a status in words; the icon is decoration', () => {
        const { container } = render(<StatusText tone="ok">Working</StatusText>)
        expect(screen.getByText('Working')).toBeInTheDocument()
        expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    })

    it('marks the step in hand', () => {
        render(<Steps names={['Choose', 'Connect']} current={1} />)
        expect(screen.getByText('Connect').closest('li')).toHaveAttribute('aria-current', 'step')
        expect(screen.getByText('Choose').closest('li')).not.toHaveAttribute('aria-current')
    })

    it('keeps Back on the left and offers it only when there is somewhere to go', async () => {
        const onBack = vi.fn()
        const view = render(
            <StepFooter onBack={onBack}>
                <button type="button">Continue</button>
            </StepFooter>
        )
        const [first] = screen.getAllByRole('button')
        expect(first).toHaveAccessibleName('Back')
        await userEvent.click(first!)
        expect(onBack).toHaveBeenCalled()
        view.rerender(<StepFooter>x</StepFooter>)
        expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
    })

    it('keeps long help behind Learn more', async () => {
        render(<More>All the detail.</More>)
        const button = screen.getByRole('button', { name: 'Learn more' })
        expect(button).toHaveAttribute('aria-expanded', 'false')
        expect(screen.queryByText('All the detail.')).toBeNull()
        await userEvent.click(button)
        expect(screen.getByText('All the detail.')).toBeInTheDocument()
    })
})
