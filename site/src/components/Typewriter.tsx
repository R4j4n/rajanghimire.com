import { useEffect, useState } from "react"
import { usePrefersReducedMotion } from "./common"

/**
 * Types a phrase, holds, deletes it, moves to the next and loops.
 *
 * A recursive setTimeout chain rather than an interval, because typing,
 * holding and deleting each want their own delay. With reduced motion the
 * first phrase is simply shown.
 */
export default function Typewriter({
    texts,
    typeMs = 70,
    deleteMs = 35,
    holdMs = 1900,
}: {
    texts: string[]
    typeMs?: number
    deleteMs?: number
    holdMs?: number
}) {
    const reduced = usePrefersReducedMotion()
    const [shown, setShown] = useState("")
    const [index, setIndex] = useState(0)
    const [deleting, setDeleting] = useState(false)

    useEffect(() => {
        if (reduced || texts.length === 0) return
        const full = texts[index % texts.length]
        let timer: number

        if (deleting) {
            if (shown === "") {
                setDeleting(false)
                setIndex((i) => (i + 1) % texts.length)
                return
            }
            timer = window.setTimeout(() => setShown((s) => s.slice(0, -1)), deleteMs)
        } else if (shown.length < full.length) {
            timer = window.setTimeout(() => setShown(full.slice(0, shown.length + 1)), typeMs)
        } else {
            timer = window.setTimeout(() => setDeleting(true), holdMs)
        }
        return () => window.clearTimeout(timer)
    }, [shown, deleting, index, texts, reduced, typeMs, deleteMs, holdMs])

    return (
        <span className="typed">
            {/* The full list for assistive tech; the animation is decoration. */}
            <span className="sr-only">{texts.join(", ")}</span>
            <span aria-hidden="true">
                {reduced ? texts[0] : shown}
                <i className="typed-cursor" />
            </span>
        </span>
    )
}
