// Speedtest dashboard service. Reads from the InfluxDB 2.x bucket that the
// `speedtest-tracker` container writes to (hourly Ookla runs).
//
// Schema reminder (measurement = "speedtest"):
//   fields: download_bits, upload_bits, ping_latency, ping_jitter,
//           packet_loss, download_jitter, upload_jitter, download_elapsed,
//           upload_elapsed, download_latency_avg/high/low, upload_latency_*…
//   tags:   isp, server_name, server_id, server_location, server_country,
//           external_ip, scheduled, status, service, app_name
//
// Connection config:
//   - URL / org / bucket come from env (defaults below).
//   - Token comes from the secrets table by name, so we can rotate without
//     redeploying. Configurable via env SPEEDTEST_TOKEN_SECRET_NAME.
import { fluxQuery } from '../data/influx.repo.js';
import { secretsRepo } from '../data/secrets.repo.js';
import { HttpError } from '../lib/errors.js';

const URL        = process.env.INFLUX_URL    || 'http://127.0.0.1:8086';
const ORG        = process.env.INFLUX_ORG    || 'homelab';
const BUCKET     = process.env.INFLUX_BUCKET || 'speedtest';
const TOKEN_NAME = process.env.SPEEDTEST_TOKEN_SECRET_NAME || 'Speed Test Admin Token';

const FIELDS = [
  'download_bits',
  'upload_bits',
  'ping_latency',
  'ping_jitter',
  'packet_loss',
];

function getToken() {
  const row = secretsRepo.getByName(TOKEN_NAME);
  if (!row || !row.value) {
    throw HttpError.upstream(
      `influx token not found — create a secret named "${TOKEN_NAME}" with the bucket token.`,
    );
  }
  return row.value;
}

function run(flux) {
  return fluxQuery({ url: URL, org: ORG, token: getToken(), flux });
}

// Normalize a Flux range like "7d" / "24h" / "30d". Defaults to 7d.
function normWindow(w) {
  if (!w) return '7d';
  if (/^\d+[smhdw]$/.test(w)) return w;
  return '7d';
}

// Pivot Flux returns one row per timestamp with all fields as columns —
// much easier for recharts than long-format.
const fieldFilter = FIELDS
  .map((f) => `r._field == "${f}"`)
  .join(' or ');

