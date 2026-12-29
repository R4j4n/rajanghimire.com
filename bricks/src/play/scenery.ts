/**
 * What lies around the rolling game's track: a studded floor far below it,
 * towers of giant bricks standing on that floor to either side, and lamps
 * adrift in the air between.
 *
 * None of it is kept anywhere. The world is cut into slices along the track,
 * and what stands in a slice is worked out from the slice's number alone, so
 * the scenery runs on for as long as the track does and looks the same on the
 * way back. Each level of the game has its own colour, and the towers of a
 * slice wear the colour of the level that slice lies in.
 */
import * as THREE from "three"
import { rng } from "../builder"
import { geometry } from "../kinds"

/** The height of the floor. The track runs at about 0, and never far below. */
const GROUND = -17
/** How long a slice is, and how many of them are standing at once. */
const SLICE = 12
const SLICES = 17
/** How far apart the floor's studs are: the pitch of the giant bricks. */
const PITCH = 4
/** Nothing stands nearer the middle than this, which is clear of the track at its widest. */
const CLEAR = 12.5

/** One level's colours: the haze the distance fades into, and the colour its towers are picked out in. */
export const ZONES: { haze: number; tint: number }[] = [
    { haze: 0x10182e, tint: 0xffcf00 },
    { haze: 0x0d2228, tint: 0x6fd3ff },
    { haze: 0x2a1620, tint: 0xff7a45 },
    { haze: 0x1c1636, tint: 0xb18cff },
    { haze: 0x0e231c, tint: 0x5fd38d },
    { haze: 0x2a1c12, tint: 0xff5d73 },
]
export const zone = (level: number) => ZONES[level % ZONES.length]

const SLATE = [0x2a2d35, 0x343842, 0x40444f, 0x23262d]

