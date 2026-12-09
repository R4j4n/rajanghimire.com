import posts from "virtual:posts"
import { Arrow, Reveal, SectionHead } from "../components/common"
import "./Writing.css"

/** How many posts the homepage shows before handing over to /blog/. */
const SHOWN = 5

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** 2023-10-07 → 07 Oct 2023, without a detour through the local time zone. */
function formatDate(iso: string) {
    const [year, month, day] = iso.split("-")
    const name = MONTHS[Number(month) - 1]
    return name ? `${day} ${name} ${year}` : iso
}

const pad = (n: number) => String(n).padStart(2, "0")

/**
 * The posts themselves are static pages under /blog/, built from
 * content/posts by scripts/blog/plugin.ts — these rows are plain links out
 * of the app, not routes inside it.
 */
export default function Writing() {
    if (posts.length === 0) return null

    return (
        <section className="section" id="writing" data-scene="writing">
            <div className="shell">
                <SectionHead
                    index="05"
                    label="Writing"
                    title="Notes from the build"
                    note="Papers and architectures rebuilt from scratch in PyTorch — LLaMA, LoRA, KV caching, quantization, segmentation — and written down while the details were still fresh."
                />

                <ol className="posts">
                    {posts.slice(0, SHOWN).map((post, i) => (
                        <Reveal as="li" key={post.slug} delay={i * 60}>
                            <a className="post-row" href={`/blog/${post.slug}/`}>
                                <span className="post-num mono">{pad(posts.length - i)}</span>

                                <span className="post-main">
                                    <span className="post-title display">{post.title}</span>
                                    <span className="post-meta mono">
                                        <time dateTime={post.date}>{formatDate(post.date)}</time>
                                        <span>{post.minutes} min read</span>
                                    </span>
                                </span>

                                <span className="post-copy">
                                    <span className="post-desc">{post.description}</span>
                                    <span className="post-tags mono">{post.tags.join(" · ")}</span>
                                </span>

                                <span className="post-go">
                                    <Arrow size={16} />
                                </span>
                            </a>
                        </Reveal>
                    ))}
                </ol>

                <Reveal className="posts-more">
                    <a className="btn" href="/blog/">
                        All writing
                        <sup>{pad(posts.length)}</sup>
                        <Arrow />
                    </a>
                </Reveal>
            </div>
        </section>
    )
}
