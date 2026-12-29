/**
 * The page's markup, as one string. vite.config.ts runs this at build time
 * and drops the result into index.html, so the page is complete without
 * scripts; main.ts only adds behaviour on top.
 *
 * Copy comes from site/src/data.ts — the same source the main site reads.
 */
import {
    about,
    contact,
    education,
    experience,
    hero,
    meta,
    projects,
    publications,
    skills,
    stats,
} from "../../site/src/data"

export type PostMeta = {
    slug: string
    title: string
    date: string
    description: string
    tags: string[]
    minutes: number
}

const esc = (text: string) =>
    text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

const pad = (n: number) => String(n).padStart(2, "0")

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** 2023-10-07 → 07 Oct 2023, without a detour through a time zone. */
function formatDate(iso: string) {
    const [year, month, day] = iso.split("-")
    const name = MONTHS[Number(month) - 1]
    return name ? `${day} ${name} ${year}` : iso
}

const ARROW =
    '<svg class="arrow" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3 11 11 3M11 3H5M11 3v6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'

const DOWN =
    '<svg class="arrow arrow-down" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M7 2v10M7 12 3 8M7 12l4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'

const NAV = [
    { id: "about", label: "About" },
    { id: "work", label: "Work" },
    { id: "stack", label: "Stack" },
    { id: "projects", label: "Projects" },
    { id: "research", label: "Research" },
    { id: "writing", label: "Writing" },
]

function head(index: string, label: string, title: string, note = "") {
    return `
        <header class="head" data-reveal>
            <p class="kicker mono"><span class="kicker-num">${index}</span>${esc(label)}</p>
            <h2 class="title">${esc(title)}</h2>
            ${note ? `<p class="note">${esc(note)}</p>` : ""}
        </header>`
}

const tags = (items: string[]) => `<p class="tags mono">${items.map(esc).join(" · ")}</p>`

function nav() {
    return `
    <header class="nav" data-nav>
        <div class="nav-inner shell">
            <a class="brand" href="#top" aria-label="${esc(meta.name)}, back to the top">
                <span class="brand-brick" aria-hidden="true"></span>
                <span class="brand-name">${esc(meta.name)}</span>
            </a>
            <nav class="nav-links" id="nav-links" aria-label="Sections">
                ${NAV.map(item => `<a href="#${item.id}">${item.label}</a>`).join("")}
            </nav>
            <a class="nav-cta" href="#contact">Say hello</a>
            <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="nav-links" data-nav-toggle>
                <span class="sr-only">Menu</span><span class="nav-toggle-bars" aria-hidden="true"></span>
            </button>
        </div>
    </header>`
}

function heroSection() {
    return `
    <section class="stage hero" id="top" data-stage="hero">
        <div class="shell hero-inner">
            <div class="hero-main">
                <h1 class="hero-title" data-rise>
                    <span class="hero-hello">Hi, I'm ${esc(meta.name)}.</span>
                    I build AI systems, one piece at a time.
                </h1>
            </div>
            <div class="hero-side">
                <p class="hero-lede" data-rise>${esc(hero.description)}</p>
                <div class="hero-actions" data-rise>
                    <a class="btn btn-main" href="#work">See the work <span class="btn-stud">${DOWN}</span></a>
                    <a class="btn" href="${meta.resume}" target="_blank" rel="noopener">Résumé ${ARROW}</a>
                    <a class="btn" href="/play/">Play the brick game ${ARROW}</a>
                </div>
            </div>
        </div>
        <div class="hero-foot shell mono" data-rise>
            <span>${esc(meta.title)} · ${esc(meta.location)}</span>
            <span class="stage-hint" data-hint aria-hidden="true">
                <span class="hint-mouse">Move through the bricks. Click to knock them over.</span>
                <span class="hint-touch">Tap the bricks to knock them over.</span>
            </span>
        </div>
    </section>`
}

