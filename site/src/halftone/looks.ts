/**
 * What the screen looks like in each section.
 *
 * A section opts in with `data-scene="<name>"`. Where the portrait goes is not
 * decided here: a scene that wants it places an empty `data-slot` element with
 * ordinary CSS, and the engine fits the portrait to that box every frame. So
 * the layout — including every responsive rule — stays in the stylesheet, and
 * this file only holds the print settings.
 */

export type Look = {
    /** Weights for the dot, line and square screens. */
    mode: [number, number, number]
    /** Screen pitch in CSS px. */
    cell: number
    /** Screen angle in degrees. */
    angle: number
    /** Contrast curve on the highlights; higher is punchier. */
    gamma: number
    /** Portrait height as a multiple of the slot's height. */
    zoom: number
    /** The point of the portrait (0..1) that is pinned… */
    focus: [number, number]
    /** …to this point of the slot (0..1). */
    anchor: [number, number]
    /**
     * Line screen only: 0..1, how far the rules thin away toward the foot of
     * the figure. For a slot whose bottom edge scrolls into view.
     */
    foot?: number
}

const DOT: Look["mode"] = [1, 0, 0]
const LINE: Look["mode"] = [0, 1, 0]
const SQUARE: Look["mode"] = [0, 0, 1]

/** Face, in portrait space — the bridge of the sunglasses. */
const FACE: [number, number] = [0.5, 0.29]

/**
 * The portrait appears twice — About and Contact — and both times as the
 * line engraving. The sections either side of About are set to the line
 * screen too where they are black, so the face never arrives half made of
 * dots; the engine thins it away before any change of screen (see `engraved`
 * in engine.ts).
 */
export function lookFor(scene: string, compact: boolean): Look {
    switch (scene) {
        case "hero":
            // No figure: black paper. Line, so About's portrait arrives as one.
            return { mode: LINE, cell: compact ? 5.5 : 7, angle: 20, gamma: 1.55, zoom: 1, focus: FACE, anchor: [0.5, 0.5] }
        case "about":
            // The engraving. A wide pitch and a hard contrast curve, so the
            // rules swell boldly and drop out altogether in the darks.
            return {
                mode: LINE,
                cell: compact ? 5.5 : 7,
                angle: 20,
                gamma: 1.55,
                zoom: 1,
                focus: [0.5, 1],
                anchor: [0.5, 1],
                foot: 1,
            }
        case "work":
            return { mode: DOT, cell: 10, angle: 45, gamma: 1.5, zoom: 1, focus: FACE, anchor: [0.5, 0.5] }
        case "stack":
            return { mode: DOT, cell: 9, angle: 18, gamma: 1.5, zoom: 1, focus: FACE, anchor: [0.5, 0.5] }
        case "projects":
            return { mode: SQUARE, cell: 11, angle: 45, gamma: 1.5, zoom: 1, focus: FACE, anchor: [0.5, 0.5] }
        case "research":
            return { mode: DOT, cell: 8, angle: 12, gamma: 1.5, zoom: 1, focus: FACE, anchor: [0.5, 0.5] }
        case "contact":
            // The same engraving, in black on the last white sheet.
            return {
                mode: LINE,
                cell: compact ? 5.5 : 7,
                angle: 20,
                gamma: 1.55,
                // Taller than its box: the bust runs off the foot of the page.
                zoom: 1.14,
                focus: [0.5, 1],
                anchor: [0.5, 1.14],
            }
        default:
            return { mode: DOT, cell: 10, angle: 18, gamma: 1.5, zoom: 1, focus: FACE, anchor: [0.5, 0.5] }
    }
}

/** Width / height of the tone map. */
export const PORTRAIT_ASPECT = 420 / 524
