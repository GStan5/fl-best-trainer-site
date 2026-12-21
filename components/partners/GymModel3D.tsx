"use client";

import { useEffect, useRef, useState } from "react";

// Interactive 3D model of The Azure Palms gym, matching the floor
// facts on this page: the Cardio Row runs along the windows on the
// north wall, the Strength Zone fills the west half, the
// Free-Movement Zone sits centre-east with open floor in its middle,
// the Balance & Mobility Corner is south-east, and the entrance is
// centred on the south wall.
//
// Labels are HTML overlays projected from 3D anchor points each
// frame — a handful of large labels, so they stay legible at phone
// size. If WebGL is unavailable or Three.js fails to load, a static
// isometric-style SVG of the SAME layout renders instead — never a
// blank box.

type Zone = {
  label: string;
  // Centre of the zone on the floor plan, in model units.
  x: number;
  z: number;
  // Footprint.
  w: number;
  d: number;
  // Zone floor colour.
  floor: string;
  // Equipment blocks: [offsetX, offsetZ, width, depth, height, colour]
  blocks: Array<[number, number, number, number, number, string]>;
};

const NAVY = "#0A1A3F";
const ROYAL = "#4169E1";
const ROYAL_LIGHT = "#6B8EF2";
const STEEL = "#8A9FC1";
const AMBER = "#D9A83C";
const PALE = "#EDF1F7";
// Royal dark, kept as a named constant so the palette stays in one place.
const ROYAL_DARK_HEX = "#2A4BA8";

// Layout mirrors the page's floor facts. North is -Z (top of the
// plan, windows), south is +Z (entrance), west is -X, east is +X.
const ZONES: Zone[] = [
  {
    label: "Cardio row",
    x: 0,
    z: -7.4,
    w: 19,
    d: 2.6,
    floor: "#E9EFF7",
    blocks: [
      // Treadmills ×4
      [-7.2, 0, 1.5, 2.0, 0.55, ROYAL],
      [-5.2, 0, 1.5, 2.0, 0.55, ROYAL],
      [-3.2, 0, 1.5, 2.0, 0.55, ROYAL],
      [-1.2, 0, 1.5, 2.0, 0.55, ROYAL],
      // Ellipticals ×2
      [1.6, 0, 1.5, 1.9, 0.8, ROYAL_LIGHT],
      [3.6, 0, 1.5, 1.9, 0.8, ROYAL_LIGHT],
      // Recumbent bikes ×2
      [6.0, 0, 1.4, 1.8, 0.5, STEEL],
      [7.9, 0, 1.4, 1.8, 0.5, STEEL],
      // Rowing machine
      [9.3, 0, 0.9, 2.2, 0.4, NAVY],
    ],
  },
  {
    label: "Strength zone",
    x: -4.9,
    z: 0.6,
    w: 9.2,
    d: 13,
    floor: "#DCE5F2",
    blocks: [
      // Dumbbell rack
      [-2.6, -4.6, 3.6, 1.1, 0.9, NAVY],
      // Cable crossover
      [2.4, -4.6, 3.4, 1.1, 1.9, ROYAL],
      // Squat rack
      [-2.6, -1.4, 3.0, 2.2, 2.0, ROYAL_DARK_HEX],
      // Smith machine
      [-2.6, 1.8, 3.0, 1.6, 1.9, STEEL],
      // Plate-loaded leg press
      [2.4, -0.2, 3.2, 2.6, 1.1, ROYAL],
      // Adjustable benches ×3 along the west wall
      [-3.9, -1.2, 0.9, 2.4, 0.5, AMBER],
      [-3.9, 1.6, 0.9, 2.4, 0.5, AMBER],
      [-3.9, 4.4, 0.9, 2.4, 0.5, AMBER],
    ],
  },
  {
    label: "Free-movement zone",
    x: 4.9,
    z: -2.4,
    w: 9.2,
    d: 6.8,
    floor: "#EDF1F7",
    blocks: [
      // Kettlebells along the north edge
      [-3.2, -2.6, 2.2, 0.8, 0.5, NAVY],
      // Resistance bands / mats storage
      [3.2, -2.6, 2.0, 0.8, 0.7, STEEL],
      // Foam rollers
      [3.4, 2.4, 1.8, 0.7, 0.5, ROYAL_LIGHT],
      // Exercise mats stack — the centre stays open floor
      [-3.4, 2.4, 1.8, 0.9, 0.4, AMBER],
    ],
  },
  {
    label: "Balance & mobility",
    x: 4.9,
    z: 3.9,
    w: 9.2,
    d: 5.6,
    floor: "#FAF2DA",
    blocks: [
      // Stability balls
      [-3.0, -1.2, 1.2, 1.2, 1.1, AMBER],
      [-1.4, -1.2, 1.2, 1.2, 1.1, AMBER],
      // Balance pads
      [0.6, -1.4, 2.4, 1.0, 0.3, ROYAL_LIGHT],
      // Stretch station
      [3.2, 0.6, 2.2, 2.4, 1.4, ROYAL],
    ],
  },
];

