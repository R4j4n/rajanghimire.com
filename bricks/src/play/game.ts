/**
 * One Piece at a Time: a brick-building game.
 *
 * It hands out three small kits (./kits.ts): a robot, a kart and a rocket.
 * The player snaps each piece on where an outline shows it goes; a finished
 * kit comes to life and opens a part of the site (./content.ts). After the
 * rocket has flown the whole box opens for free building (./sandbox.ts).
 *
 * This file runs the kits and the panels over the scene; ./world.ts moves
 * the pieces.
 */
import { MOTION, shapeSize, type Piece, type Shape } from "../builder"
import { COLORS } from "../models"
import type { PostMeta } from "../page"
import { aboutSection, ARROW, esc, fullSite, NEXT, site, workSection } from "./content"
import { describe, flames as makeFlames, makeKits, type Kit, type Part } from "./kits"
import { BOX, createSandbox, PAINTS, SPARES } from "./sandbox"
import { sound } from "./sound"
import { createWorld, type Pose, type View } from "./world"

const C = COLORS
const HOLD_SECONDS = 2.2
const LAP_SECONDS = 4.2
const BEST_KEY = "play.best"
const WARNING = 0xff5a4a

type Spot2 = { x: number; z: number }

type Layout = {
    plate: { w: number; d: number }
    /** Where a kit is built. */
    bench: Spot2
    /** Where the finished robot and kart stand afterwards. */
    park: { robot: Spot2; kart: Spot2 }
    /** Radius of the kart's lap of honour. */
    lap: number
    /** How far up the screen the subject sits, to clear the panel below it. */
    lift: number
    box: View
}

const LAYOUT: Record<"wide" | "narrow", Layout> = {
    wide: {
        plate: { w: 48, d: 30 },
        bench: { x: 0, z: 2 },
        park: { robot: { x: -18, z: -9 }, kart: { x: 16, z: -10 } },
        lap: 8,
        lift: 0.1,
        box: { x: 0, y: 1, z: -1, yaw: 0.45, pitch: 0.62, fitW: 50, fitH: 36, lift: 0.16 },
    },
    narrow: {
        plate: { w: 26, d: 34 },
        bench: { x: 0, z: 3 },
        park: { robot: { x: -8, z: -13 }, kart: { x: 6, z: -14 } },
        lap: 6,
        lift: 0.15,
        box: { x: 0, y: 1, z: 0, yaw: 0.35, pitch: 0.78, fitW: 31, fitH: 34, lift: 0.2 },
    },
}

