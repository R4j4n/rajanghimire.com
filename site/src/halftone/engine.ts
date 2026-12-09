import toneUrl from "../assets/portrait-tone.jpg"
import { FRAG, VERT } from "./shader"
import { PORTRAIT_ASPECT, lookFor, type Look } from "./looks"
import { screen } from "./store"

/**
 * Drives the halftone canvas.
 *
 * Each frame it reads the page — which scene owns the middle of the viewport,
 * where that scene's portrait slot is, where the white sections are — eases
 * toward what it found, and draws once. Nothing here is on a timeline: every
 * value is a function of where the page is scrolled to, so scrubbing the
 * scrollbar backwards runs the whole thing in reverse.
 */

const MAX_BANDS = 6
const MAX_RIPPLES = 3
const INTRO_SECONDS = 2.1
/** How many times coarser than normal the screen starts out. */
const INTRO_COARSE = 13

type Pose = {
    mode: [number, number, number]
    cell: number
    angle: number
    gamma: number
    gain: number
    /** Line screen: how much of the engraving is stroked in, 0..1. */
    draw: number
    /** Line screen: how far the form bends the rules, 0..1. */
    relief: number
    /** Line screen: vignette toward the foot of the figure, 0..1. */
    foot: number
    /** Portrait rectangle, CSS px. */
    x: number
    y: number
    w: number
    h: number
}

type Options = {
    reducedMotion: boolean
    /** Called once the portrait has resolved far enough to bring the type in. */
    onReady: () => void
}

/** Seconds the plotter takes when the visitor asks for the line screen. */
const REDRAW_SECONDS = 1.9

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (v: number) => v * v * (3 - 2 * v)
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const wrap = (v: number) => v - Math.floor(v)

function compile(gl: WebGLRenderingContext, type: number, source: string) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.warn("halftone: shader failed to compile", gl.getShaderInfoLog(shader))
        gl.deleteShader(shader)
        return null
    }
    return shader
}

/**
 * The line screen's height map, made once from the tone map.
 *
 * Rules bend over the figure, and the tone map itself is far too sharp to
 * bend them with — every edge would comb the rules into a sawtooth. So the
 * map is shrunk and blurred hard on the CPU: R is a wide dome of the
 * silhouette (the body as a pillow), G a soft copy of the tone (the face as
 * relief on it), B a soft silhouette used to taper the rules to a point.
 * Returns null where a 2D canvas is not to be had; the rules then run true.
 */
