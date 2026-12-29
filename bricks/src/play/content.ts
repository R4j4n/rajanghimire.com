/**
 * The parts of the site the games hand over as they go, as markup. Copy comes
 * from site/src/data.ts, the same source the homepage reads, so the game can
 * never say something the site does not.
 */
import { about, contact, experience, meta, projects, publications, stats } from "../../../site/src/data"
import type { PostMeta } from "../page"

export const esc = (text: string) =>
    text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

export const ARROW =
    '<svg class="arrow" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3 11 11 3M11 3H5M11 3v6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'

export const NEXT =
    '<svg class="arrow arrow-next" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M2 7h10M12 7 8 3M12 7l-4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'

/** A section of the site, opened by finishing a level. */
const unlocked = (label: string, href: string, body: string) => `
    <section class="unlock">
        <header class="unlock-head">
            <p class="unlock-label mono"><span class="unlock-dot" aria-hidden="true"></span>Unlocked · ${esc(label)}</p>
            <a class="unlock-link mono" href="${href}">On the site ${ARROW}</a>
        </header>
        ${body}
    </section>`

export const aboutSection = () =>
    unlocked(
        "About",
        "/#about",
        `<h3 class="unlock-lead">${esc(about.lead)}</h3>
        <p class="unlock-text">${esc(about.body[0])}</p>
        <ul class="unlock-stats">
            ${stats.map(stat => `<li><b>${esc(stat.value)}</b><span class="mono">${esc(stat.label)}</span></li>`).join("")}
        </ul>`
    )

const roles = () => `
    <ul class="roles">
        ${experience
            .map(
                job => `
            <li>
                <details>
                    <summary>
                        <span class="role-co">${esc(job.company)}</span>
                        <span class="role-title">${esc(job.role)}</span>
                        <span class="role-period mono">${esc(job.period)}</span>
                    </summary>
                    <ul class="role-bullets">${job.bullets.map(bullet => `<li>${esc(bullet)}</li>`).join("")}</ul>
                </details>
            </li>`
            )
            .join("")}
    </ul>`

export const workSection = () => unlocked("Work", "/#work", roles())

const projectList = () => `
    <ul class="items">
        ${projects
            .map(
                project => `
            <li>
                <p class="item-title">${esc(project.title)}<span class="mono">${esc(project.period)}</span></p>
                <p class="item-text">${esc(project.summary)}</p>
            </li>`
            )
            .join("")}
    </ul>`

const paperList = () => `
    <ul class="items">
        ${publications
            .map(
                paper => `
            <li>
                <p class="item-title">${esc(paper.title)}<span class="mono">${esc(paper.year)}</span></p>
                <p class="item-text">${esc(paper.venue)} · ${esc(paper.details)}</p>
            </li>`
            )
            .join("")}
    </ul>`

const postList = (posts: PostMeta[]) => `
    <ul class="items">
        ${posts
            .slice(0, 4)
            .map(
                post => `
            <li>
                <a class="item-title" href="/blog/${post.slug}/">${esc(post.title)}<span class="mono">${post.minutes} min</span></a>
                <p class="item-text">${esc(post.description)}</p>
            </li>`
            )
            .join("")}
    </ul>`

/** Everything, for the end of the game: one row per section, opened on demand. */
export function fullSite(posts: PostMeta[]) {
    const row = (label: string, count: string, href: string, body: string, open = false) => `
        <details class="shelf"${open ? " open" : ""}>
            <summary><span>${esc(label)}</span><span class="mono">${esc(count)}</span></summary>
            <div class="shelf-body">
                ${body}
                <a class="unlock-link mono" href="${href}">${esc(label)} on the site ${ARROW}</a>
            </div>
        </details>`
    return `
    <div class="shelves">
        ${row("Work", `${experience.length} roles`, "/#work", roles(), true)}
        ${row("Projects", `${projects.length} builds`, "/#projects", projectList())}
        ${row("Research", `${publications.length} papers`, "/#research", paperList())}
        ${posts.length ? row("Writing", `${posts.length} posts`, "/blog/", postList(posts)) : ""}
    </div>
    <p class="unlock-text">${esc(contact.intro)}</p>`
}

/** The site in six parts, in the order a game opens them. */
export function sections(posts: PostMeta[]): { label: string; href: string; html: string }[] {
    return [
        {
            label: "About",
            href: "/#about",
            html: `<h3 class="unlock-lead">${esc(about.lead)}</h3>
                <p class="unlock-text">${esc(about.body[0])}</p>
                <ul class="unlock-stats">
                    ${stats.map(stat => `<li><b>${esc(stat.value)}</b><span class="mono">${esc(stat.label)}</span></li>`).join("")}
                </ul>`,
        },
        { label: "Work", href: "/#work", html: roles() },
        { label: "Projects", href: "/#projects", html: projectList() },
        { label: "Research", href: "/#research", html: paperList() },
        { label: "Writing", href: "/blog/", html: postList(posts) },
        {
            label: "Contact",
            href: "/#contact",
            html: `<p class="unlock-text">${esc(contact.intro)}</p>
                <div class="play-actions">
                    <a class="btn btn-main" href="mailto:${meta.email}">${esc(meta.email)} <span class="btn-stud">${ARROW}</span></a>
                    <a class="btn" href="${meta.resume}" target="_blank" rel="noopener">Résumé ${ARROW}</a>
                </div>`,
        },
    ]
}

export const site = { name: meta.name, email: meta.email, resume: meta.resume }
