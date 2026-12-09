import { StrictMode } from "react"
import { renderToString } from "react-dom/server"
import App from "./App"

/**
 * The same tree main.tsx mounts, rendered to a string at build time by
 * scripts/prerender.mjs and written into dist/index.html. The page then
 * arrives with its text already in it — for crawlers that do not run
 * scripts, and for a first paint that does not wait on the bundle.
 *
 * Anything rendered here must come out identical on the client's first
 * render, or hydration falls back to a full client render: no clocks, no
 * viewport reads, no randomness outside an effect.
 */
export function render() {
    return renderToString(
        <StrictMode>
            <App />
        </StrictMode>
    )
}