export function createScenery(attach: (object: THREE.Object3D) => void, wide: boolean, levelAt: (z: number) => number) {
    const matrix = new THREE.Matrix4()
    const turn = new THREE.Quaternion()
    const size = new THREE.Vector3()
    const place = new THREE.Vector3()
    const colour = new THREE.Color()
    const UP = new THREE.Vector3(0, 1, 0)

    // --- the floor, and its studs -------------------------------------------------

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ color: 0x15171d, roughness: 0.7 }))
    floor.rotation.x = -Math.PI / 2
    floor.position.y = GROUND
    attach(floor)

    const across = wide ? 37 : 23
    const along = 50
    const studs = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(1.2, 1.2, 0.7, 14),
        new THREE.MeshStandardMaterial({ color: 0x20232b, roughness: 0.55 }),
        across * along
    )
    for (let i = 0, n = 0; i < across; i++) {
        for (let j = 0; j < along; j++, n++) {
            matrix.makeTranslation((i - (across - 1) / 2) * PITCH, 0.35, -j * PITCH)
            studs.setMatrixAt(n, matrix)
        }
    }
    studs.frustumCulled = false
    attach(studs)

    // --- towers ------------------------------------------------------------------

    const plastic = new THREE.MeshStandardMaterial({ roughness: 0.5 })
    const PER_SLICE = 4 * 6 + 1
    const kinds = (["b22", "r22"] as const).map(shape => {
        const mesh = new THREE.InstancedMesh(geometry(shape), plastic, SLICES * PER_SLICE)
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(SLICES * PER_SLICE * 3).fill(1), 3)
        mesh.frustumCulled = false
        mesh.count = 0
        attach(mesh)
        return mesh
    })

    // --- lamps: clear pieces that glow, turning slowly in the air ------------------------

    const glass = new THREE.MeshStandardMaterial({ roughness: 0.2, transparent: true, opacity: 0.85 })
    glass.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace(
            "#include <emissivemap_fragment>",
            "#include <emissivemap_fragment>\n#ifdef USE_COLOR\n\ttotalEmissiveRadiance += vColor.rgb * 0.8;\n#endif"
        )
    }
    const LAMPS = 3
    const lamps = new THREE.InstancedMesh(geometry("b12"), glass, SLICES * LAMPS)
    lamps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(SLICES * LAMPS * 3).fill(1), 3)
    lamps.frustumCulled = false
    attach(lamps)
    const adrift: { x: number; y: number; z: number; scale: number; spin: number; phase: number; axis: THREE.Vector3 }[] = []

    /** Stands up the slices from `first` on. */
    function build(first: number) {
        const counts = [0, 0]
        adrift.length = 0
        for (let s = 0; s < SLICES; s++) {
            const slice = first + s
            const z = -slice * SLICE
            const random = rng(slice * 7919 + 13)
            const { tint } = zone(levelAt(z))
            for (const side of [-1, 1]) {
                // A near tower and a far one on each side; now and then a gap.
                for (const far of [false, true]) {
                    if (random() < 0.18) continue
                    const scale = far ? 4.5 + Math.floor(random() * 3) * 0.75 : 3 + Math.floor(random() * 2)
                    const x = side * (CLEAR + scale + (far ? 16 + random() * 26 : random() * 9))
                    const tz = z - random() * (SLICE - 4)
                    // The near ones stop short of the track's height, so nothing looms over it.
                    const tall = far ? 2 + Math.floor(random() * 5) : 1 + Math.floor(random() * 3)
                    const round = random() < 0.3 ? 1 : 0
                    const quarter = Math.floor(random() * 4)
                    // About half the towers have a brick in the level's colour; the rest stay dark.
                    const lit = random() < 0.5 ? Math.floor(random() * tall) : -1
                    for (let n = 0; n < tall; n++) {
                        const mesh = kinds[round]
                        const index = counts[round]++
                        turn.setFromAxisAngle(UP, (quarter * Math.PI) / 2)
                        matrix.compose(place.set(x, GROUND + (n + 0.5) * 1.2 * scale, tz), turn, size.setScalar(scale))
                        mesh.setMatrixAt(index, matrix)
                        // One brick of each tower, and often its top, in the level's colour.
                        const bright = n === lit
                        mesh.setColorAt(index, colour.setHex(bright ? tint : SLATE[Math.floor(random() * SLATE.length)]))
                    }
                }
            }
            // On a narrow screen little of that is in sight, so low blocks stand close in, well under the track.
            if (!wide && random() < 0.8) {
                const side = random() < 0.5 ? -1 : 1
                const index = counts[0]++
                matrix.compose(place.set(side * (8 + random() * 3), GROUND + 1.8, z - random() * SLICE), turn.identity(), size.setScalar(3))
                kinds[0].setMatrixAt(index, matrix)
                kinds[0].setColorAt(index, colour.setHex(random() < 0.6 ? tint : SLATE[0]))
            }
            for (let n = 0; n < LAMPS; n++) {
                const side = random() < 0.5 ? -1 : 1
                adrift.push({
                    x: side * (CLEAR + 1 + random() * (wide ? 24 : 8)),
                    y: -11 + random() * 12,
                    z: z - random() * SLICE,
                    scale: 0.9 + random() * 0.9,
                    spin: (0.2 + random() * 0.5) * (random() < 0.5 ? -1 : 1),
                    phase: random() * 6.3,
                    axis: new THREE.Vector3(random() - 0.5, random() + 0.3, random() - 0.5).normalize(),
                })
                lamps.setColorAt(s * LAMPS + n, colour.setHex(random() < 0.8 ? tint : 0xf4f1e8))
            }
        }
        kinds.forEach((mesh, i) => {
            mesh.count = counts[i]
            mesh.instanceMatrix.needsUpdate = true
            mesh.instanceColor!.needsUpdate = true
        })
        lamps.instanceColor!.needsUpdate = true
    }

    let standing = Number.NaN

    return {
        /** Keeps the scenery around the camera; `x` and `z` are where the camera looks. */
        update(x: number, z: number, seconds: number) {
            // Two slices behind the point looked at, the rest ahead of it.
            const first = Math.floor(-z / SLICE) - 3
            if (first !== standing) {
                standing = first
                build(first)
            }
            // The floor's studs keep to their grid, and step along with the camera.
            studs.position.set(Math.round(x / PITCH) * PITCH, GROUND, Math.round(z / PITCH) * PITCH + 40)
            floor.position.set(x, GROUND, z)
            adrift.forEach((lamp, i) => {
                turn.setFromAxisAngle(lamp.axis, seconds * lamp.spin + lamp.phase)
                matrix.compose(place.set(lamp.x, lamp.y + Math.sin(seconds * 0.5 + lamp.phase) * 0.8, lamp.z), turn, size.setScalar(lamp.scale))
                lamps.setMatrixAt(i, matrix)
            })
            lamps.instanceMatrix.needsUpdate = true
        },
    }
}
