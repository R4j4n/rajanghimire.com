/**
 * The 3D scene: one pool of pieces on a baseplate that rebuilds itself into a
 * different model for each stage of the page, and — before any of that — a
 * single brick that grows its studs while the page loads.
 *
 * three.js draws; the motion comes from the Blood simulation (./sim.ts). This
 * file decides where pieces should go and when, and feeds the pointer in.
 */
import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"
import { MOTION, rng, shapeSize, type Model, type Piece, type Shape } from "./builder"
import { geometry } from "./kinds"
import { COLORS, loose, models } from "./models"
import { loadSim, STRIDE } from "./sim"

export type StageName = "hero" | "about" | "contact"
const STAGES: StageName[] = ["hero", "about", "contact"]

export type Scene = {
    /** Progress of the page load, 0 to 1: the loading brick gains a stud for each eighth. */
    loading: (progress: number) => void
    /** Sends the loading brick off and starts the opening build. */
    start: () => void
    setStage: (name: StageName) => void
    /** How far the current stage has scrolled past centre, about -1 to 1. */
    drift: (amount: number) => void
    /** Pointer position in client pixels. */
    pointer: (x: number, y: number) => void
    /** Knocks pieces loose under a client position; returns how many. */
    blast: (x: number, y: number) => number
    /** Pauses or resumes drawing, for when no stage is on screen. */
    run: (on: boolean) => void
}

/** How the camera frames a model. */
type View = {
    yaw: number
    pitch: number
    /** World width and height that must fit in the viewport. */
    fitW: number
    fitH: number
    /** Where the model sits, as a fraction of the viewport from its centre. */
    shiftX: number
    shiftY: number
    focusX: number
    focusY: number
}

/** All the pieces of one shape and material, drawn as one instanced mesh. */
type Kind = {
    shape: Shape
    glass: boolean
    /** Index of this kind's first piece in the simulation. */
    offset: number
    count: number
    /** The pieces each stage wants from this kind, in build order. */
    wants: Record<StageName, Piece[]>
    mesh: THREE.InstancedMesh
    colors: Float32Array
    wanted: Float32Array
}

/** The page's background, which distant bricks fade into. Keep in step with --bg in styles.css. */
const BACKDROP = 0x0b0b0c
const FOV = 30
const STIFFNESS = 90
const DAMPING = 19
const GRAVITY = 38
const PLATE_T = 0.32

function views(wide: boolean, built: Record<StageName, Model>): Record<StageName, View> {
    const { hero, about, contact } = built
    const tall = (model: Model, yaw: number): View =>
        wide
            ? {
                  yaw,
                  pitch: 0.1,
                  fitW: model.width / 0.4,
                  fitH: model.height / 0.72,
                  shiftX: 0.22,
                  shiftY: -0.03,
                  focusX: model.centerX,
                  focusY: model.height / 2,
              }
            : {
                  yaw: yaw * 0.8,
                  pitch: 0.1,
                  fitW: model.width / 0.9,
                  fitH: model.height / 0.5,
                  shiftX: 0,
                  shiftY: 0.09,
                  focusX: model.centerX,
                  focusY: model.height / 2,
              }
    return {
        hero: wide
            ? { yaw: 0.2, pitch: 0.16, fitW: hero.width * 1.18, fitH: hero.height / 0.5, shiftX: 0, shiftY: -0.15, focusX: hero.centerX, focusY: hero.height / 2 }
            : { yaw: 0.26, pitch: 0.16, fitW: hero.width * 1.12, fitH: hero.height / 0.42, shiftX: 0, shiftY: -0.2, focusX: hero.centerX, focusY: hero.height / 2 },
        about: tall(about, 0.5),
        contact: tall(contact, 0.42),
    }
}

