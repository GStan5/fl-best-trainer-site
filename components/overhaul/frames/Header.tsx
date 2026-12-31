"use client";

import { useState } from "react";
import { useRouter } from "next/router";
import { typeClass } from "../../../lib/overhaul/tokens";
import { overhaulConfig } from "../../../lib/overhaul/config";

// Header frame — the top band of every overhaul page.
// Look Bible LB-11: the header is FIXED, 64px, Ink-Black, at every size —
// Bone wordmark left, few links, and the header's one action in Door (the
// only colour that means "touch me"). Every main destination is one tap
// from the header. NO badge or logo mark rides in the header — Gavin
// retired the rope badge 2026-12-30 ("quit using that logo"); the
// header's logo is the plain-text wordmark. Logo placement (Gavin's
// ruling, 2026-12-30): the header keeps its logo and the footer keeps
// the wide lockup ("FL Best Trainer — Longboat Key, Florida") — the
// wide lockup appears once per page, in the footer; the hero carries
// the display headline only, no lockup line.
// Look Bible LB-12: on phone, Menu opens a full-screen Bone overlay under
// the fixed header (the button becomes Close) — links in the display face
// at 30px/33px, Slate, in 53px rows divided by Line hairlines, the
// current page underlined; below the links, the practical lines in two
// short columns. The menu's Search field is REMOVED (TPR-F15, Plan A
// round 2 step 4, pass set #2's KRUG2-1): the field recorded nothing
// and answered nothing — typed a query and pressed Enter, the page
// did not move and showed no results. The plan's either/or was
// results across the site's pages and posts, or the field comes
// out; the build took the removal branch — the menu's destinations
// are a handful of links already one tap away in this same overlay,
// and the blog carries its own working search — and flags the call
// for the Landing review (LB-28's search line is the tension it
// carries). A control that does not behave as it looks is not
// carried into another loop; the field returns when a real site
// search exists to answer it.

const NAV = [
  { label: "Home", href: "/overhaul" },
  { label: "Today", href: "/overhaul/today" },
  { label: "Blog", href: "/blog" },
  { label: "About", href: "/about" },
];

