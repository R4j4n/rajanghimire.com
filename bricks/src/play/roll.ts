/**
 * Keep Rolling: a ball, and a track of bricks that never ends.
 *
 * The track is made up as the ball goes: each stretch is one of a dozen
 * patterns (a narrow beam, rails, a zigzag, pillars, walls, sliding blocks,
 * blocks that rise out of the floor, a spinning bar, gaps, a ferry, a cross
 * wind, a floor that falls away), drawn at random and harder the further out
 * it is. Its bricks rain into place ahead of the ball and are taken back into
 * the box behind it, so a few hundred pieces make a world without an end.
 * Gates along the way are checkpoints, and the first six each open a part of
 * the site (./content.ts).
 *
 * The ball's physics are here, in plain arithmetic: a sphere against boxes and
 * posts, some of which move. ./world.ts draws the pieces.
 */
import * as THREE from "three"
import { MOTION, rng, type Piece, type Shape } from "../builder"
import { COLORS } from "../models"
import type { PostMeta } from "../page"
import { ARROW, esc, NEXT, sections, site } from "./content"
import { createScenery, zone } from "./scenery"
import { sound } from "./sound"
import { createWorld, type Pose } from "./world"

const C = COLORS

/** The ball's radius, in studs. */
const R = 0.8
const GRAVITY = 34
/** Push from the controls on the ground and in the air, and how fast speed bleeds away on the ground. */
const PUSH = 30
const AIR_PUSH = 9
const DRAG = 1.6
/** Physics steps per second. */
const RATE = 120
/** How far ahead of the ball the track is laid, and how far behind it is cleared. */
const AHEAD = 66
const BEHIND = 46
/** How far the ball may drop below the last safe ground before it counts as a fall. */
const FALL = 9
/** Distances, in studs, of the gates that open the site; later gates come at a steady spacing. */
const GATES = [70, 200, 380, 600, 860, 1160]
const GATE_SPACING = 320
const BEST_KEY = "roll.best"

/** The box of pieces the whole world is made from, and how many of each. */
const BOX: [shape: Shape, glass: boolean, count: number][] = [
    ["b44", false, 90],
    ["b24", false, 210],
    ["b22", false, 150],
    ["b12", false, 100],
    ["b11", false, 80],
    ["b14", false, 40],
    ["b18", false, 8],
    ["b28", false, 6],
    ["r22", false, 60],
    ["rp11", true, 90],
]

/** Floor tiles, largest first: studs across, studs deep, the piece, and its quarter turns. */
const TILES: [across: number, deep: number, shape: Shape, yaw: number][] = [
    [4, 4, "b44", 0],
    [2, 4, "b24", 0],
    [4, 2, "b24", 1],
    [2, 2, "b22", 0],
    [1, 2, "b12", 0],
    [2, 1, "b12", 1],
    [1, 1, "b11", 0],
]

const FLOOR: number[] = [C.white, C.white, C.white, C.bone, C.bone, C.gray]

/** Something the ball cannot pass through: a box, or an upright post of radius `hx`. */
type Solid = {
    round: boolean
    x: number
    y: number
    z: number
    hx: number
    hy: number
    hz: number
    /** For one that moves: its shift and its turn about the vertical at a time. */
    move?: (t: number) => Shift
    /** For a floor tile that falls away once it has been stood on. */
    tile?: Tile
}

type Shift = { dx: number; dy: number; dz: number; yaw: number }

/** A piece of floor that gives way: when it was first touched (or -1), and whether it has gone. */
type Tile = { solid: Solid; id: number; pose: Pose; touched: number; gone: boolean }

/** A stretch of air that blows the ball sideways. */
type Wind = { z0: number; z1: number; push: number }

/** A moving solid's pieces, placed relative to its middle. */
type Mover = { solid: Solid; born: number; parts: { id: number; lx: number; y: number; lz: number; yaw: number }[] }

type Coin = { id: number; x: number; y: number; z: number }

/** One stretch of track. The track runs toward -z, so z0 > z1. */
type Chunk = {
    z0: number
    z1: number
    solids: Solid[]
    ids: number[]
    movers: Mover[]
    coins: Coin[]
    tiles: Tile[]
    winds: Wind[]
    /** Where a fallen ball is put back. */
    spawn: { x: number; y: number; z: number }
    /** Which gate stands here, if one does, and where. */
    gate: number
    gateAt: { x: number; y: number; z: number }
    passed: boolean
    /** The middle of the way through, as [z, x] points, and the edges and pad of a ferry. Only tests read these. */
    line: [number, number][]
    ferry?: { near: number; far: number; pad: Solid }
}

/**
 * What a stretch can be, and the level each kind first turns up at. A level
 * is the run between two gates, so every gate passed brings something new.
 */
const DECK: [name: string, from: number][] = [
    ["plain", 0],
    ["beam", 0],
    ["zigzag", 0],
    ["rails", 1],
    ["pillars", 1],
    ["walls", 1],
    ["gaps", 2],
    ["pushers", 2],
    ["crumble", 2],
    ["popups", 3],
    ["spinner", 3],
    ["wind", 4],
    ["ferry", 4],
]
/** What to tell the player is new, by level. */
const NEWS = [
    "Stay on the bricks",
    "New: rails, pillars and walls",
    "New: gaps, sliding blocks and falling floor",
    "New: rising blocks and spinning bars",
    "New: cross winds and ferries",
    "Everything at once, and faster",
]

const STILL: Shift = { dx: 0, dy: 0, dz: 0, yaw: 0 }
/** How long a falling tile holds once stood on, in seconds. */
const TILE_HOLDS = 0.42
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high)
const key = (shape: Shape, glass: boolean) => shape + (glass ? "*" : "")

const blank = (shape: Shape, glass: boolean): Piece => ({
    shape,
    glass,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    flip: false,
    color: C.white,
    layer: 0,
    motion: MOTION.none,
    phase: 0,
})

/** The ball's skin: yellow, with a dark band and pale spots so that its rolling shows. */
function ballTexture() {
    const canvas = document.createElement("canvas")
    canvas.width = 512
    canvas.height = 256
    const g = canvas.getContext("2d")!
    g.fillStyle = "#ffcf00"
    g.fillRect(0, 0, 512, 256)
    g.fillStyle = "#18191c"
    g.fillRect(0, 112, 512, 32)
    g.fillStyle = "#f2f1ed"
    for (let i = 0; i < 6; i++) {
        for (const y of [62, 194]) {
            g.beginPath()
            g.arc(i * (512 / 6) + (y > 128 ? 42 : 0) + 21, y, 15, 0, Math.PI * 2)
            g.fill()
        }
    }
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 4
    return texture
}

