"use client";

import { useEffect, useRef, useState } from "react";
import { gymData } from "./gymData";
import GymLayoutStill from "./GymLayoutStill";

// Sample interactive 3D view of The Azure Palms gym. The layout it
// shows is read from the location's one data source (gymData, in
// Verified Floor Map shape: zones and equipment stations) — the
// same source the page's equipment list and the still layout view
// read from. A 3D view is a separate capture from the laser-measured
// floor map, and appears on a real partner page only where one was
// captured for that property; this component does not claim the
// block model is the measured product.
//
// Labels are HTML overlays projected from 3D anchor points each
// frame. If WebGL is unavailable or Three.js fails to load, the
// still view of the same zone layout (GymLayoutStill) renders
// instead — never a blank box.

const NAVY = "#0A1A3F";
const ROYAL = "#4169E1";
const ROYAL_LIGHT = "#6B8EF2";
const STEEL = "#8A9FC1";
const AMBER = "#D9A83C";
const ROYAL_DARK_HEX = "#2A4BA8";

// Per-equipment-type presentation, derived inside the component
// from the station's type in gymData. This is rendering, not data:
// the layout itself (zones, stations, positions, footprints) lives
// only in gymData.
const PRESENTATION: Record<string, { height: number; colour: string }> = {
  "dumbbell-rack": { height: 0.9, colour: NAVY },
  bench: { height: 0.5, colour: AMBER },
  "squat-rack": { height: 2.0, colour: ROYAL_DARK_HEX },
  "cable-crossover": { height: 1.9, colour: ROYAL },
  "leg-press": { height: 1.1, colour: ROYAL },
  "smith-machine": { height: 1.9, colour: STEEL },
  kettlebells: { height: 0.5, colour: NAVY },
  "resistance-bands": { height: 0.7, colour: STEEL },
  "exercise-mats": { height: 0.4, colour: AMBER },
  "foam-rollers": { height: 0.5, colour: ROYAL_LIGHT },
  treadmill: { height: 0.55, colour: ROYAL },
  elliptical: { height: 0.8, colour: ROYAL_LIGHT },
  "recumbent-bike": { height: 0.5, colour: STEEL },
  "rowing-machine": { height: 0.4, colour: NAVY },
  "balance-pads": { height: 0.3, colour: ROYAL_LIGHT },
  "stability-ball": { height: 1.1, colour: AMBER },
  "stretch-station": { height: 1.4, colour: ROYAL },
};
const DEFAULT_PRESENTATION = { height: 0.6, colour: ROYAL };

