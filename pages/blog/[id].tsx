import Head from "next/head";
import { useRef, useState } from "react";
import { useRouter } from "next/router";
import Layout from "@/components/shared/Layout";
import BlogPostView from "@/components/blog/BlogPostView";
import { getAllPosts, getPostById } from "../../utils/markdown";
import { PERSON_ID, BUSINESS_ID } from "@/components/shared/SchemaMarkup";

// A post's own modified date, when its data provides one. Posts may carry
// it as `dateModified`, `updated`, or `modified`; none do today.
function rawModifiedDate(post) {
  return post.dateModified || post.updated || post.modified || undefined;
}

function toISO(value) {
  if (!value) return undefined;
  const parsed = new Date(value);
  return isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

const SITE = "https://www.flbesttrainer.com";

function absoluteImage(image) {
  if (!image) return undefined;
  return image.startsWith("http") ? image : `${SITE}${image}`;
}

// One real page per blog post, so each post has its own URL Google can
// index. The body is server-rendered here (no on-demand fetch), with
// Article schema and a canonical URL. The /blog list still opens posts
// in-page; these pages are what search engines and shared links land on.
export default function BlogPostPage({ post }) {
  const router = useRouter();
  const blogContentRef = useRef(null);
  const [isFocusMode, setIsFocusMode] = useState(false);

  const postUrl = `${SITE}/blog/${post.id}`;
  const parsedDate = new Date(post.date);
  const dateISO = isNaN(parsedDate.getTime())
    ? undefined
    : parsedDate.toISOString();
  const imageUrl = absoluteImage(post.ogImage || post.image);
  const modifiedISO = toISO(rawModifiedDate(post));
  const dateModifiedISO = modifiedISO || dateISO;

  const schema = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: post.title,
    description: post.excerpt || "",
    ...(imageUrl ? { image: imageUrl } : {}),
    author: {
      "@type": "Person",
      "@id": PERSON_ID,
      name: "Gavin Stanifer",
      url: `${SITE}/about`,
      jobTitle: "NASM Certified Personal Trainer",
      knowsAbout: [
        "Strength training for adults over 50",
        "Balance training",
        "Bone density",
        "Corrective exercise",
      ],
    },
    publisher: {
      "@type": "Organization",
      "@id": BUSINESS_ID,
      name: "FL Best Trainer",
      logo: {
        "@type": "ImageObject",
        url: `${SITE}/images/logo.png`,
      },
    },
    ...(dateISO ? { datePublished: dateISO } : {}),
    // Real dateModified: the post's own modified/updated date when its
    // data provides one, falling back to datePublished when none exists
    // (no post carries one today, so served output is unchanged).
    ...(dateModifiedISO ? { dateModified: dateModifiedISO } : {}),
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": postUrl,
    },
  };

  return (
    <Layout>
      <Head>
        <link rel="canonical" href={postUrl} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
        />
      </Head>

      <main>
        <section className="pt-32 pb-20 bg-gradient-to-b from-black to-navy relative">
          <div className="container px-4 sm:px-6 lg:px-8 mx-auto">
            <BlogPostView
              selectedPost={post}
              handleClosePost={() => router.push("/blog")}
              blogContentRef={blogContentRef}
              toggleFocusMode={() => setIsFocusMode((v) => !v)}
              isFocusMode={isFocusMode}
              standalone
            />
          </div>
        </section>
      </main>
    </Layout>
  );
}

export async function getStaticPaths() {
  const paths = getAllPosts().map((post) => ({
    params: { id: post.id },
  }));

  return {
    paths,
    fallback: false,
  };
}

export async function getStaticProps({ params }) {
  const post = getPostById(params.id);

  if (!post) {
    return { notFound: true };
  }

  // Attach an ISO published date so the article meta in BlogPostView is a
  // real ISO value, not the display string.
  const parsedDate = new Date(post.date);
  const dateISO = isNaN(parsedDate.getTime())
    ? undefined
    : parsedDate.toISOString();

  // BlogPostView shows an "Updated" line off post.dateModified, so only
  // pass one through when the post carries a real modified date that is
  // distinct from its published date; otherwise drop any such field.
  const modifiedRaw = rawModifiedDate(post);
  const modifiedISO = toISO(modifiedRaw);
  const out = { ...post };
  delete out.dateModified;
  delete out.updated;
  delete out.modified;
  if (modifiedRaw && modifiedISO && modifiedISO !== dateISO) {
    out.dateModified = modifiedRaw;
  }

  return {
    props: {
      post: dateISO ? { ...out, dateISO } : out,
    },
  };
}
