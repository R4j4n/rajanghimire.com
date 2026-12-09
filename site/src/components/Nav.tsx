import { useEffect, useState } from "react"
import { meta, nav } from "../data"
import { Arrow, useLocalTime } from "./common"

export default function Nav() {
    const [open, setOpen] = useState(false)
    const [active, setActive] = useState("")
    const time = useLocalTime(meta.timezone)

    // Highlight whichever section owns the middle of the viewport.
    useEffect(() => {
        const sections = nav
            .map((n) => document.getElementById(n.id))
            .filter((el): el is HTMLElement => Boolean(el))
        if (!sections.length) return

        const io = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    if (entry.isIntersecting) setActive(entry.target.id)
                    else setActive((id) => (id === entry.target.id ? "" : id))
                }
            },
            { rootMargin: "-45% 0px -50% 0px" }
        )
        sections.forEach((s) => io.observe(s))
        return () => io.disconnect()
    }, [])

    useEffect(() => {
        document.body.classList.toggle("is-locked", open)
        if (!open) return
        const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false)
        window.addEventListener("keydown", onKey)
        return () => {
            window.removeEventListener("keydown", onKey)
            document.body.classList.remove("is-locked")
        }
    }, [open])

    return (
        <>
            <nav className="nav" aria-label="Primary">
                <div className="shell nav-inner mono">
                    <a className="nav-mark" href="#top" aria-label="Back to top">
                        <i />
                        {meta.name}
                    </a>

                    <ul className="nav-links">
                        {nav.map((item) => (
                            <li key={item.id}>
                                <a
                                    className={`nav-link${active === item.id ? " is-active" : ""}`}
                                    href={`#${item.id}`}
                                >
                                    <sup>{item.index}</sup>
                                    {item.label}
                                </a>
                            </li>
                        ))}
                    </ul>

                    <div className="nav-side">
                        <span className="nav-clock">TOR {time}</span>
                        <a className="nav-cta" href={meta.resume} download>
                            Résumé
                            <Arrow />
                        </a>
                        <button
                            className={`nav-burger${open ? " is-open" : ""}`}
                            onClick={() => setOpen((v) => !v)}
                            aria-expanded={open}
                            aria-controls="nav-sheet"
                            aria-label={open ? "Close menu" : "Open menu"}
                        >
                            <span />
                            <span />
                        </button>
                    </div>
                </div>
            </nav>

            {/* Outside the blended layers on purpose: this one has to cover. */}
            <div className={`sheet${open ? " is-open" : ""}`} id="nav-sheet" inert={!open}>
                <ul>
                    {nav.map((item) => (
                        <li key={item.id}>
                            <a className="sheet-link display" href={`#${item.id}`} onClick={() => setOpen(false)}>
                                <span className="mono">{item.index}</span>
                                {item.label}
                            </a>
                        </li>
                    ))}
                </ul>
                <div className="sheet-foot mono">
                    <span>
                        {meta.location} — {time}
                    </span>
                    <a href={meta.resume} download>
                        Résumé
                    </a>
                </div>
            </div>
        </>
    )
}
