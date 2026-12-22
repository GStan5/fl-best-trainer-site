// S-NG3 (PLAN-006 §10.3) — variation assignment. Deterministic and
// stable per browser: bucket = hash(visitor_id + slot_id) mod 10000
// against the slot's share allocation. Guide-level tests run at a
// fixed 50/50 split. This discharges the *variation-assignment* debt
// only — the G79 config's `rotation` mechanism (magnet front-door
// rotation) stays null/owed, untouched (§10.3).

export function hashBucket(visitorId: string, slotId: string): number {
  // FNV-1a 32-bit, then mod 10000 — stable across runs and machines.
  let h = 0x811c9dc5;
  const s = `${visitorId}:${slotId}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % 10000;
}

export interface SlotAllocation {
  // Piece IDs in allocation order with their share of 10000 buckets.
  shares: { piece_id: string; bps: number }[];
}

/** Guide-level allocation: fixed 50/50 between control and the one
 *  challenger (§10.5). */
export function guideLevelAllocation(controlPieceId: string, challengerPieceId: string): SlotAllocation {
  return { shares: [{ piece_id: controlPieceId, bps: 5000 }, { piece_id: challengerPieceId, bps: 5000 }] };
}

export function assignPiece(visitorId: string, slotId: string, allocation: SlotAllocation): string {
  const total = allocation.shares.reduce((n, s) => n + s.bps, 0);
  if (total !== 10000) throw new Error(`allocation for ${slotId} must sum to 10000 bps, got ${total}`);
  const bucket = hashBucket(visitorId, slotId);
  let acc = 0;
  for (const share of allocation.shares) {
    acc += share.bps;
    if (bucket < acc) return share.piece_id;
  }
  return allocation.shares[allocation.shares.length - 1].piece_id;
}

/** With no test running, every visitor gets the control piece —
 *  assignment still records which set she was under (§11). */
export function assignControl(visitorId: string, slotId: string, controlPieceId: string): string {
  void hashBucket(visitorId, slotId); // bucket computed the same way; single-share allocation
  return assignPiece(visitorId, slotId, { shares: [{ piece_id: controlPieceId, bps: 10000 }] });
}
