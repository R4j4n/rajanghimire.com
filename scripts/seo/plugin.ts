import path from "node:path"
import type { Plugin } from "vite"
import { SITE } from "../blog/pages"
import { readPosts } from "../blog/render"

/**
 * robots.txt and sitemap.xml, as part of the one Vite build.
 *
 * Both are derived from the same post list the blog is rendered from, so a
 * new post under content/posts reaches the sitemap without anyone
 * remembering to add it. Without these two files the server's fallback
 * answers /robots.txt and /sitemap.xml with the app's HTML, which crawlers
 * read as "no rules, no sitemap".
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

const xml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

export function robotsTxt() {
    return `User-agent: *\nAllow: /\n\nSitemap: ${SITE.origin}/sitemap.xml\n`
}

export function sitemapXml(postsDir: string) {
    const posts = readPosts(postsDir)

    // lastmod only where it is actually known: a post's date, and for the
    // index the date of its newest post. The homepage carries none rather
    // than a build timestamp that would change on every deploy.
    const urls: { loc: string; lastmod?: string }[] = [
        { loc: `${SITE.origin}/` },
        // The brick-building game; built by bricks/vite.config.ts.
        { loc: `${SITE.origin}/play/` },
        { loc: `${SITE.origin}/blog/`, lastmod: posts[0]?.date },
        ...posts.map((post) => ({ loc: `${SITE.origin}/blog/${post.slug}/`, lastmod: post.date })),
    ]

    const entries = urls
        .map(({ loc, lastmod }) => {
            const stamp = lastmod && ISO_DATE.test(lastmod) ? `<lastmod>${lastmod}</lastmod>` : ""
            return `<url><loc>${xml(loc)}</loc>${stamp}</url>`
        })
        .join("\n")

    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`
}

export default function seo({ root }: { root: string }): Plugin {
    const postsDir = path.join(root, "content/posts")

    return {
        name: "seo",

        configureServer(server) {
            server.middlewares.use((req, res, next) => {
                const url = (req.url ?? "").split("?")[0]
                if (url === "/robots.txt") {
                    res.setHeader("Content-Type", "text/plain; charset=utf-8")
                    return res.end(robotsTxt())
                }
                if (url === "/sitemap.xml") {
                    res.setHeader("Content-Type", "application/xml; charset=utf-8")
                    return res.end(sitemapXml(postsDir))
                }
                next()
            })
        },

        generateBundle() {
            this.emitFile({ type: "asset", fileName: "robots.txt", source: robotsTxt() })
            this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemapXml(postsDir) })
        },
    }
}