const spare = (shape: Shape, glass: boolean): Piece => ({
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

const clockText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`

const smooth = (t: number) => t * t * (3 - 2 * t)

/** A small top view of a piece, for the buttons that pick one. */
function glyph(shape: Shape, glass = false) {
    const size = shapeSize(shape)
    const family = shape.replace(/\d+$/, "")
    const w = Math.max(size.w, size.d)
    const d = Math.min(size.w, size.d)
    const u = 7
    const round = family === "r" || family === "rp" || family === "c" || family === "d"
    const body = round
        ? `<circle cx="${(w * u) / 2}" cy="${(d * u) / 2}" r="${(w * u) / 2 - 0.5}" />`
        : `<rect x="0.5" y="0.5" width="${w * u - 1}" height="${d * u - 1}" rx="1.5" />`
    let marks = ""
    if (family === "s") marks = `<path class="glyph-mark" d="M${w * u * 0.5} 1v${d * u - 2}" />`
    else if (family === "c") marks = `<circle class="glyph-mark" cx="${(w * u) / 2}" cy="${(d * u) / 2}" r="${u * 0.42}" />`
    else if (family !== "t" && family !== "d") {
        for (let x = 0; x < w; x++)
            for (let z = 0; z < d; z++) {
                const cx = (x + 0.5) * u
                const cy = (z + 0.5) * u
                // Only the studs that fit on a round top.
                if (round && w > 1 && Math.hypot(cx - (w * u) / 2, cy - (d * u) / 2) > (w * u) / 2 - 2) continue
                marks += `<circle class="glyph-mark" cx="${cx}" cy="${cy}" r="1.7" />`
            }
    }
    const flat = family === "p" || family === "t" || family === "rp"
    return `<svg class="glyph${flat ? " glyph-flat" : ""}${glass ? " glyph-glass" : ""}" width="${w * u}" height="${d * u}" viewBox="0 0 ${w * u} ${d * u}" aria-hidden="true">${body}${marks}</svg>`
}

const TURN = (way: number) =>
    `<svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true"${way < 0 ? ' style="transform: scaleX(-1)"' : ""}><path d="M12.5 7.5a5 5 0 1 1-1.6-3.7M12.6 1.8v2.6H10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`

export async function startGame(canvas: HTMLCanvasElement, ui: HTMLElement, options: { simUrl: string; still: boolean; posts: PostMeta[] }) {
    const wide = canvas.clientWidth >= canvas.clientHeight
    /** A mouse, as against a finger: the instructions differ. */
    const hover = matchMedia("(hover: hover)").matches
    const L = LAYOUT[wide ? "wide" : "narrow"]
    const kits = makeKits()
    const flameParts = makeFlames()

    const world = await createWorld(canvas, {
        simUrl: options.simUrl,
        still: options.still,
        plate: L.plate,
        groups: {
            ...Object.fromEntries(kits.map(kit => [kit.key, kit.parts])),
            flames: flameParts,
            box: BOX.flatMap(({ shape, glass }) => Array.from({ length: SPARES }, () => spare(shape, glass))),
        },
    })
    for (const kit of kits) kit.parts.forEach((part, i) => world.paint(world.ids[kit.key][i], part.color, true))
    flameParts.forEach((part, i) => world.paint(world.ids.flames[i], part.color, true))

    const sandbox = createSandbox(world, L.plate, world.ids.box, `play.build.${wide ? "wide" : "narrow"}`)
    const outline = world.marker(true)
    const cursor = world.marker(false)

    // --- the panels ----------------------------------------------------------------

    ui.innerHTML = `
        <header class="play-top">
            <a class="brand" href="/" aria-label="${esc(site.name)}, back to the site">
                <span class="brand-brick" aria-hidden="true"></span>
                <span class="brand-name">${esc(site.name)}</span>
            </a>
            <ol class="play-steps mono" aria-label="Stages">
                ${kits.map((kit, i) => `<li data-step="${i}"><b>${i + 1}</b><span>${esc(kit.name.replace("The ", ""))}</span></li>`).join("")}
                <li data-step="${kits.length}"><b>${kits.length + 1}</b><span>Free build</span></li>
            </ol>
            <span class="play-time mono" data-time aria-label="Time">0:00</span>
            <button class="play-sound mono" type="button" data-do="sound" aria-pressed="${!sound.muted}">Sound ${sound.muted ? "off" : "on"}</button>
            <a class="play-exit" href="/"><span>Skip<span class="play-exit-more"> to the site</span></span> ${ARROW}</a>
        </header>
        <section class="play-panel" data-panel hidden></section>
        <p class="play-toast mono" data-toast role="status" hidden></p>
        <div class="play-cards" data-cards hidden><article class="play-card" data-card tabindex="-1"></article></div>`

    const $ = <T extends HTMLElement>(selector: string) => ui.querySelector<T>(selector)!
    const panelEl = $("[data-panel]")
    const cardsEl = $("[data-cards]")
    const cardEl = $("[data-card]")
    const timeEl = $("[data-time]")
    const toastEl = $("[data-toast]")

    function panel(html: string | null) {
        panelEl.hidden = html === null
        if (html !== null) panelEl.innerHTML = html
    }

    function card(html: string | null) {
        cardsEl.hidden = html === null
        if (html === null) return
        cardEl.innerHTML = html
        cardsEl.scrollTop = 0
        cardEl.focus({ preventScroll: true })
    }

    function step(at: number) {
        ui.querySelectorAll<HTMLElement>("[data-step]").forEach((item, i) => {
            item.dataset.state = i < at ? "done" : i === at ? "now" : "todo"
        })
    }

    let toastUntil = 0
    function toast(text: string) {
        toastEl.textContent = text
        toastEl.hidden = false
        toastUntil = world.seconds + 2.4
    }

    const viewButtons = `
        <span class="play-view">
            <button class="tool" type="button" data-do="view-left" aria-label="Turn the view left" title="Turn the view (Q)">${TURN(-1)}</button>
            <button class="tool" type="button" data-do="view-right" aria-label="Turn the view right" title="Turn the view (E)">${TURN(1)}</button>
        </span>`

    // --- state ---------------------------------------------------------------------

    type Phase = "intro" | "kit" | "alive" | "card" | "pad" | "liftoff" | "box"
    let phase: Phase = "intro"

    let pointerX = 0
    let pointerY = 0
    /** Whether the pointer is over the plate and not over a panel. */
    let pointerOn = false

    /** The camera's subject, and how far the player has turned the view around it. */
    let view: View = L.box
    let orbit = 0
    function look(next: View, snap = false) {
        view = next
        world.frame({ ...view, yaw: view.yaw + orbit }, snap)
    }

    /** Clock for the three kits together. */
    let startedAt = -1
    let stoppedAt = -1
    let skipped = false
    let shownTime = ""
    const elapsed = () => (startedAt < 0 ? 0 : (stoppedAt >= 0 ? stoppedAt : world.seconds) - startedAt)

    // --- kits ------------------------------------------------------------------------

    let kitAt = 0
    /** Index of the piece in hand. */
    let partAt = 0
    const tipped = new Set<Kit["key"]>()
    const built = new Set<Kit["key"]>()
    const parked = new Set<Kit["key"]>()
    let aliveAt = 0

    const kit = () => kits[kitAt]
    const idOf = (k: Kit, i: number) => world.ids[k.key][i]

    /** A kit piece's pose with its kit standing at `at`, turned `turn` radians about its middle and raised by `up`. */
    function poseOf(part: Part, at: Spot2, turn = 0, up = 0): Pose {
        const cos = Math.cos(turn)
        const sin = Math.sin(turn)
        return {
            x: at.x + part.x * cos + part.z * sin,
            y: part.y + up,
            z: at.z - part.x * sin + part.z * cos,
            yaw: (part.yaw * Math.PI) / 2 + turn,
            tilt: part.tilt,
            flip: part.flip,
        }
    }

    function kitView(k: Kit, at: Spot2): View {
        return {
            x: at.x,
            y: k.height * 0.45,
            z: at.z,
            yaw: 0.5,
            pitch: 0.36,
            fitW: Math.max(k.width, k.depth) + (wide ? 24 : 11),
            fitH: k.height * 1.25 + (wide ? 7 : 12),
            lift: L.lift,
        }
    }

    /** Tips a kit's pieces out in a ring around the bench, the way a bag empties. */
    function tipOut(k: Kit) {
        if (tipped.has(k.key)) return
        tipped.add(k.key)
        k.parts.forEach((part, i) => {
            const angle = (i / k.parts.length) * Math.PI * 2 + 0.4
            const reach = 6 + (i % 3) * 1.8
            const { h } = shapeSize(part.shape)
            const y = part.tilt ? 1 : h / 2
            world.rain(idOf(k, i), { x: L.bench.x + Math.cos(angle) * reach, y, z: L.bench.z + Math.sin(angle) * reach * 0.75, yaw: angle * 3, tilt: part.tilt }, 0.15 + i * 0.045)
        })
    }

    function showKitPanel() {
        const k = kit()
        const part = k.parts[partAt]
        const how = hover ? "Move it onto the glowing outline and click." : "Drag it onto the glowing outline and let go."
        panel(`
            <p class="play-kicker mono"><b>Kit ${kitAt + 1} of ${kits.length}</b>${esc(k.name)}</p>
            <div class="play-row">
                <span class="play-next">${glyph(part.shape, part.glass)}<span>${esc(describe(part.shape))}</span></span>
                <div class="play-bar" style="--fill: ${partAt / k.parts.length}"><span></span></div>
                <span class="play-meter mono">${partAt} / ${k.parts.length}</span>
            </div>
            <div class="play-row">
                <span class="play-status">${how}</span>
                ${viewButtons}
                <button class="play-skip mono" type="button" data-do="skip">Build it for me</button>
            </div>`)
    }

    function beginKit(index: number) {
        kitAt = index
        partAt = 0
        phase = "kit"
        if (startedAt < 0) startedAt = world.seconds
        step(index)
        card(null)
        orbit = 0
        look(kitView(kit(), L.bench))
        tipOut(kit())
        showKitPanel()
    }

    /** Where the piece in hand waits when there is no pointer to follow. */
    function restPose(seconds: number): Pose {
        const k = kit()
        const part = k.parts[partAt]
        return { x: L.bench.x + k.width / 2 + 3, y: 2.6, z: L.bench.z + 3.5, yaw: seconds * 1.2, tilt: part.tilt, flip: part.flip, scale: 1.25 }
    }

    /** Whether the pointer is close enough to the outline for the piece to go on. */
    function near() {
        if (!pointerOn) return false
        const target = poseOf(kit().parts[partAt], L.bench)
        const at = world.screen(target.x, target.y, target.z)
        return Math.hypot(at.x - pointerX, at.y - pointerY) < Math.max(46, Math.min(innerWidth, innerHeight) * 0.075)
    }

    function snapOn() {
        const k = kit()
        world.send(idOf(k, partAt), poseOf(k.parts[partAt], L.bench))
        sound.snap(0.9 + (partAt % 5) * 0.06)
        world.shake(0.12)
        world.after(0.12, () => world.shake(0))
        partAt++
        if (partAt < k.parts.length) showKitPanel()
        else finishKit()
    }

    function finishKit() {
        const k = kit()
        phase = "alive"
        aliveAt = world.seconds
        built.add(k.key)
        outline.hide()
        panel(null)
        world.after(0.5, () => sound.chime())
        if (k.key === "robot") {
            // It jumps for joy, twice.
            for (const at of [0.6, 1.3]) world.after(at, () => k.parts.forEach((part, i) => world.send(idOf(k, i), poseOf(part, L.bench), 11)))
            world.after(2.4, afterKit)
        } else if (k.key === "kart") {
            // A lap of honour; see the kart's part of onTick.
            look({ ...kitView(k, { x: L.bench.x, z: L.bench.z - L.lap }), fitW: L.lap * 2 + 14, fitH: 20, pitch: 0.55, lift: -0.04 })
            world.after(0.7 + LAP_SECONDS + 0.6, afterKit)
        } else {
            world.after(1.0, readyPad)
        }
    }

    function afterKit() {
        phase = "card"
        const k = kit()
        const next = kits[kitAt + 1]
        const go = `<button class="btn btn-main" type="button" data-do="next">Next kit: ${esc(next.name.toLowerCase())} <span class="btn-stud">${NEXT}</span></button>`
        if (k.key === "robot") {
            card(`
                <p class="play-kicker mono"><b>Kit 1 built</b>${k.parts.length} pieces</p>
                <h2 class="play-title">It’s alive.</h2>
                <p class="play-text">That is the whole job, really: put the right piece in the right place until the thing works. Here is who has been doing it.</p>
                <div class="play-actions">${go}</div>
                ${aboutSection()}`)
        } else {
            card(`
                <p class="play-kicker mono"><b>Kit 2 built</b>${k.parts.length} pieces</p>
                <h2 class="play-title">Built to run.</h2>
                <p class="play-text">A kart, because one of the jobs below was at a kart track. Open any of them to see what was built there.</p>
                <div class="play-actions">${go}</div>
                ${workSection()}`)
        }
    }

    /** Moves a finished kit off the bench to where it will stand from now on. */
    function parkKit(k: Kit) {
        if (k.key === "rocket" || parked.has(k.key)) return
        parked.add(k.key)
        const at = L.park[k.key]
        k.parts.forEach((part, i) => world.send(idOf(k, i), poseOf(part, at, k.key === "kart" ? -0.5 : 0.35), 8))
        const reach = Math.hypot(k.width, k.depth) / 2
        sandbox.block(at.x - reach, at.z - reach, at.x + reach, at.z + reach, k.height)
    }

    // --- the rocket's launch -----------------------------------------------------------

    let padReady = false
    let holding = false
    let hold = 0
    let liftAt = 0

    function readyPad() {
        phase = "pad"
        padReady = true
        flameParts.forEach((part, i) => world.put(world.ids.flames[i], { ...poseOf(part, L.bench), scale: 0 }))
        panel(`
            <p class="play-kicker mono"><b>Kit 3 built</b>${kit().parts.length} pieces</p>
            <h2 class="play-title">Now ship it.</h2>
            <div class="play-row">
                <button class="btn btn-main play-hold" type="button" data-hold>
                    <span class="play-hold-fill" data-hold-fill></span>
                    <span class="play-hold-label" data-hold-label>Hold to launch</span>
                </button>
                <span class="play-status">${hover ? "Hold the button, or the space bar, until it goes." : "Keep holding until it goes."}</span>
            </div>`)
    }

    function liftoff() {
        phase = "liftoff"
        liftAt = world.seconds
        stoppedAt = world.seconds
        holding = false
        panel(null)
        sound.rumble(3.4)
        const k = kit()
        // Follow it up a little, then let it leave the frame.
        look({ ...kitView(k, L.bench), y: k.height * 0.8, pitch: -0.05, lift: 0 })
        world.after(3.4, report)
    }

    function report() {
        phase = "card"
        step(kits.length)
        world.shake(0)
        kit().parts.forEach((_, i) => world.dismiss(idOf(kit(), i)))
        flameParts.forEach((_, i) => world.dismiss(world.ids.flames[i]))
        built.delete("rocket")

        const time = elapsed()
        let record = ""
        try {
            const best = Number(localStorage.getItem(BEST_KEY))
            if (!skipped) {
                if (best > 0) record = time < best ? ` A new best: your last was ${clockText(best)}.` : ` Your best is ${clockText(best)}.`
                if (!(best > 0) || time < best) localStorage.setItem(BEST_KEY, String(time))
            }
        } catch {
            // No storage: the game works without a best time.
        }
        const pieces = kits.reduce((sum, k) => sum + k.parts.length, 0)

        card(`
            <p class="play-kicker mono"><b>Shipped</b>${clockText(time)}</p>
            <h2 class="play-title">Three kits, ${pieces} pieces, one launch.</h2>
            <p class="play-text">That is how I work too: small pieces, put together until the thing flies.${record} The box is open now, so build whatever you like. Everything else I have made is below.</p>
            <div class="play-actions">
                <button class="btn btn-main" type="button" data-do="box">Open the box <span class="btn-stud">${NEXT}</span></button>
                <a class="btn" href="mailto:${site.email}">${esc(site.email)} ${ARROW}</a>
                <a class="btn" href="/">The full site ${ARROW}</a>
            </div>
            ${fullSite(options.posts)}`)
    }

    // --- free building -----------------------------------------------------------------

    let kind = 0
    let paint = 4
    let quarter = 0
    let erasing = false
    let restored = false

    function showBoxPanel() {
        const pieces = BOX.map(
            (item, i) =>
                `<button class="pick" type="button" role="radio" aria-checked="${i === kind}" data-kind="${i}" title="${esc(item.label)}">${glyph(item.shape, item.glass)}<span>${esc(item.label)}</span></button>`
        ).join("")
        const paints = PAINTS.map(
            (item, i) =>
                `<button class="swatch" type="button" role="radio" aria-checked="${i === paint}" data-paint="${i}" aria-label="${esc(item.name)}" title="${esc(item.name)}" style="--paint: #${item.hex.toString(16).padStart(6, "0")}"></button>`
        ).join("")
        const key = (name: string) => (hover ? ` <kbd>${name}</kbd>` : "")
        const strip = panelEl.querySelector<HTMLElement>(".picks")?.scrollLeft ?? 0
        panel(`
            <div class="picks" role="radiogroup" aria-label="Piece">${pieces}</div>
            <div class="play-row">
                <div class="swatches" role="radiogroup" aria-label="Colour">${paints}</div>
                <span class="play-tools">
                    <button class="tool" type="button" data-do="turn">Rotate${key("R")}</button>
                    <button class="tool" type="button" data-do="undo">Undo${key("Z")}</button>
                    <button class="tool" type="button" data-do="erase" aria-pressed="${erasing}">Erase${key("X")}</button>
                    <button class="tool" type="button" data-do="clear">Clear</button>
                    ${viewButtons}
                </span>
            </div>
            <div class="play-row">
                <span class="play-meter mono" data-count></span>
                <button class="tool" type="button" data-do="picture">Save a picture</button>
                <button class="btn btn-main" type="button" data-do="done">I’m done <span class="btn-stud">${NEXT}</span></button>
            </div>`)
        // The strip of pieces scrolls sideways on small screens; keep it where it was.
        const picks = panelEl.querySelector<HTMLElement>(".picks")
        if (picks) picks.scrollLeft = strip
        showCount()
    }

    function showCount() {
        const count = panelEl.querySelector<HTMLElement>("[data-count]")
        if (!count) return
        const how = erasing ? (hover ? "Click a brick to take it off" : "Tap a brick to take it off") : hover ? "Click to place" : "Drag and let go to place"
        count.textContent = `${sandbox.count} ${sandbox.count === 1 ? "brick" : "bricks"} · ${how}`
    }

    function beginBox() {
        phase = "box"
        step(kits.length)
        card(null)
        outline.hide()
        if (stoppedAt < 0 && startedAt >= 0) stoppedAt = world.seconds
        // Whatever was built this visit keeps a corner of the plate; a kit left half built goes back in its bag.
        for (const k of kits) {
            if (built.has(k.key)) parkKit(k)
            else if (tipped.has(k.key)) k.parts.forEach((_, i) => world.dismiss(idOf(k, i)))
        }
        if (!restored) {
            restored = true
            const count = sandbox.restore()
            if (count > 0) toast(`Picked up where you left off: ${count} ${count === 1 ? "brick" : "bricks"}`)
        }
        orbit = 0
        look(L.box)
        showBoxPanel()
    }

    function placeOrErase() {
        const hit = sandbox.pick(world.ray(pointerX, pointerY))
        if (!hit) return
        if (erasing) {
            const piece = sandbox.under(hit)
            if (!piece) return
            if (sandbox.remove(piece) === "carrying") return toast("Take off what is resting on it first")
            sound.snap(0.6)
        } else {
            const at = sandbox.spot(hit, kind, quarter)
            if (!sandbox.place(kind, paint, quarter, at)) {
                return toast(at.why === "high" ? "That is as high as it goes" : at.why === "none left" ? "The box is out of those" : "That spot is taken")
            }
            sound.snap(0.85 + Math.random() * 0.3)
        }
        showCount()
    }

    function endBox() {
        const count = sandbox.count
        card(`
            <p class="play-kicker mono"><b>Your build</b>${count} ${count === 1 ? "brick" : "bricks"}</p>
            <h2 class="play-title">${count > 0 ? "Nice build." : "An empty plate is a start."}</h2>
            <p class="play-text">It is saved on this device, so it will be here when you come back. If you would rather build something real together, this is where to find me.</p>
            <div class="play-actions">
                <a class="btn btn-main" href="mailto:${site.email}">${esc(site.email)} <span class="btn-stud">${ARROW}</span></a>
                <button class="btn" type="button" data-do="back">Keep building</button>
                <a class="btn" href="/">The full site ${ARROW}</a>
                <a class="btn" href="${site.resume}" target="_blank" rel="noopener">Résumé ${ARROW}</a>
            </div>
            ${fullSite(options.posts)}`)
    }

    function savePicture() {
        const link = document.createElement("a")
        link.href = world.picture()
        link.download = "my-build.png"
        link.click()
    }

    // --- every frame -----------------------------------------------------------------

    world.onTick = (dt, seconds) => {
        if (phase === "kit") {
            const k = kit()
            const part = k.parts[partAt]
            const target = poseOf(part, L.bench)
            const close = near()
            outline.show(part.shape, target, C.accent, close ? 0.85 : 0.42 + 0.2 * Math.sin(seconds * 5))
            // The piece rides at the height it is going to, so it meets its outline as the pointer does.
            const at = pointerOn ? world.ground(pointerX, pointerY, target.y) : null
            if (close) world.send(idOf(k, partAt), { ...target, y: target.y + 0.9 })
            else if (at && Math.hypot(at.x - L.bench.x, at.z - L.bench.z) < 22) world.send(idOf(k, partAt), { ...target, x: at.x, z: at.z, y: target.y + 1.2 })
            else world.send(idOf(k, partAt), restPose(seconds))
        }

        if (phase === "alive" && kit().key === "kart") {
            // Round a circle that starts and ends on the bench, wheels turning.
            const t = Math.min(Math.max((seconds - aliveAt - 0.7) / LAP_SECONDS, 0), 1)
            const angle = smooth(t) * Math.PI * 2
            const at = { x: L.bench.x + L.lap * Math.sin(angle), z: L.bench.z - L.lap + L.lap * Math.cos(angle) }
            kit().parts.forEach((part, i) => {
                const pose = poseOf(part, at, angle)
                if (part.tilt) pose.spin = -Math.sign(part.tilt) * angle * L.lap
                world.send(idOf(kit(), i), pose)
            })
        }

        if (phase === "pad" && padReady) {
            hold = Math.max(0, Math.min(1, hold + (holding ? dt / HOLD_SECONDS : -dt / 1.2)))
            const fill = panelEl.querySelector<HTMLElement>("[data-hold-fill]")
            const text = panelEl.querySelector<HTMLElement>("[data-hold-label]")
            if (fill) fill.style.setProperty("--fill", String(hold))
            if (text) text.textContent = hold > 0.02 ? `T-${Math.max(1, Math.ceil((1 - hold) * 3))}` : "Hold to launch"
            world.shake(hold * 0.25)
            if (hold >= 1) liftoff()
        }

        if (phase === "liftoff") {
            const t = seconds - liftAt
            const rise = 4.5 * t * t
            world.shake(Math.max(0, 0.45 - t * 0.15))
            kit().parts.forEach((part, i) => world.send(idOf(kit(), i), poseOf(part, L.bench, 0, rise)))
            flameParts.forEach((part, i) => {
                const flicker = 0.85 + 0.3 * Math.abs(Math.sin(seconds * 13 + i * 2))
                world.send(world.ids.flames[i], { ...poseOf(part, L.bench, 0, rise), scale: flicker })
            })
        }

        if (phase === "box") {
            cursor.hide()
            outline.hide()
            const hit = pointerOn && cardsEl.hidden ? sandbox.pick(world.ray(pointerX, pointerY)) : null
            if (hit && erasing) {
                const piece = sandbox.under(hit)
                if (piece) {
                    const { shape, pose } = sandbox.poseOfPlaced(piece)
                    outline.show(shape, { ...pose, scale: 1.04 }, WARNING, 0.55)
                }
            } else if (hit) {
                const at = sandbox.spot(hit, kind, quarter)
                cursor.show(BOX[kind].shape, at.pose, at.ok ? PAINTS[paint].hex : WARNING, at.ok ? 0.6 : 0.35)
            }
        }

        if (!toastEl.hidden && seconds > toastUntil) toastEl.hidden = true
        const time = clockText(elapsed())
        if (time !== shownTime) timeEl.textContent = shownTime = time
    }

    // --- input -----------------------------------------------------------------------

    /** Whether a point on the screen is over the plate, not over a panel. */
    const overPlate = (x: number, y: number) => document.elementFromPoint(x, y) === canvas

    function track(event: PointerEvent) {
        pointerX = event.clientX
        pointerY = event.clientY
        pointerOn = overPlate(pointerX, pointerY)
        world.pointer(pointerX, pointerY)
    }

    let pressedOnPlate = false
    addEventListener("pointermove", track, { passive: true })
    addEventListener("pointerdown", event => {
        track(event)
        pressedOnPlate = pointerOn
        if (event.target instanceof Element && event.target.closest("[data-hold]") && padReady) holding = true
    })
    addEventListener("pointerup", event => {
        track(event)
        holding = false
        if (pressedOnPlate && pointerOn && cardsEl.hidden) {
            if (phase === "kit" && near()) snapOn()
            else if (phase === "box") placeOrErase()
        }
        pressedOnPlate = false
        // A finger that has lifted is no longer over the plate.
        if (event.pointerType !== "mouse") pointerOn = false
    })
    addEventListener("pointercancel", () => {
        holding = false
        pressedOnPlate = false
        pointerOn = false
    })
    addEventListener("blur", () => (holding = false))

    function turnView(way: number) {
        orbit += (way * Math.PI) / 4
        look(view)
    }

    const actions: Record<string, () => void> = {
        start: () => beginKit(0),
        next() {
            parkKit(kit())
            beginKit(kitAt + 1)
        },
        skip() {
            if (phase !== "kit") return
            skipped = true
            // The rest go on by themselves, one after another.
            const k = kit()
            const from = partAt
            phase = "alive"
            outline.hide()
            panel(null)
            for (let i = from; i < k.parts.length; i++) {
                world.after((i - from) * 0.07, () => {
                    world.send(idOf(k, i), poseOf(k.parts[i], L.bench), 6)
                    sound.snap(0.9 + (i % 5) * 0.06)
                })
            }
            world.after((k.parts.length - from) * 0.07 + 0.6, () => {
                partAt = k.parts.length
                finishKit()
            })
        },
        box: beginBox,
        back: () => card(null),
        done: endBox,
        turn() {
            quarter = (quarter + 1) % 4
        },
        undo() {
            if (sandbox.undo()) sound.snap(0.6)
            showCount()
        },
        erase() {
            erasing = !erasing
            showBoxPanel()
        },
        clear() {
            if (sandbox.count === 0) return
            if (!confirm("Take every brick off the plate?")) return
            sandbox.clear()
            showCount()
        },
        picture: savePicture,
        "view-left": () => turnView(-1),
        "view-right": () => turnView(1),
        sound() {
            const muted = sound.toggle()
            const button = $<HTMLButtonElement>('[data-do="sound"]')
            button.textContent = `Sound ${muted ? "off" : "on"}`
            button.setAttribute("aria-pressed", String(!muted))
            if (!muted) sound.snap()
        },
    }

    ui.addEventListener("click", event => {
        const target = event.target as Element
        const name = target.closest<HTMLElement>("[data-do]")?.dataset.do
        if (name) return actions[name]?.()
        const pick = target.closest<HTMLElement>("[data-kind]")
        const swatch = target.closest<HTMLElement>("[data-paint]")
        if (pick) {
            kind = Number(pick.dataset.kind)
            erasing = false
            showBoxPanel()
        } else if (swatch) {
            paint = Number(swatch.dataset.paint)
            erasing = false
            showBoxPanel()
        }
    })

    const inField = (target: EventTarget | null) => target instanceof Element && target.closest("a, button, input, summary") !== null

    addEventListener("keydown", event => {
        if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
        const key = event.key.toLowerCase()
        if (phase === "pad" && padReady && key === " " && (!inField(event.target) || (event.target as Element).closest("[data-hold]"))) {
            event.preventDefault()
            holding = true
        }
        if ((phase === "kit" || phase === "box") && cardsEl.hidden) {
            if (key === "q") turnView(-1)
            if (key === "e") turnView(1)
        }
        if (phase === "box" && cardsEl.hidden) {
            if (key === "r") actions.turn()
            if (key === "z") actions.undo()
            if (key === "x") actions.erase()
        }
    })
    addEventListener("keyup", event => {
        if (event.key === " ") holding = false
    })

    document.addEventListener("visibilitychange", () => world.run(!document.hidden))

    // Lets a test read where the next piece goes. Not in the built game.
    if (import.meta.env.DEV) {
        Object.assign(window, {
            __play: {
                phase: () => phase,
                target: () => {
                    if (phase !== "kit") return null
                    const pose = poseOf(kit().parts[partAt], L.bench)
                    return world.screen(pose.x, pose.y, pose.z)
                },
                screen: (x: number, y: number, z: number) => world.screen(x, y, z),
            },
        })
    }

    // --- opening ---------------------------------------------------------------------

    look(kitView(kits[0], L.bench), true)
    world.run(true)
    step(0)
    tipOut(kits[0])

    let best = ""
    try {
        const stored = Number(localStorage.getItem(BEST_KEY))
        if (stored > 0) best = `<p class="play-best mono">Your best: ${clockText(stored)}</p>`
    } catch {
        // No storage, no best time.
    }
    card(`
        <p class="play-kicker mono"><b>A brick-building game</b>${esc(site.name)}</p>
        <h1 class="play-title play-title-big">One piece at a time</h1>
        <p class="play-text">Build three small kits, snapping each brick on where it belongs. Every kit you finish comes to life and opens up a part of this site. Then the whole box is yours.</p>
        <ol class="play-plan">
            ${kits.map((k, i) => `<li><b class="mono">${i + 1}</b><span><strong>${esc(k.name)}</strong>${k.parts.length} pieces</span></li>`).join("")}
            <li><b class="mono">${kits.length + 1}</b><span><strong>Free build</strong>Every brick, any colour</span></li>
        </ol>
        <div class="play-actions">
            <button class="btn btn-main" type="button" data-do="start">Start building <span class="btn-stud">${NEXT}</span></button>
            <button class="btn" type="button" data-do="box">Just free build</button>
            <a class="btn" href="./">Roll a ball instead</a>
            <a class="btn" href="/">Skip to the site ${ARROW}</a>
        </div>
        ${best}`)
}
