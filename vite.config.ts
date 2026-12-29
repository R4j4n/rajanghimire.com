import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import { fileURLToPath } from "node:url"
import blog from "./scripts/blog/plugin"
import seo from "./scripts/seo/plugin"

/**
 * Source lives in site/; the build lands in dist/, which also carries the
 * static passthrough files (img/, the resume PDF) that the document shell
 * links to by absolute path. dist/ is what the VPS deploy rsyncs.
 *
 * The repo also doubles as the GitHub Pages document root, so after the build
 * scripts/publish.mjs copies index.html + assets/ back to the repo root —
 * those two are committed build output. Building into the root directly is
 * what Vite warns about, and with emptyOutDir it would delete the repo.
 *
 * The blog rides along as a plugin: content/posts/*.md become static pages
 * under dist/blog/, and the same plugin hands the app its list of posts.
 *
 * The homepage this build writes is not the one that ships: `npm run build`
 * goes on to copy the brick version over dist/index.html (see
 * bricks/vite.config.ts). The blog, robots.txt and sitemap.xml are kept.
 */
export default defineConfig({
    root: fileURLToPath(new URL("./site", import.meta.url)),
    base: "/",
    publicDir: false,
    plugins: [
        react(),
        blog({ root: fileURLToPath(new URL(".", import.meta.url)) }),
        // robots.txt + sitemap.xml, from the same post list.
        seo({ root: fileURLToPath(new URL(".", import.meta.url)) }),
    ],
    build: {
        outDir: fileURLToPath(new URL("./dist", import.meta.url)),
        emptyOutDir: true,
        assetsDir: "assets",
        target: "es2020",
    },
})
