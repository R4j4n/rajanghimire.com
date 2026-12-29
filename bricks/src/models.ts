/**
 * The models the scene builds, one per stage of the page:
 *   hero     the name as a sign, with a tower crane lowering the next brick
 *   about    a tall robot holding the next brick up
 *   contact  a rocket lifting off beside its launch tower
 *
 * The palette is deliberately narrow: white and greys, with one yellow.
 * Each part is designed around its own origin with the tools in builder.ts,
 * then dropped onto the baseplate.
 */
import { Build, MOTION, ground, rng, shade, shapeSize, type Model, type Piece, type Shape } from "./builder"

export const COLORS = {
    white: 0xf2f1ed,
    bone: 0xc6c8cc,
    gray: 0x8a8e96,
    dark: 0x3b3e45,
    ink: 0x18191c,
    /** The one colour. */
    accent: 0xffcf00,
    /** Clear parts: a cold white for glass, and the accent for lamps. */
    ice: 0xcfe8ff,
} as const

const C = COLORS

/** Drops a finished part into `into`, moved by (dx, dz) studs. Pieces with no motion of their own take `motion`. */
function place(into: Build, part: Build, dx: number, dz: number, motion: number = MOTION.none) {
    part.solidify()
    for (const piece of part.pieces)
        into.pieces.push({ ...piece, x: piece.x + dx, z: piece.z + dz, motion: piece.motion || motion })
}

// --- the sign -----------------------------------------------------------------

/**
 * A chunky 8-row face with two-stud strokes, so letters hold together as
 * walls of bricks. Glyphs differ in width.
 */
const GLYPHS: Record<string, string[]> = {
    R: ["#####.", "######", "##..##", "######", "#####.", "##.##.", "##..##", "##..##"],
    A: [".####.", "######", "##..##", "##..##", "######", "######", "##..##", "##..##"],
    J: ["....##", "....##", "....##", "....##", "....##", "##..##", "######", ".####."],
    N: ["##...##", "###..##", "###..##", "####.##", "##.####", "##..###", "##..###", "##...##"],
    G: [".####.", "######", "##....", "##.###", "##.###", "##..##", "######", ".####."],
}

/** Studs between one letter and the next. */
const LETTER_GAP = 2

/** Where each letter of a word starts, and the word's whole width in studs. */
function layout(text: string) {
    const glyphs = [...text].map(ch => {
        const glyph = GLYPHS[ch]
        if (!glyph) throw new Error(`models: no glyph for "${ch}"`)
        return glyph
    })
    const width = glyphs.reduce((sum, g) => sum + g[0].length, 0) + (glyphs.length - 1) * LETTER_GAP
    let col = -Math.floor(width / 2)
    const starts = glyphs.map(glyph => {
        const start = col
        col += glyph[0].length + LETTER_GAP
        return start
    })
    return { glyphs, starts, width, left: starts[0] }
}

/**
 * A word standing on a stepped plinth with a row of lamps along the front.
 * Each letter is its own group, so the letters can move one after another.
 */
function sign(into: Build, text: string) {
    const { glyphs, starts, width, left } = layout(text)

    const plinth = new Build()
    plinth.box(left - 2, left + width + 1, 0, 0, -5, 3, C.ink)
    plinth.box(left - 1, left + width, 1, 1, -4, 2, C.dark)
    plinth.solidify()
    for (let x = left - 1, i = 0; x <= left + width; x += 2, i++)
        plinth.put("rp11", x, 1, 3, i % 3 === 0 ? C.accent : C.ice, { glass: true })
    place(into, plinth, 0, 0)

    glyphs.forEach((glyph, i) => {
        const letter = new Build()
        glyph.forEach((line, row) => {
            const y = 2 + glyph.length - 1 - row
            ;[...line].forEach((mark, c) => {
                if (mark !== "#") return
                // The back row is a shade darker, so the letters read as solid from any side.
                letter.set(starts[i] + c, y, -2, shade(C.white, 0.62))
                letter.set(starts[i] + c, y, -1, C.white)
                letter.set(starts[i] + c, y, 0, C.white)
            })
        })
        letter.solidify()
        for (const piece of letter.pieces) {
            piece.motion = MOTION.hop
            piece.phase = i
        }
        place(into, letter, 0, 0)
    })
}

