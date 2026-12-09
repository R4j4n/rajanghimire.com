import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import type { Plugin } from "vite"
import { indexPage, postPage, type Shell } from "./pages"
import { readPosts, toMeta, type Post } from "./render"

/**
 * The blog, as part of the one Vite build.
 *
 *   content/posts/<slug>.md   →  /blog/<slug>/index.html
 *   content/img/**            →  /blog/img/**
 *                                /blog/index.html, /blog/blog.css, /blog/katex/**
 *
 * In dev the same pages are rendered per request by a middleware; in a build
 * they are emitted into the bundle, so they land in dist/blog beside the app.
 * Post metadata is also exposed to the app as `virtual:posts`, which is how
 * the homepage lists them without a second source of truth.
 */

const VIRTUAL = "virtual:posts"
const RESOLVED = "\0" + VIRTUAL

const TYPES: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
}

function walk(dir: string, base = dir): string[] {
    if (!fs.existsSync(dir)) return []
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        if (entry.name.startsWith(".")) return []
        const full = path.join(dir, entry.name)
        return entry.isDirectory() ? walk(full, base) : [path.relative(base, full)]
    })
}

export default function blog({ root }: { root: string }): Plugin {
    const postsDir = path.join(root, "content/posts")
    const imgDir = path.join(root, "content/img")
    const cssFile = path.join(root, "scripts/blog/blog.css")
    const shellFile = path.join(root, "site/index.html")
    const katexDir = path.join(path.dirname(createRequire(import.meta.url).resolve("katex/package.json")), "dist")

    /** Fonts and analytics come from the app's own document, so they cannot drift. */
    const readShell = (): Shell => {
        const html = fs.readFileSync(shellFile, "utf8")
        const fonts = html.match(/<link[^>]*href="(https:\/\/fonts\.googleapis\.com\/css2[^"]*)"[^>]*>/s)?.[1]
        const analytics = html.match(
            /<script async src="https:\/\/www\.googletagmanager\.com[^>]*><\/script>\s*<script>[\s\S]*?<\/script>/
        )?.[0]
        return {
            fonts: fonts
                ? `<link rel="preconnect" href="https://fonts.googleapis.com" />\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n<link href="${fonts}" rel="stylesheet" />`
                : "",
            analytics: analytics ?? "",
        }
    }

    const report = (posts: Post[], log: (message: string) => void) => {
        for (const post of posts) {
            for (const warning of post.warnings) log(`blog: ${post.slug}: math left as source — ${warning}`)
        }
    }

    /** KaTeX's stylesheet lists three formats per face; only woff2 is shipped. */
    const katexFonts = () => fs.readdirSync(path.join(katexDir, "fonts")).filter((name) => name.endsWith(".woff2"))

    return {
        name: "blog",

        resolveId(id) {
            return id === VIRTUAL ? RESOLVED : null
        },

        load(id) {
            if (id !== RESOLVED) return null
            for (const file of walk(postsDir)) this.addWatchFile(path.join(postsDir, file))
            return `export default ${JSON.stringify(readPosts(postsDir).map(toMeta))}`
        },

        configureServer(server) {
            server.watcher.add([postsDir, cssFile])
            server.watcher.on("all", (_event, file) => {
                if (!file.startsWith(postsDir) && file !== cssFile) return
                const mod = server.moduleGraph.getModuleById(RESOLVED)
                if (mod) server.moduleGraph.invalidateModule(mod)
                server.ws.send({ type: "full-reload" })
            })

            server.middlewares.use((req, res, next) => {
                const url = decodeURIComponent((req.url ?? "").split("?")[0])
                if (url !== "/blog" && !url.startsWith("/blog/")) return next()

                const send = (body: string | Buffer, type: string) => {
                    res.statusCode = 200
                    res.setHeader("Content-Type", type)
                    res.setHeader("Cache-Control", "no-cache")
                    res.end(body)
                }
                const sendFile = (file: string, within: string) => {
                    // Resolved paths must stay inside the folder they are served from.
                    if (!file.startsWith(within + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
                        res.statusCode = 404
                        return res.end("Not found")
                    }
                    send(fs.readFileSync(file), TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream")
                }

                if (url === "/blog/blog.css") return send(fs.readFileSync(cssFile), TYPES[".css"])
                if (url.startsWith("/blog/img/")) return sendFile(path.join(imgDir, url.slice(10)), imgDir)
                if (url.startsWith("/blog/katex/")) return sendFile(path.join(katexDir, url.slice(12)), katexDir)

                const slug = url.replace(/^\/blog\/?/, "").replace(/\/$/, "")
                if (!url.endsWith("/")) {
                    res.statusCode = 301
                    res.setHeader("Location", url + "/")
                    return res.end()
                }

                const posts = readPosts(postsDir)
                report(posts, (message) => server.config.logger.warnOnce(message))
                if (slug === "") return send(indexPage(posts, readShell()), TYPES[".html"])
                const post = posts.find((p) => p.slug === slug)
                if (post) return send(postPage(post, posts, readShell()), TYPES[".html"])

                res.statusCode = 404
                res.end("Not found")
            })
        },

        generateBundle() {
            const posts = readPosts(postsDir)
            const shell = readShell()
            report(posts, (message) => this.warn(message))

            const emit = (fileName: string, source: string | Uint8Array) =>
                this.emitFile({ type: "asset", fileName, source })

            emit("blog/index.html", indexPage(posts, shell))
            for (const post of posts) emit(`blog/${post.slug}/index.html`, postPage(post, posts, shell))
            emit("blog/blog.css", fs.readFileSync(cssFile, "utf8"))

            for (const file of walk(imgDir)) {
                emit(`blog/img/${file.split(path.sep).join("/")}`, fs.readFileSync(path.join(imgDir, file)))
            }

            if (posts.some((post) => post.hasMath)) {
                emit("blog/katex/katex.min.css", fs.readFileSync(path.join(katexDir, "katex.min.css"), "utf8"))
                for (const font of katexFonts()) {
                    emit(`blog/katex/fonts/${font}`, fs.readFileSync(path.join(katexDir, "fonts", font)))
                }
            }

            const formulas = posts.reduce((sum, post) => sum + post.formulas, 0)
            this.info(`blog: ${posts.length} posts, ${formulas} formulas typeset`)
        },
    }
}
