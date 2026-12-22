// S-B7 (preview) — the friend-facing landing a referred friend's
// click lands on: who sent them, and the $10 thank-you WITH its
// two conditions, in the same view as the amount, before any
// account creation is asked. Reached as /friend?code=<code>.

import { useEffect, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import ProductChrome from "../../components/shared/ProductChrome";
import { T } from "../../components/shared/design";

interface Landing { referrer_first_name: string; amount: number; conditions: string[]; headline: string }

export default function FriendLandingPage() {
  const [landing, setLanding] = useState<Landing | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("code") ?? "";
    fetch(`/api/friend-landing?code=${encodeURIComponent(code)}`)
      .then(async (res) => {
        if (!res.ok) { setMissing(true); return; }
        setLanding(await res.json());
      })
      .catch(() => setMissing(true));
  }, []);

  return (
    <ProductChrome>
    <div style={{ maxWidth: 760, margin: "0 auto", padding: "0 16px 64px", fontFamily: T.fontBody, color: T.ink, fontSize: 18, lineHeight: 1.55 }}>
      <Head><title>A friend sent you — FL Best Trainer</title><meta name="robots" content="noindex" /></Head>
      {missing && <p>That link doesn&rsquo;t match anyone on our side. You can still <Link href="/guide">start with the free 7-day guide</Link> — no account, no card.</p>}
      {landing && (
        <>
          <h1>{landing.headline}</h1>
          <p>{landing.referrer_first_name} trains with FL Best Trainer and thought of you.</p>
          <p><strong>The ${landing.amount} thank-you:</strong> if this turns into something for you,
            you each get ${landing.amount} of credit. Two things about it, plainly:</p>
          <ul>
            {landing.conditions.map((c) => <li key={c}>{c}</li>)}
          </ul>
          <p><Link href="/guide">Start with the free 7-day guide</Link> — no account, no card.</p>
        </>
      )}
    </div>
    </ProductChrome>
  );
}
