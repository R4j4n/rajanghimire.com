import { useSyncExternalStore } from "react"

/**
 * The few values shared between the canvas and the React tree: what the
 * visitor asked the screen to do, and what the screen reports back.
 * Deliberately tiny — the render loop reads `screen` directly every frame and
 * never goes through React.
 */

export type ScreenMode = "auto" | "dot" | "line" | "square"

export const MODES: { id: ScreenMode; label: string }[] = [
    { id: "auto", label: "Auto" },
    { id: "dot", label: "Dot" },
    { id: "line", label: "Line" },
    { id: "square", label: "Sqr" },
]

export const DENSITY = { min: 0.55, max: 2.6, step: 1.25 }

type Snapshot = {
    mode: ScreenMode
    density: number
    /** Reported by the engine a few times a second. */
    cells: number
    pitch: number
    live: boolean
}

let snapshot: Snapshot = { mode: "auto", density: 1, cells: 0, pitch: 0, live: false }
const listeners = new Set<() => void>()

function emit(next: Partial<Snapshot>) {
    snapshot = { ...snapshot, ...next }
    listeners.forEach((fn) => fn())
}

export const screen = {
    get: () => snapshot,
    setMode: (mode: ScreenMode) => emit({ mode }),
    /** Coarser is a bigger cell, so "finer" divides. */
    coarser: () => emit({ density: Math.min(DENSITY.max, snapshot.density * DENSITY.step) }),
    finer: () => emit({ density: Math.max(DENSITY.min, snapshot.density / DENSITY.step) }),
    report: (cells: number, pitch: number) => {
        if (cells !== snapshot.cells || pitch !== snapshot.pitch || !snapshot.live) {
            emit({ cells, pitch, live: true })
        }
    },
}

function subscribe(fn: () => void) {
    listeners.add(fn)
    return () => {
        listeners.delete(fn)
    }
}

export function useScreen() {
    return useSyncExternalStore(subscribe, screen.get, screen.get)
}
