// The ONE equipment / layout data source for this location's gym,
// in Verified Floor Map shape: the room, its zones, and each zone's
// equipment stations with their position and footprint in the room.
// Both the page's equipment list (pages/partners/example.tsx) and
// the 3D model / still layout view read from this module — there is
// no second copy of this location's equipment data anywhere.

export type StationPlacement = {
  // Offset from the zone centre, in model units.
  x: number;
  z: number;
  // Footprint, in model units.
  w: number;
  d: number;
};

export type EquipmentStation = {
  // Station name (without any count suffix).
  name: string;
  // The exact line the page's equipment list renders for this station.
  listLabel: string;
  count: number;
  // Equipment type — the model derives its block presentation
  // (height / colour) from this; it is rendering, not layout data.
  type: string;
  placements: StationPlacement[];
};

export type GymZone = {
  id: string;
  // The page's exact zone name.
  name: string;
  // Centre of the zone on the floor plan, in model units.
  x: number;
  z: number;
  // Footprint, in model units.
  w: number;
  d: number;
  // Zone floor colour (floor-map presentation).
  floor: string;
  stations: EquipmentStation[];
};

export type GymData = {
  room: {
    // Room shell size, in model units.
    width: number;
    depth: number;
    wallHeight: number;
    entrance: { name: string; x: number; z: number; w: number };
  };
  zones: GymZone[];
};

// Layout mirrors the page's floor facts. North is -Z (windows),
// south is +Z (entrance), west is -X, east is +X. Every station
// footprint sits inside its zone's bounds.
export const gymData: GymData = {
  room: {
    width: 20.4,
    depth: 17.4,
    wallHeight: 1.5,
    entrance: { name: "Entrance", x: 0, z: 8.4, w: 3.2 },
  },
  zones: [
    {
      id: "strength",
      name: "Strength Zone",
      x: -4.9,
      z: 0.6,
      w: 9.2,
      d: 13,
      floor: "#DCE5F2",
      stations: [
        {
          name: "Dumbbell rack",
          listLabel: "Dumbbell rack, 5–75 lb",
          count: 1,
          type: "dumbbell-rack",
          placements: [{ x: -2.6, z: -4.6, w: 3.6, d: 1.1 }],
        },
        {
          name: "Adjustable benches",
          listLabel: "Adjustable benches ×3",
          count: 3,
          type: "bench",
          placements: [
            { x: -3.9, z: -1.2, w: 0.9, d: 2.4 },
            { x: -3.9, z: 1.6, w: 0.9, d: 2.4 },
            { x: -3.9, z: 4.4, w: 0.9, d: 2.4 },
          ],
        },
        {
          name: "Squat rack",
          listLabel: "Squat rack",
          count: 1,
          type: "squat-rack",
          placements: [{ x: -2.6, z: -1.4, w: 3.0, d: 2.2 }],
        },
        {
          name: "Cable crossover",
          listLabel: "Cable crossover",
          count: 1,
          type: "cable-crossover",
          placements: [{ x: 2.4, z: -4.6, w: 3.4, d: 1.1 }],
        },
        {
          name: "Plate-loaded leg press",
          listLabel: "Plate-loaded leg press",
          count: 1,
          type: "leg-press",
          placements: [{ x: 2.4, z: -0.2, w: 3.2, d: 2.6 }],
        },
        {
          name: "Smith machine",
          listLabel: "Smith machine",
          count: 1,
          type: "smith-machine",
          placements: [{ x: -2.6, z: 1.8, w: 3.0, d: 1.6 }],
        },
      ],
    },
    {
      id: "free-movement",
      name: "Free-Movement Zone",
      x: 4.9,
      z: -2.4,
      w: 9.2,
      d: 6.8,
      floor: "#EDF1F7",
      stations: [
        {
          name: "Kettlebells",
          listLabel: "Kettlebells",
          count: 1,
          type: "kettlebells",
          placements: [{ x: -3.2, z: -2.6, w: 2.2, d: 0.8 }],
        },
        {
          name: "Resistance bands",
          listLabel: "Resistance bands",
          count: 1,
          type: "resistance-bands",
          placements: [{ x: 3.2, z: -2.6, w: 2.0, d: 0.8 }],
        },
        {
          name: "Exercise mats",
          listLabel: "Exercise mats",
          count: 1,
          type: "exercise-mats",
          placements: [{ x: -3.4, z: 2.4, w: 1.8, d: 0.9 }],
        },
        {
          name: "Foam rollers",
          listLabel: "Foam rollers",
          count: 1,
          type: "foam-rollers",
          placements: [{ x: 3.4, z: 2.4, w: 1.8, d: 0.7 }],
        },
        {
          name: "Open floor space",
          listLabel: "Open floor space",
          count: 1,
          type: "open-floor",
          placements: [],
        },
      ],
    },
    {
      id: "cardio",
      name: "Cardio Row",
      x: 0,
      z: -7.4,
      w: 19,
      d: 2.6,
      floor: "#E9EFF7",
      stations: [
        {
          name: "Treadmills",
          listLabel: "Treadmills ×4",
          count: 4,
          type: "treadmill",
          placements: [
            { x: -7.2, z: 0, w: 1.5, d: 2.0 },
            { x: -5.2, z: 0, w: 1.5, d: 2.0 },
            { x: -3.2, z: 0, w: 1.5, d: 2.0 },
            { x: -1.2, z: 0, w: 1.5, d: 2.0 },
          ],
        },
        {
          name: "Ellipticals",
          listLabel: "Ellipticals ×2",
          count: 2,
          type: "elliptical",
          placements: [
            { x: 1.6, z: 0, w: 1.5, d: 1.9 },
            { x: 3.6, z: 0, w: 1.5, d: 1.9 },
          ],
        },
        {
          name: "Recumbent bikes",
          listLabel: "Recumbent bikes ×2",
          count: 2,
          type: "recumbent-bike",
          placements: [
            { x: 6.0, z: 0, w: 1.4, d: 1.8 },
            { x: 7.9, z: 0, w: 1.4, d: 1.8 },
          ],
        },
        {
          name: "Rowing machine",
          listLabel: "Rowing machine",
          count: 1,
          type: "rowing-machine",
          // Footprint kept inside the Cardio Row pad (zone half-width
          // 9.5): 9.0 + 0.45 = 9.45. It previously sat at x=9.3 and
          // overhung the pad.
          placements: [{ x: 9.0, z: 0, w: 0.9, d: 2.2 }],
        },
      ],
    },
    {
      id: "balance",
      name: "Balance & Mobility Corner",
      x: 4.9,
      z: 3.9,
      w: 9.2,
      d: 5.6,
      floor: "#FAF2DA",
      stations: [
        {
          name: "Balance pads",
          listLabel: "Balance pads",
          count: 1,
          type: "balance-pads",
          placements: [{ x: 0.6, z: -1.4, w: 2.4, d: 1.0 }],
        },
        {
          name: "Stability balls",
          listLabel: "Stability balls",
          count: 2,
          type: "stability-ball",
          placements: [
            { x: -3.0, z: -1.2, w: 1.2, d: 1.2 },
            { x: -1.4, z: -1.2, w: 1.2, d: 1.2 },
          ],
        },
        {
          name: "Stretch station",
          listLabel: "Stretch station",
          count: 1,
          type: "stretch-station",
          placements: [{ x: 3.2, z: 0.6, w: 2.2, d: 2.4 }],
        },
      ],
    },
  ],
};