/**
 * A tower crane: a lattice mast, a cab, a jib reaching left and a
 * counterweight behind it, with one yellow brick hanging `out` studs along
 * the jib.
 */
function crane(out: number) {
    const b = new Build()
    const top = 14

    b.box(-2, 2, 0, 0, -2, 2, C.dark)
    // Mast: four posts, braced on alternate faces, tied with a ring every third layer.
    for (let y = 1; y < top; y++) {
        for (const x of [-1, 1]) for (const z of [-1, 1]) b.set(x, y, z, C.white)
        if (y % 3 === 0) {
            for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x !== 0 || z !== 0) b.set(x, y, z, C.gray)
        } else if (y % 3 === 1) {
            b.set(0, y, -1, C.white)
            b.set(0, y, 1, C.white)
        } else {
            b.set(-1, y, 0, C.white)
            b.set(1, y, 0, C.white)
        }
    }

    // Turntable and cab.
    b.box(-1, 1, top, top, -1, 1, C.dark)
    b.box(-1, 1, top + 1, top + 2, -1, 1, C.white)
    b.paint((x, y, z) => (y === top + 2 && z === 1 && x === 0 ? { color: C.ice, glass: true } : undefined))

    // Jib: a bottom chord with a toothed top chord, and a shorter arm behind for the counterweight.
    for (let x = 2; x <= out + 4; x++) {
        b.set(-x, top + 1, 0, C.white)
        if (x % 2 === 0 && x <= out + 2) b.set(-x, top + 2, 0, C.gray)
    }
    b.box(2, 6, top + 1, top + 1, 0, 0, C.white)
    b.box(4, 6, top - 1, top, -1, 1, C.ink)
    b.solidify()

    b.put("r11", 0, top + 3, 0, C.gray)
    b.put("rp11", 0, top + 4, 0, C.accent, { glass: true })

    // Trolley, cable and load. The cable swings a little more the further down it goes.
    b.put("b11", -out, top, 0, C.ink)
    const drop = 2
    for (let i = 1; i <= drop; i++) b.put("r11", -out, top - i, 0, C.gray, { motion: MOTION.swing, phase: i / (drop + 1) })
    b.put("b24", -out - 1.5, top - drop - 1, -0.5, C.accent, { yaw: 1, motion: MOTION.swing, phase: 1 })
    return b
}

function hero(wide: boolean): Model {
    const scene = new Build()
    const text = wide ? "RAJAN" : "RG"
    sign(scene, text)

    // The crane stands at the end of the sign, its load over the middle of
    // the last letter, as if about to be set on it.
    const { glyphs, starts } = layout(text)
    const last = glyphs.length - 1
    const over = starts[last] + glyphs[last][0].length / 2
    const out = wide ? 9 : 8
    place(scene, crane(out), Math.round(over + out - 0.5), -1)

    // Centre the two of them on the plate.
    const b = new Build()
    place(b, scene, -Math.round(scene.finish().centerX), 0)
    return b.finish()
}

// --- the robot ----------------------------------------------------------------

