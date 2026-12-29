/**
 * Tools for designing brick models in code.
 *
 * A model starts as coloured cells on the stud grid — boxes, cylinders,
 * balls — which `solidify` then turns into real pieces: it hollows the shape
 * out and covers each layer with the largest bricks that fit, turning the
 * long side every other layer so the seams overlap the way a real build's
 * would. Detail pieces (slopes, round bricks, plates, tiles, clear parts)
 * are then placed by hand with `put`.
 *
 * Units: one stud across, one brick (1.2 studs) up. A cell (x, y, z) covers
 * x..x+1 and z..z+1 on the grid and sits in layer y.
 */

export const BRICK_H = 1.2
export const PLATE_H = 0.4

/**
 * A piece shape, by name:
 *   b24  brick, 2 x 4 studs          p12  plate, a third as tall
 *   t22  tile: a plate with no studs s12  slope, 1 wide, running 2 studs down
 *   r11  round brick   rp11 round plate   c22 cone   d22 dome
 */
export type Shape = string

/** Width, depth and height of a shape as it lies unrotated. */
export function shapeSize(shape: Shape): { w: number; d: number; h: number } {
    const match = /^([a-z]+)(\d)(\d)$/.exec(shape)
    if (!match) throw new Error(`builder: unknown shape "${shape}"`)
    const [, family, a, b] = match
    const flat = family === "p" || family === "t" || family === "rp"
    return { w: Number(a), d: Number(b), h: flat ? PLATE_H : BRICK_H }
}

export type Piece = {
    shape: Shape
    /** Clear plastic. */
    glass: boolean
    /** World position of the centre of the piece's body. */
    x: number
    y: number
    z: number
    /** Quarter turns about the vertical axis. */
    yaw: number
    /** Upside down. */
    flip: boolean
    color: number
    /** Height of the piece's base in layers; pieces are placed bottom-up. */
    layer: number
    /** How the piece keeps moving once built; see MOTION. */
    motion: number
    /** Offsets one piece's motion from its neighbours'. */
    phase: number
}

/** Idle motions a piece can have. Pieces that share one move as a group. */
export const MOTION = {
    none: 0,
    /** Rides gently up and down, like something held off the ground by thrust. */
    hover: 1,
    /** Hovers, and also flickers in size: flames. */
    flame: 2,
    /** Floats a little above where it was put, rising and settling. */
    lift: 3,
    /** Swings from side to side, like a load on a cable. */
    swing: 4,
    /** Hops once every few seconds, `phase` setting when. */
    hop: 5,
} as const

export type Model = {
    pieces: Piece[]
    /** Bounds in world units, for framing the camera. */
    width: number
    height: number
    centerX: number
    /** Grid cells the model stands on, kept clear of loose bricks. */
    footprint: Set<string>
}

type Cell = { x: number; y: number; z: number; color: number; glass: boolean }

const key = (x: number, y: number, z: number) => `${x},${y},${z}`
export const ground = (x: number, z: number) => `${x},${z}`

/** A darker shade of a colour, for the far side of things. */
export function shade(color: number, by = 0.72) {
    const r = Math.round(((color >> 16) & 255) * by)
    const g = Math.round(((color >> 8) & 255) * by)
    const b = Math.round((color & 255) * by)
    return (r << 16) | (g << 8) | b
}

