// Pure ownership / access logic. No database, network, or provider imports.
//
// Ownership and membership access are distinct:
// - an owned item stays owned (and accessible) when membership lapses or is
//   cancelled; ownership is not rented from the membership
// - membership access exists only while membership is active; it is lost on
//   lapse and revoked on cancellation
// Every event is idempotent by event id.

export function emptyAccessState() {
  return { ownedItemIds: [], membershipStatus: "none", processedEventIds: [] };
}

export function processAccessEvent(state, event) {
  if (typeof event.eventId !== "string" || event.eventId.length === 0) {
    throw new TypeError("eventId must be a non-empty string");
  }
  if (state.processedEventIds.includes(event.eventId)) {
    return { state, duplicate: true };
  }

  let ownedItemIds = state.ownedItemIds;
  let membershipStatus = state.membershipStatus;
  switch (event.type) {
    case "item_purchased":
      if (typeof event.itemId !== "string" || event.itemId.length === 0) {
        throw new TypeError("itemId must be a non-empty string");
      }
      if (!ownedItemIds.includes(event.itemId)) {
        ownedItemIds = [...ownedItemIds, event.itemId];
      }
      break;
    case "membership_started":
    case "membership_renewed":
      membershipStatus = "active";
      break;
    case "membership_lapsed":
      // Lapse ends membership access; ownership is untouched.
      if (membershipStatus === "active") membershipStatus = "lapsed";
      break;
    case "membership_cancelled":
      // Cancellation revokes membership access; ownership is untouched.
      membershipStatus = "cancelled";
      break;
    default:
      throw new TypeError(`unknown access event type: ${JSON.stringify(event)}`);
  }

  return {
    state: {
      ownedItemIds,
      membershipStatus,
      processedEventIds: [...state.processedEventIds, event.eventId],
    },
    duplicate: false,
  };
}

export function ownsItem(state, itemId) {
  return state.ownedItemIds.includes(itemId);
}

export function hasMembershipAccess(state) {
  return state.membershipStatus === "active";
}

/** @param {{kind: "owned_item", itemId: string} | {kind: "membership"}} query */
export function canAccess(state, query) {
  return query.kind === "owned_item"
    ? ownsItem(state, query.itemId)
    : hasMembershipAccess(state);
}
