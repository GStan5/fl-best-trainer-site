import React, { useLayoutEffect, useRef, useState } from "react";
import styles from "./BlogTitleCard.module.css";

// The Daily Rep title card rendered as real HTML text (2026-12-10).
// Replaces the generated card IMAGE on every displayed surface (blog
// grid, featured slot, post hero, sidebar tooltip): the card is just
// text, so the browser renders it at native sharpness at every size.
// The generated images still exist for og:image / twitter meta, which
// require an image file — see BlogPostView's <Head> and the SEO props.
//
// Title fit (font size + line breaks per post) is the exact output of
// the card generator's fit algorithm (scripts/generate-title-cards.py,
// hero variant: start 104, step -2, floor 50, wrap at 1076 design px,
// max 3 lines, max title height 287) run in Chromium — so the DOM card
// wraps identically to the generated card. Posts added later fall back
// to the same algorithm run at runtime (canvas measure; Liberation
// Sans and Arial are metric-identical).
const TITLE_FIT = {
  "arthritis-or-joint-pain-should-i-still-exercise": {
    size: 82,
    lines: ["I have arthritis or joint pain.", "Should I still exercise?"],
  },
  "farmer-carries-every-class": {
    size: 100,
    lines: ["Why do you do farmer", "carries in every class?"],
  },
  "hip-or-knee-replacement-can-i-lift-weights": {
    size: 78,
    lines: ["I've had a hip or knee", "replacement. Can I lift", "weights?"],
  },
  "how-many-days-a-week-lift-weights-over-50": {
    size: 78,
    lines: ["How many days a week", "should someone over 50 lift", "weights?"],
  },
  "never-lifted-weights-where-to-start": {
    size: 92,
    lines: ["I've never lifted weights.", "Where do I even start?"],
  },
  "osteoporosis-weight-lifting": {
    size: 78,
    lines: ["My doctor said", "weight-bearing exercise.", "What does that mean?"],
  },
  "slow-down-form-first-after-50": {
    size: 104,
    lines: ["Should I lift slow or", "fast after 50?"],
  },
  "too-late-to-start": {
    size: 104,
    lines: ["Can I start lifting", "weights in my 70s?"],
  },
  "walking-weight-lifting": {
    size: 104,
    lines: ["Is walking enough", "exercise after 50?"],
  },
  "will-lifting-weights-make-me-bulky": {
    size: 104,
    lines: ["Will lifting weights", "make me bulky?"],
  },
};

// Same cluster -> chip map as the generator (posts normally carry
// cardCategory directly; this is only a fallback).
const CLUSTER_CHIP = {
  safety_permission: "SAFETY FIRST",
  starting_point: "GETTING STARTED",
  dose: "HOW OFTEN",
  independence_problem: "STAYING INDEPENDENT",
  setting_trust: "FORM FIRST",
};

const DESIGN = { maxW: 1076, maxH: 287, titleTop: 288 };

function fitTitleRuntime(title) {
  const cv = document.createElement("canvas").getContext("2d");
  const wrap = (size) => {
    cv.font = `700 ${size}px "Liberation Sans", Arial, sans-serif`;
    const words = title.split(" ");
    const lines = [];
    let cur = "";
    for (const w of words) {
      const trial = cur ? `${cur} ${w}` : w;
      if (cv.measureText(trial).width <= DESIGN.maxW) cur = trial;
      else {
        if (cur) lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  };
  for (let size = 104; size >= 50; size -= 2) {
    const lines = wrap(size);
    const lh = Math.floor(size * 1.22);
    if (lines.length <= 3 && lh * lines.length <= DESIGN.maxH) {
      return { size, lines };
    }
  }
  return { size: 50, lines: wrap(50) };
}

export default function BlogTitleCard({ post, className = "" }) {
  const known = post ? TITLE_FIT[post.id] : null;
  const [runtimeFit, setRuntimeFit] = useState(null);
  const measuredRef = useRef(false);

  useLayoutEffect(() => {
    if (!post || known || measuredRef.current) return;
    measuredRef.current = true;
    // Wait for fonts so canvas measurements use the real metrics.
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => setRuntimeFit(fitTitleRuntime(post.title)));
    } else {
      setRuntimeFit(fitTitleRuntime(post.title));
    }
  }, [post, known]);

  if (!post) return null;

  const fit = known || runtimeFit || { size: 78, lines: null };
  const size = fit.size;
  const lineHeight = Math.floor(size * 1.22);
  // Generator's cap-height correction: title top sits at
  // 288 - (lineHeight - 1.125 * size) / 2 design px.
  const titleTop = DESIGN.titleTop - (lineHeight - 1.125 * size) / 2;
  const chip = post.cardCategory || CLUSTER_CHIP[post.cluster] || post.category;

  return (
    <div
      className={`${styles.card} ${className}`}
      role="img"
      aria-label={post.title}
    >
      <div className={styles.accent} />
      <div className={styles.masthead}>THE DAILY REP</div>
      <div className={styles.sub}>
        {"FL Best Trainer  ·  Strength training after 50"}
      </div>
      {chip && <div className={styles.chip}>{chip}</div>}
      <div
        className={styles.title}
        style={{
          fontSize: `${size / 12}cqw`,
          lineHeight: `${lineHeight / 12}cqw`,
          top: `${titleTop / 12}cqw`,
        }}
      >
        {fit.lines
          ? fit.lines.map((line, i) => (
              <span key={i} className={styles.titleLine}>
                {line}
              </span>
            ))
          : post.title}
      </div>
      <div className={styles.rule} />
      <div className={styles.footer}>flbesttrainer.com</div>
    </div>
  );
}
