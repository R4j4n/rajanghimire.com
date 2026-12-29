/**
 * Behaviour on top of the pre-rendered page: the opening screen, entrances,
 * navigation, and the 3D scene. Every part is optional — if the scene cannot
 * start, the page underneath is still complete.
 */
import "./styles.css"
import type { Scene, StageName } from "./scene"

const root = document.documentElement
const still = matchMedia("(prefers-reduced-motion: reduce)").matches

// --- opening screen ----------------------------------------------------------

let scene: Scene | null = null

/**
 * The opening screen: the page stays dark while one brick turns in the middle
 * of it, gaining a stud for every eighth of the load. The brick is drawn by
 * the scene; this only keeps count, and opens the page when the count is in.
 */
const loading = (() => {
    const count = document.querySelector<HTMLElement>("[data-loader-count]")
    let shown = 0
    let goal = 0.25
    let done = false

    function open() {
        if (done) return
        done = true
        root.classList.add("is-loaded")
        scene?.start()
        // Drawing may have been kept going only for the brick's sake.
        setTimeout(() => rewatch(), 1200)
    }

    function frame() {
        // Never faster than about a second, so the studs are seen going on.
        shown = Math.min(shown + Math.min(Math.max((goal - shown) * 0.1, 0.003), 0.011), goal)
        scene?.loading(shown)
        if (count) count.textContent = String(Math.floor(shown * 8 + 0.001))
        if (shown >= 0.999) setTimeout(open, still ? 0 : 480)
        else requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)

    // Never hold the page hostage to a slow font or a failed scene.
    setTimeout(() => (goal = 1), 6000)

    return {
        reach: (to: number) => (goal = Math.max(goal, to)),
        get done() {
            return done
        },
    }
})()

/** Re-checks which stage is on screen; set once the scene is wired up. */
let rewatch = () => {}

document.fonts.ready.then(() => loading.reach(0.4))

// --- 3D scene ----------------------------------------------------------------

const canvas = document.querySelector<HTMLCanvasElement>("[data-scene]")

if (canvas) {
    import("./scene")
        .then(module => module.createScene(canvas, { simUrl: `${import.meta.env.BASE_URL}sim.wasm`, still }))
        .then(made => {
            scene = made
            root.classList.add("has-scene")
            wire(made)
            // The opening screen may already have given up waiting.
            if (loading.done) made.start()
        })
        .catch(error => console.warn("The 3D scene could not start; the page works without it.", error))
        .finally(() => loading.reach(1))
} else {
    loading.reach(1)
}

function wire(scene: Scene) {
    const stages = [...document.querySelectorAll<HTMLElement>("[data-stage]")]

    // The stage with the most of itself on screen decides what gets built.
    // With no stage on screen there is nothing to draw, so drawing stops.
    function watch() {
        let best: HTMLElement | null = null
        let most = 0
        for (const stage of stages) {
            const rect = stage.getBoundingClientRect()
            const visible = Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0)
            if (visible > most) {
                most = visible
                best = stage
            }
        }
        // While the page loads the scene is showing the loading brick, stage or no stage.
        scene.run(!document.hidden && (best !== null || !loading.done))
        if (!best) return
        scene.setStage(best.dataset.stage as StageName)
        // The camera swings a little as the stage scrolls through.
        const rect = best.getBoundingClientRect()
        scene.drift((innerHeight / 2 - (rect.top + rect.height / 2)) / innerHeight)
    }

    let queued = false
    const queue = () => {
        if (queued) return
        queued = true
        requestAnimationFrame(() => {
            queued = false
            watch()
        })
    }
    addEventListener("scroll", queue, { passive: true })
    addEventListener("resize", queue)
    document.addEventListener("visibilitychange", watch)
    rewatch = watch
    watch()

    addEventListener("pointermove", event => scene.pointer(event.clientX, event.clientY), { passive: true })

    // A click on open space in a stage knocks bricks over. Clicks on anything
    // you can actually use are left alone.
    addEventListener("click", event => {
        const target = event.target as Element | null
        if (!target?.closest("[data-stage]")) return
        if (target.closest("a, button, input, textarea, select, summary, .card")) return
        if (getSelection()?.toString()) return
        scene.blast(event.clientX, event.clientY)
    })
}

// --- entrances ---------------------------------------------------------------

{
    const targets = document.querySelectorAll<HTMLElement>("[data-reveal]")
    if ("IntersectionObserver" in window) {
        const seen = new IntersectionObserver(
            entries => {
                for (const entry of entries) {
                    if (!entry.isIntersecting) continue
                    entry.target.classList.add("is-in")
                    seen.unobserve(entry.target)
                }
            },
            { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
        )
        targets.forEach(target => seen.observe(target))
    } else {
        targets.forEach(target => target.classList.add("is-in"))
    }
}

// --- navigation --------------------------------------------------------------

{
    const nav = document.querySelector<HTMLElement>("[data-nav]")
    const toggle = document.querySelector<HTMLButtonElement>("[data-nav-toggle]")
    const links = [...document.querySelectorAll<HTMLAnchorElement>(".nav-links a")]

    const setOpen = (open: boolean) => {
        nav?.classList.toggle("is-open", open)
        toggle?.setAttribute("aria-expanded", String(open))
    }
    toggle?.addEventListener("click", () => setOpen(!nav?.classList.contains("is-open")))
    links.forEach(link => link.addEventListener("click", () => setOpen(false)))
    addEventListener("keydown", event => {
        if (event.key === "Escape") setOpen(false)
    })

    // Mark the link of the section under the middle of the screen.
    if ("IntersectionObserver" in window) {
        const byId = new Map(links.map(link => [link.hash.slice(1), link]))
        const here = new IntersectionObserver(
            entries => {
                for (const entry of entries) {
                    if (!entry.isIntersecting) continue
                    links.forEach(link => link.classList.remove("is-here"))
                    byId.get(entry.target.id)?.classList.add("is-here")
                }
            },
            { rootMargin: "-45% 0px -54% 0px" }
        )
        document.querySelectorAll<HTMLElement>("main > section[id]").forEach(section => here.observe(section))
    }
}

// --- small things ------------------------------------------------------------

// The hint about the bricks has done its job once the page moves.
addEventListener("scroll", () => root.classList.toggle("has-scrolled", scrollY > 80), { passive: true })

// Local time where Rajan is.
for (const clock of document.querySelectorAll<HTMLElement>("[data-clock]")) {
    const format = new Intl.DateTimeFormat("en-CA", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: clock.dataset.zone,
    })
    const update = () => (clock.textContent = format.format(new Date()))
    update()
    setInterval(update, 20_000)
}

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-copy]")) {
    const label = button.querySelector<HTMLElement>("[data-copy-label]")
    const idle = label?.textContent ?? ""
    button.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(button.dataset.copy ?? "")
            if (label) label.textContent = "Copied"
        } catch {
            if (label) label.textContent = button.dataset.copy ?? idle
        }
        setTimeout(() => {
            if (label) label.textContent = idle
        }, 1800)
    })
}
