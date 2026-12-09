import fs from "node:fs"
import path from "node:path"
import matter from "gray-matter"
import MarkdownIt from "markdown-it"
import katex from "katex"
import hljs from "highlight.js/lib/core"
import python from "highlight.js/lib/languages/python"
import bash from "highlight.js/lib/languages/bash"

/**
 * Markdown → HTML for the posts in content/posts.
 *
 * The posts were written for Hugo with KaTeX's auto-render script, and the
 * order of operations there matters: Markdown ran first, and only then did
 * KaTeX look for `$…$` in the *rendered text*. So the sources carry
 * Markdown-escaped TeX — `KV\\_Length`, `\\\\` for a line break — that a
 * math-aware Markdown plugin would read wrongly. This file keeps the original
 * order: render Markdown, then typeset math found in text nodes, at build
 * time, so the pages need no script for either.
 */

hljs.registerLanguage("python", python)
hljs.registerLanguage("bash", bash)

export type PostMeta = {
    slug: string
    title: string
    /** ISO date, YYYY-MM-DD. */
    date: string
    description: string
    tags: string[]
    /** Reading time in minutes. */
    minutes: number
}

export type Post = PostMeta & {
    html: string
    toc: { id: string; level: number; html: string }[]
    hasMath: boolean
    formulas: number
    warnings: string[]
}

const escapeHtml = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }

const decodeEntities = (s: string) =>
    s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
        if (body[0] === "#") {
            const code = body[1].toLowerCase() === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
            return Number.isFinite(code) ? String.fromCodePoint(code) : whole
        }
        return ENTITIES[body.toLowerCase()] ?? whole
    })

// ── Math ─────────────────────────────────────────────────────────────────

/** Same scan KaTeX auto-render uses: braces nest, a backslash escapes. */
function findEndOfMath(delimiter: string, text: string, start: number) {
    let depth = 0
    for (let i = start; i < text.length; i++) {
        const ch = text[i]
        if (depth <= 0 && text.startsWith(delimiter, i)) return i
        if (ch === "\\") i++
        else if (ch === "{") depth++
        else if (ch === "}") depth--
    }
    return -1
}

type MathStats = { formulas: number; warnings: string[] }

/** Typesets the math in one text node. Input and output are HTML. */
function typesetText(encoded: string, stats: MathStats) {
    if (!encoded.includes("$")) return encoded
    const text = decodeEntities(encoded)
    let out = ""
    let i = 0

    while (i < text.length) {
        const open = text.indexOf("$", i)
        if (open === -1) break
        const delimiter = text.startsWith("$$", open) ? "$$" : "$"
        const close = findEndOfMath(delimiter, text, open + delimiter.length)
        // An opener with no partner ends the search, as it does in auto-render.
        if (close === -1) break

        out += escapeHtml(text.slice(i, open))
        const tex = text.slice(open + delimiter.length, close)
        try {
            out += katex.renderToString(tex, {
                displayMode: delimiter === "$$",
                throwOnError: true,
                strict: "ignore",
            })
            stats.formulas++
        } catch (error) {
            stats.warnings.push(`${(error as Error).message} — in: ${tex.trim().slice(0, 80)}`)
            out += escapeHtml(text.slice(open, close + delimiter.length))
        }
        i = close + delimiter.length
    }

    return out + escapeHtml(text.slice(i))
}

/** Walks rendered HTML and typesets every text node outside code. */
function typesetHtml(html: string, stats: MathStats) {
    let skip = 0
    return html
        .split(/(<[^>]*>)/)
        .map((part) => {
            if (part.startsWith("<")) {
                if (/^<(pre|code|script|style)[\s>]/i.test(part)) skip++
                else if (/^<\/(pre|code|script|style)>/i.test(part)) skip = Math.max(0, skip - 1)
                return part
            }
            return skip > 0 ? part : typesetText(part, stats)
        })
        .join("")
}

// ── Markdown ─────────────────────────────────────────────────────────────

const slugify = (text: string) =>
    text
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^\p{L}\p{N}\s-]/gu, "")
        .trim()
        .replace(/\s+/g, "-") || "section"