function robot(): Model {
    const b = new Build()

    // Legs, with a band at the knee, on heels; the toes are slopes, added below.
    for (const x of [-6, 2]) {
        b.box(x, x + 3, 0, 0, -3, 0, C.ink)
        b.box(x, x + 3, 1, 7, -3, 0, C.bone)
        b.box(x, x + 3, 4, 4, -3, 0, C.dark)
    }
    b.box(-6, 5, 8, 9, -3, 0, C.ink)

    // Torso, belt and a pack on the back.
    b.box(-7, 6, 10, 18, -4, 1, C.white)
    b.box(-7, 6, 10, 10, -4, 1, C.dark)
    b.box(-4, 3, 11, 17, -6, -5, C.dark)

    // Left arm hangs, right arm reaches up.
    b.box(-10, -8, 15, 17, -3, -1, C.dark)
    b.box(-10, -8, 10, 14, -3, -1, C.gray)
    b.box(-10, -8, 8, 9, -3, -1, C.ink)
    b.box(7, 9, 15, 17, -3, -1, C.dark)
    b.box(7, 9, 18, 23, -3, -1, C.gray)
    b.box(7, 9, 24, 25, -3, -1, C.ink)

    // Head, with the upright corners taken off, and ears.
    b.box(-6, 5, 20, 27, -5, 2, C.white)
    for (let y = 20; y <= 27; y++) for (const x of [-6, 5]) for (const z of [-5, 2]) b.remove(x, y, z)
    b.box(-8, -7, 22, 25, -3, 0, C.gray)
    b.box(6, 7, 22, 25, -3, 0, C.gray)

    b.hollow()

    // Open claws.
    for (const z of [-3, -2, -1]) {
        b.remove(-9, 8, z)
        b.remove(8, 25, z)
    }

    b.paint((x, y, z) => {
        // Face: a dark visor with two lit eyes, and a mouth under it.
        if (z === 2 && y >= 22 && y <= 25 && x >= -5 && x <= 4) {
            const eye = y >= 23 && y <= 24 && ((x >= -4 && x <= -3) || (x >= 2 && x <= 3))
            return eye ? { color: C.ice, glass: true } : C.ink
        }
        if (z === 2 && y === 21 && x >= -2 && x <= 1) return C.ink
        // Chest: a lit screen in a dark frame, a vent, and four lamps.
        if (z === 1 && y >= 13 && y <= 16 && x >= -4 && x <= 3) {
            const screen = y >= 14 && y <= 15 && x >= -3 && x <= 2
            return screen ? { color: C.accent, glass: true } : C.ink
        }
        if (z === 1 && y === 11 && x >= -2 && x <= 1) return C.ink
        if (z === 1 && y === 12 && (x === -6 || x === -5 || x === 4 || x === 5))
            return { color: x === -6 || x === 5 ? C.accent : C.ice, glass: true }
        return undefined
    })

    // Something dark behind every clear cell, so it reads as lit glass rather than a hole.
    for (const x of [-4, -3, 2, 3]) for (const y of [23, 24]) b.set(x, y, 1, C.ink)
    for (let x = -3; x <= 2; x++) for (const y of [14, 15]) b.set(x, y, 0, C.ink)
    for (const x of [-6, -5, 4, 5]) b.set(x, 12, 0, C.ink)

    // Rounded shoulders and a softened top to the head.
    b.bevel((x, y) => (y === 18 && (x === -7 || x === 6)) || y === 27)
    b.solidify()

    for (const x of [-6, 2]) {
        b.put("s22", x, 0, 1, C.ink)
        b.put("s22", x + 2, 0, 1, C.ink)
    }
    b.put("d22", -9.5, 18, -2.5, C.dark)
    b.put("r22", -1, 19, -2.5, C.ink)
    b.put("c22", -4, 10, -6, C.ink, { flip: true })
    b.put("c22", 2, 10, -6, C.ink, { flip: true })

    // Antenna.
    b.put("r22", -1, 28, -2.5, C.gray)
    b.put("c22", -1, 29, -2.5, C.dark)
    b.put("r11", -0.5, 30, -2, C.gray)
    b.put("r11", -0.5, 31, -2, C.gray)
    b.put("r11", -0.5, 32, -2, C.accent, { glass: true })
    b.put("rp11", -7.5, 26, -2, C.ice, { glass: true })
    b.put("rp11", 6.5, 26, -2, C.ice, { glass: true })

    // The next brick, held just above the raised hand.
    b.put("b24", 6, 27, -3, C.accent, { yaw: 1, motion: MOTION.lift })

    // A tidy stack of spares by its feet.
    for (let y = 0; y < 3; y++) b.put("b24", -15, y, 3, y === 2 ? C.bone : C.white, { yaw: y % 2 })
    b.put("b24", -15, 0, 6, C.gray, { yaw: 1 })

    return b.finish()
}