function aboutSection() {
    return `
    <section class="stage about" id="about" data-stage="about">
        <div class="stage-gap" aria-hidden="true"></div>
        <div class="shell stage-inner">
            <div class="card">
                <header class="head" data-reveal>
                    <p class="kicker mono"><span class="kicker-num">01</span>About</p>
                    <h2 class="title">${esc(about.lead)}</h2>
                </header>
                ${about.body.map(text => `<p class="about-text" data-reveal>${esc(text)}</p>`).join("")}
                <ul class="stats" data-reveal>
                    ${stats
                        .map(
                            stat => `
                    <li class="stat">
                        <span class="stat-value">${esc(stat.value)}</span>
                        <span class="stat-label">${esc(stat.label)}</span>
                    </li>`
                        )
                        .join("")}
                </ul>
            </div>
        </div>
    </section>`
}

function workSection() {
    return `
    <section class="panel panel-first" id="work">
        <div class="shell">
            ${head("02", "Work", "Where I've built things")}
            <ol class="jobs">
                ${experience
                    .map(
                        job => `
                <li class="job" data-reveal>
                    <div class="job-when">
                        <span class="job-period mono">${esc(job.period)}</span>
                        <span class="job-place">${esc(job.location)}</span>
                        ${job.current ? '<span class="job-now mono">Current</span>' : ""}
                    </div>
                    <div class="job-what">
                        <h3 class="job-role">${esc(job.role)}</h3>
                        <p class="job-company">${esc(job.company)}</p>
                        <ul class="job-points">${job.bullets.map(text => `<li>${esc(text)}</li>`).join("")}</ul>
                        ${tags(job.stack)}
                    </div>
                </li>`
                    )
                    .join("")}
            </ol>
        </div>
    </section>`
}

function stackSection() {
    return `
    <section class="panel panel-alt studded" id="stack">
        <div class="shell">
            ${head("03", "Stack", "The parts I reach for")}
            <div class="trays">
                ${skills
                    .map(
                        (group, i) => `
                <section class="tray" data-reveal style="--d:${(i % 3) * 70}ms">
                    <header class="tray-head">
                        <h3 class="tray-name">${esc(group.name)}</h3>
                        <span class="tray-count mono">${group.items.length}×</span>
                    </header>
                    <ul class="parts">
                        ${group.items.map(item => `<li class="part">${esc(item)}</li>`).join("")}
                    </ul>
                </section>`
                    )
                    .join("")}
            </div>
        </div>
    </section>`
}

function projectsSection() {
    return `
    <section class="panel" id="projects">
        <div class="shell">
            ${head("04", "Projects", "Things I've put together", "Four of my own, and two systems built on the job.")}
            <div class="sets">
                ${projects
                    .map(
                        (project, i) => `
                <article class="set" data-reveal style="--d:${(i % 2) * 90}ms">
                    <header class="set-top mono">
                        <span class="set-num">No. ${pad(i + 1)}</span>
                        <span>${project.kind === "software" ? "Own project" : "Built on the job"}</span>
                    </header>
                    <h3 class="set-title">${esc(project.title)}</h3>
                    <p class="set-period mono">${esc(project.period)}</p>
                    <p class="set-summary">${esc(project.summary)}</p>
                    <ul class="points">${project.bullets.map(text => `<li>${esc(text)}</li>`).join("")}</ul>
                    ${tags(project.tags)}
                </article>`
                    )
                    .join("")}
            </div>
        </div>
    </section>`
}

