export const postName = {
  id: "unique-post-id",
  title: "Your Post Title",
  category: "Training", // or other category
  excerpt: "A brief summary of your post that will appear in previews.",
  content: `
# Post Title

Main content goes here in Markdown format.

## First Heading

Your content with **bold text**, *italic text*, and more.

> Blockquote example

- Bullet point 1
- Bullet point 2

1. Numbered list item
2. Another numbered list item

![Image description](https://image-url.com)

\`\`\`
Code block example
\`\`\`
`,
  image: "https://image-url.com",
  date: "Month Day, Year",
  readTime: "X min read",
  cluster: "starting_point", // blog-system cluster (search-depth automation)
  image: "/images/cards/<post-id>/hero.webp", // generated title card (blog image system)
  ogImage: "/images/cards/<post-id>/og.png",
  cardCategory: "GETTING STARTED", // plain-words chip label for the cluster
  // 2-3 sibling post ids for internal linking (see getRelatedPosts);
  // omit and the fallback picks same-category posts automatically.
  related: [],
  featured: false,
};