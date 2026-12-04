// Stan Core: validated profile export and deletion contract.
//
// This is the only public export/deletion path: a profile is fully
// validated first. Omitted collections are not empty, rows missing
// profile_id are reported instead of silently dropped, exported
// data is cloned, and nested cross-profile references fail closed.
// Deletion here proves the collection contract only; it does not
// delete anything from a database or outside system, and the
// tombstone never claims config deletion it did not perform.

import {
  PROFILE_COLLECTIONS,
  checkedProfileCollections,
  partitionProfileRows,
} from "./contracts.mjs";
import { daysBetween, isValidIsoDate, todayIsoDate } from "./dates.mjs";
import { validateProfile } from "./profile-schema.mjs";
import { FRAMEWORKS } from "./frameworks.mjs";
import { validateRegistryEntry } from "./registry.mjs";

function assertValidProfile(profile) {
  const problems = validateProfile(profile);
  if (problems.length > 0) {
    throw new Error(`profile validation FAILED:\n${problems.join("\n")}`);
  }
}

const normalizeKey = (key) => String(key).toLowerCase().replace(/[^a-z0-9]+/g, "");
const isOwnerKey = (key) => {
  const normalized = normalizeKey(key);
  if (["profile", "owner", "tenant", "belongsto"].includes(normalized)) return true;
  return /(profile|owner|tenant|workspace|organization|org|account|business)/.test(normalized) &&
    /(id|ref|key|owner|profile)$/.test(normalized);
};
function assertNoNestedCrossProfile(profileId, value, path, seen = new Set()) {
  if (value === null || typeof value !== "object") return;
  if (seen.has(value)) throw new Error(`circular row structure at ${path}`);
  seen.add(value);
  try {
    if (value instanceof Map) {
      for (const [key, child] of value.entries()) {
        if (isOwnerKey(key) && child !== profileId) {
          throw new Error(`nested cross-profile reference at ${path}.${String(key)}`);
        }
        assertNoNestedCrossProfile(profileId, key, `${path}.<key>`, seen);
        assertNoNestedCrossProfile(profileId, child, `${path}.${String(key)}`, seen);
      }
      return;
    }
    if (value instanceof Set) {
      [...value].forEach((item, index) =>
        assertNoNestedCrossProfile(profileId, item, `${path}[${index}]`, seen),
      );
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, index) =>
        assertNoNestedCrossProfile(profileId, item, `${path}[${index}]`, seen),
      );
      return;
    }
    for (const [key, child] of Object.entries(value)) {
      if (isOwnerKey(key) && child !== profileId) {
        throw new Error(`nested cross-profile reference at ${path}.${key}`);
      }
      assertNoNestedCrossProfile(profileId, child, `${path}.${key}`, seen);
    }
  } finally {
    seen.delete(value);
  }
}

function registryComplete(profile, registryEntries) {
  const profileId = profile.profile_id;
  if (!Array.isArray(registryEntries)) return false;
  const own = registryEntries.filter((entry) => entry?.profile_id === profileId);
  if (own.length !== FRAMEWORKS.length) return false;
  const ids = new Set(own.map((entry) => entry.framework_id));
  if (!(ids.size === FRAMEWORKS.length && FRAMEWORKS.every((f) => ids.has(f.id)))) return false;
  const byId = new Map(FRAMEWORKS.map((f) => [f.id, f]));
  return own.every((entry) => {
    const framework = byId.get(entry.framework_id);
    const state = profile.framework_state?.[entry.framework_id] ?? {};
    return validateRegistryEntry(entry).length === 0 &&
      entry.order === framework.order && entry.phase === framework.phase &&
      (!entry.canonical_ref || (ids.has(entry.canonical_ref) && entry.canonical_ref !== entry.framework_id)) &&
      entry.maturity === (state.maturity ?? "absent") &&
      entry.applicability === (state.applicability ?? "post-launch");
  });
}
function containsOwnerValue(profileId, value, seen = new Set()) {
  if (typeof value === "string") return value.trim() === profileId;
  if (value === null || typeof value !== "object" || seen.has(value)) return false;
  seen.add(value);
  try {
    if (value instanceof Map) {
      return [...value.entries()].some(([key, child]) =>
        (isOwnerKey(key) && typeof child === "string" && child.trim() === profileId) ||
        containsOwnerValue(profileId, key, seen) ||
        containsOwnerValue(profileId, child, seen));
    }
    if (value instanceof Set) return [...value].some((item) => containsOwnerValue(profileId, item, seen));
    return Object.entries(value).some(([key, child]) =>
      (isOwnerKey(key) && typeof child === "string" && child.trim() === profileId) ||
      containsOwnerValue(profileId, child, seen));
  } finally { seen.delete(value); }
}