// --- the rocket ---------------------------------------------------------------

function rocket(): Model {
    const core = (x: number, z: number) => Math.hypot(x + 0.5, z + 0.5) <= 4.01
    const booster = (x: number, z: number) => Math.hypot(Math.abs(x + 0.5) - 7, z + 0.5) <= 2.01
    const fin = (x: number, z: number) => (x === -1 || x === 0) && (z >= 4 || z <= -5)

    // What stays on the ground: pad, tower, tanks and the exhaust clouds.
    const site = new Build()
    site.box(-10, 9, 0, 0, -10, 9, C.dark)
    site.box(-16, -11, 0, 0, -3, 2, C.dark)

    // Launch tower: four posts, a deck every fourth layer, and a walkway across.
    for (let y = 1; y <= 28; y++) {
        if (y % 4 === 0) site.box(-15, -13, y, y, -1, 1, C.dark)
        else for (const x of [-15, -13]) for (const z of [-1, 1]) site.set(x, y, z, C.gray)
    }
    site.box(-12, -6, 25, 25, 0, 0, C.bone)

    site.ball(-6, 1.2, 7, 3.2, 1.8, 2.6, C.white)
    site.ball(5, 1, 8, 3.6, 1.6, 2.4, C.white)
    site.ball(-1, 0.8, 9.5, 2.4, 1.3, 2, C.white)
    site.ball(11, 1, 5, 2.4, 1.5, 2.4, C.white)
    site.ball(-11, 1, 6, 2.2, 1.4, 2.2, C.white)
    site.hollow()
    site.paint((x, y, z, color) => {
        if (y === 0 && color === C.dark) {
            const edge = x >= -10 && (x === -10 || x === 9 || z === -10 || z === 9)
            return edge ? ((Math.floor((x + z + 40) / 2) & 1) === 0 ? C.accent : C.ink) : undefined
        }
        if (color === C.white && (x + z * 3 + y * 5 + 60) % 5 === 0) return C.bone
        return undefined
    })
    site.solidify()
    site.put("r11", -14, 29, 0, C.gray)
    site.put("rp11", -14, 30, 0, C.accent, { glass: true })
    // Two fuel tanks behind the tower.
    for (const x of [-19, -14]) {
        for (let y = 0; y <= 3; y++) site.put("r44", x, y, -9, y === 2 ? C.bone : C.white)
        site.put("c44", x, 4, -9, C.gray)
        site.put("r22", x + 1, 5, -8, C.dark)
    }

    // What flies: the core stage, its nose, two boosters, fins and engines.
    const ship = new Build()
    ship.column(0, 0, 4, 4, 4, 25, C.white)
    ship.column(0, 0, 4, 1.3, 26, 32, C.white)
    for (const side of [-1, 1]) {
        ship.column(side * 7, 0, 2, 2, 4, 17, C.white)
        ship.column(side * 7, 0, 2, 1.2, 18, 20, C.dark)
    }
    for (const y of [8, 15]) {
        ship.box(4, 4, y, y, -1, 0, C.ink)
        ship.box(-5, -5, y, y, -1, 0, C.ink)
    }
    for (let y = 4; y <= 11; y++) {
        const reach = 4 - Math.floor((y - 4) / 2)
        ship.box(-1, 0, y, y, 4, 3 + reach, C.dark)
        ship.box(-1, 0, y, y, -4 - reach, -5, C.dark)
    }
    ship.hollow()
    ship.paint((x, y, z) => {
        if (core(x, z) && y >= 4 && y <= 32) {
            if (z === 3 && y >= 19 && y <= 22 && x >= -2 && x <= 1) {
                const pane = y >= 20 && y <= 21 && x >= -1 && x <= 0
                return pane ? { color: C.ice, glass: true } : C.ink
            }
            if (y === 9 || y === 10) return C.accent
            if (y === 16 || y === 17) return ((x + y + z + 40) & 1) === 0 ? C.ink : C.white
            if (y === 25 || y === 26) return C.dark
        }
        if (booster(x, z) && y === 12) return C.ink
        return undefined
    })
    for (const x of [-1, 0]) for (const y of [20, 21]) ship.set(x, y, 2, C.ink)
    ship.bevel((x, y, z) => (y >= 26 && core(x, z)) || (y >= 18 && y <= 20 && booster(x, z)) || (fin(x, z) && y <= 11))
    ship.solidify()

    const engines: [number, number][] = [
        [-3, -3],
        [1, -3],
        [-3, 1],
        [1, 1],
        [-8, -1],
        [6, -1],
    ]
    engines.forEach(([x, z], i) => {
        ship.put("c22", x, 3, z, C.dark)
        ship.put("c22", x, 2, z, C.accent, { flip: true, glass: true, motion: MOTION.flame, phase: i * 0.37 })
        ship.put("c11", x + 0.5, 1, z + 0.5, C.white, { flip: true, glass: true, motion: MOTION.flame, phase: i * 0.61 + 0.2 })
    })
    ship.put("c22", -1, 33, -1, C.white)
    ship.put("r11", -0.5, 34, -0.5, C.gray)
    ship.put("r11", -0.5, 35, -0.5, C.gray)
    ship.put("rp11", -0.5, 36, -0.5, C.accent, { glass: true })
    for (const side of [-1, 1]) ship.put("c22", side * 7 - 1, 21, -1, C.dark)

    const b = new Build()
    place(b, site, 0, 0)
    place(b, ship, 0, 0, MOTION.hover)
    return b.finish()
}

