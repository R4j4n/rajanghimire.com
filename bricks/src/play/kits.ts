/**
 * The three kits the game hands out: a robot, a kart and a rocket. Each is a
 * short list of pieces in the order they go on, built around the origin with
 * its front toward the camera; the game moves it to wherever it is being built.
 */
import { Build, MOTION, shapeSize, type Piece, type Shape } from "../builder"
import { COLORS as C } from "../models"

/** A kit piece: a builder piece that may also lie on its side. */
export type Part = Piece & { tilt: number }

export type Kit = {
    key: "robot" | "kart" | "rocket"
    name: string
    parts: Part[]
    /** Size in studs, for framing the camera and for parking the finished model. */
    width: number
    depth: number
    height: number
}

const FAMILY: Record<string, string> = {
    b: "brick",
    p: "plate",
    t: "tile",
    s: "slope",
    r: "round brick",
    rp: "round plate",
    c: "cone",
    d: "dome",
}

/** "2×4 brick", for telling the player what they are holding. */
export function describe(shape: Shape) {
    const { w, d } = shapeSize(shape)
    const family = shape.replace(/\d+$/, "")
    return `${Math.min(w, d)}×${Math.max(w, d)} ${FAMILY[family] ?? "piece"}`
}

function finish(key: Kit["key"], name: string, build: Build, extra: Part[] = []): Kit {
    const parts = [...build.pieces.map(piece => ({ ...piece, tilt: 0 })), ...extra]
    let width = 0
    let depth = 0
    let height = 0
    for (const part of parts) {
        const { w, d, h } = shapeSize(part.shape)
        const reach = Math.max(w, d) / 2
        width = Math.max(width, Math.abs(part.x) + reach)
        depth = Math.max(depth, Math.abs(part.z) + reach)
        height = Math.max(height, part.y + h / 2)
    }
    return { key, name, parts, width: width * 2, depth: depth * 2, height }
}

function robot(): Kit {
    const b = new Build()
    const third = 1 / 3
    // Legs.
    b.put("b12", -2, 0, -1, C.ink)
    b.put("b12", 1, 0, -1, C.ink)
    b.put("b12", -2, 1, -1, C.dark)
    b.put("b12", 1, 1, -1, C.dark)
    // Hips and chest.
    b.put("b24", -2, 2, -1, C.white, { yaw: 1 })
    b.put("b24", -2, 3, -1, C.accent, { yaw: 1 })
    b.put("b24", -2, 4, -1, C.white, { yaw: 1 })
    // Shoulders reach one stud past the chest; the arms hang from them.
    b.put("p26", -3, 5, -1, C.dark, { yaw: 1 })
    for (const x of [-3, 2]) {
        b.put("r11", x, 4, -0.5, C.gray)
        b.put("r11", x, 3, -0.5, C.gray)
        b.put("rp11", x, 3 - third, -0.5, C.accent)
    }
    // Neck, then a head with two lit eyes.
    b.put("rp22", -1, 5 + third, -1, C.gray)
    b.put("b23", -1.5, 5 + 2 * third, -1, C.white, { yaw: 1 })
    b.put("b12", -1.5, 6 + 2 * third, -1, C.ice, { glass: true })
    b.put("b12", -0.5, 6 + 2 * third, -1, C.ink)
    b.put("b12", 0.5, 6 + 2 * third, -1, C.ice, { glass: true })
    b.put("p23", -1.5, 7 + 2 * third, -1, C.white, { yaw: 1 })
    b.put("r11", -0.5, 8, -0.5, C.gray)
    b.put("rp11", -0.5, 9, -0.5, C.accent, { glass: true })
    return finish("robot", "The robot", b)
}

function kart(): Kit {
    // Wheels are round bricks on their sides, studs outward. They go on first.
    const wheel = (x: number, side: number): Part => ({
        shape: "r22",
        glass: false,
        x,
        y: 1,
        z: side * 1.6,
        yaw: 0,
        flip: false,
        color: C.ink,
        layer: 0,
        motion: MOTION.none,
        phase: 0,
        tilt: (side * Math.PI) / 2,
    })
    const wheels = [wheel(-3, 1), wheel(3, 1), wheel(-3, -1), wheel(3, -1)]

    const b = new Build()
    const floor = 0.5
    const deck = floor + 1 / 3
    b.put("p28", -4, floor, -1, C.dark, { yaw: 1 })
    // Side pods between the wheels.
    b.put("b14", -2, floor, 1, C.accent, { yaw: 1 })
    b.put("b14", -2, floor, -2, C.accent, { yaw: 1 })
    // Engine, seat, cockpit, nose.
    b.put("b22", -4, deck, -1, C.dark)
    b.put("b12", -2, deck, -1, C.ink)
    b.put("b12", -2, deck + 1, -1, C.accent)
    b.put("t22", -1, deck, -1, C.gray)
    b.put("b12", 1, deck, -1, C.dark)
    b.put("rp11", 1, deck + 1, -0.5, C.ink)
    b.put("b22", 2, deck, -1, C.accent)
    b.put("t22", 2, deck + 1, -1, C.white)
    // Exhausts and the wing they carry.
    b.put("r11", -4, deck + 1, -1, C.gray)
    b.put("r11", -4, deck + 1, 0, C.gray)
    b.put("p14", -4, deck + 2, -2, C.ink)

    const made = finish("kart", "The kart", b)
    return { ...made, parts: [...wheels, ...made.parts], depth: Math.max(made.depth, 4.6) }
}

function rocket(): Kit {
    const b = new Build()
    b.put("c22", -1, 0, -1, C.dark)
    // Four fins, each a long brick with a short one on its inner end.
    b.put("b12", -3, 0, -0.5, C.dark, { yaw: 1 })
    b.put("b12", 1, 0, -0.5, C.dark, { yaw: 1 })
    b.put("b12", -0.5, 0, 1, C.dark)
    b.put("b12", -0.5, 0, -3, C.dark)
    b.put("r22", -1, 1, -1, C.white)
    b.put("b11", -2, 1, -0.5, C.ink)
    b.put("b11", 1, 1, -0.5, C.ink)
    b.put("b11", -0.5, 1, 1, C.ink)
    b.put("b11", -0.5, 1, -2, C.ink)
    b.put("r22", -1, 2, -1, C.accent)
    b.put("r22", -1, 3, -1, C.white)
    b.put("r22", -1, 4, -1, C.ice, { glass: true })
    b.put("r22", -1, 5, -1, C.white)
    b.put("c22", -1, 6, -1, C.white)
    b.put("c11", -0.5, 7, -0.5, C.white)
    b.put("rp11", -0.5, 8, -0.5, C.accent, { glass: true })
    return finish("rocket", "The rocket", b)
}

/** The rocket's exhaust: not part of the kit, it shows only while the engine burns. */
export function flames(): Part[] {
    const b = new Build()
    b.put("c22", -1, 0, -1, C.accent, { flip: true, glass: true })
    b.put("c11", -0.5, 0, -0.5, C.white, { flip: true, glass: true })
    return b.pieces.map((piece, i) => ({ ...piece, y: -0.7 - i * 1.25, tilt: 0 }))
}

export const makeKits = (): Kit[] => [robot(), kart(), rocket()]
