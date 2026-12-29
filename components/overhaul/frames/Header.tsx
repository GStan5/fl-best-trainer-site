import { typeClass } from "../../../lib/overhaul/tokens";

// Header frame — the top band of every overhaul page.
// Usage standard: bands are Ink-Black with White words. The badge rides here
// in its one-colour reversed form (inventory P-08: the rope badge is the
// business's seal; beside the header it stays one-colour and quiet, P-09).

const NAV = [
  { label: "Home", href: "/overhaul" },
  { label: "Today", href: "/overhaul/today" },
  { label: "Blog", href: "/blog" },
  { label: "Free Guide", href: "/guide" },
  { label: "About", href: "/about" },
];

export default function Header() {
  return (
    <header className="bg-[var(--fl-color-ink-black)] text-[color:var(--fl-color-white)]">
      <div
        className="mx-auto flex flex-wrap items-center gap-4 px-4 py-3"
        style={{ maxWidth: "var(--fl-content-max)" }}
      >
        <a href="/overhaul" className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/overhaul/badge-reversed.png"
            alt="FL Best Trainer rope badge"
            width={44}
            height={44}
            className="h-11 w-11 object-contain"
          />
          <span className={typeClass.l2}>FL Best Trainer</span>
        </a>
        <nav className="ml-auto flex flex-wrap gap-5" aria-label="Main">
          {NAV.map((item) => (
            <a
              key={item.href + item.label}
              href={item.href}
              className="inline-flex min-h-[40px] items-center px-1 text-[color:var(--fl-color-white)] underline-offset-4 hover:underline"
            >
              {item.label}
            </a>
          ))}
        </nav>
      </div>
    </header>
  );
}
