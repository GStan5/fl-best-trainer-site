// VslVideo — the Go Lift Here video sales letter player.
//
// STANDALONE AND NOT YET RENDERED ANYWHERE (Gavin, 2026-12-21): no page
// imports this component. It exists ready to drop into the post-click
// page (pages/partners/example/book.tsx) at the head of the answer
// sequence once the film is made with the first partner gym. Until then
// the page carries no video and no placeholder — it reads complete
// without one.
//
// Usage when filming lands:
//   import VslVideo from "../../../components/partners/VslVideo";
//   <VslVideo
//     src="/videos/go-lift-here-vsl.mp4"
//     poster="/images/go-lift-here-vsl-poster.jpg"
//     title="The program, in four minutes"
//   />
//
// With a src it is a real player (native controls, plays inline, poster
// frame, nothing autoplays). With no src it renders the designed dawn
// frame with the title — an intentional brand frame in the same visual
// language as the specimen hero, never a broken embed.

type VslVideoProps = {
  /** Video file URL. Omit until the film exists. */
  src?: string;
  /** Poster image URL shown before play. */
  poster?: string;
  /** What the film is — names the frame and the accessible label. */
  title: string;
  /** Optional line under the frame. */
  caption?: string;
};

export default function VslVideo({ src, poster, title, caption }: VslVideoProps) {
  return (
    <figure className="not-prose">
      <div className="relative aspect-video rounded-[1.75rem] overflow-hidden ring-1 ring-navy-900/20 shadow-[0_30px_70px_rgba(10,26,63,0.35)] bg-[linear-gradient(180deg,#081638_0%,#0a1f47_70%,#061029_100%)]">
        {src ? (
          <video
            className="absolute inset-0 w-full h-full object-cover"
            src={src}
            poster={poster}
            controls
            playsInline
            preload="none"
            aria-label={title}
          />
        ) : (
          <div
            className="absolute inset-0"
            role="img"
            aria-label={title}
          >
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_58%_45%_at_50%_88%,rgba(245,166,66,0.20),transparent_72%)]" />
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_65%_50%_at_50%_-10%,rgba(107,142,242,0.16),transparent_70%)]" />
            <svg
              viewBox="0 0 1440 810"
              preserveAspectRatio="xMidYMax slice"
              className="absolute inset-0 w-full h-full"
              fill="none"
              aria-hidden="true"
            >
              <defs>
                <g id="vsl-palm">
                  <path
                    d="M0 0 C -5 -64 -13 -132 -33 -198"
                    strokeWidth="13"
                    strokeLinecap="round"
                  />
                  <g strokeWidth="8" strokeLinecap="round">
                    <path d="M-33 -198 C -68 -220 -104 -224 -138 -214" />
                    <path d="M-33 -198 C -58 -232 -94 -244 -128 -240" />
                    <path d="M-33 -198 C -36 -234 -56 -258 -88 -268" />
                    <path d="M-33 -198 C -12 -232 4 -256 28 -268" />
                    <path d="M-33 -198 C -4 -222 32 -228 62 -220" />
                    <path d="M-33 -198 C -12 -208 8 -200 26 -186" />
                    <path d="M-33 -198 C -52 -206 -74 -200 -90 -186" />
                  </g>
                  <circle cx="-26" cy="-192" r="6" fill="currentColor" stroke="none" />
                  <circle cx="-40" cy="-188" r="5" fill="currentColor" stroke="none" />
                </g>
              </defs>
              <path
                d="M0 776 C 260 758 520 770 780 762 C 1040 754 1240 766 1440 756 L1440 810 L0 810 Z"
                fill="#040b20"
                opacity="0.85"
              />
              <g stroke="#03081a" opacity="0.6">
                <use href="#vsl-palm" transform="translate(96 824) scale(1.25)" />
                <use href="#vsl-palm" transform="translate(1352 824) scale(-1.08 1.08)" />
              </g>
            </svg>
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_90%_80%_at_50%_45%,transparent_55%,rgba(2,6,18,0.45)_100%)]" />
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
              <span
                className="flex items-center justify-center w-[76px] h-[76px] rounded-full border border-white/40 bg-white/10 backdrop-blur-md shadow-[0_18px_40px_rgba(0,0,0,0.4)]"
                aria-hidden="true"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="w-8 h-8 text-white translate-x-[3px]"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M8 5.5v13l11-6.5-11-6.5z" />
                </svg>
              </span>
              <p className="mt-6 text-white text-lg sm:text-xl font-heading font-semibold leading-relaxed max-w-md">
                {title}
              </p>
            </div>
          </div>
        )}
      </div>
      {caption ? (
        <figcaption className="text-gray-dark text-base leading-relaxed mt-4 text-center">
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}