function researchSection() {
    return `
    <section class="panel panel-alt" id="research">
        <div class="shell">
            ${head("05", "Research", "Papers and schooling")}
            <ol class="papers">
                ${publications
                    .map(
                        paper => `
                <li class="paper" data-reveal>
                    <span class="paper-year mono">${esc(paper.year)}</span>
                    <div>
                        <h3 class="paper-title">${esc(paper.title)}</h3>
                        <p class="paper-authors">${esc(paper.authors)}</p>
                        <p class="paper-venue mono">${esc(paper.venue)} · ${esc(paper.details)}</p>
                    </div>
                </li>`
                    )
                    .join("")}
            </ol>
            <ul class="schools">
                ${education
                    .map(
                        (school, i) => `
                <li class="school" data-reveal style="--d:${i * 70}ms">
                    <span class="school-period mono">${esc(school.period)}</span>
                    <h3 class="school-name">${esc(school.school)}</h3>
                    <p class="school-degree">${esc(school.degree)}</p>
                    <p class="school-place">${esc(school.location)}</p>
                </li>`
                    )
                    .join("")}
            </ul>
        </div>
    </section>`
}

function writingSection(posts: PostMeta[]) {
    if (posts.length === 0) return ""
    const shown = posts.slice(0, 5)
    return `
    <section class="panel" id="writing">
        <div class="shell">
            ${head(
                "06",
                "Writing",
                "Notes from taking things apart",
                "Papers and architectures rebuilt from scratch in PyTorch, written down while the details were still fresh."
            )}
            <ol class="notes">
                ${shown
                    .map(
                        (post, i) => `
                <li data-reveal>
                    <a class="note-row" href="/blog/${post.slug}/">
                        <span class="note-num mono">${pad(posts.length - i)}</span>
                        <span class="note-main">
                            <span class="note-title">${esc(post.title)}</span>
                            <span class="note-desc">${esc(post.description)}</span>
                        </span>
                        <span class="note-meta mono">
                            <time datetime="${post.date}">${formatDate(post.date)}</time>
                            <span>${post.minutes} min read</span>
                        </span>
                        <span class="note-go" aria-hidden="true">${ARROW}</span>
                    </a>
                </li>`
                    )
                    .join("")}
            </ol>
            <p class="notes-more" data-reveal>
                <a class="btn" href="/blog/">All ${posts.length} posts ${ARROW}</a>
            </p>
        </div>
    </section>`
}

function contactSection() {
    const year = new Date().getFullYear()
    return `
    <section class="stage contact" id="contact" data-stage="contact">
        <div class="stage-gap" aria-hidden="true"></div>
        <div class="shell stage-inner">
            <div class="card">
                <header class="head" data-reveal>
                    <p class="kicker mono"><span class="kicker-num">07</span>Contact</p>
                    <h2 class="title">${esc(contact.lead.replace("\n", " "))}.</h2>
                    <p class="note">${esc(contact.intro)}</p>
                </header>
                <div class="contact-actions" data-reveal>
                    <a class="btn btn-main" href="mailto:${meta.email}">${esc(meta.email)} <span class="btn-stud">${ARROW}</span></a>
                    <button class="btn" type="button" data-copy="${meta.email}">
                        <span data-copy-label>Copy address</span>
                    </button>
                </div>
                <ul class="contact-links" data-reveal>
                    ${contact.links
                        .filter(link => link.label !== "Email")
                        .map(
                            link => `
                    <li><a href="${link.href}" target="_blank" rel="noopener"><span class="mono">${esc(link.label)}</span>${esc(link.value)} ${ARROW}</a></li>`
                        )
                        .join("")}
                </ul>
            </div>
        </div>
        <footer class="foot shell mono">
            <span>© ${year} ${esc(meta.name)}</span>
            <span>${esc(meta.locationShort)} · <span data-clock data-zone="${meta.timezone}">--:--</span></span>
            <a href="#top">Back to the top</a>
        </footer>
    </section>`
}

export function renderPage(posts: PostMeta[]) {
    return `
    <a class="skip" href="#about">Skip to content</a>
    <p class="loader mono" data-loader aria-hidden="true"><span data-loader-count>0</span> / 8</p>
    <canvas class="scene" data-scene aria-hidden="true"></canvas>
    ${nav()}
    <main>
        ${heroSection()}
        ${aboutSection()}
        ${workSection()}
        ${stackSection()}
        ${projectsSection()}
        ${researchSection()}
        ${writingSection(posts)}
        ${contactSection()}
    </main>`
}
