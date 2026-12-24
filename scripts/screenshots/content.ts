/** Everything the pictures show. All of it is invented; nothing here is real. */
export const FOLDER = '/home/Household'
const GARDEN = '/home/Garden'

export const CHATS = [
    { sessionId: 'tidy', cwd: FOLDER, title: 'Summarise the notes and budget', age: 1 },
    { sessionId: 'meals', cwd: FOLDER, title: "Plan next week's meals", age: 2 },
    { sessionId: 'note', cwd: FOLDER, title: 'Draft a note to the neighbours', age: 3 },
    { sessionId: 'seeds', cwd: GARDEN, title: 'Make a seed order list', age: 4 },
]

export const ASKED =
    'Turn notes.md and budget.csv into a one-page summary I can read before Sunday.'

export const NOTES = `# Notes
- boiler service: book before winter
- paint the hall (got two quotes)
- library books back on the 14th
- ask about the shared fence
`

export const BUDGET = `category,planned,spent
groceries,400,372
repairs,250,310
garden,80,45
`

export const SUMMARY = `# Household summary

## To do
- Book the boiler service
- Choose a quote for painting the hall
- Return the library books on the 14th
- Talk to the neighbours about the fence

## Budget
Repairs are 60 over plan. Groceries and garden are under.
`

export const ANSWER = `I wrote **summary.md**. The short version:

- **Book first:** the boiler service, before winter.
- **Decide:** which of the two painting quotes to take.
- **Remember:** library books are due on the 14th.

| Category | Planned | Spent | |
| --- | ---: | ---: | --- |
| Groceries | 400 | 372 | under |
| Repairs | 250 | 310 | **60 over** |
| Garden | 80 | 45 | under |

Your notes do not say when you want the hall painted. Add a date if it matters.`

export const ASK_PROMPT = 'Add a shopping list for the hall painting to the summary.'

export const ASK_SAID = 'I will add a short list at the end of summary.md.'

export const PAINTING = `${SUMMARY}
## For painting the hall
- Two tins of white paint
- A roller, a tray and a narrow brush
- Masking tape and old sheets
`
