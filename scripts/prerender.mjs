import { readFile, rm, writeFile } from "node:fs/promises"
import { fileURLToPath, pathToFileURL } from "node:url"
import { build } from "vite"

/**
 * Post-build step, run between `vite build` and publish.mjs.
 *
 * The client build leaves dist/index.html with an empty #root, so a crawler
 * that does not run scripts sees a title and nothing else. This builds the
 * server entry (site/src/entry-server.tsx) with the same Vite config, renders
 * the app to a string and writes it into #root. main.tsx then hydrates that
 * markup instead of mounting from scratch.
 */

const root = new URL("../", import.meta.url)
const page = new URL("dist/index.html", root)
// Inside node_modules so the bundle resolves react from the project, and so
// it is git-ignored if a failed run leaves it behind.
const out = new URL("node_modules/.prerender/", root)

const MARKER = '<div id="root"></div>'

try {
    await build({
        configFile: fileURLToPath(new URL("vite.config.ts", root)),
        logLevel: "warn",
        build: {
            ssr: "src/entry-server.tsx",
            outDir: fileURLToPath(out),
            emptyOutDir: true,
        },
    })

    const { render } = await import(pathToFileURL(fileURLToPath(new URL("entry-server.js", out))).href)
    const html = render()

    // A render that silently produced an empty or partial page would ship as
    // a blank document until the bundle loads; fail the build instead.
    for (const expected of ['id="top"', 'id="work"', 'id="contact"']) {
        if (!html.includes(expected)) throw new Error(`prerender: rendered page is missing ${expected}`)
    }

    const shell = await readFile(page, "utf8")
    if (!shell.includes(MARKER)) throw new Error(`prerender: ${MARKER} not found in dist/index.html`)

    // Function replacer: the markup may contain `$`, which a string
    // replacement would read as a pattern.
    await writeFile(page, shell.replace(MARKER, () => `<div id="root">${html}</div>`))
    console.log(`prerendered the homepage into dist/index.html (${(html.length / 1024).toFixed(1)} kB of markup)`)
} finally {
    await rm(out, { recursive: true, force: true })
}