function buildForm(image: HTMLImageElement) {
    const w = 84
    const h = Math.round((w * image.naturalHeight) / image.naturalWidth) || 105
    const scratch = document.createElement("canvas")
    scratch.width = w
    scratch.height = h
    const ctx = scratch.getContext("2d", { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(image, 0, 0, w, h)
    let data: Uint8ClampedArray
    try {
        data = ctx.getImageData(0, 0, w, h).data
    } catch {
        return null
    }

    const blur = (src: Float32Array, sigma: number) => {
        const radius = Math.ceil(sigma * 2.6)
        const kernel = new Float32Array(radius * 2 + 1)
        let sum = 0
        for (let i = -radius; i <= radius; i++) {
            sum += kernel[i + radius] = Math.exp(-(i * i) / (2 * sigma * sigma))
        }
        const pass = (from: Float32Array, to: Float32Array, dx: number, dy: number) => {
            for (let y = 0; y < h; y++) {
                for (let x = 0; x < w; x++) {
                    let acc = 0
                    for (let i = -radius; i <= radius; i++) {
                        // Edges repeat: the figure runs off the left and the foot.
                        const sx = Math.min(w - 1, Math.max(0, x + i * dx))
                        const sy = Math.min(h - 1, Math.max(0, y + i * dy))
                        acc += from[sy * w + sx] * kernel[i + radius]
                    }
                    to[y * w + x] = acc / sum
                }
            }
        }
        const tmp = new Float32Array(w * h)
        const out = new Float32Array(w * h)
        pass(src, tmp, 1, 0)
        pass(tmp, out, 0, 1)
        return out
    }

    const tone = new Float32Array(w * h)
    const mask = new Float32Array(w * h)
    for (let i = 0; i < w * h; i++) {
        tone[i] = data[i * 4]
        mask[i] = data[i * 4 + 2]
    }
    const dome = blur(mask, 7.5)
    const soft = blur(tone, 2.4)
    const edge = blur(mask, 2.2)

    const out = new Uint8Array(w * h * 4)
    for (let i = 0; i < w * h; i++) {
        out[i * 4] = dome[i]
        out[i * 4 + 1] = soft[i]
        out[i * 4 + 2] = edge[i]
        out[i * 4 + 3] = 255
    }
    return { data: out, width: w, height: h }
}

/**
 * Starts the engine on `canvas`. Returns a stop function, or null when WebGL
 * is not available — the page is legible without the canvas, just black.
 */
export function startHalftone(canvas: HTMLCanvasElement, { reducedMotion, onReady }: Options) {
    const gl = canvas.getContext("webgl", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "high-performance",
    })
    if (!gl) return null

    const vs = compile(gl, gl.VERTEX_SHADER, VERT)
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG)
    const program = gl.createProgram()
    if (!vs || !fs || !program) return null
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.warn("halftone: program failed to link", gl.getProgramInfoLog(program))
        return null
    }
    gl.useProgram(program)

    // One triangle that covers the viewport.
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const aPos = gl.getAttribLocation(program, "aPos")
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

    const u = (name: string) => gl.getUniformLocation(program, name)
    const U = {
        res: u("uRes"),
        dpr: u("uDpr"),
        tone: u("uTone"),
        rect: u("uRect"),
        cell: u("uCell"),
        rot: u("uRot"),
        shift: u("uShift"),
        mode: u("uMode"),
        gain: u("uGain"),
        gamma: u("uGamma"),
        time: u("uTime"),
        linePhase: u("uLinePhase"),
        bands: u("uBands"),
        ramp: u("uRamp"),
        pointer: u("uPointer"),
        pointerR: u("uPointerR"),
        ripples: u("uRipples"),
        form: u("uForm"),
        draw: u("uDraw"),
        relief: u("uRelief"),
        lineTurn: u("uLineTurn"),
        touch: u("uTouch"),
        foot: u("uFoot"),
    }

    // Until the tone map arrives, a single black texel: no figure, just paper.
    const texture = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0]))
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.uniform1i(U.tone, 0)

    // The line screen's height map; flat until it has been built.
    const formTexture = gl.createTexture()
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, formTexture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 255, 255]))
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.uniform1i(U.form, 1)
    gl.activeTexture(gl.TEXTURE0)

    let stopped = false
    let introStart = -1
    let readySent = false
    const ready = () => {
        if (readySent) return
        readySent = true
        onReady()
    }

    const image = new Image()
    image.decoding = "async"
    image.onload = () => {
        if (stopped) return
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image)

        const form = buildForm(image)
        if (form) {
            gl.activeTexture(gl.TEXTURE1)
            gl.bindTexture(gl.TEXTURE_2D, formTexture)
            gl.texImage2D(
                gl.TEXTURE_2D,
                0,
                gl.RGBA,
                form.width,
                form.height,
                0,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                form.data
            )
            gl.activeTexture(gl.TEXTURE0)
        }
        introStart = performance.now()
        if (reducedMotion) ready()
    }
    // No portrait is not a reason to hold the page back.
    image.onerror = ready
    image.src = toneUrl

    // ── Page state, re-queried only when the DOM could have changed ───────
    let scenes: { name: string; el: HTMLElement; slot: HTMLElement | null; stage: HTMLElement | null }[] = []
    let papers: HTMLElement[] = []
    const collect = () => {
        scenes = Array.from(document.querySelectorAll<HTMLElement>("[data-scene]")).map((el) => ({
            name: el.dataset.scene ?? "",
            el,
            slot: el.querySelector<HTMLElement>("[data-slot]"),
            // A scene may mark a tall element as the stretch of scroll over
            // which its engraving is drawn in and then embossed.
            stage: el.querySelector<HTMLElement>("[data-draw]"),
        }))
        papers = Array.from(document.querySelectorAll<HTMLElement>("[data-paper]")).slice(0, MAX_BANDS)
    }
    collect()

    const compactQuery = window.matchMedia("(max-width: 860px)")

    // ── Pointer ───────────────────────────────────────────────────────────
    const pointer = { x: -9999, y: -9999, tx: -9999, ty: -9999, energy: 0, seen: false, lastT: 0, touch: 0 }
    const ripples = Array.from({ length: MAX_RIPPLES }, () => ({ x: 0, y: 0, born: -1e9, amp: 0 }))
    let nextRipple = 0

    const onMove = (event: PointerEvent) => {
        const now = performance.now()
        if (pointer.seen) {
            const dt = Math.max(8, now - pointer.lastT)
            const speed = Math.hypot(event.clientX - pointer.tx, event.clientY - pointer.ty) / dt // px per ms
            // Moving paints, resting clears: the charge comes from speed.
            pointer.energy = Math.min(1, pointer.energy + speed * 0.07)
        } else {
            pointer.x = event.clientX
            pointer.y = event.clientY
            pointer.seen = true
        }
        pointer.tx = event.clientX
        pointer.ty = event.clientY
        pointer.lastT = now
    }
    const onDown = (event: PointerEvent) => {
        if (reducedMotion) return
        const ripple = ripples[nextRipple]
        nextRipple = (nextRipple + 1) % MAX_RIPPLES
        ripple.x = event.clientX
        ripple.y = event.clientY
        ripple.born = performance.now()
        ripple.amp = 0.85
    }
    window.addEventListener("pointermove", onMove, { passive: true })
    window.addEventListener("pointerdown", onDown, { passive: true })

    // ── Frame loop ────────────────────────────────────────────────────────
    let pose: Pose | null = null
    let lastSlot = { x: 0, y: 0, w: 0, h: 0 }
    let shiftX = 0
    let shiftY = 0
    let linePhase = 0
    // Whole turns of the line phase. The shader numbers its rules from this,
    // so a rule keeps its own stagger and direction as the phase wraps.
    let lineTurn = 0
    // When the visitor last asked for the line screen: it is drawn for them.
    let redrawAt = -1e9
    let lastMode = screen.get().mode
    let lastScroll = window.scrollY
    let lastTime = performance.now()
    let lastReport = 0
    let lastCollect = 0
    let raf = 0

    // Visitor overrides ease in and out like everything else.
    const override: [number, number, number] = [1, 0, 0]
    let overrideMix = 0
    let density = screen.get().density

    const bands = new Float32Array(MAX_BANDS * 2)
    const rippleData = new Float32Array(MAX_RIPPLES * 4)

    const frame = (now: number) => {
        raf = requestAnimationFrame(frame)
        const dt = Math.min(0.05, (now - lastTime) / 1000)
        lastTime = now

        const cssW = canvas.clientWidth
        const cssH = canvas.clientHeight
        if (cssW === 0 || cssH === 0) return
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const bw = Math.round(cssW * dpr)
        const bh = Math.round(cssH * dpr)
        if (canvas.width !== bw || canvas.height !== bh) {
            canvas.width = bw
            canvas.height = bh
            gl.viewport(0, 0, bw, bh)
        }

        // The DOM is rebuilt by React on first render and by HMR after that,
        // one section at a time. A detached node measures as all zeros, which
        // for the last white sheet means "the whole viewport" — so look for
        // any stale node, and re-read the page once a second regardless.
        if (
            now - lastCollect > 1000 ||
            scenes.length === 0 ||
            scenes.some((scene) => !scene.el.isConnected) ||
            papers.some((paper) => !paper.isConnected)
        ) {
            collect()
            lastCollect = now
        }

        const vh = window.innerHeight
        const compact = compactQuery.matches
        const focusY = vh * 0.5
        const blend = vh * 0.6

        // ── Which scenes own the middle of the viewport, and by how much ──
        let total = 0
        let slotTotal = 0
        const mode: [number, number, number] = [0, 0, 0]
        let cell = 0
        let angle = 0
        let gamma = 0
        let gain = 0
        // Only a scene with a draw stage holds the engraving back; everywhere
        // else it is simply there.
        let draw = 1
        let relief = 1
        let foot = 0
        let sx = 0
        let sy = 0
        let sw = 0
        let sh = 0

        for (const scene of scenes) {
            const rect = scene.el.getBoundingClientRect()
            const depth = Math.min(focusY - rect.top, rect.bottom - focusY)
            const weight = smooth(clamp01(depth / blend + 0.5))
            if (weight <= 0) continue

            const look: Look = lookFor(scene.name, compact)
            total += weight
            mode[0] += look.mode[0] * weight
            mode[1] += look.mode[1] * weight
            mode[2] += look.mode[2] * weight
            cell += look.cell * weight
            angle += look.angle * weight
            gamma += look.gamma * weight
            foot += (look.foot ?? 0) * weight

            // With reduced motion the plate is simply printed: fully drawn,
            // fully embossed, wherever the page is.
            if (scene.stage && !reducedMotion) {
                // 0 as the stage comes up into view, 1 shortly before it
                // lets go. The first stretch strokes the rules in; the form
                // rises under them a little behind.
                const box = scene.stage.getBoundingClientRect()
                const travel = Math.max(1, box.height - vh * 0.75)
                const through = clamp01((vh * 0.62 - box.top) / travel)
                draw = clamp01(through / 0.5)
                relief = 0.12 + 0.88 * smooth(clamp01((through - 0.22) / 0.6))
            }

            const slot = scene.slot?.getBoundingClientRect()
            if (slot && slot.height > 2 && slot.width > 2) {
                const h = slot.height * look.zoom
                const w = h * PORTRAIT_ASPECT
                slotTotal += weight
                gain += weight
                sx += (slot.left + slot.width * look.anchor[0] - w * look.focus[0]) * weight
                sy += (slot.top + slot.height * look.anchor[1] - h * look.focus[1]) * weight
                sw += w * weight
                sh += h * weight
            }
        }

        if (total > 0) {
            mode[0] /= total
            mode[1] /= total
            mode[2] /= total
            cell /= total
            angle /= total
            gamma /= total
            gain /= total
            foot /= total
        } else {
            mode[0] = 1
            cell = 10
            angle = 18
            gamma = 1.5
        }
        if (slotTotal > 0) {
            lastSlot = { x: sx / slotTotal, y: sy / slotTotal, w: sw / slotTotal, h: sh / slotTotal }
        }

        const target: Pose = { mode, cell, angle, gamma, gain, draw, relief, foot, ...lastSlot }

        // ── Ease toward it ───────────────────────────────────────────────
        if (!pose || reducedMotion) {
            pose = target
        } else {
            const k = 1 - Math.exp(-dt * 7)
            // The rectangle follows faster: a slot that scrolls with the page
            // should feel attached to it, not towed behind.
            const kr = 1 - Math.exp(-dt * 16)
            pose.mode[0] = mix(pose.mode[0], target.mode[0], k)
            pose.mode[1] = mix(pose.mode[1], target.mode[1], k)
            pose.mode[2] = mix(pose.mode[2], target.mode[2], k)
            pose.cell = mix(pose.cell, target.cell, k)
            pose.angle = mix(pose.angle, target.angle, k)
            pose.gamma = mix(pose.gamma, target.gamma, k)
            pose.gain = mix(pose.gain, target.gain, k)
            pose.foot = mix(pose.foot, target.foot, k)
            // Scrubbed by scroll, so only lightly damped.
            pose.draw = mix(pose.draw, target.draw, kr)
            pose.relief = mix(pose.relief, target.relief, kr)
            pose.x = mix(pose.x, target.x, kr)
            pose.y = mix(pose.y, target.y, kr)
            pose.w = mix(pose.w, target.w, kr)
            pose.h = mix(pose.h, target.h, kr)
        }

        // ── Visitor overrides ────────────────────────────────────────────
        const wanted = screen.get()
        if (wanted.mode !== lastMode) {
            if (wanted.mode === "line") redrawAt = now
            lastMode = wanted.mode
        }
        let m0 = pose.mode[0]
        let m1 = pose.mode[1]
        let m2 = pose.mode[2]
        if (wanted.mode !== "auto") {
            const forced = wanted.mode === "dot" ? [1, 0, 0] : wanted.mode === "line" ? [0, 1, 0] : [0, 0, 1]
            const k = reducedMotion ? 1 : 1 - Math.exp(-dt * 7)
            override[0] = mix(override[0], forced[0], k)
            override[1] = mix(override[1], forced[1], k)
            override[2] = mix(override[2], forced[2], k)
            overrideMix = mix(overrideMix, 1, k)
        } else {
            overrideMix = mix(overrideMix, 0, reducedMotion ? 1 : 1 - Math.exp(-dt * 7))
        }
        if (overrideMix > 0.001) {
            m0 = mix(m0, override[0], overrideMix)
            m1 = mix(m1, override[1], overrideMix)
            m2 = mix(m2, override[2], overrideMix)
        }
        const modeSum = m0 + m1 + m2 || 1
        const redraw = reducedMotion ? 1 : clamp01((now - redrawAt) / (REDRAW_SECONDS * 1000))
        density = mix(density, wanted.density, reducedMotion ? 1 : 1 - Math.exp(-dt * 9))

        // ── Intro: the screen starts absurdly coarse and resolves ────────
        let coarse = 1
        if (introStart >= 0 && !reducedMotion) {
            const t = clamp01((now - introStart) / (INTRO_SECONDS * 1000))
            coarse = 1 + (INTRO_COARSE - 1) * Math.pow(1 - t, 3.2)
            if (t > 0.42) ready()
        }
        const figure = introStart >= 0 ? pose.gain : 0

        const cellCss = pose.cell * density * coarse
        const radians = (pose.angle * Math.PI) / 180
        const cos = Math.cos(radians)
        const sin = Math.sin(radians)

        // The lattice is printed on the page, not on the glass: scrolling
        // carries the dots with it. Accumulated rather than derived from
        // scrollY, so a change of angle or pitch does not spin the phase.
        const scrollY = window.scrollY
        const dy = scrollY - lastScroll
        lastScroll = scrollY
        if (dy !== 0) {
            shiftX = wrap(shiftX + (sin * dy) / cellCss)
            shiftY = wrap(shiftY + (cos * dy) / cellCss)
            linePhase -= (dy * 0.5) / (cellCss * 2)
        }
        // Wrapped to keep precision in the shader; kept short of a day's worth
        // of seconds for the same reason.
        const seconds = reducedMotion ? 0 : (now / 1000) % 3600
        if (!reducedMotion) linePhase -= dt * 0.11
        const turns = Math.floor(linePhase)
        if (turns !== 0) {
            linePhase -= turns
            lineTurn = (((lineTurn + turns) % 4096) + 4096) % 4096
        }

        // ── White paper ──────────────────────────────────────────────────
        bands.fill(-1e6)
        for (let i = 0; i < papers.length; i++) {
            const rect = papers[i].getBoundingClientRect()
            bands[i * 2] = rect.top * dpr
            // The last sheet has nothing after it; do not ramp back to black
            // at the foot of the page.
            bands[i * 2 + 1] = papers[i].dataset.paper === "end" ? 1e6 : rect.bottom * dpr
        }
        const ramp = Math.min(vh * 0.26, 250) * dpr

        // ── Pointer ──────────────────────────────────────────────────────
        const follow = 1 - Math.exp(-dt * 13)
        pointer.x = mix(pointer.x, pointer.tx, follow)
        pointer.y = mix(pointer.y, pointer.ty, follow)
        pointer.energy *= Math.exp(-dt * 2.1)
        const charge = reducedMotion ? 0 : smooth(clamp01(pointer.energy)) * 0.8
        pointer.touch = mix(pointer.touch, pointer.seen && !reducedMotion ? 1 : 0, 1 - Math.exp(-dt * 4))

        for (let i = 0; i < MAX_RIPPLES; i++) {
            const ripple = ripples[i]
            const age = (now - ripple.born) / 1000
            rippleData[i * 4] = ripple.x * dpr
            rippleData[i * 4 + 1] = ripple.y * dpr
            rippleData[i * 4 + 2] = age
            rippleData[i * 4 + 3] = age < 4 ? ripple.amp : 0
        }

        // ── Draw ─────────────────────────────────────────────────────────
        gl.uniform2f(U.res, bw, bh)
        gl.uniform1f(U.dpr, dpr)
        gl.uniform4f(U.rect, pose.x * dpr, pose.y * dpr, Math.max(1, pose.w * dpr), Math.max(1, pose.h * dpr))
        gl.uniform1f(U.cell, cellCss * dpr)
        gl.uniform2f(U.rot, cos, sin)
        gl.uniform2f(U.shift, shiftX, shiftY)
        gl.uniform3f(U.mode, m0 / modeSum, m1 / modeSum, m2 / modeSum)
        gl.uniform1f(U.gain, figure)
        gl.uniform1f(U.gamma, pose.gamma)
        gl.uniform1f(U.time, seconds)
        gl.uniform1f(U.linePhase, linePhase)
        gl.uniform2fv(U.bands, bands)
        gl.uniform1f(U.ramp, ramp)
        gl.uniform3f(U.pointer, pointer.x * dpr, pointer.y * dpr, charge)
        gl.uniform1f(U.pointerR, (compact ? 150 : 230) * dpr)
        gl.uniform4fv(U.ripples, rippleData)
        gl.uniform1f(U.draw, Math.min(pose.draw, redraw))
        gl.uniform1f(U.relief, pose.relief)
        gl.uniform1f(U.lineTurn, lineTurn)
        gl.uniform1f(U.touch, pointer.touch)
        gl.uniform1f(U.foot, pose.foot)
        gl.drawArrays(gl.TRIANGLES, 0, 3)

        if (now - lastReport > 140) {
            lastReport = now
            screen.report(Math.round((cssW / cellCss) * (cssH / cellCss)), Math.round(cellCss * 10) / 10)
        }
    }

    raf = requestAnimationFrame(frame)

    return () => {
        stopped = true
        cancelAnimationFrame(raf)
        window.removeEventListener("pointermove", onMove)
        window.removeEventListener("pointerdown", onDown)
        // The context is deliberately not thrown away: a canvas hands back
        // the same one on the next getContext, and React's StrictMode (and
        // HMR) remount this effect on the same element. Free what was made.
        gl.deleteTexture(texture)
        gl.deleteTexture(formTexture)
        gl.deleteBuffer(buffer)
        gl.deleteProgram(program)
        gl.deleteShader(vs)
        gl.deleteShader(fs)
    }
}