// --- loose pieces ---------------------------------------------------------------

const LOOSE: Shape[] = ["b12", "b22", "b24", "b13", "p22", "r11", "s12", "b22", "b24"]

/**
 * A few spare pieces snapped onto free studs around a model. They keep clear
 * of the model — well clear in front of it, where a piece would stand
 * between the model and the camera — and of the plate's edge.
 */
export function loose(model: Model, count: number, plate: { w: number; d: number }, seed: number): Piece[] {
    const random = rng(seed)
    const palette = [C.white, C.white, C.bone, C.gray, C.dark, C.accent]
    const taken = new Set<string>()
    const parts = new Build()

    const free = (x0: number, z0: number, w: number, d: number) => {
        for (let x = x0 - 2; x < x0 + w + 2; x++)
            for (let z = z0 - 2; z < z0 + d + 2; z++) {
                if (taken.has(ground(x, z))) return false
                for (let back = 0; back <= 5; back++) if (model.footprint.has(ground(x, z - back))) return false
            }
        return true
    }

    for (let tries = 0, made = 0; made < count && tries < count * 80; tries++) {
        const shape = LOOSE[Math.floor(random() * LOOSE.length)]
        const yaw = Math.floor(random() * 4)
        const size = shapeSize(shape)
        const w = yaw % 2 === 0 ? size.w : size.d
        const d = yaw % 2 === 0 ? size.d : size.w
        const x = Math.floor(random() * (plate.w - w - 4)) - plate.w / 2 + 2
        const z = Math.floor(random() * (plate.d - d - 4)) - plate.d / 2 + 2
        if (!free(x, z, w, d)) continue
        for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) taken.add(ground(x + i, z + j))
        parts.put(shape, x, 0, z, palette[Math.floor(random() * palette.length)], { yaw })
        made++
    }
    return parts.pieces
}

export function models(wide: boolean): { hero: Model; about: Model; contact: Model; plate: { w: number; d: number } } {
    return {
        hero: hero(wide),
        about: robot(),
        contact: rocket(),
        plate: wide ? { w: 64, d: 30 } : { w: 40, d: 30 },
    }
}
