import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"

/** Fades + lifts children the first time they enter the viewport. */
export function Reveal({
    children,
    delay = 0,
    as: Tag = "div",
    className = "",
    style,
    ...rest
}: {
    children: ReactNode
    delay?: number
    as?: any
    className?: string
    style?: CSSProperties
    [key: string]: any
}) {
    const ref = useRef<HTMLElement | null>(null)
    const [seen, setSeen] = useState(false)

    useEffect(() => {
        const el = ref.current
        if (!el) return
        const io = new IntersectionObserver(
            ([entry]) => {
                if (entry?.isIntersecting) {
                    setSeen(true)
                    io.disconnect()
                }
            },
            { threshold: 0.12, rootMargin: "0px 0px -8% 0px" }
        )
        io.observe(el)
        return () => io.disconnect()
    }, [])

    return (
        <Tag
            ref={ref as any}
            className={`reveal${seen ? " is-in" : ""}${className ? ` ${className}` : ""}`}
            // Merged, not spread over: a caller-supplied `style` must not
            // clobber the stagger variable.
            style={{ ["--delay" as any]: `${delay}ms`, ...style }}
            {...rest}
        >
            {children}
        </Tag>
    )
}

/**
 * Display type that rises out of a clipped line, one letter after another.
 * `play` holds it down until the caller is ready (the hero waits for the
 * portrait); without it, the line plays when it scrolls into view.
 */
export function Rise({
    text,
    play,
    delay = 0,
    step = 34,
    className = "",
    silent = false,
}: {
    text: string
    play?: boolean
    delay?: number
    step?: number
    className?: string
    /** Leave out the readable copy — the caller supplies its own. */
    silent?: boolean
}) {
    const ref = useRef<HTMLSpanElement | null>(null)
    const [seen, setSeen] = useState(false)

    useEffect(() => {
        if (play !== undefined) return
        const el = ref.current
        if (!el) return
        const io = new IntersectionObserver(
            ([entry]) => {
                if (entry?.isIntersecting) {
                    setSeen(true)
                    io.disconnect()
                }
            },
            { threshold: 0.3 }
        )
        io.observe(el)
        return () => io.disconnect()
    }, [play])

    const on = play ?? seen
    let n = 0

    return (
        <span ref={ref} className={`rise${on ? " is-in" : ""}${className ? ` ${className}` : ""}`}>
            {/* One readable copy for assistive tech; the letters are decoration. */}
            {/* The space keeps the two copies apart for anything reading the
                markup as text (a crawler sees "Title Title", not
                "TitleTitle"); at the start of a line it takes up no room. */}
            {silent ? null : <span className="sr-only">{text}</span>}
            {silent ? null : " "}
            <span aria-hidden="true">
                {text.split(" ").map((word, wi) => (
                    // Words are the clipping boxes, so a long title still wraps.
                    <span key={wi}>
                        {wi > 0 ? " " : null}
                        <span className="rise-word">
                            {Array.from(word).map((ch, ci) => (
                                <span
                                    className="rise-ch"
                                    key={ci}
                                    style={{ ["--delay" as any]: `${delay + n++ * step}ms` }}
                                >
                                    {ch}
                                </span>
                            ))}
                        </span>
                    </span>
                ))}
            </span>
        </span>
    )
}

/**
 * Solves for the font size at which the widest of `samples` exactly fills the
 * element's width, in whatever face the stylesheet gives it. Measured in the
 * DOM rather than on a canvas so the variable font's width and weight axes
 * are the real ones.
 */
