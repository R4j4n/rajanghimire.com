/**
 * Entry for /play/. The page arrives with a plain way into the site already
 * on it (play/index.html); this swaps that for a game once the scene and the
 * simulation are up, and leaves it alone if they cannot start.
 *
 * There are two games: the endless roll (./roll.ts), and at /play/?build the
 * brick-building one (./game.ts).
 */
import "../styles.css"
import "./play.css"
import type { PostMeta } from "../page"

const ui = document.querySelector<HTMLElement>("[data-ui]")
const canvas = document.querySelector<HTMLCanvasElement>("[data-scene]")
const note = document.querySelector<HTMLElement>("[data-loading]")

function readPosts(): PostMeta[] {
    try {
        return JSON.parse(document.getElementById("posts")?.textContent ?? "[]")
    } catch {
        return []
    }
}

async function boot() {
    if (!ui || !canvas) return
    try {
        const building = new URLSearchParams(location.search).has("build")
        if (building) document.title = "One Piece at a Time — a brick-building game by Rajan Ghimire"
        const { startGame } = building ? await import("./game") : await import("./roll")
        await startGame(canvas, ui, {
            simUrl: `${import.meta.env.BASE_URL}sim.wasm`,
            still: matchMedia("(prefers-reduced-motion: reduce)").matches,
            posts: readPosts(),
        })
        document.documentElement.classList.add("is-playing")
    } catch (error) {
        console.error(error)
        if (note) note.textContent = "The game could not start in this browser. The site itself works everywhere."
    }
}

boot()
