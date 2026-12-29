import { defineConfig, type Plugin } from "vite"
import { createReadStream, existsSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import path from "node:path"
import { readPosts, toMeta } from "../scripts/blog/render"
import { renderPage } from "./src/page"

/**
 * The brick version of the site. It lives beside the main site and shares
 * its content (site/src/data.ts, content/posts) but has its own build:
 *
 *   npm run dev:bricks     serve it locally
 *   npm run build:bricks   build it into dist-bricks/, as a site of its own
 *
 * It is also the homepage. `npm run build` builds the main site first (for
 * the blog, robots.txt and sitemap.xml), then `build:home` copies dist-bricks/
 * over dist/, replacing the main site's index.html, and builds one more copy
 * with --base /bricks/ into dist/bricks/ so that address keeps working.
 */
const here = fileURLToPath(new URL(".", import.meta.url))
const repo = fileURLToPath(new URL("..", import.meta.url))

// Files the page links to by absolute path that live at the repo root.
const PASSTHROUGH: Record<string, string> = {
    "Resume_2026.pdf": "application/pdf",
    "img/hero.png": "image/png",
    "img/og.png": "image/png",
}

/** Renders the page markup into index.html, so it is all there without scripts. */
function page(): Plugin {
    return {
        name: "bricks-page",
        transformIndexHtml: {
            order: "pre",
            handler(html) {
                const posts = readPosts(path.join(repo, "content/posts")).map(toMeta)
                return html.replace("<!--page-->", renderPage(posts))
            },
        },
        configureServer(server) {
            server.middlewares.use((req, res, next) => {
                const name = decodeURIComponent((req.url ?? "").split("?")[0]).replace(/^\//, "")
                const type = PASSTHROUGH[name]
                const file = path.join(repo, name)
                if (!type || !existsSync(file)) return next()
                res.setHeader("Content-Type", type)
                createReadStream(file).pipe(res)
            })
        },
        generateBundle() {
            for (const name of Object.keys(PASSTHROUGH)) {
                const file = path.join(repo, name)
                if (existsSync(file)) this.emitFile({ type: "asset", fileName: name, source: readFileSync(file) })
            }
        },
    }
}

export default defineConfig({
    root: here,
    base: "/",
    publicDir: path.join(here, "public"),
    plugins: [page()],
    build: {
        outDir: path.join(repo, "dist-bricks"),
        emptyOutDir: true,
        assetsDir: "assets",
        target: "es2020",
    },
})
