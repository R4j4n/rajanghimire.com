import { StrictMode } from "react"
import { createRoot, hydrateRoot } from "react-dom/client"
import App from "./App"
import "./styles.css"

const root = document.getElementById("root")!
const app = (
    <StrictMode>
        <App />
    </StrictMode>
)

// A build ships the page pre-rendered (scripts/prerender.mjs), so there the
// markup is adopted; in dev the root is empty and the app mounts from scratch.
if (root.firstElementChild) hydrateRoot(root, app)
else createRoot(root).render(app)
