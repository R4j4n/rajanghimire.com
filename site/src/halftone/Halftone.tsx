import { useEffect, useRef } from "react"
import { startHalftone } from "./engine"
import { MODES, screen, useScreen } from "./store"

/**
 * The fixed canvas behind the whole page. Everything else is laid over it
 * with `mix-blend-mode: difference`, which is why no section sets its own
 * background: white type on this canvas is white on the black sheets and
 * black on the white ones, and it turns over dot by dot across an edge.
 */
export default function Halftone({ onReady }: { onReady: () => void }) {
    const ref = useRef<HTMLCanvasElement | null>(null)

    useEffect(() => {
        const canvas = ref.current
        if (!canvas) return
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        const stop = startHalftone(canvas, { reducedMotion, onReady })
        if (!stop) {
            // No WebGL: the page still works, on plain black.
            canvas.style.visibility = "hidden"
            onReady()
            return
        }
        // A lost context paints the canvas white, which would blank the
        // page through the difference blend — step aside instead.
        const onLost = () => {
            canvas.style.visibility = "hidden"
        }
        canvas.addEventListener("webglcontextlost", onLost)
        return () => {
            canvas.removeEventListener("webglcontextlost", onLost)
            stop()
        }
    }, [onReady])

    return <canvas ref={ref} className="halftone" aria-hidden="true" />
}

/** The visitor's hand on the press: pick the screen, change its pitch. */
export function ScreenPanel() {
    const { mode, cells, live } = useScreen()

    return (
        <div className="panel mono" role="group" aria-label="Halftone screen">
            <span className="panel-read" aria-hidden="true">
                {live ? `${cells.toLocaleString("en-US")} cells` : "resolving"}
                <em>1 bit</em>
            </span>

            <div className="panel-modes">
                {MODES.map((m) => (
                    <button
                        key={m.id}
                        className={`panel-btn${mode === m.id ? " is-on" : ""}`}
                        aria-pressed={mode === m.id}
                        onClick={() => screen.setMode(m.id)}
                    >
                        {m.label}
                    </button>
                ))}
            </div>

            <div className="panel-pitch">
                <button className="panel-btn" onClick={screen.coarser} aria-label="Coarser screen">
                    −
                </button>
                <button className="panel-btn" onClick={screen.finer} aria-label="Finer screen">
                    +
                </button>
            </div>
        </div>
    )
}