export function exportValidatedProfile(profile, registryEntries, collections = {}) {
  assertValidProfile(profile);
  const { checked: rawChecked, omitted } = checkedProfileCollections(registryEntries, collections);
  const checked = structuredClone(rawChecked);
  const exported = {};
  const missingProfileIdRows = {};
  for (const name of PROFILE_COLLECTIONS) {
    const partitioned = partitionProfileRows(profile.profile_id, checked[name]);
    exported[name] = structuredClone(partitioned.own);
    exported[name].forEach((row, index) =>
      assertNoNestedCrossProfile(profile.profile_id, row, `${name}[${index}]`),
    );
    missingProfileIdRows[name] = partitioned.missingProfileId.length;
  }
  return {
    profile_id: profile.profile_id,
    schema_version: profile.schema_version,
    config: structuredClone(profile),
    ...exported,
    diagnostics: {
      omitted_collections: omitted,
      missing_profile_id_rows: missingProfileIdRows,
      registry_entries: Array.isArray(registryEntries) ? registryEntries.length : 0,
      complete:
        registryComplete(profile, registryEntries) &&
        omitted.length === 0 &&
        Object.values(missingProfileIdRows).every((count) => count === 0),
    },
    deletion: {
      supported: true,
      scope: "profile config, registry state, events, customers, orders, content",
      implementation:
        "deleteValidatedProfileCollections proves the collection contract; each business codebase implements storage deletion",
    },
  };
}

export function deleteValidatedProfileCollections(
  profile,
  registryEntries,
  collections = {},
  request = {},
) {
  assertValidProfile(profile);
  if (request.confirmation_profile_id !== profile.profile_id) {
    throw new Error("deletion confirmation must exactly match profile_id");
  }
  if (!isValidIsoDate(request.requested_at)) {
    throw new Error("deletion requested_at must be a valid ISO calendar date (YYYY-MM-DD)");
  }
  if (request.requested_at > todayIsoDate()) {
    throw new Error("deletion requested_at must not be in the future");
  }
  if (daysBetween(request.requested_at, todayIsoDate()) > 366) {
    throw new Error("deletion requested_at is stale: older than 366 days");
  }
  const { checked: rawChecked, omitted } = checkedProfileCollections(registryEntries, collections);
  const checked = structuredClone(rawChecked);
  const remaining = {};
  const deletedCounts = {};
  const missingProfileIdRows = {};
  let remainingProfileRows = 0;
  for (const name of PROFILE_COLLECTIONS) {
    const partitioned = partitionProfileRows(profile.profile_id, checked[name]);
    partitioned.own.forEach((row, index) =>
      assertNoNestedCrossProfile(profile.profile_id, row, `${name}[${index}]`),
    );
    remaining[name] = structuredClone([
      ...partitioned.other,
      ...partitioned.missingProfileId,
    ]);
    deletedCounts[name] = partitioned.own.length;
    missingProfileIdRows[name] = partitioned.missingProfileId.length;
    remainingProfileRows += remaining[name].filter(
      (row) => row.profile_id === profile.profile_id,
    ).length;
    for (const row of remaining[name]) {
      if (row.profile_id !== profile.profile_id && containsOwnerValue(profile.profile_id, row)) {
        remainingProfileRows += 1;
      }
    }
  }
  const missingTotal = Object.values(missingProfileIdRows).reduce(
    (sum, count) => sum + count,
    0,
  );
  return {
    profile_id: profile.profile_id,
    tombstone: {
      profile_id: profile.profile_id,
      requested_at: request.requested_at,
      deleted_counts: deletedCounts,
      omitted_collections: omitted,
      config_deleted: false,
      config_deletion:
        "not performed by the collection contract; storage deletion is per-business implementation",
    },
    remaining,
    verification: {
      remaining_profile_rows: remainingProfileRows,
      omitted_collections: omitted,
      missing_profile_id_rows: missingProfileIdRows,
      registry_entries: Array.isArray(registryEntries) ? registryEntries.length : 0,
      complete:
        registryComplete(profile, registryEntries) &&
        omitted.length === 0 &&
        remainingProfileRows === 0 &&
        missingTotal === 0,
    },
  };
}
