// HMAC access that works in BOTH runtimes the purchase engine runs
// in (trunk repair, found during S-B2a):
//
//  - Node (tests, API routes, SSR): the REAL node:crypto, loaded
//    lazily through eval("require") so webpack never statically
//    resolves the "node:" scheme for the client bundle (a static
//    import failed the whole site build at HEAD — the in-browser
//    preview walk imports these modules).
//  - Browser (the preview walk): the pure-TS shim in crypto-shim.ts,
//    proven byte-equal to node:crypto by crypto-shim.test.ts.
//
// Real Stripe signature verification runs server-side, where the real
// implementation is always the one used.

import {
  createHmac as shimCreateHmac,
  timingSafeEqual as shimTimingSafeEqual,
} from "./crypto-shim";

interface NodeCryptoLike {
  createHmac(algorithm: string, key: string): { update(data: string, enc: string): { digest(enc: string): string } };
  timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean;
}

let nodeCrypto: NodeCryptoLike | null = null;
try {
  if (typeof window === "undefined") {
    // eslint-disable-next-line no-eval
    nodeCrypto = eval("require")("node:crypto") as NodeCryptoLike;
  }
} catch {
  nodeCrypto = null;
}

export function createHmac(algorithm: string, key: string) {
  if (nodeCrypto) return nodeCrypto.createHmac(algorithm, key);
  return shimCreateHmac(algorithm, key);
}

export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (nodeCrypto) return nodeCrypto.timingSafeEqual(a, b);
  return shimTimingSafeEqual(a, b);
}
