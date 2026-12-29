import Head from "next/head";
import Shell from "../../components/overhaul/Shell";
import Band from "../../components/overhaul/frames/Band";
import { typeClass } from "../../lib/overhaul/tokens";
import {
  STUB_ITEMS,
  FENCED_ITEMS,
  type StubItem,
} from "../../lib/overhaul/stub-map-data";

// INTERNAL — the stub map (Two-Lane Build System, Part 3, Wave 0).
// Not linked from the public navigation. It lists every STUB and FENCED row
// of the Decision Inventory with the ruling or gate that unlocks it, so a
// stub is never a silent decision. Data is generated from the inventory —
// see lib/overhaul/stub-map-data.ts.

function ItemTable({ items }: { items: StubItem[] }) {
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr>
            <th className={`${typeClass.l2} border-b-2 border-[color:var(--fl-color-slate)] px-2 py-2`}>
              Row
            </th>
            <th className={`${typeClass.l2} border-b-2 border-[color:var(--fl-color-slate)] px-2 py-2`}>
              Decision
            </th>
            <th className={`${typeClass.l2} border-b-2 border-[color:var(--fl-color-slate)] px-2 py-2`}>
              Wave
            </th>
            <th className={`${typeClass.l2} border-b-2 border-[color:var(--fl-color-slate)] px-2 py-2`}>
              Unlocks when
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} className="align-top">
              <td className="border-b border-[color:var(--fl-color-stone)] px-2 py-2 font-bold">
                {item.id}
              </td>
              <td className="border-b border-[color:var(--fl-color-stone)] px-2 py-2">
                {item.decision}
              </td>
              <td className="border-b border-[color:var(--fl-color-stone)] px-2 py-2">
                {item.wave}
              </td>
              <td className="border-b border-[color:var(--fl-color-stone)] px-2 py-2">
                {item.unlocks}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function StubMap() {
  return (
    <Shell>
      <Head>
        <title>Internal — Stub Map (Overhaul)</title>
        <meta name="robots" content="noindex" />
      </Head>
      <Band tone="slate">
        <h1 className={typeClass.l1}>Stub map — internal</h1>
        <p className="mt-2">
          Every open or fenced decision in the overhaul, and what unlocks it.
          Source: the Decision Inventory, 2026-12-29. {STUB_ITEMS.length}{" "}
          stubs · {FENCED_ITEMS.length} fenced.
        </p>
      </Band>
      <Band tone="white">
        <h2 className={typeClass.l1}>
          STUB — frame designed, decision still open ({STUB_ITEMS.length})
        </h2>
        <ItemTable items={STUB_ITEMS} />
      </Band>
      <Band tone="bone">
        <h2 className={typeClass.l1}>
          FENCED — do not build yet ({FENCED_ITEMS.length})
        </h2>
        <p className={`${typeClass.l3} mt-2`}>
          The decision may stand, but its build surface is fenced — checkout,
          charity money, legal gates, or Gavin&apos;s launch gate.
        </p>
        <ItemTable items={FENCED_ITEMS} />
      </Band>
    </Shell>
  );
}
