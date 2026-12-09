import { Marquee, Reveal, SectionHead } from "../components/common"
import { skills } from "../data"

const ALL = skills.flatMap((group) => group.items)
const HALF = Math.ceil(ALL.length / 2)

export default function Stack() {
    return (
        <section className="section stack" id="stack" data-scene="stack">
            <div className="shell">
                <SectionHead
                    index="02"
                    label="Stack"
                    title="What I build with"
                    note="Tools I reach for without looking them up. Roughly ordered by how often they end up in a repo of mine."
                />
            </div>

            {/* The portrait comes back here as a line engraving. The stage is
                a tall stretch of scroll with one screen pinned inside it:
                `data-draw` tells the canvas to stroke the rules in, then raise
                the form under them, as that stretch goes by. Scroll back up
                and the pen lifts the lines off again. */}
            <div className="stack-stage" data-draw>
                <div className="stack-pin">
                    <div className="stack-slot" data-slot aria-hidden="true" />
                    <p className="stack-plate mono" aria-hidden="true">
                        <span>Plate 02</span>
                        <span>Line engraving, one bit</span>
                        <span>Drawn by scrolling</span>
                    </p>
                    <div className="stack-ticker display" aria-hidden="true">
                        <Marquee items={ALL.slice(0, HALF)} duration={64} />
                        <Marquee items={ALL.slice(HALF)} duration={54} direction="rtl" />
                    </div>
                </div>
            </div>

            <div className="shell">
                <div className="stack-grid">
                    {skills.map((group, i) => (
                        <Reveal className="stack-col" key={group.name} delay={i * 70}>
                            <h3 className="stack-name mono">
                                <span>{group.name}</span>
                                <span>{String(group.items.length).padStart(2, "0")}</span>
                            </h3>
                            <ul className="stack-items">
                                {group.items.map((item) => (
                                    <li key={item}>{item}</li>
                                ))}
                            </ul>
                        </Reveal>
                    ))}
                </div>
            </div>
        </section>
    )
}
