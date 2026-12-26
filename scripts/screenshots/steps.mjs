/** What a picture waits for and does, as data for `browser.mjs`. */

export const shows = words => `document.body.innerText.includes('${words}')`

/** Clicks the first match through the page's own handler. */
export const click = (css, words) =>
    `[...document.querySelectorAll('${css}')].some(b => b.textContent.includes('${words}') && (b.click(), true))`

/** Presses with the mouse, for controls that open on the press itself, such as menus. */
export const tap = (css, words) => ({
    find: `[...document.querySelectorAll('${css}')].find(b => b.textContent.includes('${words}'))`,
})

/** Types into a field the way a person's typing reaches the app. */
export const type = (css, value) =>
    `(() => { const box = document.querySelector('${css}'); if (!box) return false; const proto = box.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(box, '${value}'); box.dispatchEvent(new Event('input', { bubbles: true })); return true })()`