export function useFit<T extends HTMLElement>(samples: string | string[], { max = 420 }: { max?: number } = {}) {
    const ref = useRef<T | null>(null)
    const [size, setSize] = useState(0)
    const key = Array.isArray(samples) ? samples.join("\n") : samples

    useLayoutEffect(() => {
        const el = ref.current
        if (!el) return

        const probes = key.split("\n").map((sample) => {
            const probe = document.createElement("span")
            probe.textContent = sample
            probe.setAttribute("aria-hidden", "true")
            // Parked off the left edge: a 100px probe in the flow would widen
            // the page, and on phones that widens the layout viewport itself.
            probe.style.cssText =
                "position:fixed;left:-99999px;top:0;visibility:hidden;pointer-events:none;white-space:nowrap;font-size:100px;"
            el.appendChild(probe)
            return probe
        })

        const measure = () => {
            // Tracking is set in em but inherits as px at the parent's size;
            // restate it in em so it scales with the probe's own 100px.
            const style = getComputedStyle(el)
            const tracking = parseFloat(style.letterSpacing) / parseFloat(style.fontSize)
            let natural = 0
            for (const probe of probes) {
                probe.style.letterSpacing = Number.isFinite(tracking) ? `${tracking}em` : "normal"
                natural = Math.max(natural, probe.getBoundingClientRect().width)
            }
            const room = el.clientWidth
            // A hair under, so rounding never tips the line into wrapping.
            if (natural > 0 && room > 0) setSize(Math.min(max, (room / natural) * 99))
        }

        measure()
        const ro = new ResizeObserver(measure)
        ro.observe(el)
        // The fallback face has different widths; measure again once the real
        // one is in.
        ;(document as any).fonts?.ready?.then(measure)

        return () => {
            ro.disconnect()
            probes.forEach((probe) => probe.remove())
        }
    }, [key, max])

    return { ref, size }
}

/** The small ↗ used on every outbound link and button. */
export function Arrow({ size = 11 }: { size?: number }) {
    return (
        <svg className="arrow" width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M3 9L9 3M9 3H4M9 3V8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
        </svg>
    )
}

export function Plus({ size = 14 }: { size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M6 1V11M1 6H11" stroke="currentColor" strokeWidth="1.4" />
        </svg>
    )
}

/** Section header: mono index, then an oversized title. */
export function SectionHead({
    index,
    label,
    title,
    note,
}: {
    index: string
    label: string
    title: string
    note?: ReactNode
}) {
    return (
        <header className="head">
            <Reveal className="head-index mono">
                <b>{index}</b>
                {label}
            </Reveal>
            <h2 className="head-title display">
                <Rise text={title} step={22} />
            </h2>
            {note ? (
                <Reveal as="p" className="head-note" delay={120}>
                    {note}
                </Reveal>
            ) : null}
        </header>
    )
}

/**
 * Infinite ticker. The item list is rendered twice inside a track that
 * translates a full -100%, so the seam is never visible.
 */
export function Marquee({
    items,
    duration = 44,
    direction = "ltr",
    className = "",
}: {
    items: string[]
    duration?: number
    direction?: "ltr" | "rtl"
    className?: string
}) {
    const row = (key: string) => (
        <div className="marquee-track" key={key} aria-hidden={key === "b"}>
            {items.map((item, i) => (
                <span className="marquee-item" key={`${item}-${i}`}>
                    {item}
                </span>
            ))}
        </div>
    )
    return (
        <div
            className={`marquee${className ? ` ${className}` : ""}`}
            data-dir={direction}
            style={{ ["--dur" as any]: `${duration}s` }}
        >
            {row("a")}
            {row("b")}
        </div>
    )
}

/** Wall-clock in a given IANA zone, ticking once a second. */
export function useLocalTime(timeZone: string) {
    // Empty until mounted: the page is pre-rendered at build time, and a
    // clock read there would be baked into the HTML and mismatch on hydration.
    const [now, setNow] = useState<Date | null>(null)
    useEffect(() => {
        setNow(new Date())
        const id = window.setInterval(() => setNow(new Date()), 1000)
        return () => window.clearInterval(id)
    }, [])
    if (!now) return ""
    try {
        return new Intl.DateTimeFormat("en-GB", {
            timeZone,
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false,
        }).format(now)
    } catch {
        return ""
    }
}

/** True when the visitor has asked the OS for reduced motion. */
export function usePrefersReducedMotion() {
    const [reduced, setReduced] = useState(false)
    useEffect(() => {
        const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
        const sync = () => setReduced(mq.matches)
        sync()
        mq.addEventListener("change", sync)
        return () => mq.removeEventListener("change", sync)
    }, [])
    return reduced
}
