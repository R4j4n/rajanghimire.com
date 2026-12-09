import { Arrow, Reveal, Rise, useFit, useLocalTime } from "../components/common"
import { contact, meta } from "../data"

export default function Contact() {
    const time = useLocalTime(meta.timezone)
    const external = (href: string) => href.startsWith("http")
    // The lead is set as wide as the sheet: its longest line spans the measure.
    const lines = contact.lead.split("\n")
    const { ref, size } = useFit<HTMLHeadingElement>(lines, { max: 260 })

    return (
        // The last sheet is white and stays white: `end` tells the canvas not
        // to ramp back to black at the foot of the page.
        <section className="section contact" id="contact" data-scene="contact" data-paper="end">
            <div className="shell">
                <Reveal className="head-index mono">
                    <b>06</b>
                    Contact
                </Reveal>

                <h2 className="contact-lead display" ref={ref} style={{ fontSize: size || undefined }}>
                    {lines.map((line, i) => (
                        <Rise key={line} text={line} delay={i * 160} step={30} />
                    ))}
                </h2>

                <div className="contact-body">
                    <div className="contact-main">
                <Reveal as="p" className="contact-intro" delay={120}>
                    {contact.intro}
                </Reveal>

                <Reveal delay={160}>
                    <a className="contact-mail display" href={`mailto:${meta.email}`}>
                        {meta.email}
                        <Arrow size={22} />
                    </a>
                </Reveal>

                <ul className="contact-links">
                    {contact.links.map((link, i) => (
                        <Reveal as="li" key={link.label} delay={i * 60}>
                            <a
                                className="contact-cell"
                                href={link.href}
                                target={external(link.href) ? "_blank" : undefined}
                                rel={external(link.href) ? "noreferrer noopener" : undefined}
                                download={link.href.endsWith(".pdf") ? true : undefined}
                            >
                                <span className="mono">{link.label}</span>
                                <span className="contact-value">
                                    {link.value}
                                    <Arrow />
                                </span>
                            </a>
                        </Reveal>
                    ))}
                </ul>

                <footer className="footer mono">
                    <span>
                        © {new Date().getFullYear()} {meta.name}
                    </span>
                    <span>
                        {meta.locationShort} — {time}
                    </span>
                    <span>Printed at one bit per pixel</span>
                    <a className="to-top" href="#top">
                        Back to top
                        <Arrow />
                    </a>
                </footer>
                    </div>

                    {/* Empty on purpose — the canvas fits the engraving to this
                        box. It runs off the foot of the page like a poster. */}
                    <div className="contact-slot" data-slot aria-hidden="true" />
                </div>
            </div>
        </section>
    )
}
