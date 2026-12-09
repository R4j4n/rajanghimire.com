import { Reveal } from "../components/common"
import { about, stats } from "../data"

export default function About() {
    return (
        <section className="about" id="about" data-scene="about">
            <div className="shell about-grid">
                <figure className="about-figure">
                    <div className="about-slot" data-slot aria-hidden="true" />
                    <figcaption className="mono">{about.figure}</figcaption>
                </figure>

                <div className="about-copy">
                    <Reveal className="head-index mono">
                        <b>00</b>
                        About
                    </Reveal>

                    <Reveal as="p" className="about-lead display" delay={60}>
                        {about.lead}
                    </Reveal>

                    <div className="about-body">
                        {about.body.map((paragraph, i) => (
                            <Reveal as="p" key={i} delay={80 + i * 80}>
                                {paragraph}
                            </Reveal>
                        ))}
                    </div>

                    <ul className="stats">
                        {stats.map((stat, i) => (
                            <Reveal as="li" className="stat" key={stat.label} delay={i * 70}>
                                <div className="stat-value display">{stat.value}</div>
                                <div className="stat-label mono">{stat.label}</div>
                            </Reveal>
                        ))}
                    </ul>
                </div>
            </div>
        </section>
    )
}
