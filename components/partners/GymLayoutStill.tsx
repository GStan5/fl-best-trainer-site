import { gymData } from "./gymData";

// Still (non-3D) view of the gym's zone layout, drawn from the same
// single data source as the equipment list and the 3D model
// (gymData). It imports no three.js, so it can render immediately —
// including as the dynamic() loading component and server-side —
// and it is what the 3D component falls back to when WebGL fails.
//
// Geometry: a top-down floor map. The whole layout, entrance
// included, sits inside the viewBox, and the SVG is sized h-full
// with preserveAspectRatio="xMidYMid meet", so it letterboxes on
// the ground colour instead of cropping at any container aspect.

const NAVY = "#0A1A3F";
const STEEL = "#8A9FC1";
const BLOCK = "#4169E1";

// SVG canvas: model X (-room.width/2 .. +room.width/2) maps to
// 16..384, model Z (-room.depth/2 .. +room.depth/2) maps to 16..344,
// and the entrance label sits below the room, inside the viewBox.
const VIEW_W = 400;
const VIEW_H = 380;
const PAD = 16;
const MAP_H = 328;

const sx = (x: number) =>
  PAD + ((x + gymData.room.width / 2) / gymData.room.width) * (VIEW_W - PAD * 2);
const sy = (z: number) =>
  PAD + ((z + gymData.room.depth / 2) / gymData.room.depth) * MAP_H;
const sw = (w: number) => (w / gymData.room.width) * (VIEW_W - PAD * 2);
const sd = (d: number) => (d / gymData.room.depth) * MAP_H;

function labelLines(name: string): string[] {
  if (name.length <= 16) return [name];
  const words = name.split(" ");
  const lines: string[] = [""];
  for (const word of words) {
    const current = lines[lines.length - 1];
    if (current && (current + " " + word).length > 16) lines.push(word);
    else lines[lines.length - 1] = current ? current + " " + word : word;
  }
  return lines;
}

export default function GymLayoutStill() {
  const entrance = gymData.room.entrance;
  const zoneList = gymData.zones.map((z) => z.name).join(", ");
  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      preserveAspectRatio="xMidYMid meet"
      className="block h-full w-full"
      role="img"
      aria-label={`Still view of The Azure Palms gym zone layout showing the ${zoneList}`}
    >
      <rect x="0" y="0" width={VIEW_W} height={VIEW_H} fill="#F7F9FC" />
      {/* Room shell */}
      <rect
        x={sx(-gymData.room.width / 2)}
        y={sy(-gymData.room.depth / 2)}
        width={sw(gymData.room.width)}
        height={sd(gymData.room.depth)}
        fill="#FFFFFF"
        stroke={NAVY}
        strokeWidth="3"
      />
      {/* Zones and their equipment stations, from the one data source */}
      {gymData.zones.map((zone) => {
        const zx = sx(zone.x - zone.w / 2);
        const zy = sy(zone.z - zone.d / 2);
        const zw = sw(zone.w);
        const zd = sd(zone.d);
        const lines = labelLines(zone.name);
        return (
          <g key={zone.id}>
            <rect x={zx} y={zy} width={zw} height={zd} fill={zone.floor} stroke={STEEL} strokeWidth="1.5" />
            {zone.stations.map((station) =>
              station.placements.map((p, i) => (
                <rect
                  key={`${station.type}-${i}`}
                  x={sx(zone.x + p.x - p.w / 2)}
                  y={sy(zone.z + p.z - p.d / 2)}
                  width={sw(p.w)}
                  height={sd(p.d)}
                  fill={BLOCK}
                  opacity="0.55"
                />
              )),
            )}
            <text
              x={zx + zw / 2}
              y={zy + zd / 2 - ((lines.length - 1) * 19) / 2}
              fontSize="15"
              fontWeight="700"
              fill={NAVY}
              textAnchor="middle"
            >
              {lines.map((line, i) => (
                <tspan key={i} x={zx + zw / 2} dy={i === 0 ? 5 : 19}>
                  {line}
                </tspan>
              ))}
            </text>
          </g>
        );
      })}
      {/* Entrance marker on the south edge, inside the viewBox */}
      <rect
        x={sx(entrance.x - entrance.w / 2)}
        y={sy(gymData.room.depth / 2) - 5}
        width={sw(entrance.w)}
        height="10"
        rx="3"
        fill={NAVY}
      />
      <text
        x={sx(entrance.x)}
        y={sy(gymData.room.depth / 2) + 26}
        fontSize="15"
        fontWeight="700"
        fill={NAVY}
        textAnchor="middle"
      >
        {entrance.name}
      </text>
    </svg>
  );
}
