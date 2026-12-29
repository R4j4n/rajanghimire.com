/**
 * The game's 3D world: the same plate, plastic, light and simulation as the
 * homepage scene (../scene.ts), but where that one rebuilds whole models on
 * its own, this one hands every piece to the game to place one at a time.
 * The studio set-up is repeated here rather than shared, so the homepage's
 * scene stays exactly as it is.
 */
import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"
import { rng, shapeSize, type Piece, type Shape } from "../builder"
import { geometry } from "../kinds"
import { loadSim, STRIDE } from "../sim"

/**
 * Where a piece should be. Angles are in radians: `spin` turns the piece about
 * its own upright axis, `tilt` then tips it over sideways (a wheel is a round
 * brick tilted a quarter turn), and `yaw` turns the result about the vertical.
 */
export type Pose = { x: number; y: number; z: number; yaw?: number; tilt?: number; spin?: number; flip?: boolean; scale?: number }

/** A see-through piece that is not part of the simulation: an outline of where one goes. */
export type Marker = {
    show: (shape: Shape, pose: Pose, color: number, opacity: number) => void
    hide: () => void
}

export type Ray = { ox: number; oy: number; oz: number; dx: number; dy: number; dz: number }

/** How the camera frames a part of the plate. */
export type View = {
    x: number
    y: number
    z: number
    yaw: number
    pitch: number
    /** World width and height that must fit in the viewport. */
    fitW: number
    fitH: number
    /** Moves the subject up the screen, as a fraction of its height, to clear the panel below. */
    lift?: number
    /** Where the dark begins and ends, as multiples of the camera's distance. A long view needs it further off. */
    haze?: [near: number, far: number]
}

export type World = {
    /** Ids of the pieces of each group handed to createWorld, in the order given. */
    ids: Record<string, number[]>
    /** Springs a piece toward a pose from wherever it is. `hop` throws it upward first. */
    send: (id: number, pose: Pose, hop?: number) => void
    /** Puts a piece at a pose at once. */
    put: (id: number, pose: Pose) => void
    /** Drops a piece in from above after `delay` seconds, growing as it comes. */
    rain: (id: number, pose: Pose, delay: number) => void
    /** Shrinks a piece away, optionally while it flies somewhere. */
    dismiss: (id: number, at?: { x: number; y: number; z: number }) => void
    paint: (id: number, color: number, now?: boolean) => void
    /** Where a piece is right now. */
    where: (id: number) => { x: number; y: number; z: number }
    /** The point on the plate (or `height` above it) under a client position. */
    ground: (clientX: number, clientY: number, height?: number) => { x: number; z: number } | null
    /** The line of sight through a client position. */
    ray: (clientX: number, clientY: number) => Ray
    /** Makes a marker. One that shows `through` is drawn over whatever stands in front of it. */
    marker: (through: boolean) => Marker
    /** Adds something of the game's own to the scene: a ball, say. */
    attach: (object: THREE.Object3D) => void
    /** Moves the light, and the patch of ground it casts shadows on, to stand over a point. */
    focus: (x: number, z: number) => void
    /** Eases the colour the distance fades into toward this one. `rate` 1 sets it at once. */
    sky: (color: number, rate?: number) => void
    /** The scene as it stands, as a PNG data URL. */
    picture: () => string
    /** Client position of a point in the world. */
    screen: (x: number, y: number, z: number) => { x: number; y: number }
    frame: (view: View, snap?: boolean) => void
    /** Pointer position in client pixels: the camera leans a little toward it. */
    pointer: (clientX: number, clientY: number) => void
    /** Shakes the camera by this much, in world units. */
    shake: (amount: number) => void
    /** Calls `run` once, `seconds` of world time from now. */
    after: (seconds: number, run: () => void) => void
    /** Called on every frame before the simulation steps. */
    onTick: (dt: number, seconds: number) => void
    run: (on: boolean) => void
    readonly wide: boolean
    readonly seconds: number
}

