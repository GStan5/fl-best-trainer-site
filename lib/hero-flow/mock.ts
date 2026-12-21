// Preview demo driver for /flagship — a scripted visitor so Gavin can walk
// the whole merged flow in the browser without a database or real email.
// "now" is simulated: the demo clock starts at DEMO_NOW and the page's
// buttons advance it, which is what lets one sitting show a 7-day window,
// a 28-day trial, and a 48-hour return window.

import { initialState } from "./flow";
import type { FlowState } from "./types";

export const DEMO_NOW = new Date("2026-12-10T15:00:00Z").getTime();
export const DEMO_ACCOUNT_ID = "acct-preview-1";
export const DEMO_EMAIL = "you@example.com";

export const demoInitialState = (): FlowState => initialState();
