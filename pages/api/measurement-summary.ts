import { NextApiRequest, NextApiResponse } from "next";
import { requireAdmin, getSql, ensureProgramTables } from "../../lib/programAdmin";
import {
  buildMeasurementSummary,
  deriveMeasurementSource,
  type GroupedCount,
} from "../../lib/measurement";

// Stan measurement summary (2026-12-03, preview). Admin-only.
// Named denominators — visitors / opt_ins / downloads — with
// source and angle breakdowns (lib/measurement.ts owns definitions).
// Honesty rules: a metric whose query fails or whose DB is absent
// reports null (blank), never a faked zero; unknown attribution is a
// null-source / null-angle row; gated channels (search console,
// partner, email) always report blank until their gate clears.

type SqlTag = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<Record<string, unknown>[]>;

async function countOrNull(
  label: string,
  run: () => Promise<Record<string, unknown>[]>
): Promise<number | null> {
  try {
    const rows = await run();
    return Number(rows[0]?.n ?? 0);
  } catch (err) {
    console.error(`[measurement-summary] ${label} failed (blank):`, err);
    return null;
  }
}

async function groupedOrNull(
  label: string,
  run: () => Promise<Record<string, unknown>[]>,
  keyOf: (row: Record<string, unknown>) => string | null
): Promise<GroupedCount[] | null> {
  try {
    const rows = await run();
    return rows.map((row) => ({ key: keyOf(row), n: Number(row.n ?? 0) }));
  } catch (err) {
    console.error(`[measurement-summary] ${label} failed (blank):`, err);
    return null;
  }
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const adminEmail = await requireAdmin(req, res);
  if (!adminEmail) return;

  const sql = (await getSql()) as SqlTag | null;
  if (!sql) {
    // No DB: everything is unknown — blank, never zero.
    return res.status(200).json({
      data_status: "unavailable",
      ...buildMeasurementSummary({
        totals: { visitors: null, opt_ins: null, downloads: null },
        bySource: { visitors: null, opt_ins: null, downloads: null },
        byAngle: { visitors: null, opt_ins: null, downloads: null },
      }),
    });
  }

  try {
    await ensureProgramTables(sql);
  } catch (err) {
    console.error("[measurement-summary] table ensure failed:", err);
  }

  const visitors = await countOrNull(
    "visitors total",
    () =>
      sql`SELECT count(*)::int AS n FROM events WHERE page = '/start' AND event = 'view'`
  );
  const optIns = await countOrNull(
    "opt_ins total",
    () => sql`SELECT count(*)::int AS n FROM leads WHERE source = 'guide'`
  );
  const downloads = await countOrNull(
    "downloads total",
    () =>
      sql`SELECT count(*)::int AS n FROM events WHERE event = 'guide_download'`
  );

  const visitorsBySource = await groupedOrNull(
    "visitors by source",
    () =>
      sql`SELECT source, count(*)::int AS n FROM events WHERE page = '/start' AND event = 'view' GROUP BY source`,
    (row) => (row.source === null ? null : String(row.source))
  );
  // Opt-in source is derived from stored attribution with the same
  // allowlist mapping visitors/downloads use — one meaning of source.
  const optInsBySource = await groupedOrNull(
    "opt_ins by source",
    () =>
      sql`SELECT utm_source, (post_id IS NOT NULL) AS has_post, count(*)::int AS n FROM leads WHERE source = 'guide' GROUP BY utm_source, (post_id IS NOT NULL)`,
    (row) =>
      deriveMeasurementSource({
        hasPostId: row.has_post === true,
        utm_source: row.utm_source === null ? null : String(row.utm_source),
      })
  );
  const downloadsBySource = await groupedOrNull(
    "downloads by source",
    () =>
      sql`SELECT source, count(*)::int AS n FROM events WHERE event = 'guide_download' GROUP BY source`,
    (row) => (row.source === null ? null : String(row.source))
  );

  const visitorsByAngle = await groupedOrNull(
    "visitors by angle",
    () =>
      sql`SELECT angle_tag, count(*)::int AS n FROM events WHERE page = '/start' AND event = 'view' GROUP BY angle_tag`,
    (row) => (row.angle_tag === null ? null : String(row.angle_tag))
  );
  const optInsByAngle = await groupedOrNull(
    "opt_ins by angle",
    () =>
      sql`SELECT angle_tag, count(*)::int AS n FROM leads WHERE source = 'guide' GROUP BY angle_tag`,
    (row) => (row.angle_tag === null ? null : String(row.angle_tag))
  );
  const downloadsByAngle = await groupedOrNull(
    "downloads by angle",
    () =>
      sql`SELECT angle_tag, count(*)::int AS n FROM events WHERE event = 'guide_download' GROUP BY angle_tag`,
    (row) => (row.angle_tag === null ? null : String(row.angle_tag))
  );

  return res.status(200).json({
    data_status: "measured",
    ...buildMeasurementSummary({
      totals: { visitors, opt_ins: optIns, downloads },
      bySource: {
        visitors: visitorsBySource,
        opt_ins: optInsBySource,
        downloads: downloadsBySource,
      },
      byAngle: {
        visitors: visitorsByAngle,
        opt_ins: optInsByAngle,
        downloads: downloadsByAngle,
      },
    }),
  });
}