export const speedtestService = {
  // Most recent successful run (one row, all fields).
  async latest() {
    const flux = `
      from(bucket: "${BUCKET}")
        |> range(start: -30d)
        |> filter(fn: (r) => r._measurement == "speedtest" and r.status == "completed")
        |> filter(fn: (r) => ${fieldFilter})
        |> last()
        |> pivot(rowKey:["_time","result_id"], columnKey:["_field"], valueColumn:"_value")
        |> group()
        |> sort(columns:["_time"], desc:true)
        |> limit(n:1)
    `;
    const rows = await run(flux);
    return shapeRun(rows[0]);
  },

  // One pivoted point per run inside the window. Useful for line/area charts.
  async timeseries({ window } = {}) {
    const w = normWindow(window);
    const flux = `
      from(bucket: "${BUCKET}")
        |> range(start: -${w})
        |> filter(fn: (r) => r._measurement == "speedtest" and r.status == "completed")
        |> filter(fn: (r) => ${fieldFilter})
        |> pivot(rowKey:["_time","result_id"], columnKey:["_field"], valueColumn:"_value")
        |> group()
        |> sort(columns:["_time"], desc:false)
    `;
    const rows = await run(flux);
    return { window: w, points: rows.map(shapePoint) };
  },

  // Aggregate stats over the window: avg / min / max / p50 / p95.
  async summary({ window } = {}) {
    const w = normWindow(window);
    const flux = `
      base = from(bucket: "${BUCKET}")
        |> range(start: -${w})
        |> filter(fn: (r) => r._measurement == "speedtest" and r.status == "completed")
        |> filter(fn: (r) => ${fieldFilter})

      means = base |> mean()  |> set(key:"_agg", value:"mean")
      maxes = base |> max()   |> set(key:"_agg", value:"max")
      mins  = base |> min()   |> set(key:"_agg", value:"min")
      p50s  = base |> quantile(q: 0.5,  method: "exact_mean") |> set(key:"_agg", value:"p50")
      p95s  = base |> quantile(q: 0.95, method: "exact_mean") |> set(key:"_agg", value:"p95")

      union(tables: [means, maxes, mins, p50s, p95s])
        |> keep(columns: ["_field","_agg","_value"])
    `;
    const rows = await run(flux);

    // Re-shape into { metric: { mean, max, min, p50, p95 } }
    const out = {};
    for (const f of FIELDS) out[f] = {};
    for (const r of rows) {
      if (!FIELDS.includes(r._field) || !r._agg) continue;
      out[r._field][r._agg] = typeof r._value === 'number' ? r._value : null;
    }

    // ISP / server count (handy for the header bar). One quick extra query.
    const tagsFlux = `
      from(bucket: "${BUCKET}")
        |> range(start: -${w})
        |> filter(fn: (r) => r._measurement == "speedtest" and r.status == "completed" and r._field == "download_bits")
        |> keep(columns:["isp","server_name","external_ip"])
    `;
    const tagRows = await run(tagsFlux);
    const isps = new Set();
    const servers = new Set();
    const ips = new Set();
    for (const r of tagRows) {
      if (r.isp) isps.add(r.isp);
      if (r.server_name) servers.add(r.server_name);
      if (r.external_ip) ips.add(r.external_ip);
    }

    return {
      window: w,
      count: tagRows.length,
      stats: out,
      isps: [...isps],
      servers: [...servers],
      externalIps: [...ips],
    };
  },

  // Tabular list of recent runs (most recent first).
  async recent({ limit = 50, window = '30d' } = {}) {
    const w = normWindow(window);
    const flux = `
      from(bucket: "${BUCKET}")
        |> range(start: -${w})
        |> filter(fn: (r) => r._measurement == "speedtest" and r.status == "completed")
        |> filter(fn: (r) => ${fieldFilter})
        |> pivot(rowKey:["_time","result_id"], columnKey:["_field"], valueColumn:"_value")
        |> keep(columns:["_time","result_id","isp","server_name","server_location","external_ip","scheduled","download_bits","upload_bits","ping_latency","ping_jitter","packet_loss"])
        |> group()
        |> sort(columns:["_time"], desc:true)
        |> limit(n: ${Math.min(500, Math.max(1, Number(limit) || 50))})
    `;
    const rows = await run(flux);
    return rows.map(shapeRun);
  },
};

function shapePoint(r) {
  return {
    t: r._time,
    download_mbps: bitsToMbps(r.download_bits),
    upload_mbps:   bitsToMbps(r.upload_bits),
    ping_ms:       roundOrNull(r.ping_latency, 2),
    jitter_ms:     roundOrNull(r.ping_jitter, 2),
    packet_loss:   roundOrNull(r.packet_loss, 2),
  };
}

function shapeRun(r) {
  if (!r) return null;
  return {
    t: r._time,
    id: r.result_id,
    download_mbps: bitsToMbps(r.download_bits),
    upload_mbps:   bitsToMbps(r.upload_bits),
    ping_ms:       roundOrNull(r.ping_latency, 2),
    jitter_ms:     roundOrNull(r.ping_jitter, 2),
    packet_loss:   roundOrNull(r.packet_loss, 2),
    isp:           r.isp || null,
    server:        r.server_name || null,
    serverLocation: r.server_location || null,
    externalIp:    r.external_ip || null,
    scheduled:     r.scheduled === 'true' || r.scheduled === true,
  };
}

function bitsToMbps(bits) {
  if (bits == null) return null;
  const n = typeof bits === 'number' ? bits : Number(bits);
  if (!Number.isFinite(n)) return null;
  return Math.round((n / 1e6) * 100) / 100;
}
function roundOrNull(v, d = 2) {
  if (v == null) return null;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return null;
  const f = Math.pow(10, d);
  return Math.round(n * f) / f;
}