// Static isometric-style view of the same layout, used when WebGL or
// Three.js is unavailable. Same zones, same arrangement, same labels.
function StaticFallback() {
  return (
    <svg
      viewBox="0 0 400 340"
      className="w-full h-auto"
      role="img"
      aria-label="Static view of The Azure Palms gym layout showing the cardio row, strength zone, free-movement zone, and balance and mobility corner"
    >
      {/* Isometric room shell */}
      <polygon points="200,18 372,96 372,286 200,364 28,286 28,96" fill="#F7F9FC" stroke={NAVY} strokeWidth="3" />
      {/* Floor zones, drawn as isometric slabs in the same arrangement */}
      <polygon points="200,34 356,106 356,132 200,60" fill="#E9EFF7" stroke={STEEL} strokeWidth="1.5" />
      <polygon points="200,60 44,132 44,268 200,340" fill="#DCE5F2" stroke="#516790" strokeWidth="1.5" />
      <polygon points="200,60 356,132 356,196 200,124" fill={PALE} stroke={STEEL} strokeWidth="1.5" />
      <polygon points="200,124 356,196 356,268 200,340" fill="#FAF2DA" stroke="#C9A24B" strokeWidth="1.5" />
      {/* Equipment hints */}
      <g fill={ROYAL} opacity="0.85">
        <rect x="96" y="86" width="26" height="10" transform="skewY(24)" />
        <rect x="140" y="108" width="26" height="10" transform="skewY(24)" />
        <rect x="238" y="86" width="26" height="10" transform="skewY(-24) translate(118 -114)" />
      </g>
      <g fill={NAVY}>
        <rect x="70" y="170" width="34" height="14" transform="skewY(24)" />
        <rect x="120" y="196" width="30" height="12" transform="skewY(24)" />
      </g>
      <g fill={AMBER}>
        <circle cx="268" cy="238" r="9" />
        <circle cx="292" cy="250" r="9" />
      </g>
      {/* Entrance marker on the south edge */}
      <rect x="182" y="330" width="36" height="10" rx="3" fill={NAVY} transform="rotate(0 200 335)" />
      <text x="200" y="322" fontSize="13" fontWeight="700" fill={NAVY} textAnchor="middle">ENTRANCE</text>
      {/* Labels — few and large, legible at phone size */}
      <text x="200" y="52" fontSize="17" fontWeight="700" fill={NAVY} textAnchor="middle">CARDIO ROW</text>
      <text x="112" y="238" fontSize="17" fontWeight="700" fill={NAVY} textAnchor="middle">STRENGTH</text>
      <text x="112" y="260" fontSize="17" fontWeight="700" fill={NAVY} textAnchor="middle">ZONE</text>
      <text x="282" y="112" fontSize="15" fontWeight="700" fill={NAVY} textAnchor="middle">FREE-MOVEMENT</text>
      <text x="282" y="252" fontSize="15" fontWeight="700" fill={NAVY} textAnchor="middle">BALANCE &amp;</text>
      <text x="282" y="272" fontSize="15" fontWeight="700" fill={NAVY} textAnchor="middle">MOBILITY</text>
    </svg>
  );
}

