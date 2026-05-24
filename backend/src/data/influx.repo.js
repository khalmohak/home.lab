// Tiny InfluxDB 2.x query client. Talks to the HTTP API at /api/v2/query
// using a Token, sends a Flux script, parses the annotated-CSV response into
// row objects. Just enough to power the speedtest dashboard — no writes,
// no schemas, no aggregations beyond what Flux itself does.
//
// The token is read at call time so the secret can be rotated without
// restarting the backend.

const DEFAULT_URL = 'http://127.0.0.1:8086';

export async function fluxQuery({ url = DEFAULT_URL, org, token, flux, signal }) {
  if (!token) throw new Error('influx token required');
  if (!org)   throw new Error('influx org required');
  const res = await fetch(`${url}/api/v2/query?org=${encodeURIComponent(org)}`, {
    method: 'POST',
    headers: {
      'Authorization': `Token ${token}`,
      'Content-Type':  'application/vnd.flux',
      'Accept':        'application/csv',
    },
    body: flux,
    signal,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`influx ${res.status}: ${text.slice(0, 400)}`);
  }
  const csv = await res.text();
  return parseAnnotatedCsv(csv);
}

// Flux returns one or more "tables", each prefixed with #datatype / #group /
// #default annotations, then a header row, then data. Tables are separated
// by blank lines. We return a flat list of objects, each carrying its column
// values plus a `_table` index in case the caller cares.
function parseAnnotatedCsv(csv) {
  const rows = [];
  const lines = csv.split(/\r?\n/);
  let i = 0;
  let tableIdx = 0;
  while (i < lines.length) {
    // skip blank lines between tables
    while (i < lines.length && lines[i].trim() === '') i++;
    if (i >= lines.length) break;

    // annotation lines start with `#`
    const datatypes = readAnnotation(lines, i, '#datatype'); if (datatypes.i > i) i = datatypes.i;
    const groups    = readAnnotation(lines, i, '#group');    if (groups.i    > i) i = groups.i;
    const defaults  = readAnnotation(lines, i, '#default');  if (defaults.i  > i) i = defaults.i;

    if (i >= lines.length || lines[i].trim() === '') continue;
    const header = splitCsv(lines[i]);
    i++;

    while (i < lines.length && lines[i].trim() !== '') {
      const cells = splitCsv(lines[i]);
      // CSV from /api/v2/query starts with an empty "result" column (the
      // annotations have a leading empty cell too).
      const row = {};
      for (let j = 0; j < header.length; j++) {
        const key = header[j];
        if (!key || key === 'result' || key === 'table') continue;
        const raw = cells[j];
        row[key] = coerce(raw, datatypes.values?.[j]);
      }
      row._table = tableIdx;
      rows.push(row);
      i++;
    }
    tableIdx++;
  }
  return rows;
}

function readAnnotation(lines, i, prefix) {
  if (i >= lines.length || !lines[i].startsWith(prefix)) return { i, values: null };
  const values = splitCsv(lines[i]);
  return { i: i + 1, values };
}

// Influx CSV doesn't use embedded commas/quotes in values we care about, so a
// straight split is fine. We still trim trailing CR just in case.
function splitCsv(line) {
  return line.replace(/\r$/, '').split(',');
}

function coerce(raw, type) {
  if (raw === '' || raw == null) return null;
  switch (type) {
    case 'long':
    case 'unsignedLong':
    case 'double':
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    case 'boolean':
      return raw === 'true';
    case 'dateTime:RFC3339':
    case 'dateTime':
      return raw; // keep as ISO string; clients can Date.parse if they need
    default:
      return raw;
  }
}
