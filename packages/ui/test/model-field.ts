import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

/** The field for a model id, opened first where the listed models keep it put away. */
export async function modelField(
    view: Pick<
        typeof screen,
        'queryByLabelText' | 'findByLabelText' | 'findByRole' | 'queryByRole'
    > = screen
): Promise<HTMLElement> {
    // Wait for the list, or for the field where there is no list.
    for (let i = 0; i < 50; i++) {
        // While the list is loading the field may still be moved behind "not listed".
        const field = document.body.textContent?.includes('Loading models')
            ? null
            : view.queryByLabelText('Model')
        if (field) return field
        const more = view.queryByRole('button', { name: 'Use a model that is not listed' })
        if (more) {
            await userEvent.click(more)
            break
        }
        await new Promise(r => setTimeout(r, 20))
    }
    return view.findByLabelText('Model')
}