function createMarkdown() {
    const md = new MarkdownIt({ html: true, linkify: true, typographer: false })

    // Fenced code: highlighted here, wrapped with a label bar and a copy button.
    md.renderer.rules.fence = (tokens, idx) => {
        const token = tokens[idx]
        let lang = token.info.trim().split(/\s+/)[0].toLowerCase()
        const code = token.content.replace(/\n$/, "")
        let body: string
        if (hljs.getLanguage(lang)) {
            body = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value
        } else if (!lang) {
            // Unlabelled fences are a mix of program output and Python the
            // author did not tag. Only call it Python when it clearly is.
            const guess = hljs.highlight(code, { language: "python", ignoreIllegals: true })
            const looksLikePython = /^\s*(def |class |import |from \w+ import |@\w+|for .+ in .+:|if .+:)/m.test(code)
            if (looksLikePython && guess.relevance >= 4) {
                lang = "python"
                body = guess.value
            } else {
                body = escapeHtml(code)
            }
        } else {
            body = escapeHtml(code)
        }
        return (
            `<div class="code"><div class="code-bar"><span>${escapeHtml(lang || "text")}</span>` +
            `<button type="button" class="code-copy">Copy</button></div>` +
            `<pre><code>${body}</code></pre></div>\n`
        )
    }

    // Indented code blocks get the same box, so they scroll rather than
    // push the page wide.
    md.renderer.rules.code_block = (tokens, idx) =>
        `<div class="code"><div class="code-bar"><span>text</span>` +
        `<button type="button" class="code-copy">Copy</button></div>` +
        `<pre><code>${escapeHtml(tokens[idx].content.replace(/\n$/, ""))}</code></pre></div>\n`

    // Tables scroll inside their own box instead of widening the page.
    md.renderer.rules.table_open = () => `<div class="table-wrap"><table>\n`
    md.renderer.rules.table_close = () => `</table></div>\n`

    const defaultImage = md.renderer.rules.image!
    md.renderer.rules.image = (tokens, idx, options, env, self) => {
        const token = tokens[idx]
        token.attrSet("loading", "lazy")
        token.attrSet("decoding", "async")
        // Hot-linked images: several of these hosts refuse requests that
        // carry a foreign referrer.
        if (/^https?:/i.test(String(token.attrGet("src") ?? ""))) token.attrSet("referrerpolicy", "no-referrer")
        return defaultImage(tokens, idx, options, env, self)
    }

    const defaultLink =
        md.renderer.rules.link_open ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))
    md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
        const token = tokens[idx]
        if (/^https?:/i.test(String(token.attrGet("href") ?? ""))) {
            token.attrSet("target", "_blank")
            token.attrSet("rel", "noreferrer noopener")
        }
        return defaultLink(tokens, idx, options, env, self)
    }

    return md
}

const md = createMarkdown()

/**
 * The posts caption a figure with a one-column table — image in the header
 * row, caption in the body. Turn those back into what they mean.
 */
function tablesToFigures(html: string) {
    return html.replace(
        /<div class="table-wrap"><table>\s*<thead>\s*<tr>\s*<th[^>]*>\s*(<img[^>]*>)\s*<\/th>\s*<\/tr>\s*<\/thead>\s*(?:<tbody>\s*<tr>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<\/tr>\s*<\/tbody>\s*)?<\/table><\/div>/g,
        (_whole, img: string, caption?: string) =>
            `<figure>${img}${caption?.trim() ? `<figcaption>${caption.trim()}</figcaption>` : ""}</figure>`
    )
}

function renderBody(source: string) {
    const stats: MathStats = { formulas: 0, warnings: [] }
    const toc: Post["toc"] = []
    const used = new Map<string, number>()

    const tokens = md.parse(source, {})
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i]
        if (token.type !== "heading_open") continue
        const inline = tokens[i + 1]
        const plain = (inline.children ?? [])
            .filter((t) => t.type === "text" || t.type === "code_inline")
            .map((t) => t.content)
            .join("")
        const base = slugify(plain)
        const seen = used.get(base) ?? 0
        used.set(base, seen + 1)
        const id = seen ? `${base}-${seen}` : base
        token.attrSet("id", id)
        toc.push({
            id,
            level: Number(token.tag.slice(1)),
            html: typesetHtml(escapeHtml(plain), { formulas: 0, warnings: [] }),
        })
    }

    let html = md.renderer.render(tokens, md.options, {})
    html = tablesToFigures(html)
    html = typesetHtml(html, stats)

    // Keep the two shallowest heading levels the post actually uses.
    const top = Math.min(...toc.map((entry) => entry.level), 6)
    return { html, toc: toc.filter((entry) => entry.level <= top + 1), stats }
}

// ── Posts ────────────────────────────────────────────────────────────────

const toIsoDate = (value: unknown) => {
    const date = value instanceof Date ? value : new Date(String(value))
    return Number.isNaN(date.getTime()) ? String(value ?? "") : date.toISOString().slice(0, 10)
}

export function readPost(file: string): Post {
    const { data, content } = matter(fs.readFileSync(file, "utf8"))
    const slug = path.basename(file, ".md")
    const { html, toc, stats } = renderBody(content)

    // Prose at reading pace, code at skimming pace.
    const prose = content.replace(/```[\s\S]*?```/g, " ")
    const code = content.length - prose.length
    const words = prose.split(/\s+/).filter(Boolean).length
    const minutes = Math.max(1, Math.round(words / 220 + code / 6 / 600))

    return {
        slug,
        title: String(data.title ?? slug),
        date: toIsoDate(data.date),
        description: String(data.description ?? ""),
        tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
        minutes,
        html,
        toc,
        hasMath: stats.formulas > 0,
        formulas: stats.formulas,
        warnings: stats.warnings,
    }
}

/** Every post in `dir`, newest first. */
export function readPosts(dir: string): Post[] {
    if (!fs.existsSync(dir)) return []
    return fs
        .readdirSync(dir)
        .filter((name) => name.endsWith(".md") && !name.startsWith("_"))
        .map((name) => readPost(path.join(dir, name)))
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.slug.localeCompare(b.slug)))
}

export const toMeta = ({ slug, title, date, description, tags, minutes }: Post): PostMeta => ({
    slug,
    title,
    date,
    description,
    tags,
    minutes,
})

export { escapeHtml }
