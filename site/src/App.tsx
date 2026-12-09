import { useCallback, useState } from "react"
import Halftone, { ScreenPanel } from "./halftone/Halftone"
import Nav from "./components/Nav"
import Hero from "./sections/Hero"
import About from "./sections/About"
import Work from "./sections/Work"
import Stack from "./sections/Stack"
import Projects from "./sections/Projects"
import Research from "./sections/Research"
import Writing from "./sections/Writing"
import Contact from "./sections/Contact"

export default function App() {
    // The canvas opens on a handful of enormous dots and resolves into the
    // portrait; `started` flips part-way through so the type arrives into a
    // picture rather than ahead of it.
    const [started, setStarted] = useState(false)
    const onReady = useCallback(() => setStarted(true), [])

    return (
        <>
            <Halftone onReady={onReady} />
            <Nav />

            <main className="page">
                <Hero started={started} />
                <About />
                <Work />
                <Stack />
                <Projects />
                <Research />
                <Writing />
                <Contact />
            </main>

            <ScreenPanel />
        </>
    )
}
