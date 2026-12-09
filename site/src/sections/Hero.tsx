import { useEffect, useState } from "react"
import Typewriter from "../components/Typewriter"
import { Arrow, Rise, useFit } from "../components/common"
import { hero, meta } from "../data"

export default function Hero({ started }: { started: boolean }) {
    const [vh, setVh] = useState(() => (typeof window === "undefined" ? 900 : window.innerHeight))
    useEffect(() => {
        const onResize = () => setVh(window.innerHeight)
        window.addEventListener("resize", onResize)
        return () => window.removeEventListener("resize", onResize)
    }, [])

    // Both lines share one size: whatever makes the longer word span the
    // measure, capped so two lines never push the copy below the fold.
    const { ref, size } = useFit<HTMLHeadingElement>(meta.lastName, { max: vh * 0.27 })

    return (
        <section className={`hero${started ? " is-in" : ""}`} id="top" data-scene="hero">
            <div className="shell hero-inner">
                <div className="hero-top mono">
                    <span className="hero-badge">
                        <i />
                        {hero.badge}
                    </span>
                    <span>{meta.location}</span>
                    <span className="hero-top-title">{meta.title}</span>
                </div>

                <h1
                    className="hero-name display"
                    ref={ref}
                    style={{ fontSize: size || undefined, visibility: size ? "visible" : "hidden" }}
                >
                    {/* The name once, as a name, for screen readers and
                        crawlers; the two set lines below are decoration. */}
                    <span className="sr-only">{meta.name}</span>
                    <Rise text={meta.firstName} play={started} step={46} silent />
                    <Rise text={meta.lastName} play={started} delay={170} step={46} silent />
                </h1>

                {/* Empty on purpose — the canvas fits the portrait to this box.
                    Absolutely placed against .hero on wide screens; in the
                    flow, between the name and the copy, on narrow ones. */}
                <div className="hero-slot" data-slot aria-hidden="true" />

                <div className="hero-bottom">
                    <p className="hero-role">
                        <span className="mono">Currently</span>
                        <Typewriter texts={hero.roles} />
                    </p>
                    <p className="hero-desc">{hero.description}</p>
                    <div className="hero-actions">
                        <a className="btn btn-solid" href="#work">
                            View the work
                        </a>
                        <a className="btn" href={`mailto:${meta.email}`}>
                            Get in touch
                            <Arrow />
                        </a>
                    </div>
                </div>

                <div className="hero-foot mono">
                    <span className="hero-scroll">Scroll</span>
                    <span>Move the cursor. Click the page.</span>
                </div>
            </div>
        </section>
    )
}
