// Checkout / webhook / access simulation — configuration.
//
// Preview-only pure logic. No database, network, payment-provider, email,
// or site imports; nothing in the live site imports this. No price is
// hardcoded in the logic modules: a sellable item's price either comes
// from the resolver input at checkout time (priceMode "resolver"), from
// this config (priceMode "config", priceMinor set by whoever configures
// the simulation), or is gated while a decision is open (priceMode
// "gated", priceMinor null). Items sharing an exclusiveGroup are variants
// of one purchase (the two Flagship variants; the membership tiers):
// owning or having an open checkout for one variant blocks checkout of
// another, so a customer can never be double-charged for two variants.
// The shipped config below asserts no price
// and no currency: amounts arrive via resolver inputs and the currency
// must be configured (or supplied by the resolver input) before a priced
// session can open. Open policies ship null/gated, never silently decided.

export const CHECKOUT_WEBHOOK_CONFIG = Object.freeze({
  // One simulation instance serves exactly one profile. Every checkout
  // request and every provider event must carry this profileId; anything
  // else is rejected before any lookup, so one profile's payment can
  // never grant another profile access. "profile-1" is a placeholder
  // binding for the preview, consistent with the other Stan slices.
  profileId: "profile-1",
  // Null = not configured here. A priced session needs a currency from
  // config or from the resolver input; with neither it is gated.
  currency: null,
  // Credit auto-apply seam. Subscription credit auto-apply is decided
  // (credit applies to the next billing cycle). One-time auto-apply is
  // not decided in this slice: null means a checkout with an available
  // credit balance is gated rather than silently applying or silently
  // skipping the customer's credit. With no balance it proceeds.
  creditAutoApply: Object.freeze({ one_time: null, subscription: true }),
  // Dunning seam. Retry count, retry spacing (in occurredAt units — the
  // simulation has no clock), and whether membership access continues
  // during dunning are not decided here: nulls mean attempts are recorded
  // and access during dunning resolves gated/null, never guessed.
  dunning: Object.freeze({
    maxRetryAttempts: null,
    retryInterval: null,
    accessDuringDunning: null,
  }),
  // A dispute flags the payment for review; whether access changes on
  // dispute is not decided here (null = flag only, access unchanged).
  disputeAccessPolicy: null,
  // A refund issues credit, never cash. Whether a refund also revokes
  // ownership is not decided here (null = ownership unchanged, flagged).
  refundOwnershipPolicy: null,
  items: Object.freeze({
    "flagship-package": Object.freeze({
      kind: "one_time",
      grants: "ownership",
      exclusiveGroup: "flagship",
      priceMode: "resolver",
      priceMinor: null,
      gateReason: null,
    }),
    "flagship-program-only": Object.freeze({
      kind: "one_time",
      grants: "ownership",
      exclusiveGroup: "flagship",
      priceMode: "resolver",
      priceMinor: null,
      gateReason: null,
    }),
    "membership-core": Object.freeze({
      kind: "subscription",
      grants: "membership",
      exclusiveGroup: "membership",
      priceMode: "resolver",
      priceMinor: null,
      gateReason: null,
    }),
    "membership-top": Object.freeze({
      kind: "subscription",
      grants: "membership",
      exclusiveGroup: "membership",
      priceMode: "resolver",
      priceMinor: null,
      gateReason: null,
    }),
    "membership-founding": Object.freeze({
      kind: "subscription",
      grants: "membership",
      exclusiveGroup: "membership",
      priceMode: "resolver",
      priceMinor: null,
      gateReason: null,
    }),
    // Starter shape is an open decision: gated, no price, and a resolver
    // input claiming a price cannot open it.
    starter: Object.freeze({
      kind: "one_time",
      grants: "ownership",
      exclusiveGroup: null,
      priceMode: "gated",
      priceMinor: null,
      gateReason: "starter-shape-open",
    }),
  }),
});

