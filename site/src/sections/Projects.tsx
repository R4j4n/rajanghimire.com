import { useState } from "react"
import { Arrow, Reveal, SectionHead } from "../components/common"
import { projects } from "../data"

const TABS = [
    { id: "software", label: "Software" },
    { id: "engineering", label: "Engineering" },
] as const

export default function Projects() {
    const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("software")
    const shown = projects.filter((p) => p.kind === tab)

    return (
        <section className="section" id="projects" data-scene="projects" data-paper>
            <div className="shell">
                <SectionHead
                    index="03"
                    label="Projects"
                    title="Things I've built"
                    note="Two halves of the same habit. The software column is models and pipelines — OCR, captioning, text-to-visualization. The engineering column is the systems software around them: agents, fleet services and anything that has to keep running unattended."
                />

                <Reveal>
                    <div className="tabs mono" role="tablist" aria-label="Project categories">
                        {TABS.map((t) => (
                            <button
                                key={t.id}
                                role="tab"
                                aria-selected={tab === t.id}
                                className={`tab${tab === t.id ? " is-active" : ""}`}
                                onClick={() => setTab(t.id)}
                            >
                                {t.label}
                                <sup>{String(projects.filter((p) => p.kind === t.id).length).padStart(2, "0")}</sup>
                            </button>
                        ))}
                    </div>
                </Reveal>

                {/* Keyed by tab so the list re-enters when it changes. */}
                <div className="projects" key={tab}>
                    {shown.map((project, i) => (
                        <article
                            className="project"
                            key={project.title}
                            style={{ ["--delay" as any]: `${i * 70}ms` }}
                        >
                            <span className="project-num mono">{String(i + 1).padStart(2, "0")}</span>

                            <div className="project-main">
                                <h3 className="project-title display">{project.title}</h3>
                                <span className="project-period mono">{project.period}</span>
                            </div>

                            <div className="project-copy">
                                <p className="project-summary">{project.summary}</p>
                                <ul className="bullets">
                                    {project.bullets.map((bullet, bi) => (
                                        <li key={bi}>{bullet}</li>
                                    ))}
                                </ul>
                                <div className="chips">
                                    {project.tags.map((tag) => (
                                        <span className="chip mono" key={tag}>
                                            {tag}
                                        </span>
                                    ))}
                                </div>

                                {project.link ? (
                                    <a
                                        className="btn"
                                        style={{ marginTop: 22 }}
                                        href={project.link}
                                        target="_blank"
                                        rel="noreferrer noopener"
                                    >
                                        View project
                                        <Arrow />
                                    </a>
                                ) : null}
                            </div>
                        </article>
                    ))}
                </div>
            </div>
        </section>
    )
}
