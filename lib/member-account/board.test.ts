// S-C9b — the Shared Board, per the C-09 design of record: the
// rules are the system's, the business never appears, the safety
// hold reads-but-cannot-post, three reports hide a post.

import assert from "node:assert/strict";
import test from "node:test";
import {
  InMemoryBoardStore, boardFeed, hidePost, postToBoard, reportPost, reviewQueue, screenPostText,
} from "./board";

const AT = "2026-12-21T15:00:00.000Z";
const store = () => new InMemoryBoardStore();
const post = (s: InMemoryBoardStore, email: string, text: string, over: Partial<{ display_name: string; safety_hold: boolean }> = {}) =>
  postToBoard(s, { email, display_name: over.display_name ?? "Joan", text, safety_hold: over.safety_hold ?? false, at: AT });

test("a clean win posts and shows in everyone's feed, signed with a first name only", () => {
  const s = store();
  const out = post(s, "joan@example.com", "First unassisted floor get-up today. Took my time, used the plan's steps.");
  assert.equal(out.kind, "posted");
  const feed = boardFeed(s, "other@example.com");
  assert.equal(feed.length, 1);
  assert.equal(feed[0].display_name, "Joan");
  assert.equal(feed[0].mine, false);
  assert.equal(boardFeed(s, "joan@example.com")[0].mine, true);
});

test("the rules screen holds what the design forbids — and a held post is shown to no one but its author, with the rule named", () => {
  const cases: [string, RegExp][] = [
    ["see my page at example.com for more", /no links/],
    ["email me at joan@example.com please", /no contact details/],
    ["call me on 941 555 0134", /no contact details/],
    ["I lost 12 lbs this month!", /weight claims/],
    ["you should take ibuprofen before the session", /medical advice/],
  ];
  for (const [text, rule] of cases) {
    const s = store();
    const out = post(s, "a@example.com", text);
    assert.equal(out.kind, "held", text);
    if (out.kind === "held") assert.match(out.rule, rule);
    assert.equal(boardFeed(s, "b@example.com").length, 0); // never shown
    const mine = boardFeed(s, "a@example.com");
    assert.equal(mine.length, 1);
    assert.match(mine[0].held_rule ?? "", rule); // the author sees why
    assert.equal(reviewQueue(s).length, 1); // and it waits in the queue
  }
});

test("a support-shaped post is not a post: the poster gets the support outcome instead", () => {
  const s = store();
  assert.equal(post(s, "a@example.com", "How do I cancel my membership?").kind, "support");
  assert.equal(boardFeed(s, "a@example.com").length, 0);
  assert.equal(screenPostText("I finished my retest — up on every number").kind, "ok");
});

test("the safety hold: a held member can read the board but cannot post", () => {
  const s = store();
  post(s, "a@example.com", "Steady week — every session done.");
  const out = postToBoard(s, {
    email: "held@example.com", display_name: "Held", text: "My first session!",
    safety_hold: true, at: AT,
  });
  assert.equal(out.kind, "refused_safety_hold");
  assert.equal(boardFeed(s, "held@example.com").length, 1); // reading is open
});

test("hide is per-member; three reports hide a post for everyone and queue it for review", () => {
  const s = store();
  const out = post(s, "a@example.com", "Big week for me.");
  assert.equal(out.kind, "posted");
  const id = out.kind === "posted" ? out.post.post_id : "";
  hidePost(s, "b@example.com", id);
  assert.equal(boardFeed(s, "b@example.com").length, 0);
  assert.equal(boardFeed(s, "c@example.com").length, 1); // only b's view changed
  reportPost(s, "b@example.com", id);
  reportPost(s, "b@example.com", id); // same member twice counts once
  reportPost(s, "c@example.com", id);
  assert.equal(boardFeed(s, "c@example.com").length, 1); // two reports: still up
  reportPost(s, "d@example.com", id);
  assert.equal(boardFeed(s, "c@example.com").length, 0); // three: hidden for all
  assert.equal(reviewQueue(s).length, 1);
});

test("a display name must be a plain first name — no emails, no numbers, no handles", () => {
  const s = store();
  assert.equal(post(s, "a@example.com", "Hello all", { display_name: "joan@example.com" }).kind, "refused_name");
  assert.equal(post(s, "a@example.com", "Hello all", { display_name: "Joan2" }).kind, "refused_name");
  assert.equal(post(s, "a@example.com", "Hello all", { display_name: "Mary Ann" }).kind, "posted");
});
