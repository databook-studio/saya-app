/** Draws one diagram away from the page: no window, document or app bridge exists here. */
import { render } from './engine/render'
import type { Theme } from './engine/svg'
import { seal } from './seal'

const scope = self as unknown as Worker
seal(scope)
scope.onmessage = (event: MessageEvent<{ source: string; theme: Theme }>) => {
    scope.postMessage(render(event.data.source, event.data.theme))
}
