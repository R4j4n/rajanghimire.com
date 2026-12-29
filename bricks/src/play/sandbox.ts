/**
 * Free building: the rules of putting bricks on a plate. Pieces snap to the
 * stud grid and rest on whatever is highest beneath them, so they stack, span
 * gaps and overhang the way real ones do. This keeps the record of what is
 * where; ./world.ts moves the pieces and ./game.ts draws the controls.
 */
import { shapeSize, type Shape } from "../builder"
import { COLORS as C } from "../models"
import type { Pose, Ray, World } from "./world"

/** What is in the box. Each needs its own pile of spares, so the list is short. */
export const BOX: { shape: Shape; glass: boolean; label: string }[] = [
    { shape: "b24", glass: false, label: "Brick 2×4" },
    { shape: "b22", glass: false, label: "Brick 2×2" },
    { shape: "b14", glass: false, label: "Brick 1×4" },
    { shape: "b12", glass: false, label: "Brick 1×2" },
    { shape: "b11", glass: false, label: "Brick 1×1" },
    { shape: "p44", glass: false, label: "Plate 4×4" },
    { shape: "p24", glass: false, label: "Plate 2×4" },
    { shape: "p22", glass: false, label: "Plate 2×2" },
    { shape: "p12", glass: false, label: "Plate 1×2" },
    { shape: "t22", glass: false, label: "Tile 2×2" },
    { shape: "s12", glass: false, label: "Slope" },
    { shape: "r22", glass: false, label: "Round 2×2" },
    { shape: "r11", glass: false, label: "Round 1×1" },
    { shape: "c22", glass: false, label: "Cone" },
    { shape: "d22", glass: false, label: "Dome" },
    { shape: "b12", glass: true, label: "Window" },
    { shape: "rp11", glass: true, label: "Lamp" },
]

/** How many of each shape the box holds. */
export const SPARES = 40

export const PAINTS: { hex: number; name: string }[] = [
    { hex: C.white, name: "White" },
    { hex: C.gray, name: "Grey" },
    { hex: C.dark, name: "Dark grey" },
    { hex: C.ink, name: "Black" },
    { hex: C.accent, name: "Yellow" },
    { hex: 0xd9412e, name: "Red" },
    { hex: 0xf08a24, name: "Orange" },
    { hex: 0x2f9e5b, name: "Green" },
    { hex: 0x2f6fde, name: "Blue" },
]

/** Nothing may be built higher than this, in world units: about twenty bricks. */
const CEILING = 24

type Placed = { id: number; kind: number; paint: number; x0: number; z0: number; yaw: number; base: number }

/** Where a piece would go if put down now. */
export type Spot = { x0: number; z0: number; base: number; pose: Pose; ok: boolean; why: "" | "taken" | "high" | "none left" }

export type Sandbox = ReturnType<typeof createSandbox>

