import { escapeHtml, type Post } from "./render"

/**
 * The two page templates: the index and a single post. Plain strings — the
 * blog is static HTML with one stylesheet and no client framework.
 */

export const SITE = {
    origin: "https://rajanghimire.com",
    name: "Rajan Ghimire",
    email: "rajan@rajanghimire.com",
    ogImage: "https://rajanghimire.com/img/hero.png",
}

export type Shell = {
    /** `<link>` tags for the web fonts, lifted from site/index.html. */
    fonts: string
    /** The analytics snippet, lifted from site/index.html. */
    analytics: string
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** 2023-10-07 → 07 Oct 2023, without going through a time zone. */
export function formatDate(iso: string) {
    const [year, month, day] = iso.split("-")
    const name = MONTHS[Number(month) - 1]
    return name ? `${day} ${name} ${year}` : iso
}

const pad = (n: number) => String(n).padStart(2, "0")

const ARROW =
    '<svg class="arrow" width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M3 9L9 3M9 3H4M9 3V8" stroke="currentColor" stroke-width="1.4" stroke-linecap="square"/></svg>'

// Copies a code block. The only script on a post page.
const COPY_SCRIPT = `<script>
document.addEventListener("click", function (event) {
    var button = event.target.closest && event.target.closest(".code-copy")
    if (!button || !navigator.clipboard) return
    var code = button.closest(".code").querySelector("code")
    navigator.clipboard.writeText(code.innerText).then(function () {
        button.textContent = "Copied"
        setTimeout(function () { button.textContent = "Copy" }, 1400)
    })
})
</script>`

function head({
    shell,
    title,
    description,
    url,
    type,
    math,
    extra = "",
}: {
    shell: Shell
    title: string
    description: string
    url: string
    type: "website" | "article"
    math: boolean
    extra?: string
}) {
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="theme-color" content="#000000" />
<meta name="color-scheme" content="dark" />
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}" />
<meta name="author" content="${SITE.name}" />
<link rel="canonical" href="${url}" />
<meta property="og:title" content="${escapeHtml(title)}" />
<meta property="og:description" content="${escapeHtml(description)}" />
<meta property="og:type" content="${type}" />
<meta property="og:url" content="${url}" />
<meta property="og:site_name" content="${SITE.name}" />
<meta property="og:image" content="${SITE.ogImage}" />
<meta name="twitter:card" content="summary" />
<meta name="twitter:title" content="${escapeHtml(title)}" />
<meta name="twitter:description" content="${escapeHtml(description)}" />
<link rel="icon" href="/img/hero.png" type="image/png" />
${shell.fonts}
${math ? '<link rel="stylesheet" href="/blog/katex/katex.min.css" />\n' : ""}<link rel="stylesheet" href="/blog/blog.css" />
${extra}${shell.analytics}
</head>`
}

function header(current: "index" | "post") {
    return `<header class="top mono">
<a class="top-mark" href="/" aria-label="${SITE.name} — home"><i></i>${SITE.name}</a>
<nav class="top-links" aria-label="Primary">
<a href="/blog/"${current === "index" ? ' aria-current="page"' : ""}>Writing</a>
<a href="/#work">Work</a>
<a href="/#contact">Contact</a>
</nav>
</header>`
}

function footer() {
    return `<footer class="foot mono">
<span>© ${new Date().getFullYear()} ${SITE.name}</span>
<a href="/">Home</a>
<a href="/blog/">All writing</a>
<a href="mailto:${SITE.email}">${SITE.email}</a>
<a href="#top">Back to top ${ARROW}</a>
</footer>`
}

const tagChips = (tags: string[]) =>
    tags.length ? `<ul class="chips mono">${tags.map((tag) => `<li>${escapeHtml(tag)}</li>`).join("")}</ul>` : ""

export function indexPage(posts: Post[], shell: Shell) {
    const description =
        "Notes on implementing deep-learning papers from scratch — transformers, LLaMA, LoRA, quantization, segmentation — by Rajan Ghimire."

    const rows = posts
        .map(
            (post, i) => `<li>
<a class="row" href="/blog/${post.slug}/">
<span class="row-num mono">${pad(posts.length - i)}</span>
<span class="row-main">
<span class="row-title display">${escapeHtml(post.title)}</span>
<span class="row-meta mono"><time datetime="${post.date}">${formatDate(post.date)}</time><span>${post.minutes} min read</span></span>
</span>
<span class="row-copy">
<span class="row-desc">${escapeHtml(post.description)}</span>
<span class="row-tags mono">${post.tags.map(escapeHtml).join(" · ")}</span>
</span>
<span class="row-go" aria-hidden="true">${ARROW}</span>
</a>
</li>`
        )
        .join("\n")

    return `${head({
        shell,
        title: `Writing — ${SITE.name}`,
        description,
        url: `${SITE.origin}/blog/`,
        type: "website",
        math: false,
    })}
<body id="top">
${header("index")}
<main class="wrap">
<section class="masthead">
<p class="index mono"><b>${pad(posts.length)}</b>Posts</p>
<h1 class="masthead-title display">Writing</h1>
<p class="lead">Papers and architectures, rebuilt from scratch in PyTorch and written down while the details were still fresh.</p>
</section>
<div class="dots" aria-hidden="true"></div>
<ol class="rows" reversed>
${rows}
</ol>
</main>
${footer()}
</body>
</html>
`
}

export function postPage(post: Post, posts: Post[], shell: Shell) {
    const at = posts.findIndex((p) => p.slug === post.slug)
    // The list is newest first, so "next" is the one before it.
    const newer = posts[at - 1]
    const older = posts[at + 1]
    const url = `${SITE.origin}/blog/${post.slug}/`

    const jsonLd = JSON.stringify({
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        headline: post.title,
        description: post.description,
        datePublished: post.date,
        author: { "@type": "Person", name: SITE.name, url: `${SITE.origin}/` },
        mainEntityOfPage: url,
        keywords: post.tags.join(", "),
    }).replace(/</g, "\\u003c")

    const toc =
        post.toc.length > 2
            ? `<aside class="toc" aria-label="Contents">
<p class="mono">Contents</p>
<ol>
${post.toc
    .map((entry) => `<li${entry.level > post.toc[0].level ? ' class="sub"' : ""}><a href="#${entry.id}">${entry.html}</a></li>`)
    .join("\n")}
</ol>
</aside>`
            : `<aside class="toc" aria-hidden="true"></aside>`

    const neighbour = (label: string, target: Post | undefined, side: string) =>
        target
            ? `<a class="pager-cell ${side}" href="/blog/${target.slug}/"><span class="mono">${label}</span><span class="pager-title display">${escapeHtml(target.title)}</span></a>`
            : `<span class="pager-cell ${side} is-empty"></span>`

    return `${head({
        shell,
        title: `${post.title} — ${SITE.name}`,
        description: post.description,
        url,
        type: "article",
        math: post.hasMath,
        extra: `<meta property="article:published_time" content="${post.date}" />
<script type="application/ld+json">${jsonLd}</script>
`,
    })}
<body id="top">
${header("post")}
<main class="wrap">
<article>
<header class="masthead">
<p class="index mono"><b>${pad(posts.length - at)}</b><a href="/blog/">Writing</a><time datetime="${post.date}">${formatDate(post.date)}</time><span>${post.minutes} min read</span></p>
<h1 class="post-title display">${escapeHtml(post.title)}</h1>
${post.description ? `<p class="lead">${escapeHtml(post.description)}</p>` : ""}
${tagChips(post.tags)}
</header>
<div class="dots" aria-hidden="true"></div>
<div class="post">
${toc}
<div class="prose">
${post.html}
</div>
</div>
</article>
<nav class="pager" aria-label="More writing">
${neighbour("Older", older, "is-prev")}
${neighbour("Newer", newer, "is-next")}
</nav>
</main>
${footer()}
${COPY_SCRIPT}
</body>
</html>
`
}
