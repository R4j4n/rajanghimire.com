/** Provided by scripts/blog/plugin.ts — the front matter of content/posts. */
declare module "virtual:posts" {
    export type PostMeta = {
        slug: string
        title: string
        /** ISO date, YYYY-MM-DD. */
        date: string
        description: string
        tags: string[]
        /** Reading time in minutes. */
        minutes: number
    }
    const posts: PostMeta[]
    export default posts
}
