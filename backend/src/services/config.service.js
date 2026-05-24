// "Show me the config file backing this service" — yaml for docker compose
// services, the systemd unit file (with drop-ins) for systemd units.
import fs from 'node:fs/promises';
import { inspectContainer } from '../data/docker.repo.js';
import { showProperties } from '../data/systemd.repo.js';
import { config } from '../config.js';

export const configService = {
  async read(kind, ref) {
    if (kind === 'systemd') return readSystemdUnit(ref);
    if (kind === 'docker')  return readDockerCompose(ref);
    return { error: `unknown kind: ${kind}` };
  },
};

async function readSystemdUnit(unit) {
  try {
    const fields = await showProperties(unit, ['FragmentPath', 'DropInPaths']);
    const frag  = fields.FragmentPath;
    const drops = (fields.DropInPaths || '').split(/\s+/).filter(Boolean);
    if (!frag) return { error: `no FragmentPath for ${unit}` };
    const parts = [];
    try {
      const main = await fs.readFile(`${config.hostRootfs}${frag}`, 'utf8');
      parts.push(`# ${frag}\n${main}`);
    } catch (e) {
      return { error: `Cannot read ${frag}: ${e.message}` };
    }
    for (const d of drops) {
      try {
        const c = await fs.readFile(`${config.hostRootfs}${d}`, 'utf8');
        parts.push(`\n# drop-in: ${d}\n${c}`);
      } catch { /* drop-in missing — skip silently */ }
    }
    return {
      source: frag + (drops.length ? ` (+ ${drops.length} drop-in${drops.length > 1 ? 's' : ''})` : ''),
      content: parts.join('\n'),
      language: 'ini',
      editable: false,
    };
  } catch (err) {
    return { error: err.stderr?.toString().trim() || err.message };
  }
}

async function readDockerCompose(ref) {
  try {
    const info = await inspectContainer(ref);
    const labels = info.Config?.Labels || {};
    const cfgPath = labels['com.docker.compose.project.config_files'];
    const wd      = labels['com.docker.compose.project.working_dir'];
    const service = labels['com.docker.compose.service'];

    if (cfgPath) {
      try {
        const content = await fs.readFile(`${config.hostRootfs}${cfgPath}`, 'utf8');
        return {
          source: cfgPath,
          content,
          language: 'yaml',
          service,
          workingDir: wd,
          editable: false,
          note: 'Compose file (read-only view). Editor coming in a follow-up.',
        };
      } catch (e) {
        return {
          error: `Cannot read ${cfgPath}: ${e.code === 'ENOENT' ? 'not found via /host/rootfs bind' : e.message}`,
          cfg: cfgPath, wd, service,
        };
      }
    }

    // No compose labels — fall back to an inspect summary.
    return {
      source: `docker inspect ${ref} (no compose labels found)`,
      content: JSON.stringify({
        Image: info.Config?.Image,
        Cmd: info.Config?.Cmd,
        Entrypoint: info.Config?.Entrypoint,
        Env: info.Config?.Env,
        Labels: labels,
        NetworkMode: info.HostConfig?.NetworkMode,
        PortBindings: info.HostConfig?.PortBindings,
        Mounts: info.Mounts,
      }, null, 2),
      language: 'json',
      editable: false,
    };
  } catch (err) {
    return { error: err.message };
  }
}