const CONFIG_KEYS = new Set([
  "profileId",
  "currency",
  "creditAutoApply",
  "dunning",
  "disputeAccessPolicy",
  "refundOwnershipPolicy",
  "items",
]);
const ITEM_KEYS = new Set(["kind", "grants", "exclusiveGroup", "priceMode", "priceMinor", "gateReason"]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isId(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 200;
}

function isPolicy(value) {
  return value === null || value === true || value === false;
}

export function validateCheckoutWebhookConfig(config) {
  const errors = [];
  if (!isPlainObject(config)) return ["config must be an object"];
  for (const key of Object.keys(config)) {
    if (!CONFIG_KEYS.has(key)) errors.push(`config has unknown key: ${key}`);
  }
  if (!isId(config.profileId)) errors.push("profileId must be a non-empty string");
  if (config.currency !== null && !isId(config.currency)) {
    errors.push("currency must be null or a non-empty string");
  }
  if (!isPlainObject(config.creditAutoApply)) {
    errors.push("creditAutoApply must be an object");
  } else {
    for (const key of Object.keys(config.creditAutoApply)) {
      if (key !== "one_time" && key !== "subscription") {
        errors.push(`creditAutoApply has unknown key: ${key}`);
      }
    }
    if (!isPolicy(config.creditAutoApply.one_time)) {
      errors.push("creditAutoApply.one_time must be true, false, or null (open)");
    }
    if (!isPolicy(config.creditAutoApply.subscription)) {
      errors.push("creditAutoApply.subscription must be true, false, or null (open)");
    }
  }
  if (!isPlainObject(config.dunning)) {
    errors.push("dunning must be an object");
  } else {
    for (const key of Object.keys(config.dunning)) {
      if (!["maxRetryAttempts", "retryInterval", "accessDuringDunning"].includes(key)) {
        errors.push(`dunning has unknown key: ${key}`);
      }
    }
    for (const field of ["maxRetryAttempts", "retryInterval"]) {
      const value = config.dunning[field];
      if (value !== null && (!Number.isSafeInteger(value) || value <= 0)) {
        errors.push(`dunning.${field} must be null (open) or a positive safe integer`);
      }
    }
    if (!isPolicy(config.dunning.accessDuringDunning)) {
      errors.push("dunning.accessDuringDunning must be true, false, or null (open)");
    }
  }
  // These policies are open and unimplemented in this slice (flag only /
  // ownership unchanged). Accepting a decided value the logic ignores
  // would silently misrepresent the simulation, so only null validates.
  if (config.disputeAccessPolicy !== null) {
    errors.push("disputeAccessPolicy must be null (open; flag-only in this slice)");
  }
  if (config.refundOwnershipPolicy !== null) {
    errors.push("refundOwnershipPolicy must be null (open; ownership unchanged in this slice)");
  }
  if (!isPlainObject(config.items) || Object.keys(config.items).length === 0) {
    errors.push("items must be a non-empty object");
  } else {
    for (const [itemId, item] of Object.entries(config.items)) {
      if (!isId(itemId) || itemId === "__proto__" || itemId === "constructor") {
        errors.push(`items key is not a usable item id: ${itemId}`);
        continue;
      }
      if (!isPlainObject(item)) {
        errors.push(`items.${itemId} must be an object`);
        continue;
      }
      for (const key of Object.keys(item)) {
        if (!ITEM_KEYS.has(key)) errors.push(`items.${itemId} has unknown key: ${key}`);
      }
      if (item.kind !== "one_time" && item.kind !== "subscription") {
        errors.push(`items.${itemId}.kind must be "one_time" or "subscription"`);
      }
      if (item.grants !== "ownership" && item.grants !== "membership") {
        errors.push(`items.${itemId}.grants must be "ownership" or "membership"`);
      }
      if (item.exclusiveGroup !== null && !isId(item.exclusiveGroup)) {
        errors.push(`items.${itemId}.exclusiveGroup must be null or a non-empty string`);
      }
      if (item.kind === "subscription" && item.grants !== "membership") {
        errors.push(`items.${itemId}: a subscription must grant membership`);
      }
      if (item.kind === "one_time" && item.grants !== "ownership") {
        errors.push(`items.${itemId}: a one-time item must grant ownership`);
      }
      if (item.priceMode === "config") {
        if (!Number.isSafeInteger(item.priceMinor) || item.priceMinor <= 0) {
          errors.push(`items.${itemId}.priceMinor must be a positive safe integer in config price mode`);
        }
        if (item.gateReason !== null) {
          errors.push(`items.${itemId}.gateReason must be null unless gated`);
        }
      } else if (item.priceMode === "resolver") {
        if (item.priceMinor !== null) {
          errors.push(`items.${itemId}.priceMinor must be null in resolver price mode (price arrives via resolver input)`);
        }
        if (item.gateReason !== null) {
          errors.push(`items.${itemId}.gateReason must be null unless gated`);
        }
      } else if (item.priceMode === "gated") {
        if (item.priceMinor !== null) {
          errors.push(`items.${itemId}.priceMinor must be null while gated (open decisions carry no price)`);
        }
        if (!isId(item.gateReason)) {
          errors.push(`items.${itemId}.gateReason must name the open decision while gated`);
        }
      } else {
        errors.push(`items.${itemId}.priceMode must be "resolver", "config", or "gated"`);
      }
    }
  }
  return errors;
}

export function requireValidCheckoutWebhookConfig(config) {
  const errors = validateCheckoutWebhookConfig(config);
  if (errors.length > 0) {
    throw new TypeError(`invalid checkout-webhook config: ${errors.join("; ")}`);
  }
  return config;
}