export default function GymModel3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const failedRef = useRef(false);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [interacted, setInteracted] = useState(false);
  const [stillVisible, setStillVisible] = useState(true);
  const [stillFading, setStillFading] = useState(false);
  const zoneList = gymData.zones.map((z) => z.name).join(", ");

  // Keep failedRef in step with the failed state so the render loop
  // (S2) can stop its RAF chain when the failed still takes over.
  useEffect(() => {
    if (failed) failedRef.current = true;
  }, [failed]);

  // Crossfade the still overlay out once the model is ready: fade
  // its opacity to 0 over ~350ms, then unmount it. Under
  // prefers-reduced-motion the swap is instant (motion-safe).
  useEffect(() => {
    if (!ready) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reduced) {
      setStillVisible(false);
      return;
    }
    setStillFading(true);
    const timer = setTimeout(() => setStillVisible(false), 380);
    return () => clearTimeout(timer);
  }, [ready]);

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

        // WebGL support check — bail to the still view.
        let renderer: InstanceType<typeof THREE.WebGLRenderer>;
        try {
          renderer = new THREE.WebGLRenderer({ antialias: true });
        } catch {
          setFailed(true);
          return;
        }

        // A lost WebGL context drops to the still view instead of
        // freezing on a dead canvas.
        const onContextLost = (event: Event) => {
          event.preventDefault();
          if (!disposed) setFailed(true);
        };
        renderer.domElement.addEventListener("webglcontextlost", onContextLost);

        // Vertical swipes starting on the model scroll the page;
        // horizontal drags rotate. (OrbitControls defaults the
        // canvas to touch-action: none, which would trap scroll.)
        renderer.domElement.style.touchAction = "pan-y";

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

        const roomGroup = new THREE.Group();
        scene.add(roomGroup);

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
          roomGroup.add(mesh);
          return mesh;
        };

        // Room shell, from the one data source: floor slab and low
        // walls (north wall carries the windows the cardio row faces).
        const { room } = gymData;
        const wallH = room.wallHeight;
        box(room.width, 0.3, room.depth, "#FFFFFF", 0, -0.15, 0);
        box(room.width, wallH, 0.3, NAVY, 0, wallH / 2, -room.depth / 2); // north wall
        box(room.width, wallH, 0.3, NAVY, 0, wallH / 2, room.depth / 2); // south wall
        box(0.3, wallH, room.depth, NAVY, -room.width / 2, wallH / 2, 0); // west wall
        box(0.3, wallH, room.depth, NAVY, room.width / 2, wallH / 2, 0); // east wall
        // Window band on the north wall
        box(room.width - 1.8, 0.55, 0.34, "#BFD4F5", 0, 1.05, -room.depth / 2);
        // Entrance block, centred on the south wall
        box(room.entrance.w, 0.5, 0.5, AMBER, room.entrance.x, 0.25, room.depth / 2 - 0.15);

        // Zones: floor pads + equipment blocks, derived from the
        // station records in gymData.
        for (const zone of gymData.zones) {
          box(zone.w, 0.08, zone.d, zone.floor, zone.x, 0.04, zone.z);
          for (const station of zone.stations) {
            const pres = PRESENTATION[station.type] ?? DEFAULT_PRESENTATION;
            for (const p of station.placements) {
              box(p.w, pres.height, p.d, pres.colour, zone.x + p.x, pres.height / 2 + 0.08, zone.z + p.z);
            }
          }
        }

        // Label anchors — one per zone, plus the entrance. Label
        // text is the page's exact zone names, from gymData.
        const anchors: Array<{ el: HTMLDivElement; pos: InstanceType<typeof THREE.Vector3> }> = [];
        const labelLayer = labelLayerRef.current;
        if (labelLayer) {
          const defs: Array<[string, number, number, number]> = [
            ...gymData.zones.map(
              (z) => [z.name, z.x, 2.1, z.z] as [string, number, number, number],
            ),
            [room.entrance.name, room.entrance.x, 1.4, room.entrance.z],
          ];
          for (const [text, x, y, z] of defs) {
            const el = document.createElement("div");
            el.textContent = text;
            el.className =
              "absolute left-0 top-0 whitespace-nowrap rounded-full bg-navy px-3 py-1 font-heading text-[15px] font-bold text-white shadow pointer-events-none";
            el.style.transition =
              "transform 140ms ease-out, opacity 140ms ease-out";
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
        // Re-assert after OrbitControls attaches (it sets its own).
        renderer.domElement.style.touchAction = "pan-y";

        // Idle auto-rotation: gentle, off entirely for
        // reduced-motion visitors, and stopped permanently by the
        // first interaction — which also dismisses the drag hint.
        const reducedMotion = window.matchMedia(
          "(prefers-reduced-motion: reduce)",
        ).matches;
        controls.autoRotate = !reducedMotion;
        controls.autoRotateSpeed = 0.7;
        const stopAuto = () => {
          controls.autoRotate = false;
          if (!disposed) setInteracted(true);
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

        // Pause the render loop while the canvas is off-screen or
        // the document is hidden.
        let onScreen = true;
        let docVisible = !document.hidden;
        const intersectionObserver = new IntersectionObserver(
          (entries) => {
            onScreen = entries.some((e) => e.isIntersecting);
          },
          { threshold: 0.01 },
        );
        intersectionObserver.observe(mount);
        const onVisibility = () => {
          docVisible = !document.hidden;
        };
        document.addEventListener("visibilitychange", onVisibility);

        const v = new THREE.Vector3();
        let raf = 0;
        // Per-label persistent resolver state (Fix D): the stacked
        // offset and the hidden flag are sticky between an engage
        // threshold and a larger release threshold, so a label near
        // the boundary does not snap or blink frame to frame.
        const ENGAGE_PX = 2;
        const RELEASE_PX = 9;
        const labelState: Array<{ dy: number; hidden: boolean }> =
          anchors.map(() => ({ dy: 0, hidden: false }));
        const tick = () => {
          // S2: once the failed state fires, stop the RAF chain
          // instead of leaving it idling until unmount.
          if (failedRef.current) {
            cancelAnimationFrame(raf);
            return;
          }
          raf = requestAnimationFrame(tick);
          if (!onScreen || !docVisible) return;
          controls.update();
          renderer.render(scene, camera);
          const w = mount.clientWidth;
          const h = mount.clientHeight;
          // Project, clamp inside the container, then resolve
          // overlaps: labels are placed in priority order; a label
          // whose anchor converges with an earlier one is stacked
          // below it, and if it still cannot fit it fades until the
          // anchors separate again.
          const placed: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
          // Fix C(b): while the drag pill is visible, register its
          // measured rectangle (bottom-4, centred) as an obstacle so
          // labels stack/fade around it like any other placed box.
          const pill = pillRef.current;
          if (pill) {
            const pw = pill.offsetWidth;
            const ph = pill.offsetHeight;
            if (pw && ph) {
              placed.push({
                x1: w / 2 - pw / 2,
                y1: h - 16 - ph,
                x2: w / 2 + pw / 2,
                y2: h - 16,
              });
            }
          }
          anchors.forEach(({ el, pos }, idx) => {
            const state = labelState[idx];
            v.copy(pos).project(camera);
            const behind = v.z > 1;
            const halfW = el.offsetWidth / 2;
            const halfH = el.offsetHeight / 2;
            let cx = ((v.x + 1) / 2) * w;
            const baseCy = Math.min(
              Math.max(((-v.y + 1) / 2) * h, halfH + 4),
              Math.max(halfH + 4, h - halfH - 4),
            );
            cx = Math.min(Math.max(cx, halfW + 4), Math.max(halfW + 4, w - halfW - 4));
            // Vertical overlap depth of a candidate centre against
            // the placed boxes (0 when clear), and the smallest
            // vertical gap to a horizontally-overlapping box
            // (Infinity when none is horizontally aligned).
            const overlapDepth = (cy: number) => {
              let depth = 0;
              for (const b of placed) {
                if (cx - halfW < b.x2 && cx + halfW > b.x1) {
                  const d =
                    Math.min(cy + halfH, b.y2) - Math.max(cy - halfH, b.y1);
                  if (d > depth) depth = d;
                }
              }
              return depth;
            };
            const minGap = (cy: number) => {
              let gap = Infinity;
              for (const b of placed) {
                if (cx - halfW < b.x2 && cx + halfW > b.x1) {
                  const g =
                    cy - halfH >= b.y2
                      ? cy - halfH - b.y2
                      : b.y1 - (cy + halfH);
                  if (g >= 0 && g < gap) gap = g;
                }
              }
              return gap;
            };
            let cy = baseCy + state.dy;
            let hidden = behind;
            if (behind) {
              state.hidden = true;
              state.dy = 0;
            } else if (state.hidden) {
              // Sticky hidden: fade back only when the base position
              // is clear beyond the release threshold.
              if (overlapDepth(baseCy) === 0 && minGap(baseCy) > RELEASE_PX) {
                state.hidden = false;
                state.dy = 0;
                cy = baseCy;
              } else {
                hidden = true;
              }
            } else if (state.dy > 0) {
              // Sticky stacked offset: release it only when the base
              // position is clear beyond the release threshold.
              if (overlapDepth(baseCy) === 0 && minGap(baseCy) > RELEASE_PX) {
                state.dy = 0;
                cy = baseCy;
              } else if (overlapDepth(cy) > ENGAGE_PX) {
                // The stacked spot itself now overlaps: stack further.
                let attempts = 0;
                while (overlapDepth(cy) > ENGAGE_PX && attempts < 6) {
                  cy += halfH * 2 + 6;
                  if (cy + halfH > h - 4) {
                    hidden = true;
                    break;
                  }
                  attempts += 1;
                }
                if (hidden) state.hidden = true;
                else state.dy = cy - baseCy;
              }
              // Between thresholds: keep the previous offset (sticky).
            } else {
              // At base: engage stacking only past the engage
              // threshold; a <=2px touch is left as-is.
              if (overlapDepth(baseCy) > ENGAGE_PX) {
                cy = baseCy;
                let attempts = 0;
                while (overlapDepth(cy) > ENGAGE_PX && attempts < 6) {
                  cy += halfH * 2 + 6;
                  if (cy + halfH > h - 4) {
                    hidden = true;
                    break;
                  }
                  attempts += 1;
                }
                if (hidden) state.hidden = true;
                else state.dy = cy - baseCy;
              }
            }
            if (!hidden && !behind) {
              placed.push({ x1: cx - halfW, y1: cy - halfH, x2: cx + halfW, y2: cy + halfH });
            }
            el.style.transform = `translate(-50%, -50%) translate(${cx}px, ${cy}px)`;
            el.style.opacity = hidden ? "0" : "1";
          });
        };
        tick();
        setReady(true);

        cleanup = () => {
          cancelAnimationFrame(raf);
          resizeObserver.disconnect();
          intersectionObserver.disconnect();
          document.removeEventListener("visibilitychange", onVisibility);
          renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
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
        <div className="relative w-full aspect-[4/3] sm:aspect-[16/10] max-h-[520px] overflow-hidden rounded-2xl bg-[#F7F9FC]">
          <GymLayoutStill />
        </div>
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
          className="absolute inset-0 [&>canvas]:block [&>canvas]:h-full [&>canvas]:w-full"
          role="img"
          aria-label={`Interactive 3D model of The Azure Palms gym: drag to look around the ${zoneList}`}
        />
        <div
          ref={labelLayerRef}
          className="pointer-events-none absolute inset-0 overflow-hidden"
          aria-hidden="true"
        />
        {ready && !interacted && (
          <div
            ref={pillRef}
            className="pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2"
          >
            <span className="whitespace-nowrap rounded-full bg-navy px-4 py-1.5 font-heading text-[15px] font-bold text-white shadow">
              Drag to look around
            </span>
          </div>
        )}
        {stillVisible && (
          <div
            className={`pointer-events-none absolute inset-0 transition-opacity duration-[350ms] ${
              stillFading ? "opacity-0" : "opacity-100"
            }`}
            aria-hidden={stillFading}
          >
            <GymLayoutStill />
          </div>
        )}
      </div>
      <p className="text-gray-dark text-[15px] leading-relaxed mt-4 text-center">
        Drag to look around the gym. Sample layout — a real partner
        page is built from the property&apos;s laser-measured floor
        map, and shows a 3D view only where one was captured for it.
      </p>
    </div>
  );
}
