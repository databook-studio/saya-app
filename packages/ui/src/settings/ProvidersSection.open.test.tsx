import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { phaseApi } from '../../test/models-fakes'
import { ProvidersSection } from './ProvidersSection'

const page = () => ({
    api: phaseApi(),
    keys: {
        has: vi.fn(async () => false),
        set: vi.fn(),
        delete: vi.fn(),
    } as never,
    restart: vi.fn(),
})

describe('Providers opened on one provider', () => {
    it("shows that provider's page, and Back goes to the list", async () => {
        render(
            <ProvidersSection
                page={page()}
                openOn="openai"
                onSaveAsProfile={vi.fn()}
                onStartChat={vi.fn()}
            />
        )
        expect(await screen.findByRole('heading', { name: 'OpenAI' })).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Back to Providers' }))
        expect(await screen.findByRole('heading', { name: 'Providers' })).toBeInTheDocument()
    })
})