export default function GymModel3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let disposed = false;
    let cleanup: (() => void) | undefined;

    (async () => {
      try {
        const THREE = await import("three");
        const { OrbitControls } = await import(
          "three/examples/jsm/controls/OrbitControls.js"
        );
        if (disposed) return;
        const mount = mountRef.current;
        if (!mount) return;

        // WebGL support check — bail to the static fallback.
        let renderer: InstanceType<typeof THREE.WebGLRenderer>;
        try {
          renderer = new THREE.WebGLRenderer({ antialias: true });
        } catch {
          setFailed(true);
          return;
        }

        const width = mount.clientWidth;
        const height = mount.clientHeight;

        const scene = new THREE.Scene();
        scene.background = new THREE.Color("#F7F9FC");

        const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 200);
        camera.position.set(15, 15, 19);

        renderer.setSize(width, height);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        mount.appendChild(renderer.domElement);

        scene.add(new THREE.AmbientLight(0xffffff, 0.85));
        const sun = new THREE.DirectionalLight(0xfff2d9, 1.1);
        sun.position.set(10, 18, 6);
        scene.add(sun);

        const room = new THREE.Group();
        scene.add(room);

        const box = (
          w: number,
          h: number,
          d: number,
          colour: string,
          x: number,
          y: number,
          z: number,
        ) => {
          const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(w, h, d),
            new THREE.MeshStandardMaterial({ color: colour, roughness: 0.85 }),
          );
          mesh.position.set(x, y, z);
          room.add(mesh);
          return mesh;
        };

        // Room shell: floor slab and low walls (north wall carries
        // the windows the cardio row faces).
        box(20.4, 0.3, 17.4, "#FFFFFF", 0, -0.15, 0);
        box(20.4, 1.5, 0.3, NAVY, 0, 0.75, -8.7); // north wall
        box(20.4, 1.5, 0.3, NAVY, 0, 0.75, 8.7); // south wall
        box(0.3, 1.5, 17.4, NAVY, -10.2, 0.75, 0); // west wall
        box(0.3, 1.5, 17.4, NAVY, 10.2, 0.75, 0); // east wall
        // Window band on the north wall
        box(18.6, 0.55, 0.34, "#BFD4F5", 0, 1.05, -8.7);
        // Entrance block, centred on the south wall
        box(3.2, 0.5, 0.5, AMBER, 0, 0.25, 8.55);

        // Zones: floor pads + equipment blocks.
        for (const zone of ZONES) {
          box(zone.w, 0.08, zone.d, zone.floor, zone.x, 0.04, zone.z);
          for (const [ox, oz, w, d, h, colour] of zone.blocks) {
            box(w, h, d, colour, zone.x + ox, h / 2 + 0.08, zone.z + oz);
          }
        }

        // Label anchors — one per zone, plus the entrance.
        const anchors: Array<{ el: HTMLDivElement; pos: InstanceType<typeof THREE.Vector3> }> = [];
        const labelLayer = labelLayerRef.current;
        if (labelLayer) {
          const defs: Array<[string, number, number, number]> = [
            ...ZONES.map(
              (z) => [z.label, z.x, 2.1, z.z] as [string, number, number, number],
            ),
            ["Entrance", 0, 1.4, 8.4],
          ];
          for (const [text, x, y, z] of defs) {
            const el = document.createElement("div");
            el.textContent = text;
            el.className =
              "absolute left-0 top-0 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-navy px-3 py-1 font-heading text-[13px] font-bold text-white shadow pointer-events-none";
            labelLayer.appendChild(el);
            anchors.push({ el, pos: new THREE.Vector3(x, y, z) });
          }
        }

        const controls = new OrbitControls(camera, renderer.domElement);
        controls.target.set(0, 0, 0);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.enablePan = false;
        controls.minDistance = 16;
        controls.maxDistance = 34;
        controls.minPolarAngle = 0.5;
        controls.maxPolarAngle = 1.25;

        // Idle auto-rotation: gentle, off entirely for
        // reduced-motion visitors, and stopped permanently by the
        // first interaction.
        const reducedMotion = window.matchMedia(
          "(prefers-reduced-motion: reduce)",
        ).matches;
        controls.autoRotate = !reducedMotion;
        controls.autoRotateSpeed = 0.7;
        const stopAuto = () => {
          controls.autoRotate = false;
        };
        controls.addEventListener("start", stopAuto);

        const onResize = () => {
          const w = mount.clientWidth;
          const h = mount.clientHeight;
          if (!w || !h) return;
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        };
        const resizeObserver = new ResizeObserver(onResize);
        resizeObserver.observe(mount);

        const v = new THREE.Vector3();
        let raf = 0;
        const tick = () => {
          raf = requestAnimationFrame(tick);
          controls.update();
          renderer.render(scene, camera);
          const w = mount.clientWidth;
          const h = mount.clientHeight;
          for (const { el, pos } of anchors) {
            v.copy(pos).project(camera);
            const behind = v.z > 1;
            el.style.transform = `translate(-50%, -50%) translate(${
              ((v.x + 1) / 2) * w
            }px, ${((-v.y + 1) / 2) * h}px)`;
            el.style.opacity = behind ? "0" : "1";
          }
        };
        tick();
        setReady(true);

        cleanup = () => {
          cancelAnimationFrame(raf);
          resizeObserver.disconnect();
          controls.removeEventListener("start", stopAuto);
          controls.dispose();
          renderer.dispose();
          if (renderer.domElement.parentElement === mount) {
            mount.removeChild(renderer.domElement);
          }
          if (labelLayer) labelLayer.innerHTML = "";
          scene.traverse((obj) => {
            const mesh = obj as InstanceType<typeof THREE.Mesh>;
            if (mesh.geometry) mesh.geometry.dispose();
            const material = mesh.material as
              | InstanceType<typeof THREE.MeshStandardMaterial>
              | undefined;
            if (material && typeof material.dispose === "function") {
              material.dispose();
            }
          });
        };
      } catch {
        if (!disposed) setFailed(true);
      }
    })();

    return () => {
      disposed = true;
      if (cleanup) cleanup();
    };
  }, []);

  if (failed) {
    return (
      <div>
        <StaticFallback />
        <p className="text-gray-dark text-[15px] leading-relaxed mt-4 text-center">
          A still view of the gym layout — the zones and equipment are
          listed beside it.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="relative w-full aspect-[4/3] sm:aspect-[16/10] max-h-[520px] overflow-hidden rounded-2xl bg-[#F7F9FC]">
        <div
          ref={mountRef}
          className="absolute inset-0 [&>canvas]:block [&>canvas]:h-full [&>canvas]:w-full [&>canvas]:touch-none"
          role="img"
          aria-label="Interactive 3D model of The Azure Palms gym: drag to look around the cardio row, strength zone, free-movement zone, and balance and mobility corner"
        />
        <div
          ref={labelLayerRef}
          className="pointer-events-none absolute inset-0 overflow-hidden"
          aria-hidden="true"
        />
        {!ready && (
          <div className="absolute inset-0">
            <StaticFallback />
          </div>
        )}
      </div>
      <p className="text-gray-dark text-[15px] leading-relaxed mt-4 text-center">
        Drag to look around the gym. Sample layout — a real partner
        page shows the property&apos;s laser-measured gym in 3D.
      </p>
    </div>
  );
}
