import { useState } from "react"
import { Plus, Reveal, SectionHead } from "../components/common"
import { experience } from "../data"

export default function Work() {
    // The current role starts open; the rest expand on demand.
    const [open, setOpen] = useState<number | null>(0)

    return (
        <section className="section" id="work" data-scene="work" data-paper>
            <div className="shell">
                <SectionHead
                    index="01"
                    label="Work"
                    title="Where I've worked"
                    note="Four roles across two countries — research-side ML at a Kathmandu-valley product studio, then the software that two large Ontario venues run their operations on: agents, automation and real-time services."
                />

                <div className="jobs">
                    {experience.map((job, i) => {
                        const isOpen = open === i
                        return (
                            <Reveal
                                className={`job${isOpen ? " is-open" : ""}`}
                                key={`${job.company}-${job.period}`}
                                delay={i * 60}
                            >
                                <button
                                    className="job-head"
                                    onClick={() => setOpen(isOpen ? null : i)}
                                    aria-expanded={isOpen}
                                    aria-controls={`job-panel-${i}`}
                                >
                                    <span className="job-num mono">{String(i + 1).padStart(2, "0")}</span>
                                    <span className="job-co display">
                                        {job.company}
                                        {job.current ? (
                                            <span className="job-live mono">
                                                <i />
                                                Now
                                            </span>
                                        ) : null}
                                    </span>
                                    <span className="job-role">{job.role}</span>
                                    <span className="job-period mono">{job.period}</span>
                                    <span className="job-toggle" aria-hidden="true">
                                        <Plus />
                                    </span>
                                </button>

                                <div className="job-body" id={`job-panel-${i}`}>
                                    <div className="job-body-clip">
                                        <div className="job-body-inner">
                                            <ul className="bullets">
                                                {job.bullets.map((bullet, bi) => (
                                                    <li key={bi}>{bullet}</li>
                                                ))}
                                            </ul>
                                            <div className="job-aside">
                                                <span className="mono">{job.location}</span>
                                                <div className="chips">
                                                    {job.stack.map((tag) => (
                                                        <span className="chip mono" key={tag}>
                                                            {tag}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </Reveal>
                        )
                    })}
                </div>
            </div>
        </section>
    )
}
