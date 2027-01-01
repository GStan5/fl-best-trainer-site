// GA_TRACKING_ID will be passed from server-side
export let GA_TRACKING_ID: string | undefined;

// Set the GA tracking ID (called from _app.tsx with server-side data)
export const setGATrackingId = (trackingId: string | undefined) => {
  GA_TRACKING_ID = trackingId;
};

// https://developers.google.com/analytics/devguides/collection/gtagjs/pages
export const pageview = (url: string) => {
  if (typeof window !== "undefined" && GA_TRACKING_ID) {
    window.gtag("config", GA_TRACKING_ID, {
      page_path: url,
    });
  }
};

// https://developers.google.com/analytics/devguides/collection/gtagjs/events
// `params` carries the analytics taxonomy's named parameters for the event
// (analytics-fix-plan-2026-12-21 §3.2 whitelist — e.g. guide_signup carries
// magnet_id + placement_id + the utm_* fields). Only named, approved
// parameters are ever passed; no free-form payloads, no personal data.
export const event = ({
  action,
  category,
  label,
  value,
  params,
}: {
  action: string;
  category: string;
  label?: string;
  value?: number;
  params?: Record<string, string | number>;
}) => {
  if (typeof window !== "undefined" && GA_TRACKING_ID) {
    window.gtag("event", action, {
      event_category: category,
      event_label: label,
      value: value,
      ...(params || {}),
    });
  }
};

// Declare gtag function for TypeScript
declare global {
  interface Window {
    gtag: (...args: any[]) => void;
  }
}