/** The page's background, which the far end of the plate fades into. Keep in step with --bg in styles.css. */
const BACKDROP = 0x0b0b0c
const FOV = 30
const STIFFNESS = 90
const DAMPING = 19
const GRAVITY = 38
const PLATE_T = 0.32
/** Where pieces wait while they are not in play: under the plate, shrunk to nothing. */
const AWAY = { x: 0, y: -3, z: 0 }

type Kind = { mesh: THREE.InstancedMesh; offset: number; count: number; glass: boolean; colors: Float32Array; wanted: Float32Array }

export async function createWorld(
    canvas: HTMLCanvasElement,
    options: { simUrl: string; still: boolean; plate: { w: number; d: number } | null; groups: Record<string, Piece[]> }
): Promise<World> {
    const wide = canvas.clientWidth >= canvas.clientHeight
    const { plate } = options
    const random = rng(11)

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

    // --- sort every piece into kinds: one instanced mesh per shape and material ---

    const ids: Record<string, number[]> = {}
    /** For each piece: its index in the simulation, its kind, and its index within that kind. */
    const slot: number[] = []
    const kindOf: Kind[] = []
    const within: number[] = []
    const halves: number[] = []
    const kinds: Kind[] = []
    {
        const lists = new Map<string, { first: Piece; pieces: number[] }>()
        let next = 0
        for (const [group, pieces] of Object.entries(options.groups)) {
            ids[group] = pieces.map(piece => {
                const key = piece.shape + (piece.glass ? "*" : "")
                let entry = lists.get(key)
                if (!entry) lists.set(key, (entry = { first: piece, pieces: [] }))
                entry.pieces.push(next)
                halves[next] = shapeSize(piece.shape).h / 2
                return next++
            })
        }
        let offset = 0
        for (const { first, pieces } of lists.values()) {
            const count = pieces.length
            const colors = new Float32Array(count * 3).fill(1)
            const mesh = new THREE.InstancedMesh(geometry(first.shape), first.glass ? clear : plastic, count)
            mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3)
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
            mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
            mesh.frustumCulled = false
            mesh.castShadow = !first.glass
            mesh.receiveShadow = true
            const kind: Kind = { mesh, offset, count, glass: first.glass, colors, wanted: new Float32Array(count * 3).fill(1) }
            pieces.forEach((id, i) => {
                slot[id] = offset + i
                kindOf[id] = kind
                within[id] = i
            })
            kinds.push(kind)
            offset += count
        }
    }
    const total = slot.length
    const sim = await loadSim(options.simUrl, total)

    // --- renderer and light: the homepage's studio ------------------------------

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" })
    renderer.setClearColor(0x000000, 0)
    renderer.toneMapping = THREE.NeutralToneMapping
    renderer.shadowMap.enabled = true

    const scene = new THREE.Scene()
    const pmrem = new THREE.PMREMGenerator(renderer)
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environmentIntensity = 0.32
    pmrem.dispose()

    const fog = new THREE.Fog(BACKDROP, 80, 190)
    const skyGoal = new THREE.Color()
    scene.fog = fog
    const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 900)
    scene.add(camera)

    scene.add(new THREE.HemisphereLight(0xffffff, 0x1c1c22, 0.34))
    const key = new THREE.DirectionalLight(0xfff1dc, 3.2)
    key.position.set(-30, 66, 44)
    key.castShadow = true
    key.shadow.mapSize.set(wide ? 4096 : 2048, wide ? 4096 : 2048)
    const reach = (plate?.w ?? 52) / 2 + 14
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
    scene.add(key.target)
    const rim = new THREE.DirectionalLight(0xcfe0ff, 1.7)
    rim.position.set(34, 30, -46)
    scene.add(rim)

    // The baseplate. A game whose ground is made of pieces does without one.
    if (plate) {
        const plateMaterial = new THREE.MeshStandardMaterial({ color: 0x232429, roughness: 0.5 })
        const plateBody = new THREE.Mesh(new RoundedBoxGeometry(plate.w, PLATE_T, plate.d, 3, 0.12), plateMaterial)
        plateBody.position.y = -PLATE_T / 2
        plateBody.receiveShadow = true
        scene.add(plateBody)

        const plateStuds = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.3, 0.17, 12), plateMaterial, plate.w * plate.d)
        const spot = new THREE.Matrix4()
        for (let x = 0, i = 0; x < plate.w; x++) {
            for (let z = 0; z < plate.d; z++, i++) {
                spot.makeTranslation(x - plate.w / 2 + 0.5, 0.085, z - plate.d / 2 + 0.5)
                plateStuds.setMatrixAt(i, spot)
            }
        }
        plateStuds.receiveShadow = true
        scene.add(plateStuds)
    }

    for (const kind of kinds) scene.add(kind.mesh)

    // --- pieces ----------------------------------------------------------------

    let clock = 0
    const tint = new THREE.Color()
    const turn = new THREE.Quaternion()
    const lean = new THREE.Quaternion()
    const flipped = new THREE.Quaternion(1, 0, 0, 0)
    const up = new THREE.Vector3(0, 1, 0)
    const across = new THREE.Vector3(1, 0, 0)

    /** Leaves the orientation a pose asks for in `turn`. */
    function facing(pose: Pose) {
        turn.setFromAxisAngle(up, pose.yaw ?? 0)
        if (pose.tilt) turn.multiply(lean.setFromAxisAngle(across, pose.tilt))
        if (pose.spin) turn.multiply(lean.setFromAxisAngle(up, pose.spin))
        if (pose.flip) turn.multiply(flipped)
    }

    function aimAt(id: number, pose: Pose) {
        const target = sim.target()
        const t = slot[id] * STRIDE.target
        target[t] = pose.x
        target[t + 1] = pose.y
        target[t + 2] = pose.z
        facing(pose)
        target[t + 3] = turn.x
        target[t + 4] = turn.y
        target[t + 5] = turn.z
        target[t + 6] = turn.w
        target[t + 8] = pose.scale ?? 1
        target[t + 9] = halves[id]
        return t
    }

    {
        const state = sim.state()
        const target = sim.target()
        for (let id = 0; id < total; id++) {
            const s = slot[id] * STRIDE.state
            const t = aimAt(id, { ...AWAY, scale: 0 })
            target[t + 7] = -1
            state[s] = AWAY.x
            state[s + 1] = AWAY.y
            state[s + 2] = AWAY.z
            state[s + 9] = 1
            state[s + 15] = random()
        }
    }

    // --- camera ----------------------------------------------------------------

    const goal = { yaw: 0, pitch: 0.5, dist: 80, x: 0, y: 0, z: 0 }
    const cam = { ...goal }
    let framed: View | null = null
    let aspect = 1
    let shaking = 0
    const sway = { x: 0, y: 0, tx: 0, ty: 0 }

    function frame(view: View, snap = false) {
        framed = view
        const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
        const dist = Math.max(view.fitW / (2 * half * aspect), view.fitH / (2 * half))
        goal.yaw = view.yaw
        goal.pitch = view.pitch
        goal.dist = dist
        goal.x = view.x
        goal.y = view.y - (view.lift ?? 0) * 2 * dist * half
        goal.z = view.z
        const [near, far] = view.haze ?? [1.05, 2.3]
        fog.near = dist * near
        fog.far = dist * far
        if (snap) Object.assign(cam, goal)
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
        if (framed) frame(framed)
    }
    new ResizeObserver(resize).observe(canvas)
    resize()

    function placeCamera() {
        const breathing = options.still ? 0 : Math.sin(clock * 0.22) * 0.008
        const yaw = cam.yaw + sway.x * 0.02 + breathing
        const pitch = cam.pitch - sway.y * 0.01
        const jolt = shaking > 0.001 ? shaking : 0
        camera.position.set(
            cam.x + Math.sin(yaw) * Math.cos(pitch) * cam.dist + (Math.random() - 0.5) * jolt,
            cam.y + Math.sin(pitch) * cam.dist + (Math.random() - 0.5) * jolt,
            cam.z + Math.cos(yaw) * Math.cos(pitch) * cam.dist
        )
        camera.lookAt(cam.x, cam.y, cam.z)
    }

    // --- pointer ---------------------------------------------------------------

    const raycaster = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    const hit = new THREE.Vector3()
    const floor = new THREE.Plane(up, 0)
    const point = new THREE.Vector3()
    const markers: THREE.Mesh[] = []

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
    const queue: { at: number; run: () => void }[] = []

    const world: World = {
        ids,
        wide,
        get seconds() {
            return clock
        },
        send(id, pose, hop = 0) {
            const t = aimAt(id, pose)
            // Already past its delay, so the pull is on at once.
            sim.target()[t + 7] = clock - 1
            if (hop) sim.state()[slot[id] * STRIDE.state + 4] += hop
        },
        put(id, pose) {
            const t = aimAt(id, pose)
            const target = sim.target()
            const state = sim.state()
            const s = slot[id] * STRIDE.state
            target[t + 7] = clock - 1
            state[s] = pose.x
            state[s + 1] = pose.y
            state[s + 2] = pose.z
            state[s + 3] = state[s + 4] = state[s + 5] = 0
            state[s + 6] = target[t + 3]
            state[s + 7] = target[t + 4]
            state[s + 8] = target[t + 5]
            state[s + 9] = target[t + 6]
            state[s + 10] = state[s + 11] = state[s + 12] = 0
            state[s + 13] = 0
            state[s + 14] = target[t + 8]
        },
        rain(id, pose, delay) {
            const t = aimAt(id, pose)
            const state = sim.state()
            const s = slot[id] * STRIDE.state
            sim.target()[t + 7] = clock + delay
            state[s] = pose.x + (random() - 0.5) * 9
            state[s + 1] = pose.y + 24 + random() * 14
            state[s + 2] = pose.z + (random() - 0.5) * 7 + 3
            state[s + 3] = state[s + 4] = state[s + 5] = 0
            turn.set(random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5).normalize()
            state[s + 6] = turn.x
            state[s + 7] = turn.y
            state[s + 8] = turn.z
            state[s + 9] = turn.w
            state[s + 10] = state[s + 11] = state[s + 12] = 0
            state[s + 13] = 0
            state[s + 14] = 0
        },
        dismiss(id, at) {
            const target = sim.target()
            const t = slot[id] * STRIDE.target
            if (at) {
                target[t] = at.x
                target[t + 1] = at.y
                target[t + 2] = at.z
            }
            target[t + 7] = clock - 1
            target[t + 8] = 0
        },
        paint(id, color, now = false) {
            const kind = kindOf[id]
            const k = within[id] * 3
            tint.setHex(color)
            kind.wanted[k] = tint.r
            kind.wanted[k + 1] = tint.g
            kind.wanted[k + 2] = tint.b
            if (now) kind.colors.set(kind.wanted.subarray(k, k + 3), k)
        },
        where(id) {
            const state = sim.state()
            const s = slot[id] * STRIDE.state
            return { x: state[s], y: state[s + 1], z: state[s + 2] }
        },
        ground(clientX, clientY, height = 0) {
            floor.constant = -height
            const found = aim(clientX, clientY).intersectPlane(floor, hit)
            return found ? { x: hit.x, z: hit.z } : null
        },
        screen(x, y, z) {
            const rect = canvas.getBoundingClientRect()
            point.set(x, y, z).project(camera)
            return { x: rect.left + ((point.x + 1) / 2) * rect.width, y: rect.top + ((1 - point.y) / 2) * rect.height }
        },
        frame,
        ray(clientX, clientY) {
            const { origin, direction } = aim(clientX, clientY)
            return { ox: origin.x, oy: origin.y, oz: origin.z, dx: direction.x, dy: direction.y, dz: direction.z }
        },
        marker(through) {
            const material = new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.5, depthWrite: false, depthTest: !through })
            const mesh = new THREE.Mesh(undefined, material)
            mesh.visible = false
            mesh.renderOrder = through ? 3 : 2
            scene.add(mesh)
            markers.push(mesh)
            return {
                show(shape, pose, color, opacity) {
                    mesh.geometry = geometry(shape)
                    mesh.position.set(pose.x, pose.y, pose.z)
                    facing(pose)
                    mesh.quaternion.copy(turn)
                    mesh.scale.setScalar(pose.scale ?? 1)
                    material.color.setHex(color)
                    material.emissive.setHex(color).multiplyScalar(0.45)
                    material.opacity = opacity
                    mesh.visible = true
                },
                hide() {
                    mesh.visible = false
                },
            }
        },
        attach(object) {
            scene.add(object)
        },
        focus(x, z) {
            key.position.set(x - 30, 66, z + 44)
            key.target.position.set(x, 0, z)
            key.target.updateMatrixWorld()
        },
        sky(color, rate = 1) {
            fog.color.lerp(skyGoal.setHex(color), rate)
        },
        picture() {
            // Without the outlines, and on the page's own dark instead of see-through.
            const shown = markers.map(mesh => mesh.visible)
            markers.forEach(mesh => (mesh.visible = false))
            renderer.setClearColor(BACKDROP, 1)
            renderer.render(scene, camera)
            const url = canvas.toDataURL("image/png")
            renderer.setClearColor(0x000000, 0)
            markers.forEach((mesh, i) => (mesh.visible = shown[i]))
            return url
        },
        pointer(clientX, clientY) {
            sway.tx = (clientX / window.innerWidth) * 2 - 1
            sway.ty = (clientY / window.innerHeight) * 2 - 1
        },
        shake(amount) {
            shaking = options.still ? 0 : amount
        },
        after(seconds, run) {
            queue.push({ at: clock + seconds, run })
        },
        onTick: () => {},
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

    function tick(now: number) {
        raf = requestAnimationFrame(tick)
        const dt = Math.min((now - last) / 1000, 1 / 30)
        last = now
        clock += dt

        // Anything that falls due may queue more, so walk a copy.
        for (const job of queue.filter(job => job.at <= clock)) {
            queue.splice(queue.indexOf(job), 1)
            job.run()
        }
        world.onTick(dt, clock)

        const ease = 1 - Math.exp(-dt * 2.4)
        cam.yaw += (goal.yaw - cam.yaw) * ease
        cam.pitch += (goal.pitch - cam.pitch) * ease
        cam.dist += (goal.dist - cam.dist) * ease
        cam.x += (goal.x - cam.x) * ease
        cam.y += (goal.y - cam.y) * ease
        cam.z += (goal.z - cam.z) * ease
        sway.x += (sway.tx - sway.x) * ease
        sway.y += (sway.ty - sway.y) * ease
        placeCamera()
        camera.updateMatrixWorld()

        const params = sim.params()
        params[0] = dt
        params[1] = clock
        params[2] = STIFFNESS
        params[3] = DAMPING
        // No pointer shove here: a built model must stay built.
        params[11] = 0
        params[12] = GRAVITY
        params[13] = 0
        sim.step()

        const matrices = sim.matrices()
        const state = sim.state()
        const blend = 1 - Math.exp(-dt * 6)
        for (const kind of kinds) {
            const from = kind.offset * STRIDE.matrix
            ;(kind.mesh.instanceMatrix.array as Float32Array).set(matrices.subarray(from, from + kind.count * STRIDE.matrix))
            kind.mesh.instanceMatrix.needsUpdate = true
            const { colors, wanted } = kind
            for (let i = 0; i < kind.count; i++) {
                // Clear parts breathe, each on its own beat, like small lamps.
                const lamp =
                    kind.glass && !options.still ? 0.7 + 0.45 * (0.5 + 0.5 * Math.sin(clock * 2.6 + state[(kind.offset + i) * STRIDE.state + 15] * 40)) : 1
                for (let c = 0; c < 3; c++) {
                    const k = i * 3 + c
                    colors[k] += (wanted[k] * lamp - colors[k]) * blend
                }
            }
            kind.mesh.instanceColor!.needsUpdate = true
        }

        renderer.render(scene, camera)
    }

    return world
}