export async function createScene(canvas: HTMLCanvasElement, options: { simUrl: string; still: boolean }): Promise<Scene> {
    const wide = canvas.clientWidth >= canvas.clientHeight
    const { plate, ...built } = models(wide)
    const view = views(wide, built)
    const random = rng(5)

    const plastic = new THREE.MeshPhysicalMaterial({ roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.28 })
    const clear = new THREE.MeshPhysicalMaterial({
        roughness: 0.05,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
        transparent: true,
        opacity: 0.82,
    })
    // Clear parts glow in their own colour, like something lit from inside.
    clear.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace(
            "#include <emissivemap_fragment>",
            "#include <emissivemap_fragment>\n#ifdef USE_COLOR\n\ttotalEmissiveRadiance += vColor.rgb * 0.9;\n#endif"
        )
    }

    // --- sort every stage's pieces into kinds ---------------------------------

    const kinds: Kind[] = []
    let total = 0
    {
        const lists = new Map<string, Record<StageName, Piece[]>>()
        STAGES.forEach((stage, s) => {
            const pieces = [...built[stage].pieces, ...loose(built[stage], wide ? 16 : 8, plate, 31 + s * 9)]
            for (const piece of pieces) {
                const id = piece.shape + (piece.glass ? "*" : "")
                let entry = lists.get(id)
                if (!entry) lists.set(id, (entry = { hero: [], about: [], contact: [] }))
                entry[stage].push(piece)
            }
        })

        for (const wants of lists.values()) {
            const first = (wants.hero[0] ?? wants.about[0] ?? wants.contact[0])!
            // Bottom-up, so a model goes together the way a real one would; the
            // jitter keeps a layer from filling in a straight sweep.
            for (const stage of STAGES) {
                const keyed = wants[stage].map(piece => ({ piece, order: piece.layer + random() * 1.2 }))
                keyed.sort((a, b) => a.order - b.order)
                wants[stage] = keyed.map(k => k.piece)
            }
            const count = Math.max(...STAGES.map(stage => wants[stage].length))
            const colors = new Float32Array(count * 3).fill(1)
            const mesh = new THREE.InstancedMesh(geometry(first.shape), first.glass ? clear : plastic, count)
            mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3)
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
            mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
            mesh.frustumCulled = false
            mesh.castShadow = !first.glass
            mesh.receiveShadow = true
            kinds.push({
                shape: first.shape,
                glass: first.glass,
                offset: total,
                count,
                wants,
                mesh,
                colors,
                wanted: new Float32Array(count * 3).fill(1),
            })
            total += count
        }
    }

    const sim = await loadSim(options.simUrl, total)

    // --- renderer and light -----------------------------------------------------

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" })
    renderer.setClearColor(0x000000, 0)
    renderer.toneMapping = THREE.NeutralToneMapping
    renderer.shadowMap.enabled = true

    const scene = new THREE.Scene()
    const pmrem = new THREE.PMREMGenerator(renderer)
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environmentIntensity = 0.32
    pmrem.dispose()

    const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 900)
    scene.add(camera)

    // A studio set-up: one warm key with shadows, one cold light from behind
    // to pick the edges of the models out of the dark.
    scene.add(new THREE.HemisphereLight(0xffffff, 0x1c1c22, 0.34))
    const key = new THREE.DirectionalLight(0xfff1dc, 3.2)
    key.position.set(-30, 66, 44)
    key.castShadow = true
    key.shadow.mapSize.set(wide ? 4096 : 2048, wide ? 4096 : 2048)
    const reach = plate.w / 2 + 14
    key.shadow.camera.left = -reach
    key.shadow.camera.right = reach
    key.shadow.camera.top = 62
    key.shadow.camera.bottom = -30
    key.shadow.camera.near = 1
    key.shadow.camera.far = 240
    key.shadow.bias = -0.0005
    key.shadow.normalBias = 0.04
    key.shadow.radius = 3
    scene.add(key)
    const rim = new THREE.DirectionalLight(0xcfe0ff, 1.7)
    rim.position.set(34, 30, -46)
    scene.add(rim)

    // --- the world: plate and pieces, hidden until the build starts -------------

    const world = new THREE.Group()
    world.visible = false
    scene.add(world)

    const plateMaterial = new THREE.MeshStandardMaterial({ color: 0x232429, roughness: 0.5 })
    const plateBody = new THREE.Mesh(new RoundedBoxGeometry(plate.w, PLATE_T, plate.d, 3, 0.12), plateMaterial)
    plateBody.position.y = -PLATE_T / 2
    plateBody.receiveShadow = true
    world.add(plateBody)

    const plateStuds = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.3, 0.17, 12), plateMaterial, plate.w * plate.d)
    const spot = new THREE.Matrix4()
    for (let x = 0, i = 0; x < plate.w; x++) {
        for (let z = 0; z < plate.d; z++, i++) {
            spot.makeTranslation(x - plate.w / 2 + 0.5, 0.085, z - plate.d / 2 + 0.5)
            plateStuds.setMatrixAt(i, spot)
        }
    }
    plateStuds.receiveShadow = true
    world.add(plateStuds)

    for (const kind of kinds) world.add(kind.mesh)

    {
        const state = sim.state()
        for (let i = 0; i < total; i++) {
            state[i * STRIDE.state + 9] = 1
            state[i * STRIDE.state + 15] = random()
        }
    }

    // --- the loading brick --------------------------------------------------------

    // A 2 x 4 brick held in front of the camera. Its eight studs appear one
    // by one as the page loads; when the last is on, it drops out of view.
    const loader = new THREE.Group()
    const loaderStuds: THREE.Mesh[] = []
    {
        const white = new THREE.MeshPhysicalMaterial({ color: COLORS.white, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.25 })
        const yellow = new THREE.MeshPhysicalMaterial({ color: COLORS.accent, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.25 })
        loader.add(new THREE.Mesh(new RoundedBoxGeometry(3.98, 1.2, 1.98, 3, 0.06), white))
        for (let i = 0; i < 8; i++) {
            const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 28), i === 7 ? yellow : white)
            stud.position.set((i >> 1) - 1.5, 0.7, (i & 1) - 0.5)
            stud.scale.setScalar(0.0001)
            loader.add(stud)
            loaderStuds.push(stud)
        }
        loader.position.set(0, 0.25, -22)
        camera.add(loader)
    }
    let loaded = 0
    let leaving = -1

    // --- models ----------------------------------------------------------------

    let current: StageName = "hero"
    let started = false
    let time = 0
    const tint = new THREE.Color()
    const turn = new THREE.Quaternion()
    const flipped = new THREE.Quaternion(1, 0, 0, 0)
    const up = new THREE.Vector3(0, 1, 0)

    // Where each piece rests and how it idles, so the idle motion can be laid over the top.
    const rest = new Float32Array(total * 3)
    const motion = new Uint8Array(total)
    const phase = new Float32Array(total)
    let moving = false

    /**
     * Points every piece at its place in a stage's model.
     * "rain" drops them in from above, "morph" throws them from where they
     * are, "place" puts them there at once.
     */
    function arrange(name: StageName, how: "rain" | "morph" | "place") {
        const state = sim.state()
        const target = sim.target()
        moving = false

        for (const kind of kinds) {
            const wants = kind.wants[name]
            const half = shapeSize(kind.shape).h / 2

            for (let i = 0; i < kind.count; i++) {
                const g = kind.offset + i
                const s = g * STRIDE.state
                const t = g * STRIDE.target
                const piece = wants[i]

                if (piece) {
                    target[t] = piece.x
                    target[t + 1] = piece.y
                    target[t + 2] = piece.z
                    turn.setFromAxisAngle(up, (piece.yaw * Math.PI) / 2)
                    if (piece.flip) turn.multiply(flipped)
                    target[t + 3] = turn.x
                    target[t + 4] = turn.y
                    target[t + 5] = turn.z
                    target[t + 6] = turn.w
                    target[t + 8] = 1
                    tint.setHex(piece.color)
                    kind.wanted[i * 3] = tint.r
                    kind.wanted[i * 3 + 1] = tint.g
                    kind.wanted[i * 3 + 2] = tint.b
                    motion[g] = options.still ? MOTION.none : piece.motion
                    phase[g] = piece.phase
                    if (motion[g]) moving = true
                } else {
                    // Not needed in this model: sink into the plate and shrink away.
                    target[t] = state[s]
                    target[t + 1] = -2
                    target[t + 2] = state[s + 2]
                    target[t + 3] = target[t + 4] = target[t + 5] = 0
                    target[t + 6] = 1
                    target[t + 8] = 0
                    motion[g] = MOTION.none
                }
                target[t + 9] = half
                rest[g * 3] = target[t]
                rest[g * 3 + 1] = target[t + 1]
                rest[g * 3 + 2] = target[t + 2]
                const layer = piece ? piece.layer : 0

                if (how === "rain") {
                    target[t + 7] = 0.1 + layer * 0.085 + random() * 0.4
                    state[s] = target[t] + (random() - 0.5) * 10
                    state[s + 1] = 26 + layer * 1.2 + random() * 16
                    state[s + 2] = target[t + 2] + (random() - 0.5) * 8 + 4
                    state[s + 3] = state[s + 4] = state[s + 5] = 0
                    turn.set(random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5).normalize()
                    state[s + 6] = turn.x
                    state[s + 7] = turn.y
                    state[s + 8] = turn.z
                    state[s + 9] = turn.w
                    state[s + 10] = state[s + 11] = state[s + 12] = 0
                    state[s + 13] = 0
                    state[s + 14] = 0
                } else if (how === "morph") {
                    // Thrown up and around the middle of the plate, so a rebuild
                    // swirls instead of sliding.
                    target[t + 7] = layer * 0.03 + random() * 0.55
                    const swirl = 5 + random() * 6
                    const away = Math.hypot(state[s], state[s + 2]) + 0.001
                    state[s + 3] += (-state[s + 2] / away) * swirl + (random() - 0.5) * 6
                    state[s + 4] += 7 + random() * 12
                    state[s + 5] += (state[s] / away) * swirl + (random() - 0.5) * 6 + 2
                    state[s + 10] += (random() - 0.5) * 18
                    state[s + 11] += (random() - 0.5) * 18
                    state[s + 12] += (random() - 0.5) * 18
                } else {
                    target[t + 7] = 0
                    state[s] = target[t]
                    state[s + 1] = target[t + 1]
                    state[s + 2] = target[t + 2]
                    state[s + 3] = state[s + 4] = state[s + 5] = 0
                    state[s + 6] = target[t + 3]
                    state[s + 7] = target[t + 4]
                    state[s + 8] = target[t + 5]
                    state[s + 9] = target[t + 6]
                    state[s + 10] = state[s + 11] = state[s + 12] = 0
                    state[s + 13] = 0
                    state[s + 14] = target[t + 8]
                }

                if (how !== "morph") {
                    kind.colors[i * 3] = kind.wanted[i * 3]
                    kind.colors[i * 3 + 1] = kind.wanted[i * 3 + 1]
                    kind.colors[i * 3 + 2] = kind.wanted[i * 3 + 2]
                }
            }
        }
        time = 0
        current = name
    }

    /** Lays each piece's idle motion over its resting place. */
    function idle(seconds: number) {
        const target = sim.target()
        const ride = Math.sin(seconds * 1.5) * 0.42
        for (let g = 0; g < total; g++) {
            const kind = motion[g]
            if (kind === MOTION.none) continue
            const t = g * STRIDE.target
            const x = rest[g * 3]
            const y = rest[g * 3 + 1]
            if (kind === MOTION.hover) {
                target[t + 1] = y + ride
            } else if (kind === MOTION.flame) {
                target[t + 1] = y + ride
                target[t + 8] = 0.78 + 0.34 * Math.abs(Math.sin(seconds * 11 + phase[g] * 30))
            } else if (kind === MOTION.lift) {
                target[t + 1] = y + 0.5 + Math.sin(seconds * 1.3) * 0.5
            } else if (kind === MOTION.swing) {
                target[t] = x + Math.sin(seconds * 1.15) * 0.75 * phase[g]
            } else if (kind === MOTION.hop) {
                // One letter after another, every nine seconds.
                const beat = (((seconds - 3 - phase[g] * 0.16) % 9) + 9) % 9
                target[t + 1] = y + (beat < 0.6 ? Math.sin((beat / 0.6) * Math.PI) * 0.7 : 0)
            }
        }
    }

    // --- camera ----------------------------------------------------------------

    const goal = { yaw: 0, pitch: 0, dist: 60, x: 0, y: 0, z: 0 }
    const cam = { ...goal }
    let aspect = 1

    function frameView(v: View) {
        const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
        const dist = Math.max(v.fitW / (2 * half * aspect), v.fitH / (2 * half))
        const visH = 2 * dist * half
        const visW = visH * aspect
        // Looking at a point beside the model moves the model the other way on screen.
        goal.yaw = v.yaw
        goal.pitch = v.pitch
        goal.dist = dist
        goal.x = v.focusX - Math.cos(v.yaw) * v.shiftX * visW
        goal.y = v.focusY - v.shiftY * visH
        goal.z = Math.sin(v.yaw) * v.shiftX * visW
        // Fade the far end of the plate into the page.
        scene.fog = new THREE.Fog(BACKDROP, dist * 0.92, dist * 1.9)
    }

    const sway = { x: 0, y: 0, tx: 0, ty: 0, drift: 0, tdrift: 0 }

    function placeCamera(seconds: number) {
        const breathing = options.still ? 0 : Math.sin(seconds * 0.22) * 0.035
        const yaw = cam.yaw + sway.x * 0.1 + breathing + sway.drift * 0.32
        const pitch = cam.pitch - sway.y * 0.05 + sway.drift * 0.05
        camera.position.set(
            cam.x + Math.sin(yaw) * Math.cos(pitch) * cam.dist,
            cam.y + Math.sin(pitch) * cam.dist,
            cam.z + Math.cos(yaw) * Math.cos(pitch) * cam.dist
        )
        camera.lookAt(cam.x, cam.y, cam.z)
    }

    function resize() {
        const width = canvas.clientWidth
        const height = canvas.clientHeight
        if (width === 0 || height === 0) return
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, wide ? 2 : 1.5))
        renderer.setSize(width, height, false)
        aspect = width / height
        camera.aspect = aspect
        camera.updateProjectionMatrix()
        // The loading brick keeps its size on a narrow screen by standing further back.
        loader.position.z = aspect < 0.8 ? -30 : -22
        frameView(view[current])
    }
    new ResizeObserver(resize).observe(canvas)
    resize()
    Object.assign(cam, goal)

    // --- pointer ---------------------------------------------------------------

    const raycaster = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    let pointerX = 0
    let pointerY = 0
    let pointerSeen = false
    let shove = 0

    function aim(x: number, y: number) {
        const rect = canvas.getBoundingClientRect()
        ndc.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1)
        raycaster.setFromCamera(ndc, camera)
        return raycaster.ray
    }

    // --- loop ------------------------------------------------------------------

    let running = false
    let raf = 0
    let last = 0
    let seconds = 0

    function tickLoader(dt: number) {
        if (!loader.visible) return
        const on = Math.floor(loaded * 8 + 0.001)
        loaderStuds.forEach((stud, i) => {
            const want = i < on ? 1 : 0.0001
            stud.scale.setScalar(stud.scale.x + (want - stud.scale.x) * (1 - Math.exp(-dt * 16)))
        })
        loader.rotation.set(0.42 + Math.sin(seconds * 0.9) * 0.06, seconds * (options.still ? 0 : 0.9), 0)
        if (leaving >= 0) {
            // A quick extra turn, then down and out.
            leaving += dt
            const out = Math.min(leaving / 0.7, 1)
            loader.rotation.y += out * out * 5
            loader.position.y = 0.25 - out * out * 12
            loader.scale.setScalar(1 - out * 0.5)
            if (out >= 1) loader.visible = false
        }
    }

    function tick(now: number) {
        raf = requestAnimationFrame(tick)
        const dt = Math.min((now - last) / 1000, 1 / 30)
        last = now
        seconds += dt
        time += dt

        const ease = 1 - Math.exp(-dt * 2.4)
        cam.yaw += (goal.yaw - cam.yaw) * ease
        cam.pitch += (goal.pitch - cam.pitch) * ease
        cam.dist += (goal.dist - cam.dist) * ease
        cam.x += (goal.x - cam.x) * ease
        cam.y += (goal.y - cam.y) * ease
        cam.z += (goal.z - cam.z) * ease
        sway.x += (sway.tx - sway.x) * ease
        sway.y += (sway.ty - sway.y) * ease
        sway.drift += (sway.tdrift - sway.drift) * ease
        placeCamera(seconds)
        camera.updateMatrixWorld()
        tickLoader(dt)

        if (started) {
            const params = sim.params()
            params[0] = dt
            params[1] = time
            params[2] = STIFFNESS
            params[3] = DAMPING
            if (pointerSeen && shove > 0.01) {
                const ray = aim(pointerX, pointerY)
                params[4] = ray.origin.x
                params[5] = ray.origin.y
                params[6] = ray.origin.z
                params[7] = ray.direction.x
                params[8] = ray.direction.y
                params[9] = ray.direction.z
                params[10] = 2.2
                params[11] = 210 * shove
            } else {
                params[11] = 0
            }
            params[12] = GRAVITY
            params[13] = 0
            shove *= Math.exp(-dt * 2.2)

            if (moving) idle(seconds)
            sim.step()

            const matrices = sim.matrices()
            const state = sim.state()
            const blend = 1 - Math.exp(-dt * 5)
            for (const kind of kinds) {
                const from = kind.offset * STRIDE.matrix
                ;(kind.mesh.instanceMatrix.array as Float32Array).set(matrices.subarray(from, from + kind.count * STRIDE.matrix))
                kind.mesh.instanceMatrix.needsUpdate = true

                // Colours drift toward the model's, so a rebuild repaints in flight.
                // Clear parts also breathe, each on its own beat, like small lamps.
                const { colors, wanted } = kind
                for (let i = 0; i < kind.count; i++) {
                    const lamp =
                        kind.glass && !options.still
                            ? 0.7 + 0.45 * (0.5 + 0.5 * Math.sin(seconds * 2.6 + state[(kind.offset + i) * STRIDE.state + 15] * 40))
                            : 1
                    for (let c = 0; c < 3; c++) {
                        const k = i * 3 + c
                        colors[k] += (wanted[k] * lamp - colors[k]) * blend
                    }
                }
                kind.mesh.instanceColor!.needsUpdate = true
            }
        }

        renderer.render(scene, camera)
    }

    return {
        loading(progress) {
            loaded = Math.max(loaded, Math.min(progress, 1))
        },
        start() {
            if (started) return
            started = true
            loaded = 1
            leaving = 0
            world.visible = true
            arrange(current, options.still ? "place" : "rain")
            frameView(view[current])
        },
        setStage(name) {
            if (name === current) return
            if (started) arrange(name, options.still ? "place" : "morph")
            else current = name
            frameView(view[name])
        },
        drift(amount) {
            sway.tdrift = options.still ? 0 : Math.max(-1, Math.min(1, amount))
        },
        pointer(x, y) {
            pointerX = x
            pointerY = y
            pointerSeen = true
            if (!options.still) shove = 1
            sway.tx = (x / window.innerWidth) * 2 - 1
            sway.ty = (y / window.innerHeight) * 2 - 1
        },
        blast(x, y) {
            if (!started || options.still) return 0
            const ray = aim(x, y)
            return sim.blast(ray.origin.toArray(), ray.direction.toArray(), 4.2, 17)
        },
        run(on) {
            if (on === running) return
            running = on
            if (on) {
                last = performance.now()
                raf = requestAnimationFrame(tick)
            } else {
                cancelAnimationFrame(raf)
            }
        },
    }
}