export function createSandbox(world: World, plate: { w: number; d: number }, ids: number[], storageKey: string) {
    const W = plate.w
    const D = plate.d
    /** Height of the highest thing on each stud of the plate. */
    const top = new Float32Array(W * D)
    /** Studs taken by something that is not the player's to build on. */
    const fixed = new Float32Array(W * D)
    const placed: Placed[] = []
    const spare: number[][] = BOX.map((_, kind) => ids.slice(kind * SPARES, (kind + 1) * SPARES).reverse())
    let highest = 0

    const cell = (x: number, z: number) => (z + D / 2) * W + (x + W / 2)

    function size(kind: number, yaw: number) {
        const { w, d, h } = shapeSize(BOX[kind].shape)
        return yaw % 2 === 0 ? { across: w, deep: d, h } : { across: d, deep: w, h }
    }

    function poseOf(kind: number, yaw: number, x0: number, z0: number, base: number): Pose {
        const { across, deep, h } = size(kind, yaw)
        return { x: x0 + across / 2, y: base + h / 2, z: z0 + deep / 2, yaw: (yaw * Math.PI) / 2 }
    }

    function raise(piece: Placed) {
        const { across, deep, h } = size(piece.kind, piece.yaw)
        for (let x = piece.x0; x < piece.x0 + across; x++)
            for (let z = piece.z0; z < piece.z0 + deep; z++) top[cell(x, z)] = Math.max(top[cell(x, z)], piece.base + h)
    }

    function survey() {
        top.set(fixed)
        for (const piece of placed) raise(piece)
        highest = top.reduce((a, b) => Math.max(a, b), 0)
    }

    function save() {
        try {
            localStorage.setItem(storageKey, JSON.stringify(placed.map(p => [p.kind, p.paint, p.x0, p.z0, p.yaw, Math.round(p.base * 100)])))
        } catch {
            // No storage: the build lasts as long as the page does.
        }
    }

    /** Where a piece of this kind would land under a point on the plate. */
    function spot(point: { x: number; z: number }, kind: number, yaw: number): Spot {
        const { across, deep, h } = size(kind, yaw)
        const x0 = Math.min(Math.max(Math.round(point.x - across / 2), -W / 2), W / 2 - across)
        const z0 = Math.min(Math.max(Math.round(point.z - deep / 2), -D / 2), D / 2 - deep)
        let base = 0
        let blocked = false
        for (let x = x0; x < x0 + across; x++) {
            for (let z = z0; z < z0 + deep; z++) {
                base = Math.max(base, top[cell(x, z)])
                if (fixed[cell(x, z)] > 0) blocked = true
            }
        }
        const why = blocked ? "taken" : base + h > CEILING ? "high" : spare[kind].length === 0 ? "none left" : ""
        return { x0, z0, base, pose: poseOf(kind, yaw, x0, z0, base), ok: why === "", why }
    }

    function put(kind: number, paint: number, yaw: number, x0: number, z0: number, base: number, drop: boolean) {
        const id = spare[kind].pop()
        if (id === undefined) return null
        const piece: Placed = { id, kind, paint, x0, z0, yaw, base }
        placed.push(piece)
        raise(piece)
        highest = Math.max(highest, top[cell(x0, z0)])
        const pose = poseOf(kind, yaw, x0, z0, base)
        world.paint(id, PAINTS[paint].hex, true)
        if (drop) {
            world.put(id, { ...pose, y: pose.y + 1.8 })
            world.send(id, pose)
        } else {
            world.put(id, { ...pose, scale: 0 })
            world.send(id, pose)
        }
        return piece
    }

    function lift(piece: Placed) {
        placed.splice(placed.indexOf(piece), 1)
        spare[piece.kind].push(piece.id)
        const pose = poseOf(piece.kind, piece.yaw, piece.x0, piece.z0, piece.base)
        world.dismiss(piece.id, { x: pose.x, y: pose.y + 2.5, z: pose.z })
        survey()
    }

    /** The piece whose top is what a point on the plate rests on. */
    function under(point: { x: number; z: number }) {
        const x = Math.floor(point.x)
        const z = Math.floor(point.z)
        if (x < -W / 2 || x >= W / 2 || z < -D / 2 || z >= D / 2) return null
        const height = top[cell(x, z)]
        if (height <= 0) return null
        return (
            placed.find(piece => {
                const { across, deep, h } = size(piece.kind, piece.yaw)
                return x >= piece.x0 && x < piece.x0 + across && z >= piece.z0 && z < piece.z0 + deep && Math.abs(piece.base + h - height) < 0.01
            }) ?? null
        )
    }

    /** Whether anything rests on a piece. Such a piece cannot be pulled out. */
    function carries(piece: Placed) {
        const a = size(piece.kind, piece.yaw)
        return placed.some(other => {
            if (other === piece || other.base < piece.base + a.h - 0.01) return false
            const b = size(other.kind, other.yaw)
            return other.x0 < piece.x0 + a.across && piece.x0 < other.x0 + b.across && other.z0 < piece.z0 + a.deep && piece.z0 < other.z0 + b.deep
        })
    }

    return {
        get count() {
            return placed.length
        },
        spot,
        /** Walks a line of sight down to the first thing it meets: a brick's top or side, or the plate. */
        pick(ray: Ray): { x: number; z: number } | null {
            if (ray.dy > -0.0001) return null
            const end = ray.oy / -ray.dy
            for (let t = Math.max(0, (ray.oy - highest - 0.05) / -ray.dy); t <= end + 0.1; t += 0.08) {
                const x = ray.ox + ray.dx * t
                const y = ray.oy + ray.dy * t
                const z = ray.oz + ray.dz * t
                const inside = x >= -W / 2 && x < W / 2 && z >= -D / 2 && z < D / 2
                if (!inside) {
                    if (y <= 0) return null
                    continue
                }
                if (y <= Math.max(top[cell(Math.floor(x), Math.floor(z))], 0) + 0.001) return { x, z }
            }
            return null
        },
        /** Puts a piece down where `spot` said it would go. */
        place(kind: number, paint: number, yaw: number, at: Spot) {
            if (!at.ok) return false
            put(kind, paint, yaw, at.x0, at.z0, at.base, true)
            save()
            return true
        },
        under,
        poseOfPlaced: (piece: Placed) => ({ shape: BOX[piece.kind].shape, pose: poseOf(piece.kind, piece.yaw, piece.x0, piece.z0, piece.base) }),
        /** Takes a piece off. Returns "carrying" when something rests on it. */
        remove(piece: Placed) {
            if (carries(piece)) return "carrying" as const
            lift(piece)
            save()
            return "removed" as const
        },
        undo() {
            const last = placed[placed.length - 1]
            if (!last) return false
            lift(last)
            save()
            return true
        },
        clear() {
            for (const piece of [...placed].reverse()) lift(piece)
            save()
        },
        /** Marks a patch of the plate, in studs, as taken by something `height` tall. */
        block(x0: number, z0: number, x1: number, z1: number, height: number) {
            for (let x = Math.max(Math.floor(x0), -W / 2); x < Math.min(Math.ceil(x1), W / 2); x++)
                for (let z = Math.max(Math.floor(z0), -D / 2); z < Math.min(Math.ceil(z1), D / 2); z++) fixed[cell(x, z)] = height
            survey()
        },
        /** Brings back the build saved on this device, if there is one. */
        restore() {
            let saved: unknown
            try {
                saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]")
            } catch {
                return 0
            }
            if (!Array.isArray(saved)) return 0
            for (const entry of saved) {
                if (!Array.isArray(entry) || entry.length !== 6 || !entry.every(Number.isFinite)) continue
                const [kind, paint, x0, z0, yaw, base] = entry as number[]
                if (!BOX[kind] || !PAINTS[paint]) continue
                const { across, deep } = size(kind, yaw)
                if (x0 < -W / 2 || z0 < -D / 2 || x0 + across > W / 2 || z0 + deep > D / 2) continue
                // Not where a model built this visit is standing.
                let taken = false
                for (let x = x0; x < x0 + across; x++) for (let z = z0; z < z0 + deep; z++) if (fixed[cell(x, z)] > 0) taken = true
                if (taken) continue
                put(kind, paint, yaw, x0, z0, base / 100, false)
            }
            survey()
            return placed.length
        },
    }
}
