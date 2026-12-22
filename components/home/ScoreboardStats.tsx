// ScoreboardStats — vintage bulb-scoreboard proof strip (PREVIEW EXAMPLE,
// branch grim/scoreboard-proof-preview; not merged to live).
//
// The scoreboard style touches ONLY the numbers: DotGothic16 dot-matrix
// digits in lit-bulb amber on a charcoal board. Labels and the note stay in
// the site's normal fonts. No prices, no body copy, no form elements.
//
// Figures are the verified counts from the 2026-12-20 operator proof sheet,
// counted live from the production booking database (Google rating as
// listed). No other numbers belong in this strip.

const STATS: {
  value: string;
  suffix?: string;
  label: string;
  compact?: boolean;
}[] = [
  { value: "302", label: "Classes taught" },
  { value: "829", label: "Class attendances" },
  {
    value: "12",
    suffix: " of 18",
    label: "Package buyers who bought again",
    compact: true,
  },
  { value: "5.0", label: "Google rating · 5 reviews" },
];

const BULB_AMBER = "#ffb52e";
const BULB_GLOW =
  "0 0 8px rgba(255, 171, 46, 0.45), 0 0 26px rgba(255, 150, 20, 0.30)";
// Faint unlit-bulb dot grid behind the digits, like the board's dark panels.
const DOT_GRID = {
  backgroundImage:
    "radial-gradient(rgba(255, 255, 255, 0.055) 1.4px, transparent 1.5px)",
  backgroundSize: "10px 10px",
} as const;

function Screw({ className }: { className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute h-2.5 w-2.5 rounded-full bg-gradient-to-br from-gray-400 to-gray-600 shadow-inner ${className}`}
    />
  );
}

export default function ScoreboardStats() {
  return (
    <section aria-label="FL Best Trainer results by the numbers" className="relative py-14 lg:py-20">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative mx-auto max-w-6xl rounded-2xl border border-black/70 bg-gradient-to-b from-[#3a3f45] via-[#2c3034] to-[#232629] px-5 py-9 shadow-[0_18px_40px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.12)] sm:px-8 lg:px-10 lg:py-11">
          <Screw className="left-3 top-3" />
          <Screw className="right-3 top-3" />
          <Screw className="bottom-3 left-3" />
          <Screw className="bottom-3 right-3" />

          <p className="text-center font-heading text-xs font-semibold uppercase tracking-[0.35em] text-gray-300 sm:text-sm">
            By the numbers
          </p>

          <div className="mt-7 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {STATS.map((stat) => (
              <div
                key={stat.label}
                className="rounded-lg bg-[#17191c] px-2 py-6 text-center shadow-[inset_0_2px_10px_rgba(0,0,0,0.75)]"
                style={DOT_GRID}
              >
                <div
                  className={`whitespace-nowrap font-scoreboard leading-none ${
                    stat.compact
                      ? "text-4xl md:text-5xl"
                      : "text-6xl md:text-7xl"
                  }`}
                  style={{ color: BULB_AMBER, textShadow: BULB_GLOW }}
                >
                  {stat.value}
                  {stat.suffix && (
                    <span style={{ fontSize: "0.52em" }}>{stat.suffix}</span>
                  )}
                </div>
                <div className="mt-4 px-1 text-base font-medium leading-snug text-gray-100 lg:text-lg">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>

          <p className="mt-7 text-center text-sm text-gray-400">
            Counted from our own class booking records.
          </p>
        </div>
      </div>
    </section>
  );
}