export async function startGame(canvas: HTMLCanvasElement, ui: HTMLElement, options: { simUrl: string; still: boolean; posts: PostMeta[] }) {
    const wide = canvas.clientWidth >= canvas.clientHeight
    const hover = matchMedia("(hover: hover)").matches
    const random = rng((Date.now() & 0xffff) + 7)
    const parts = sections(options.posts)

    const world = await createWorld(canvas, {
        simUrl: options.simUrl,
        still: options.still,
        plate: null,
        groups: Object.fromEntries(BOX.map(([shape, glass, count]) => [key(shape, glass), Array.from({ length: count }, () => blank(shape, glass))])),
    })
    const spare = new Map(BOX.map(([shape, glass]) => [key(shape, glass), [...world.ids[key(shape, glass)]]]))

    const ballMesh = new THREE.Mesh(
        new THREE.SphereGeometry(R, 48, 32),
        new THREE.MeshPhysicalMaterial({ map: ballTexture(), roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.25 })
    )
    ballMesh.castShadow = true
    world.attach(ballMesh)
    world.sky(zone(0).haze)

    // --- the track -------------------------------------------------------------------

    const chunks: Chunk[] = []
    /** Where the next stretch begins: its middle, the height of its floor, and its near edge. */
    const cursor = { x: 0, y: 0, z: 4 }
    const START = cursor.z
    const travelled = (z: number) => START - z
    let gatesBuilt = 0
    let lastPattern = ""
    /** The kinds of stretch that have been laid at least once. */
    const met = new Set<string>()

    const gateDistance = (index: number) => (index < GATES.length ? GATES[index] : GATES[GATES.length - 1] + (index - GATES.length + 1) * GATE_SPACING)

    function lay(): Chunk {
        const c = cursor
        // How hard things are, from 0 toward 1: it climbs with every stud, quickly at first, and never stops.
        const far = travelled(c.z) / (travelled(c.z) + 700)
        const level = gatesBuilt
        const chunk: Chunk = {
            z0: c.z,
            z1: c.z,
            solids: [],
            ids: [],
            movers: [],
            coins: [],
            tiles: [],
            winds: [],
            spawn: { x: c.x, y: c.y + 0.1 + R, z: c.z - 2 },
            gate: -1,
            gateAt: { x: 0, y: 0, z: 0 },
            passed: false,
            line: [],
        }
        const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]
        const whole = (span: number) => Math.floor(random() * span)

        /** Takes a piece from the box. The box is sized so that it does not run out. */
        function take(shape: Shape, color: number, glass = false) {
            const id = spare.get(key(shape, glass))?.pop()
            if (id === undefined) return undefined
            chunk.ids.push(id)
            world.paint(id, color, true)
            return id
        }

        /** A piece that stays put: it rains into place, the nearer rows first. */
        function add(shape: Shape, x: number, y: number, z: number, color: number, o: { yaw?: number; tilt?: number; glass?: boolean } = {}) {
            const id = take(shape, color, o.glass)
            if (id === undefined) return undefined
            const pose: Pose = { x, y, z, yaw: ((o.yaw ?? 0) * Math.PI) / 2, tilt: o.tilt }
            world.rain(id, pose, 0.05 + Math.max(0, chunk.z0 - z) * 0.02 + random() * 0.2)
            return id
        }

        function box(x: number, y: number, z: number, hx: number, hy: number, hz: number): Solid {
            const solid: Solid = { round: false, x, y, z, hx, hy, hz }
            chunk.solids.push(solid)
            return solid
        }

        /** A rectangle of floor from `near` back `deep` studs, tiled with bricks; `top` is its surface. */
        function floor(x0: number, x1: number, near: number, deep: number, top: number, colors = FLOOR) {
            const across = x1 - x0
            const used = new Uint8Array(across * deep)
            const free = (i: number, j: number, w: number, d: number) => {
                if (i + w > across || j + d > deep) return false
                for (let a = i; a < i + w; a++) for (let b = j; b < j + d; b++) if (used[b * across + a]) return false
                return true
            }
            for (let j = 0; j < deep; j++) {
                for (let i = 0; i < across; i++) {
                    if (used[j * across + i]) continue
                    const fits = TILES.filter(([w, d]) => free(i, j, w, d))
                    const [w, d, shape, yaw] = random() < 0.55 ? fits[0] : fits[whole(Math.min(fits.length, 4))]
                    for (let a = i; a < i + w; a++) for (let b = j; b < j + d; b++) used[b * across + a] = 1
                    add(shape, x0 + i + w / 2, top - 0.6, near - j - d / 2, pick(colors), { yaw })
                }
            }
            // The ball rides on the studs, a little above the bricks' flat tops.
            box((x0 + x1) / 2, top - 0.5, near - deep / 2, across / 2, 0.6, deep / 2)
        }

        function coin(x: number, top: number, z: number) {
            const id = add("rp11", x, top + 1.15, z, C.accent, { glass: true, tilt: Math.PI / 2 })
            if (id !== undefined) chunk.coins.push({ id, x, y: top + 1.15, z })
        }

        /** Something that moves: a solid, and the pieces that ride on it. */
        function mover(solid: Solid, pieces: { shape: Shape; color: number; lx?: number; y: number; lz?: number; yaw?: number; glass?: boolean }[]) {
            const made: Mover = { solid, born: world.seconds, parts: [] }
            for (const piece of pieces) {
                const id = take(piece.shape, piece.color, piece.glass)
                if (id !== undefined) made.parts.push({ id, lx: piece.lx ?? 0, y: piece.y, lz: piece.lz ?? 0, yaw: piece.yaw ?? 0 })
            }
            chunk.movers.push(made)
        }

        // Every stretch opens with a plain strip: somewhere to land, and to be put back on.
        floor(c.x - 3, c.x + 3, c.z, 4, c.y)
        chunk.line.push([c.z - 2, c.x])
        c.z -= 4

        const patterns: Record<string, () => void> = {
            plain() {
                const deep = 12 + whole(8)
                const half = far < 0.3 ? 4 : 3
                floor(c.x - half, c.x + half, c.z, deep, c.y)
                for (let k = 0; k * 2.4 + 2 < deep - 1; k++) coin(c.x + Math.round(Math.sin(k * 0.9) * (half - 1.5)), c.y, c.z - 2 - k * 2.4)
                chunk.line.push([c.z - deep, c.x])
                c.z -= deep
            },
            beam() {
                const across = far < 0.2 ? 4 : far < 0.55 ? 3 : 2
                const deep = 12 + whole(8) + Math.round(far * 6)
                // The track wanders, but not far: the scenery stands clear of a strip down the middle.
                const shift = Math.abs(c.x) > 3 ? -Math.sign(c.x) * 2 : pick([-2, 0, 2])
                const x0 = c.x + shift - Math.floor(across / 2)
                floor(x0, x0 + across, c.z, deep, c.y)
                for (let z = c.z - 2; z > c.z - deep; z -= 3) coin(x0 + across / 2, c.y, z)
                chunk.line.push([c.z - 1, x0 + across / 2], [c.z - deep, x0 + across / 2])
                c.x += shift
                c.z -= deep
            },
            zigzag() {
                const count = 3 + Math.round(far * 2)
                // It ends a step to one side of where it began: toward the middle, if it is off it.
                const last = c.x > 1 ? -1 : c.x < -1 ? 1 : random() < 0.5 ? -1 : 1
                let side = count % 2 ? last : -last
                let near = c.z
                let middle = c.x
                // Each pad overlaps the one before by three studs, side by side: that is where to cross.
                for (let i = 0; i < count; i++) {
                    middle = c.x + side * 2
                    floor(middle - 2, middle + 2, near, 9, c.y)
                    coin(middle, c.y, near - 4.5)
                    chunk.line.push([near - 1.5, middle], [near - 7, middle])
                    if (i < count - 1) near -= 6
                    side = -side
                }
                c.x = middle
                c.z = near - 9
            },
            pillars() {
                floor(c.x - 5, c.x + 5, c.z, 20, c.y)
                for (let row = 0; row < 4; row++) {
                    const z = c.z - 4 - row * 4
                    const posts = row % 2 ? [-2, 2] : [-4, 0, 4]
                    // Early on, one post of the row is left out.
                    if (far < 0.4) posts.splice(whole(posts.length), 1)
                    for (const off of posts) {
                        add("r22", c.x + off, c.y + 0.6, z, C.dark)
                        add("r22", c.x + off, c.y + 1.8, z, row % 2 ? C.accent : C.ink)
                        chunk.solids.push({ round: true, x: c.x + off, y: c.y + 1.2, z, hx: 0.98, hy: 1.2, hz: 0.98 })
                    }
                    if (row < 3) coin(c.x + (row % 2 ? 0 : 2), c.y, z - 2)
                    chunk.line.push([z + 1.6, c.x + (row % 2 ? 0 : 2)], [z - 1.6, c.x + (row % 2 ? 0 : 2)])
                }
                chunk.line.push([c.z - 20, c.x])
                c.z -= 20
            },
            walls() {
                const count = far > 0.5 ? 3 : 2
                const deep = count * 7 + 3
                floor(c.x - 4, c.x + 4, c.z, deep, c.y)
                let side = random() < 0.5 ? -1 : 1
                for (let i = 0; i < count; i++) {
                    const z = c.z - 5 - i * 7
                    // Five studs of wall from one edge; the other three are the way through.
                    const x0 = side > 0 ? c.x - 4 : c.x - 1
                    add("b14", x0 + 2, c.y + 0.6, z - 0.5, C.dark, { yaw: 1 })
                    add("b11", x0 + 4.5, c.y + 0.6, z - 0.5, C.dark)
                    add("b11", x0 + 0.5, c.y + 1.8, z - 0.5, C.ink)
                    add("b14", x0 + 3, c.y + 1.8, z - 0.5, C.ink, { yaw: 1 })
                    box(x0 + 2.5, c.y + 1.2, z - 0.5, 2.5, 1.2, 0.5)
                    const gap = side > 0 ? c.x + 2.5 : c.x - 2.5
                    coin(gap, c.y, z - 0.5)
                    chunk.line.push([z + 1.5, gap], [z - 2, gap])
                    side = -side
                }
                chunk.line.push([c.z - deep, c.x])
                c.z -= deep
            },
            pushers() {
                const count = far < 0.4 ? 2 : 3
                const deep = count * 7 + 2
                floor(c.x - 3, c.x + 3, c.z, deep, c.y)
                const speed = 1.2 + far * 1.2
                for (let i = 0; i < count; i++) {
                    const z = c.z - 5 - i * 7
                    const phase = i * 2.1 + random() * 6
                    // A block that slides right across the track and off both sides of it.
                    const solid = box(c.x, c.y + 1.2, z, 1, 1.2, 2)
                    solid.move = t => ({ dx: 4 * Math.sin(speed * t + phase), dy: 0, dz: 0, yaw: 0 })
                    mover(solid, [
                        { shape: "b24", color: C.accent, y: c.y + 0.6 },
                        { shape: "b24", color: C.ink, y: c.y + 1.8 },
                    ])
                    if (i < count - 1) coin(c.x, c.y, z - 3.5)
                }
                chunk.line.push([c.z - deep, c.x])
                c.z -= deep
            },
            spinner() {
                floor(c.x - 5, c.x + 5, c.z, 12, c.y)
                const speed = (0.9 + far) * (random() < 0.5 ? -1 : 1)
                const arms = far > 0.55 ? 2 : 1
                for (let arm = 0; arm < arms; arm++) {
                    // A bar eight studs long that sweeps the pad like a clock hand.
                    const solid = box(c.x, c.y + 0.6, c.z - 6, 0.5, 0.6, 4)
                    const turn = (arm * Math.PI) / 2
                    solid.move = t => ({ dx: 0, dy: 0, dz: 0, yaw: speed * t + turn })
                    mover(solid, arm === 0 ? [{ shape: "b18", color: C.accent, y: c.y + 0.6 }, { shape: "r22", color: C.ink, y: c.y + 1.8 }] : [{ shape: "b18", color: C.accent, y: c.y + 0.6 }])
                }
                for (const [dx, dz] of [[-4, -1.5], [4, -1.5], [-4, -10.5], [4, -10.5]]) coin(c.x + dx, c.y, c.z + dz)
                chunk.line.push([c.z - 2, c.x + 4.3], [c.z - 10, c.x + 4.3], [c.z - 12, c.x])
                c.z -= 12
            },
            rails() {
                // Two thin rails with a groove between them for the ball to ride in.
                const deep = 10 + whole(6) + Math.round(far * 6)
                floor(c.x - 1.5, c.x - 0.5, c.z, deep, c.y, [C.dark, C.dark, C.ink])
                floor(c.x + 0.5, c.x + 1.5, c.z, deep, c.y, [C.dark, C.dark, C.ink])
                for (let z = c.z - 2; z > c.z - deep; z -= 3) coin(c.x, c.y - 0.2, z)
                chunk.line.push([c.z - deep, c.x])
                c.z -= deep
            },
            popups() {
                // Slots across the floor, each with a block that sits flush and then rises into a wall.
                const count = far < 0.4 ? 2 : 3
                const speed = 1.5 + far * 1.2
                for (let i = 0; i < count; i++) {
                    floor(c.x - 3, c.x + 3, c.z, 4, c.y)
                    coin(c.x + (i % 2 ? -1.5 : 1.5), c.y, c.z - 2)
                    c.z -= 4
                    const solid = box(c.x, c.y - 0.5, c.z - 1, 3, 0.6, 1)
                    const phase = i * 1.7 + random() * 6
                    solid.move = t => ({ dx: 0, dy: 1.3 * clamp(Math.sin(speed * t + phase) * 3, 0, 1), dz: 0, yaw: 0 })
                    mover(solid, [
                        { shape: "b24", color: C.accent, lx: -1, y: c.y - 0.6, yaw: Math.PI / 2 },
                        { shape: "b22", color: C.ink, lx: 2, y: c.y - 0.6 },
                    ])
                    c.z -= 2
                }
                floor(c.x - 3, c.x + 3, c.z, 3, c.y)
                c.z -= 3
                chunk.line.push([c.z, c.x])
            },
            ferry() {
                // A gap too wide to cross, and a pad that goes back and forth over it.
                const gap = 9
                const speed = 0.9 + far * 0.5
                const phase = random() * 6
                const solid = box(c.x, c.y - 0.5, c.z - gap / 2, 2, 0.6, 2)
                solid.move = t => ({ dx: 0, dy: 0, dz: (gap / 2 - 2) * Math.sin(speed * t + phase), yaw: 0 })
                mover(solid, [{ shape: "b44", color: C.accent, y: c.y - 0.6 }])
                chunk.ferry = { near: c.z, far: c.z - gap, pad: solid }
                c.z -= gap
                floor(c.x - 3, c.x + 3, c.z, 5, c.y)
                coin(c.x, c.y, c.z - 2.5)
                c.z -= 5
                chunk.line.push([c.z, c.x])
            },
            wind() {
                // A cross wind. The lamps drifting over the track show which way it blows, and how hard.
                const deep = 16
                const way = random() < 0.5 ? -1 : 1
                const push = 9 + far * 8
                floor(c.x - 4, c.x + 4, c.z, deep, c.y)
                chunk.winds.push({ z0: c.z - 2, z1: c.z - deep + 2, push: way * push })
                const middle = c.x
                for (let i = 0; i < 6; i++) {
                    const drift: Solid = { round: true, x: middle, y: c.y + 1.1 + (i % 3) * 0.7, z: c.z - 3 - i * 2.1, hx: 0, hy: 0, hz: 0 }
                    const phase = random() * 13
                    drift.move = t => ({ dx: way * (((t * push * 0.75 + phase) % 13) - 6.5), dy: 0, dz: 0, yaw: t * 3 })
                    mover(drift, [{ shape: "rp11", color: C.ice, y: drift.y, glass: true }])
                }
                for (let z = c.z - 3; z > c.z - deep; z -= 3.5) coin(c.x + way * 2, c.y, z)
                chunk.line.push([c.z - 3, c.x - way * 2], [c.z - deep + 2, c.x - way * 2], [c.z - deep, c.x])
                c.z -= deep
            },
            crumble() {
                // Pale tiles that drop away a moment after they are touched: keep moving.
                const rows = 5 + Math.round(far * 3)
                for (let row = 0; row < rows; row++) {
                    for (let col = 0; col < 3; col++) {
                        const x = c.x - 2 + col * 2
                        const z = c.z - 1 - row * 2
                        const id = take("b22", C.ice)
                        if (id === undefined) continue
                        const pose: Pose = { x, y: c.y - 0.6, z }
                        world.rain(id, pose, 0.05 + row * 0.04 + random() * 0.2)
                        const solid = box(x, c.y - 0.5, z, 1, 0.6, 1)
                        solid.tile = { solid, id, pose, touched: -1, gone: false }
                        chunk.tiles.push(solid.tile)
                    }
                    if (row % 2) coin(c.x + (row % 4 === 1 ? -2 : 2), c.y, c.z - 1 - row * 2)
                }
                c.z -= rows * 2
                chunk.line.push([c.z, c.x])
            },
            gaps() {
                const count = far > 0.6 ? 4 : 3
                const gap = far < 0.45 ? 2 : 3
                // Each pad is a little lower than the last, so a ball with some speed lands on it.
                for (let i = 0; i < count; i++) {
                    c.z -= gap
                    c.y -= 0.8
                    floor(c.x - 3, c.x + 3, c.z, 5, c.y)
                    coin(c.x, c.y, c.z - 2.5)
                    c.z -= 5
                }
                chunk.line.push([c.z, c.x])
            },
            stairs() {
                for (let i = 0; i < 4; i++) {
                    c.y += 0.4
                    floor(c.x - 3, c.x + 3, c.z, 3, c.y)
                    c.z -= 3
                }
                chunk.line.push([c.z, c.x])
            },
            gate() {
                const index = gatesBuilt++
                floor(c.x - 5, c.x + 5, c.z, 8, c.y, [C.accent, C.accent, C.accent, C.ink])
                for (const side of [-1, 1]) {
                    for (let layer = 0; layer < 4; layer++) add("b22", c.x + side * 4, c.y + 0.6 + layer * 1.2, c.z - 4, layer % 2 ? C.accent : C.ink)
                    box(c.x + side * 4, c.y + 2.4, c.z - 4, 1, 2.4, 1)
                }
                add("b28", c.x, c.y + 5.4, c.z - 4, C.ink, { yaw: 1 })
                chunk.gate = index
                chunk.gateAt = { x: c.x, y: c.y, z: c.z - 4 }
                chunk.line.push([c.z - 8, c.x])
                c.z -= 8
            },
        }

        const out = travelled(c.z)
        let name: string
        if (chunks.length === 0) name = "plain"
        else if (out >= gateDistance(gatesBuilt) - 12) name = "gate"
        else if (c.y < -2.4) name = "stairs"
        else {
            name = draw(level)
        }
        // A test can ask for one pattern over and over: /play/?only=ferry. Not in the built game.
        if (import.meta.env.DEV && chunks.length > 0 && name !== "gate" && name !== "stairs") {
            const only = new URLSearchParams(location.search).get("only")
            if (only && patterns[only]) name = only
        }
        lastPattern = name
        met.add(name)
        patterns[name]()
        // Far out, two obstacles come back to back, with nowhere to rest between them.
        if (level >= 6 && name !== "gate" && name !== "stairs" && c.y >= -2.4 && random() < Math.min(0.5, (level - 5) * 0.12)) {
            lastPattern = draw(level)
            patterns[lastPattern]()
        }
        chunk.z1 = c.z
        chunks.push(chunk)
        return chunk
    }

    /** Picks the next kind of stretch for a level: something not yet met first, and plain floor less and less. */
    function draw(level: number) {
        const open = DECK.filter(([name, from]) => from <= level && name !== lastPattern)
        const fresh = open.filter(([name]) => !met.has(name))
        if (fresh.length > 0 && random() < 0.75) return fresh[0][0]
        const weights = open.map(([name, from]) => (name === "plain" ? Math.max(0, 3 - level) : from === level ? 3 : 2))
        let at = random() * weights.reduce((sum, weight) => sum + weight, 0)
        for (let i = 0; i < open.length; i++) {
            at -= weights[i]
            if (at <= 0) return open[i][0]
        }
        return open[open.length - 1][0]
    }

    /** The level a place on the track belongs to: how many gates stand before it. */
    function levelAt(z: number) {
        const out = travelled(z)
        let level = 0
        while (gateDistance(level) < out) level++
        return level
    }

    function clear(chunk: Chunk) {
        for (const id of chunk.ids) world.dismiss(id)
        // Back in the box, each on its own pile.
        for (const [shape, glass] of BOX) {
            const mine = new Set(world.ids[key(shape, glass)])
            const pile = spare.get(key(shape, glass))!
            for (const id of chunk.ids) if (mine.has(id)) pile.push(id)
        }
        chunks.splice(chunks.indexOf(chunk), 1)
    }

    // --- the ball ----------------------------------------------------------------------

    const ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }
    let grounded = false
    /** Height of the ground the ball last stood on, for the camera to settle on. */
    let groundY = 0
    let safe: Chunk
    const spin = new THREE.Quaternion()
    const axis = new THREE.Vector3()
    const hit = { x: 0, y: 0, z: 0, lx: 0, lz: 0 }

    /** The point of a solid nearest to a point, with the solid where it is at time `t`. */
    function nearest(solid: Solid, t: number, px: number, py: number, pz: number) {
        const m = solid.move ? solid.move(t) : STILL
        const cx = solid.x + m.dx
        const cz = solid.z + m.dz
        const cos = Math.cos(m.yaw)
        const sin = Math.sin(m.yaw)
        // Into the solid's own frame, where it is square to the axes.
        let lx = (px - cx) * cos - (pz - cz) * sin
        let lz = (px - cx) * sin + (pz - cz) * cos
        if (solid.round) {
            const out = Math.hypot(lx, lz)
            if (out > solid.hx) {
                lx *= solid.hx / out
                lz *= solid.hx / out
            }
        } else {
            lx = clamp(lx, -solid.hx, solid.hx)
            lz = clamp(lz, -solid.hz, solid.hz)
        }
        hit.lx = lx
        hit.lz = lz
        hit.x = cx + lx * cos + lz * sin
        hit.y = solid.y + m.dy + clamp(py - solid.y - m.dy, -solid.hy, solid.hy)
        hit.z = cz - lx * sin + lz * cos
    }

    /** What the ball is standing on is doing: its speed, and whether it is something that moves. */
    const ground = { vx: 0, vz: 0, moves: false }

    /** One step of the ball: push, fall, move, then out of whatever it has run into. */
    function step(h: number, t: number, ix: number, iz: number) {
        const push = grounded ? PUSH : AIR_PUSH
        ball.vx += ix * push * h
        ball.vz += iz * push * h
        ball.vy -= GRAVITY * h
        if (grounded) {
            // Speed bleeds away toward that of the ground, and faster on ground that moves: it carries the ball.
            const keep = Math.exp(-(ground.moves ? 5 : DRAG) * h)
            ball.vx = ground.vx + (ball.vx - ground.vx) * keep
            ball.vz = ground.vz + (ball.vz - ground.vz) * keep
        }
        for (const chunk of chunks) for (const wind of chunk.winds) if (ball.z < wind.z0 && ball.z > wind.z1) ball.vx += wind.push * h
        ball.x += ball.vx * h
        ball.y += ball.vy * h
        ball.z += ball.vz * h

        grounded = false
        for (const chunk of chunks) {
            if (ball.z > chunk.z0 + 6 || ball.z < chunk.z1 - 6) continue
            for (const solid of chunk.solids) {
                nearest(solid, t, ball.x, ball.y, ball.z)
                let nx = ball.x - hit.x
                let ny = ball.y - hit.y
                let nz = ball.z - hit.z
                const gap = Math.hypot(nx, ny, nz)
                if (gap >= R) continue
                if (gap > 0.00001) {
                    nx /= gap
                    ny /= gap
                    nz /= gap
                } else {
                    // Right inside it: the only way is up.
                    nx = 0
                    ny = 1
                    nz = 0
                }
                ball.x += nx * (R - gap)
                ball.y += ny * (R - gap)
                ball.z += nz * (R - gap)

                // How fast the solid itself is moving where the ball touches it.
                let sx = 0
                let sy = 0
                let sz = 0
                if (solid.move) {
                    const { x, z, lx, lz } = hit
                    const now = solid.move(t)
                    const before = solid.move(t - h)
                    const cos = Math.cos(before.yaw)
                    const sin = Math.sin(before.yaw)
                    sx = (x - (solid.x + before.dx + lx * cos + lz * sin)) / h
                    sy = (now.dy - before.dy) / h
                    sz = (z - (solid.z + before.dz - lx * sin + lz * cos)) / h
                }
                const into = (ball.vx - sx) * nx + (ball.vy - sy) * ny + (ball.vz - sz) * nz
                if (into < 0) {
                    const bounce = into < -5 ? 1.3 : 1
                    ball.vx -= bounce * into * nx
                    ball.vy -= bounce * into * ny
                    ball.vz -= bounce * into * nz
                }
                if (ny > 0.6) {
                    grounded = true
                    groundY = ball.y - R
                    ground.vx = sx
                    ground.vz = sz
                    ground.moves = solid.move !== undefined
                    if (solid.tile && solid.tile.touched < 0) solid.tile.touched = t
                }
            }
        }
    }

    function placeBall(at: { x: number; y: number; z: number }, drop = 0) {
        ball.x = at.x
        ball.y = at.y + drop
        ball.z = at.z
        ball.vx = ball.vy = ball.vz = 0
    }

    // --- the panels ------------------------------------------------------------------

    ui.innerHTML = `
        <header class="play-top">
            <a class="brand" href="/" aria-label="${esc(site.name)}, back to the site">
                <span class="brand-brick" aria-hidden="true"></span>
                <span class="brand-name">${esc(site.name)}</span>
            </a>
            <p class="roll-stats mono" aria-live="off">
                <span class="roll-far"><em class="roll-level" data-level>Level 1</em><b data-far>0</b> m</span>
                <span data-run></span>
                <span class="roll-studs"><i aria-hidden="true"></i><b data-studs>0</b></span>
            </p>
            <button class="play-sound mono" type="button" data-do="log"><span data-open>Site 0/${parts.length}</span></button>
            <button class="play-sound mono" type="button" data-do="sound" aria-pressed="${!sound.muted}">Sound ${sound.muted ? "off" : "on"}</button>
            <a class="play-exit" href="/"><span>Skip<span class="play-exit-more"> to the site</span></span> ${ARROW}</a>
        </header>
        <p class="gate-tag mono" data-tag hidden></p>
        <p class="roll-hint mono" data-hint hidden>${hover ? "Arrow keys or W A S D to roll" : "Drag anywhere to roll"}</p>
        <aside class="roll-unlock" data-unlock hidden></aside>
        <p class="roll-banner" data-banner hidden></p>
        <p class="play-toast mono" data-toast role="status" hidden></p>
        <div class="stick" data-stick hidden><i></i></div>
        <div class="play-cards" data-cards hidden><article class="play-card" data-card tabindex="-1"></article></div>`

    const $ = <T extends HTMLElement>(selector: string) => ui.querySelector<T>(selector)!
    const cardsEl = $("[data-cards]")
    const cardEl = $("[data-card]")
    const farEl = $("[data-far]")
    const runEl = $("[data-run]")
    const studsEl = $("[data-studs]")
    const openEl = $("[data-open]")
    const tagEl = $("[data-tag]")
    const hintEl = $("[data-hint]")
    const unlockEl = $("[data-unlock]")
    const levelEl = $("[data-level]")
    const bannerEl = $("[data-banner]")
    const toastEl = $("[data-toast]")
    const stickEl = $("[data-stick]")
    const stickDot = stickEl.firstElementChild as HTMLElement

    function card(html: string | null) {
        cardsEl.hidden = html === null
        if (html === null) return
        cardEl.innerHTML = html
        cardsEl.scrollTop = 0
        cardEl.focus({ preventScroll: true })
    }

    let toastUntil = 0
    function toast(text: string) {
        toastEl.textContent = text
        toastEl.hidden = false
        toastUntil = world.seconds + 2.2
    }

    // --- state -------------------------------------------------------------------------

    let playing = false
    /** Furthest the ball has been, and where the present run without a fall began. */
    let furthest = 0
    let runFrom = 0
    let best = 0
    let studs = 0
    let falls = 0
    let opened = 0
    /** The level the ball is in: the number of gates it has been through. */
    let level = 0
    let bannerUntil = 0
    let unlockUntil = 0
    /** Seconds for which the controls are dead, just after being put back. */
    let numb = 0
    try {
        best = Number(localStorage.getItem(BEST_KEY)) || 0
    } catch {
        // No storage: the best run lasts as long as the page does.
    }

    const keys = new Set<string>()
    const stick = { on: false, x0: 0, y0: 0, x: 0, y: 0 }

    function steer() {
        let x = (keys.has("arrowright") || keys.has("d") ? 1 : 0) - (keys.has("arrowleft") || keys.has("a") ? 1 : 0) + stick.x
        let z = (keys.has("arrowdown") || keys.has("s") ? 1 : 0) - (keys.has("arrowup") || keys.has("w") ? 1 : 0) + stick.y
        const size = Math.hypot(x, z)
        if (size > 1) {
            x /= size
            z /= size
        }
        return { x, z }
    }

    function logbook(focus = -1) {
        const rows = parts
            .map((part, i) =>
                i < opened
                    ? `<details class="shelf"${i === focus || (focus < 0 && i === opened - 1) ? " open" : ""}>
                        <summary><span>${esc(part.label)}</span><span class="mono">opened</span></summary>
                        <div class="shelf-body">
                            ${part.html}
                            <a class="unlock-link mono" href="${part.href}">${esc(part.label)} on the site ${ARROW}</a>
                        </div>
                    </details>`
                    : `<p class="shelf shelf-locked"><span>${esc(part.label)}</span><span class="mono">gate at ${gateDistance(i)} m</span></p>`
            )
            .join("")
        card(`
            <p class="play-kicker mono"><b>The site</b>${opened} of ${parts.length} opened</p>
            <h2 class="play-title">${opened === 0 ? "Roll through a gate to open a part of the site." : opened < parts.length ? "What you have opened so far." : "You have opened the whole site."}</h2>
            <div class="shelves">${rows}</div>
            <div class="play-actions">
                <button class="btn btn-main" type="button" data-do="resume">Keep rolling <span class="btn-stud">${NEXT}</span></button>
                <a class="btn" href="/">The full site ${ARROW}</a>
            </div>`)
    }

    function passGate(chunk: Chunk) {
        chunk.passed = true
        sound.chime()
        level = chunk.gate + 1
        levelEl.textContent = `Level ${level + 1}`
        bannerEl.innerHTML = `<b>Level ${level + 1}</b><span class="mono">${esc(NEWS[Math.min(level, NEWS.length - 1)])}</span>`
        bannerEl.hidden = false
        bannerUntil = world.seconds + 3.2
        if (chunk.gate >= parts.length) return
        opened = chunk.gate + 1
        openEl.textContent = `Site ${opened}/${parts.length}`
        const part = parts[chunk.gate]
        unlockEl.innerHTML = `
            <p class="unlock-label mono"><span class="unlock-dot" aria-hidden="true"></span>Opened · ${esc(part.label)}</p>
            <button class="btn" type="button" data-do="read">Read it ${NEXT}</button>`
        unlockEl.hidden = false
        unlockUntil = world.seconds + 8
    }

    function fell() {
        falls++
        const run = furthest - runFrom
        if (run > best) {
            best = run
            try {
                localStorage.setItem(BEST_KEY, String(Math.round(best)))
            } catch {
                // Not remembered, then.
            }
        }
        // The floor that fell away is put back, or there would be no way on.
        for (const chunk of chunks) {
            for (const tile of chunk.tiles) {
                if (tile.gone) {
                    chunk.solids.push(tile.solid)
                    world.rain(tile.id, tile.pose, Math.random() * 0.3)
                }
                tile.gone = false
                tile.touched = -1
            }
        }
        placeBall(safe.spawn, 2.5)
        runFrom = Math.max(0, travelled(safe.spawn.z))
        furthest = Math.max(runFrom, 0)
        numb = 0.35
        sound.snap(0.5)
        toast("Off the edge. Back to the last safe brick.")
    }

    const scenery = createScenery(object => world.attach(object), wide, levelAt)

    // --- every frame -----------------------------------------------------------------

    const cam = { x: 0, y: 0, z: 0 }
    let owed = 0
    let shown = ""

    function follow(dt: number, snap = false) {
        const ease = (rate: number) => (snap ? 1 : 1 - Math.exp(-dt * rate))
        cam.x += (ball.x * 0.8 - cam.x) * ease(4)
        cam.y += (groundY - cam.y) * ease(2.5)
        cam.z += (ball.z - cam.z) * ease(9)
        world.frame(
            {
                x: cam.x,
                y: cam.y + 1,
                z: cam.z - (wide ? 9 : 7),
                yaw: 0,
                pitch: wide ? 0.4 : 0.5,
                fitW: wide ? 30 : 12.5,
                fitH: wide ? 21 : 30,
                lift: wide ? -0.06 : 0,
                haze: [1.45, 3.1],
            },
            true
        )
        world.focus(Math.round(cam.x), Math.round(cam.z - 16))
        world.sky(zone(level).haze, snap ? 1 : 1 - Math.exp(-dt * 0.9))
        scenery.update(cam.x, cam.z, world.seconds)
    }

    world.onTick = (dt, seconds) => {
        // Lay track ahead, take it up behind.
        while (cursor.z > ball.z - AHEAD) lay()
        for (const chunk of [...chunks]) if (chunk.z1 > ball.z + BEHIND && chunk !== safe) clear(chunk)

        const moving = playing && cardsEl.hidden
        if (moving) {
            numb = Math.max(0, numb - dt)
            const { x, z } = numb > 0 ? { x: 0, z: 0 } : steer()
            owed = Math.min(owed + dt, 0.1)
            for (; owed >= 1 / RATE; owed -= 1 / RATE) step(1 / RATE, seconds - owed, x, z)

            // Rolling without slipping: the turn follows the ground speed.
            const speed = Math.hypot(ball.vx, ball.vz)
            if (speed > 0.01) {
                axis.set(ball.vz / speed, 0, -ball.vx / speed)
                ballMesh.quaternion.premultiply(spin.setFromAxisAngle(axis, (speed * dt) / R))
            }

            for (const chunk of chunks) {
                if (ball.z < chunk.spawn.z && chunk.spawn.z < safe.spawn.z && grounded) safe = chunk
                if (chunk.gate >= 0 && !chunk.passed && ball.z < chunk.gateAt.z && Math.abs(ball.x - chunk.gateAt.x) < 4) passGate(chunk)
                for (const coin of chunk.coins) {
                    if (Math.hypot(coin.x - ball.x, coin.y - ball.y, coin.z - ball.z) > 1.25) continue
                    chunk.coins.splice(chunk.coins.indexOf(coin), 1)
                    world.dismiss(coin.id, { x: coin.x, y: coin.y + 2.5, z: coin.z })
                    studs++
                    sound.snap(1.5 + (studs % 4) * 0.12)
                    break
                }
            }
            for (const chunk of chunks) {
                for (const tile of chunk.tiles) {
                    if (tile.gone || tile.touched < 0 || seconds - tile.touched < TILE_HOLDS) continue
                    tile.gone = true
                    chunk.solids.splice(chunk.solids.indexOf(tile.solid), 1)
                    world.dismiss(tile.id, { x: tile.pose.x, y: tile.pose.y - 7, z: tile.pose.z })
                    sound.snap(0.45)
                }
            }
            furthest = Math.max(furthest, travelled(ball.z))
            if (ball.y < safe.spawn.y - FALL) fell()
        }
        ballMesh.position.set(ball.x, ball.y, ball.z)

        for (const chunk of chunks) {
            for (const made of chunk.movers) {
                const m = made.solid.move!(seconds)
                const cos = Math.cos(m.yaw)
                const sin = Math.sin(m.yaw)
                const scale = Math.min(1, (seconds - made.born) * 1.5)
                for (const part of made.parts) {
                    world.put(part.id, {
                        x: made.solid.x + m.dx + part.lx * cos + part.lz * sin,
                        y: part.y + m.dy,
                        z: made.solid.z + m.dz - part.lx * sin + part.lz * cos,
                        yaw: part.yaw + m.yaw,
                        scale,
                    })
                }
            }
        }

        follow(dt)

        // The next gate wears its name while it is in sight.
        const next = chunks.find(chunk => chunk.gate >= 0 && !chunk.passed)
        if (next && next.gateAt.z > ball.z - 58) {
            const at = world.screen(next.gateAt.x, next.gateAt.y + 7.2, next.gateAt.z)
            tagEl.textContent = next.gate < parts.length ? `${parts[next.gate].label} · ${gateDistance(next.gate)} m` : `${gateDistance(next.gate)} m`
            // Kept below the top bar while the gate is still far off.
            tagEl.style.transform = `translate(${at.x.toFixed(1)}px, ${Math.max(at.y, 104).toFixed(1)}px) translate(-50%, -100%)`
            tagEl.hidden = false
        } else tagEl.hidden = true

        const run = Math.max(0, furthest - runFrom)
        const text = `${Math.floor(furthest)}|${Math.floor(run)}|${studs}`
        if (text !== shown) {
            shown = text
            farEl.textContent = String(Math.floor(furthest))
            runEl.textContent = falls > 0 || best > 0 ? `run ${Math.floor(run)} · best ${Math.floor(Math.max(best, run))}` : ""
            studsEl.textContent = String(studs)
        }
        if (!hintEl.hidden && furthest > 14) hintEl.hidden = true
        if (!toastEl.hidden && seconds > toastUntil) toastEl.hidden = true
        if (!unlockEl.hidden && seconds > unlockUntil) unlockEl.hidden = true
        if (!bannerEl.hidden && seconds > bannerUntil) bannerEl.hidden = true
    }

    // --- input -----------------------------------------------------------------------

    const STEER = new Set(["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d"])
    const inField = (target: EventTarget | null) => target instanceof Element && target.closest("a, button, input, summary") !== null

    addEventListener("keydown", event => {
        if (event.metaKey || event.ctrlKey || event.altKey) return
        const name = event.key.toLowerCase()
        if (STEER.has(name) && playing && cardsEl.hidden) {
            keys.add(name)
            // Arrow keys would otherwise scroll, or move between buttons.
            if (!inField(event.target) || name.startsWith("arrow")) event.preventDefault()
        }
        if (name === "escape" && playing) cardsEl.hidden ? logbook() : card(null)
    })
    addEventListener("keyup", event => keys.delete(event.key.toLowerCase()))
    addEventListener("blur", () => {
        keys.clear()
        stick.on = false
        stick.x = stick.y = 0
        stickEl.hidden = true
    })

    // A drag anywhere on the scene is a stick: how far, and which way, from where it began.
    const REACH = 56
    addEventListener("pointerdown", event => {
        if (event.target !== canvas || !playing) return
        stick.on = true
        stick.x0 = event.clientX
        stick.y0 = event.clientY
        stick.x = stick.y = 0
        stickEl.style.transform = `translate(${stick.x0}px, ${stick.y0}px)`
        stickDot.style.transform = ""
        stickEl.hidden = false
    })
    addEventListener("pointermove", event => {
        if (!stick.on) return
        let x = (event.clientX - stick.x0) / REACH
        let y = (event.clientY - stick.y0) / REACH
        const size = Math.hypot(x, y)
        if (size > 1) {
            x /= size
            y /= size
        }
        stick.x = x
        stick.y = y
        stickDot.style.transform = `translate(${x * REACH}px, ${y * REACH}px)`
    })
    const release = () => {
        stick.on = false
        stick.x = stick.y = 0
        stickEl.hidden = true
    }
    addEventListener("pointerup", release)
    addEventListener("pointercancel", release)

    const actions: Record<string, () => void> = {
        start() {
            playing = true
            card(null)
            hintEl.hidden = false
        },
        resume: () => card(null),
        log: () => logbook(),
        read() {
            unlockEl.hidden = true
            logbook(opened - 1)
        },
        sound() {
            const muted = sound.toggle()
            const button = $<HTMLButtonElement>('[data-do="sound"]')
            button.textContent = `Sound ${muted ? "off" : "on"}`
            button.setAttribute("aria-pressed", String(!muted))
            if (!muted) sound.snap()
        },
    }
    ui.addEventListener("click", event => {
        const name = (event.target as Element).closest<HTMLElement>("[data-do]")?.dataset.do
        if (name) actions[name]?.()
    })

    document.addEventListener("visibilitychange", () => world.run(!document.hidden))

    // Lets a test read where the ball is and which way the track goes. Not in the built game.
    if (import.meta.env.DEV) {
        Object.assign(window, {
            __roll: {
                state: () => ({ ...ball, grounded, furthest, studs, falls, opened, level, laid: [...met], chunks: chunks.length, playing }),
                /** The ferry the ball is at or coming to: the gap's two edges, and where the pad is now. */
                ferry: () => {
                    const at = chunks.find(chunk => chunk.ferry && ball.z > chunk.ferry.far - 0.5 && ball.z < chunk.ferry.near + 5)?.ferry
                    return at ? { near: at.near, far: at.far, pad: at.pad.z + at.pad.move!(world.seconds).dz } : null
                },
                /** The x of the middle of the way, a little ahead of the ball. */
                line: (ahead = 2) => {
                    const z = ball.z - ahead
                    const points = chunks.flatMap(chunk => chunk.line)
                    for (let i = 1; i < points.length; i++) {
                        const [z0, x0] = points[i - 1]
                        const [z1, x1] = points[i]
                        if (z <= z0 && z >= z1) return z0 === z1 ? x1 : x0 + ((x1 - x0) * (z0 - z)) / (z0 - z1)
                    }
                    return ball.x
                },
            },
        })
    }

    // --- opening ---------------------------------------------------------------------

    safe = lay()
    placeBall(safe.spawn)
    groundY = safe.spawn.y - R
    follow(0, true)
    world.run(true)

    card(`
        <p class="play-kicker mono"><b>An endless brick world</b>${esc(site.name)}</p>
        <h1 class="play-title play-title-big">Keep rolling</h1>
        <p class="play-text">Steer the ball along a track that builds itself out of bricks as you go, and never ends. Narrow rails, sliding blocks, spinning bars, cross winds, floors that fall away: it gets harder the further you get. Every gate you roll through is a checkpoint, and opens a part of this site.</p>
        <p class="play-text play-aside">${hover ? "Arrow keys or W A S D to roll. Esc shows what you have opened." : "Drag anywhere to roll, like a joystick."}${best > 0 ? ` Your best run: ${Math.floor(best)} m.` : ""}</p>
        <div class="play-actions">
            <button class="btn btn-main" type="button" data-do="start">Start rolling <span class="btn-stud">${NEXT}</span></button>
            <a class="btn" href="?build">Build with bricks instead</a>
            <a class="btn" href="/">Skip to the site ${ARROW}</a>
        </div>`)
}
