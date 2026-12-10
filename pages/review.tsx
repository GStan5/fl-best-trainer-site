import Head from "next/head";
import { useEffect } from "react";
import { GOOGLE_REVIEW_URL } from "../lib/emailTemplate";

// Branded review redirect (Gavin 2026-12-10): flbesttrainer.com/review
// is the one link we say out loud, print, and put on QR codes. It lands
// on the Google review form; the destination lives in ONE config place
// (GOOGLE_REVIEW_URL in lib/emailTemplate.ts), so if Google ever changes
// it, every printed card keeps working after a one-line swap.
//
// The page renders briefly so the visit registers as a pageview in
// Vercel Analytics (cookieless, runs on every page via _app) before the
// redirect fires — that is how taps on the link get counted. No login,
// no extra tap: the redirect is automatic, with a plain fallback link
// if JavaScript is off or slow.
export default function ReviewRedirect() {
  useEffect(() => {
    const t = setTimeout(() => {
      window.location.replace(GOOGLE_REVIEW_URL);
    }, 600);
    return () => clearTimeout(t);
  }, []);

  return (
    <>
      <Head>
        <title>Leave a review — FL Best Trainer</title>
        <meta name="robots" content="noindex" />
        <meta
          httpEquiv="refresh"
          content={`2;url=${GOOGLE_REVIEW_URL}`}
        />
      </Head>
      <main
        style={{
          minHeight: "60vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          padding: "2rem 1rem",
          gap: "1rem",
        }}
      >
        <p style={{ fontSize: "1.125rem" }}>
          Taking you to Google to leave a review…
        </p>
        <p>
          If nothing happens,{" "}
          <a href={GOOGLE_REVIEW_URL} style={{ textDecoration: "underline" }}>
            tap here to leave your review
          </a>
          .
        </p>
      </main>
    </>
  );
}
