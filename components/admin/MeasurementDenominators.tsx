import { useEffect, useState } from "react";

// Stan measurement denominators (2026-12-03, preview): visitors /
// opt-ins / downloads with source + angle breakdowns, from
// /api/measurement-summary. Blank means unknown or gated — never a
// faked zero. A measured zero shows as 0.

interface DenominatorRow {
  visitors: number | null;
  opt_ins: number | null;
  downloads: number | null;
  opt_in_rate: number | null;
  download_rate: number | null;
}

interface Summary {
  totals: DenominatorRow;
  by_source: Array<
    DenominatorRow & { source: string | null; status: "measured" | "gated" }
  >;
  by_angle: Array<DenominatorRow & { angle_tag: string | null }>;
  gated: Array<{
    channel: string;
    label: string;
    visitors: null;
    opt_ins: null;
    downloads: null;
  }>;
}

function show(value: number | null): string {
  return value === null ? "—" : String(value);
}

function showRate(value: number | null): string {
  return value === null ? "—" : `${Math.round(value * 100)}%`;
}

function Row({
  label,
  row,
  gated,
}: {
  label: string;
  row: DenominatorRow;
  gated?: boolean;
}) {
  return (
    <tr className="border-b border-white/5 text-white/85">
      <td className="py-2 pr-3">
        {label}
        {gated ? <span className="text-white/40 text-xs"> (gated)</span> : null}
      </td>
      <td className="py-2 pr-3 text-right">{show(row.visitors)}</td>
      <td className="py-2 pr-3 text-right">{show(row.opt_ins)}</td>
      <td className="py-2 pr-3 text-right">{show(row.downloads)}</td>
      <td className="py-2 pr-3 text-right text-white/60">
        {showRate(row.opt_in_rate)}
      </td>
      <td className="py-2 text-right text-white/60">
        {showRate(row.download_rate)}
      </td>
    </tr>
  );
}

function Table({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-x-auto mb-4">
      <div className="text-white/60 text-xs uppercase tracking-wide mb-1">
        {title}
      </div>
      <table className="w-full text-left text-sm min-w-[520px]">
        <thead>
          <tr className="text-white/50 border-b border-white/10">
            <th className="py-2 pr-3 font-medium"> </th>
            <th className="py-2 pr-3 font-medium text-right">Visitors</th>
            <th className="py-2 pr-3 font-medium text-right">Opt-ins</th>
            <th className="py-2 pr-3 font-medium text-right">Downloads</th>
            <th className="py-2 pr-3 font-medium text-right">Opt-in rate</th>
            <th className="py-2 font-medium text-right">Download rate</th>
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export default function MeasurementDenominators() {
  const [summary, setSummary] = useState<Summary | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/measurement-summary")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled) setSummary(data);
      })
      .catch(() => {
        if (!cancelled) setSummary(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!summary) return null;

  return (
    <section className="bg-white/[0.04] border border-white/10 rounded-2xl p-6 mb-6">
      <h2 className="font-heading text-xl font-bold text-white mb-1">
        Measurement — visitors / opt-ins / downloads
      </h2>
      <p className="text-white/40 text-xs mb-4">
        Visitors = /start views. Opt-ins = guide signups. Downloads = on-page
        guide download clicks. Blank = unknown or gated, never zero.
      </p>
      <Table title="Totals">
        <Row label="All" row={summary.totals} />
      </Table>
      <Table title="By source">
        {summary.by_source.map((row) => (
          <Row
            key={row.source ?? "unknown"}
            label={row.source ?? "—"}
            row={row}
            gated={row.status === "gated"}
          />
        ))}
        {summary.gated
          .filter(
            (g) => !summary.by_source.some((row) => row.source === g.channel)
          )
          .map((g) => (
            <Row
              key={g.channel}
              label={g.label}
              gated
              row={{
                visitors: null,
                opt_ins: null,
                downloads: null,
                opt_in_rate: null,
                download_rate: null,
              }}
            />
          ))}
      </Table>
      <Table title="By angle">
        {summary.by_angle.map((row) => (
          <Row
            key={row.angle_tag ?? "unknown"}
            label={row.angle_tag ?? "—"}
            row={row}
          />
        ))}
      </Table>
    </section>
  );
}
