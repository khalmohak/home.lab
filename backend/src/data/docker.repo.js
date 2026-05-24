// Docker repo — thin adapter over dockerode. No business logic.
import Docker from 'dockerode';
import { PassThrough } from 'node:stream';
import { ttlCache } from '../lib/cache.js';

const docker = new Docker({ socketPath: '/var/run/docker.sock' });

function normalize(c) {
  const name = (c.Names?.[0] || '').replace(/^\//, '');
  const healthMatch = /\((healthy|unhealthy|starting)\)/.exec(c.Status || '');
  return {
    id: c.Id.slice(0, 12),
    name,
    image: c.Image,
    state: c.State,
    status: c.Status,
    health: healthMatch ? healthMatch[1] : null,
    ports: c.Ports || [],
    labels: c.Labels || {},
  };
}

async function listAll() {
  const list = await docker.listContainers({ all: true });
  return list.map(normalize);
}
export const listContainers = ttlCache(listAll, 3000);

// Raw (un-normalized, un-cached) full container list — used by the Docker
// page where we need labels, mounts, and the raw inspect fields.
export async function listContainersRaw() {
  return docker.listContainers({ all: true });
}

export function getContainer(ref) {
  return docker.getContainer(ref);
}

export async function inspectContainer(ref) {
  return docker.getContainer(ref).inspect();
}

// One-shot stats sample. dockerode supports stream:false for a single snapshot.
export async function containerStats(ref) {
  return docker.getContainer(ref).stats({ stream: false });
}

// Run a shell command inside a container, capture stdout/stderr.
export async function execCapture(ref, cmd, { timeoutMs = 10000 } = {}) {
  const ct = docker.getContainer(ref);
  const exec = await ct.exec({
    Cmd: ['sh', '-c', cmd],
    AttachStdout: true,
    AttachStderr: true,
  });
  const stream = await exec.start({ hijack: true, stdin: false });
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  let outBuf = '', errBuf = '';
  stdout.on('data', (d) => { outBuf += d.toString(); });
  stderr.on('data', (d) => { errBuf += d.toString(); });
  docker.modem.demuxStream(stream, stdout, stderr);
  await Promise.race([
    new Promise((resolve, reject) => {
      stream.on('end', resolve);
      stream.on('error', reject);
    }),
    new Promise((_, rej) => setTimeout(() => rej(new Error('exec timeout')), timeoutMs)),
  ]);
  const info = await exec.inspect();
  return { code: info.ExitCode ?? 0, stdout: outBuf, stderr: errBuf };
}

// Re-export the raw modem too — shell/log streaming needs demuxStream.
export const dockerModem = docker.modem;

// Image / pull helpers ────────────────────────────────────────────────────
export async function listImages() {
  return docker.listImages({ all: false });
}

export async function listImagesAll() {
  return docker.listImages({ all: true });
}

export async function inspectImage(ref) {
  return docker.getImage(ref).inspect();
}

export async function removeImage(ref, { force = false } = {}) {
  return docker.getImage(ref).remove({ force });
}

// Image prune — by default removes only dangling. `until` filter accepts
// "24h" style values for older-than pruning.
export async function pruneImages({ dangling = true } = {}) {
  return docker.pruneImages({
    filters: JSON.stringify({ dangling: [String(!!dangling)] }),
  });
}

// Streaming pull. Returns a promise that resolves once docker reports done,
// or rejects on stream error. Progress events are passed through onEvent if
// provided.
export function pullImage(ref, onEvent) {
  return new Promise((resolve, reject) => {
    docker.pull(ref, (err, stream) => {
      if (err) return reject(err);
      docker.modem.followProgress(
        stream,
        (e, output) => e ? reject(e) : resolve(output),
        (event) => { try { onEvent?.(event); } catch {} },
      );
    });
  });
}

// Volume helpers ──────────────────────────────────────────────────────────
export async function listVolumes() {
  const res = await docker.listVolumes();
  return res.Volumes || [];
}

export async function inspectVolume(name) {
  return docker.getVolume(name).inspect();
}

export async function removeVolume(name, { force = false } = {}) {
  return docker.getVolume(name).remove({ force });
}

export async function pruneVolumes() {
  return docker.pruneVolumes();
}

// Network helpers ─────────────────────────────────────────────────────────
export async function listNetworks() {
  return docker.listNetworks();
}

export async function inspectNetwork(id) {
  return docker.getNetwork(id).inspect();
}

export async function pruneNetworks() {
  return docker.pruneNetworks();
}

// System / disk usage (docker system df) ──────────────────────────────────
export async function systemDf() {
  return new Promise((resolve, reject) => {
    docker.df((err, data) => err ? reject(err) : resolve(data));
  });
}
