import { useCallback, useState } from "react"
import Halftone, { ScreenPanel } from "./halftone/Halftone"
import Preloader from "./components/Preloader"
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
    // `started` holds the hero's type back until the curtain is on its way
    // out, so the entrance is not spent behind the preloader.
    const [started, setStarted] = useState(false)
    const onDone = useCallback(() => setStarted(true), [])

    return (
        <>
            <Preloader onDone={onDone} />

            <Halftone />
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