export default function Header({
  demoPhoneMenuOpen = false,
  headerAction: headerActionOverride,
}: {
  /**
   * Gallery demo instance (showcase only): renders THIS component with
   * the phone menu open, in phone presentation, inside a phone-width
   * frame on /overhaul — the state shown, not described (Lane A F2,
   * 2026-12-30). Phone presentation is forced because the breakpoints
   * are viewport-driven and would otherwise hide the phone state at
   * desktop widths. The root renders as a <div>, not a <header>, so a
   * page carrying the demo still has exactly one real header.
   * TPR-G5 (gallery Plan A, 2026-12-31): the demo's links are HELD —
   * a click shows the tap and goes nowhere, so a reviewer walking
   * the bench is not carried off it mid-review; the demo's label on
   * /overhaul says the links are held, in the open. The hrefs stay
   * the real destinations (the record of where each link goes), the
   * Menu/Close toggle stays live (it works the shown state), and
   * the real header on every page is untouched — the hold exists
   * only inside this demo instance.
   */
  demoPhoneMenuOpen?: boolean;
  /**
   * Per-page header action (workout Plan A, 2026-12-31): a page
   * whose audience is not the guide's audience may name its own
   * one action — the config action ("Get the free guide") courts
   * a stranger; a member mid-workout is already in, and her
   * header action is the door her work feeds (her entries).
   * Pages that pass nothing get the config action, unchanged.
   */
  headerAction?: { label: string; href: string };
}) {
  const [menuOpen, setMenuOpen] = useState(demoPhoneMenuOpen);
  const { pathname } = useRouter();
  const { headerAction: configHeaderAction, whereLines, hoursLines } =
    overhaulConfig.site;
  const headerAction = headerActionOverride ?? configHeaderAction;

  /* The demo hold (TPR-G5): in the demo instance, link clicks are
     held on the bench. Undefined on the real header — every page's
     links behave exactly as before. */
  const holdLink = demoPhoneMenuOpen
    ? (e: React.MouseEvent) => e.preventDefault()
    : undefined;

  const isCurrent = (href: string) =>
    href === "/overhaul"
      ? pathname === "/overhaul"
      : pathname === href || (pathname || "").startsWith(`${href}/`);

  const RootTag = demoPhoneMenuOpen ? "div" : "header";

  return (
    <RootTag className="fixed inset-x-0 top-0 z-40 h-16 bg-[var(--fl-color-ink-black)] text-[color:var(--fl-color-white)]">
      <div
        className="mx-auto flex h-16 items-center gap-4 px-4"
        style={{ maxWidth: "var(--fl-content-max)" }}
      >
        <a href="/overhaul" onClick={holdLink} className="flex min-h-[44px] items-center gap-3">
          <span
            className={`${typeClass.l2} text-[color:var(--fl-color-bone)]`}
          >
            FL Best Trainer
          </span>
        </a>

        <nav
          className={
            demoPhoneMenuOpen
              ? "ml-auto hidden items-center gap-5"
              : "ml-auto hidden items-center gap-5 md:flex"
          }
          aria-label="Main"
        >
          {NAV.map((item) => (
            <a
              key={item.href + item.label}
              href={item.href}
              onClick={holdLink}
              aria-current={isCurrent(item.href) ? "page" : undefined}
              className={`inline-flex min-h-[44px] items-center px-1 text-[color:var(--fl-color-white)] underline-offset-4 hover:underline ${
                isCurrent(item.href) ? "underline" : ""
              }`}
            >
              {item.label}
            </a>
          ))}
          {/* The header's one action — Door, and only Door (LB-11). */}
          <a
            href={headerAction.href}
            onClick={holdLink}
            className="inline-flex min-h-[44px] items-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-color-door)] px-4 font-bold text-[color:var(--fl-color-white)]"
          >
            {headerAction.label}
          </a>
        </nav>

        <button
          type="button"
          onClick={() => setMenuOpen((open) => !open)}
          aria-expanded={menuOpen}
          className={`ml-auto inline-flex min-h-[44px] min-w-[44px] items-center justify-center px-3 font-bold text-[color:var(--fl-color-bone)]${demoPhoneMenuOpen ? "" : " md:hidden"}`}
        >
          {menuOpen ? "Close" : "Menu"}
        </button>
      </div>

      {menuOpen ? (
        <div
          className={`fixed inset-x-0 bottom-0 top-16 z-30 overflow-y-auto bg-[var(--fl-color-bone)] text-[color:var(--fl-color-ink-black)]${demoPhoneMenuOpen ? "" : " md:hidden"}`}
        >
          <nav aria-label="Menu">
            {NAV.map((item) => (
              <a
                key={item.href + item.label}
                href={item.href}
                onClick={holdLink}
                aria-current={isCurrent(item.href) ? "page" : undefined}
                className={`flex min-h-[53px] items-center border-b border-[color:var(--fl-color-line)] px-4 font-heading text-[30px] leading-[33px] text-[color:var(--fl-color-slate)] ${
                  isCurrent(item.href) ? "underline underline-offset-4" : ""
                }`}
              >
                {item.label}
              </a>
            ))}
            <a
              href={headerAction.href}
              onClick={holdLink}
              className="mx-4 mt-5 flex min-h-[53px] items-center justify-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-color-door)] px-4 font-bold text-[color:var(--fl-color-white)]"
            >
              {headerAction.label}
            </a>
          </nav>

          <div className="grid grid-cols-2 gap-4 px-4 py-6">
            <div>
              <p className={typeClass.l2}>Where</p>
              {whereLines.map((line) => (
                <p key={line} className={typeClass.l3}>
                  {line}
                </p>
              ))}
            </div>
            <div>
              <p className={typeClass.l2}>Hours</p>
              {hoursLines.map((line) => (
                <p key={line} className={typeClass.l3}>
                  {line}
                </p>
              ))}
            </div>
          </div>

        </div>
      ) : null}
    </RootTag>
  );
}