/** Small deterministic generator, so a model is the same on every visit. */
export function rng(seed: number) {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6d2b79f5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

// Brick footprints the solver may use, largest first: long side, short side.
const SIZES: [number, number][] = [
    [4, 2],
    [3, 2],
    [2, 2],
    [4, 1],
    [3, 1],
    [2, 1],
    [1, 1],
]
// Clear parts stay small, so only two clear brick shapes ever exist.
const GLASS_SIZES: [number, number][] = [
    [2, 1],
    [1, 1],
]

export class Build {
    private cells = new Map<string, Cell>()
    readonly pieces: Piece[] = []

    // --- cells ---------------------------------------------------------------

    set(x: number, y: number, z: number, color: number, glass = false) {
        if (y < 0) return
        this.cells.set(key(x, y, z), { x, y, z, color, glass })
    }

    has(x: number, y: number, z: number) {
        return this.cells.has(key(x, y, z))
    }

    remove(x: number, y: number, z: number) {
        this.cells.delete(key(x, y, z))
    }

    /** A box of cells, bounds inclusive. */
    box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: number, glass = false) {
        for (let y = y0; y <= y1; y++)
            for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) this.set(x, y, z, color, glass)
    }

    /**
     * An upright cylinder or cone around the grid point (cx, cz): radius r0 at
     * layer y0, r1 at layer y1. Use half-integer centres for odd diameters.
     */
    column(cx: number, cz: number, r0: number, r1: number, y0: number, y1: number, color: number) {
        for (let y = y0; y <= y1; y++) {
            const r = y1 === y0 ? r0 : r0 + ((r1 - r0) * (y - y0)) / (y1 - y0)
            const reach = Math.ceil(r) + 1
            for (let x = Math.floor(cx) - reach; x <= Math.floor(cx) + reach; x++)
                for (let z = Math.floor(cz) - reach; z <= Math.floor(cz) + reach; z++)
                    if (Math.hypot(x + 0.5 - cx, z + 0.5 - cz) <= r) this.set(x, y, z, color)
        }
    }

    /** A ball (or squashed ball) around a point given in cell units. */
    ball(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, color: number) {
        for (let y = Math.floor(cy - ry) - 1; y <= Math.ceil(cy + ry) + 1; y++)
            for (let x = Math.floor(cx - rx) - 1; x <= Math.ceil(cx + rx) + 1; x++)
                for (let z = Math.floor(cz - rz) - 1; z <= Math.ceil(cz + rz) + 1; z++) {
                    const dx = (x + 0.5 - cx) / rx
                    const dy = (y + 0.5 - cy) / ry
                    const dz = (z + 0.5 - cz) / rz
                    if (dx * dx + dy * dy + dz * dz <= 1) this.set(x, y, z, color)
                }
    }

    /** Recolours cells: `pick` returns a colour, `{ color, glass }`, or nothing to leave a cell alone. */
    paint(pick: (x: number, y: number, z: number, color: number) => number | { color: number; glass: boolean } | undefined) {
        for (const cell of this.cells.values()) {
            const next = pick(cell.x, cell.y, cell.z, cell.color)
            if (next === undefined) continue
            if (typeof next === "number") cell.color = next
            else {
                cell.color = next.color
                cell.glass = next.glass
            }
        }
    }

    /** Removes every cell that is completely enclosed, leaving a one-cell shell. */
    hollow() {
        const buried: string[] = []
        for (const [k, c] of this.cells) {
            if (
                this.has(c.x + 1, c.y, c.z) &&
                this.has(c.x - 1, c.y, c.z) &&
                this.has(c.x, c.y + 1, c.z) &&
                (c.y === 0 || this.has(c.x, c.y - 1, c.z)) &&
                this.has(c.x, c.y, c.z + 1) &&
                this.has(c.x, c.y, c.z - 1)
            )
                buried.push(k)
        }
        for (const k of buried) this.cells.delete(k)
    }

    /**
     * Turns stair-steps into slopes: any chosen cell with nothing above it and
     * exactly one open side becomes a slope facing that side.
     */
    bevel(choose: (x: number, y: number, z: number) => boolean) {
        const turned: Cell[] = []
        const facing: number[] = []
        for (const c of this.cells.values()) {
            if (c.glass || !choose(c.x, c.y, c.z) || this.has(c.x, c.y + 1, c.z)) continue
            // Open sides, as quarter turns: 0 faces +z, 1 +x, 2 -z, 3 -x.
            const open = [
                !this.has(c.x, c.y, c.z + 1),
                !this.has(c.x + 1, c.y, c.z),
                !this.has(c.x, c.y, c.z - 1),
                !this.has(c.x - 1, c.y, c.z),
            ]
            if (open.filter(Boolean).length !== 1) continue
            turned.push(c)
            facing.push(open.indexOf(true))
        }
        turned.forEach((c, i) => {
            this.remove(c.x, c.y, c.z)
            this.put("s11", c.x, c.y, c.z, c.color, { yaw: facing[i] })
        })
    }

    // --- pieces --------------------------------------------------------------

    /**
     * Places one piece. (x, z) is the low corner of the studs it covers once
     * turned, y the layer its base sits on — thirds of a layer for plates,
     * halves of a stud for a piece centred between studs.
     */
    put(
        shape: Shape,
        x: number,
        y: number,
        z: number,
        color: number,
        options: { yaw?: number; flip?: boolean; glass?: boolean; motion?: number; phase?: number } = {}
    ) {
        const { w, d, h } = shapeSize(shape)
        const yaw = (((options.yaw ?? 0) % 4) + 4) % 4
        const across = yaw % 2 === 0 ? w : d
        const deep = yaw % 2 === 0 ? d : w
        this.pieces.push({
            shape,
            glass: options.glass ?? false,
            x: x + across / 2,
            y: y * BRICK_H + h / 2,
            z: z + deep / 2,
            yaw,
            flip: options.flip ?? false,
            color,
            layer: y,
            motion: options.motion ?? MOTION.none,
            phase: options.phase ?? 0,
        })
    }

    /**
     * Covers every cell with bricks, largest first, and clears the cells.
     * Even layers run their long bricks along x, odd layers along z, and odd
     * layers are laid from the far corner, so seams never line up.
     */
    solidify() {
        const layers = new Map<number, Cell[]>()
        for (const cell of this.cells.values()) {
            const layer = layers.get(cell.y)
            if (layer) layer.push(cell)
            else layers.set(cell.y, [cell])
        }

        for (const [y, cells] of layers) {
            const odd = y % 2 !== 0
            const dir = odd ? -1 : 1
            cells.sort((a, b) => (a.z - b.z || a.x - b.x) * dir)
            const used = new Set<string>()

            for (const cell of cells) {
                if (used.has(key(cell.x, y, cell.z))) continue
                const fits = (lx: number, lz: number) => {
                    for (let i = 0; i < lx; i++)
                        for (let j = 0; j < lz; j++) {
                            const k = key(cell.x + i * dir, y, cell.z + j * dir)
                            const other = this.cells.get(k)
                            if (!other || used.has(k) || other.color !== cell.color || other.glass !== cell.glass) return false
                        }
                    return true
                }
                for (const [long, short] of cell.glass ? GLASS_SIZES : SIZES) {
                    // Preferred direction first, then the other way round.
                    const tries: [number, number][] = odd ? [[short, long], [long, short]] : [[long, short], [short, long]]
                    const hit = tries.find(([lx, lz]) => fits(lx, lz))
                    if (!hit) continue
                    const [lx, lz] = hit
                    for (let i = 0; i < lx; i++) for (let j = 0; j < lz; j++) used.add(key(cell.x + i * dir, y, cell.z + j * dir))
                    const x0 = dir === 1 ? cell.x : cell.x - lx + 1
                    const z0 = dir === 1 ? cell.z : cell.z - lz + 1
                    // Brick shapes are named short side first and lie with it along x.
                    const shape = `b${Math.min(lx, lz)}${Math.max(lx, lz)}`
                    this.put(shape, x0, y, z0, cell.color, { yaw: lx > lz ? 1 : 0, glass: cell.glass })
                    break
                }
            }
        }
        this.cells.clear()
    }

    /** Solidifies what is left and reports the model's bounds. */
    finish(): Model {
        this.solidify()
        const footprint = new Set<string>()
        let minX = Infinity
        let maxX = -Infinity
        let maxY = 0
        for (const p of this.pieces) {
            const { w, d, h } = shapeSize(p.shape)
            const across = (p.yaw % 2 === 0 ? w : d) / 2
            const deep = (p.yaw % 2 === 0 ? d : w) / 2
            minX = Math.min(minX, p.x - across)
            maxX = Math.max(maxX, p.x + across)
            maxY = Math.max(maxY, p.y + h / 2)
            for (let x = Math.floor(p.x - across + 0.01); x <= Math.floor(p.x + across - 0.01); x++)
                for (let z = Math.floor(p.z - deep + 0.01); z <= Math.floor(p.z + deep - 0.01); z++) footprint.add(ground(x, z))
        }
        return { pieces: this.pieces, width: maxX - minX, height: maxY, centerX: (minX + maxX) / 2, footprint }
    }
}
