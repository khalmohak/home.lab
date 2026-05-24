// Live service discovery — merges every docker container and every
// "interesting" systemd unit into a unified `Service` list. Adds
// categorization heuristics + URL inference.
//
// Returns Service[] where Service = {
//   id, kind, ref, name, category, status, url, description, detail
// }
import { listContainers } from '../data/docker.repo.js';
import { listAllUnits }   from '../data/systemd.repo.js';
import { ttlCache } from '../lib/cache.js';

// ─── categorization ───────────────────────────────────────────────────────
const CATEGORIES = [
  [/(plex|jellyfin|emby|navidrome|shoko|sonarr|radarr|lidarr|prowlarr|bazarr|tautulli|kavita|audiobookshelf|mpd|icecast|lyrionmusic)/i, 'media'],
  [/(postgres|mysql|mariadb|redis|cassandra|mongo|elastic|teak-db|n8n-postgres|proxy-manager-db|memcached|clickhouse|valkey)/i, 'data'],
  [/(n8n|airflow|homeassistant|home-assistant|node-red|temporal|prefect|huginn)/i, 'automation'],
  [/(ollama|llama|gpt|stable-diffusion|comfyui|whisper|automatic1111|sd-webui)/i, 'ai'],
  [/(nginx|caddy|traefik|haproxy|proxy-manager|cockpit|portainer|docker|containerd|supervisor)/i, 'infra'],
  [/(filebrowser|samba|smbd|nmbd|nfs|seafile|nextcloud|syncthing|qbittorrent|transmission|deluge|sabnzbd)/i, 'storage'],
  [/(tailscale|zerotier|wireguard|ufw|fail2ban|adguard|pihole|unbound|dnsmasq)/i, 'network'],
  [/(prometheus|grafana|loki|alertmanager|uptime|healthchecks|netdata|telegraf|influxdb)/i, 'observability'],
];

function categorize(name) {
  for (const [re, cat] of CATEGORIES) if (re.test(name)) return cat;
  return 'other';
}

// ─── name prettify ────────────────────────────────────────────────────────
const SMALLS = new Set(['n8n', 'mpd', 'ssh', 'db', 'api', 'ui', 'tv', 'dns', 'vpn']);
function prettyName(raw) {
  return raw
    .replace(/\.service$/, '')
    .replace(/[._]/g, '-')
    .split('-')
    .map((w) => (SMALLS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ')
    .trim();
}

// ─── URL inference for docker containers ──────────────────────────────────
const HTTPS_PORTS = new Set([443, 8443]);
const PREFER       = [443, 80, 8080, 8443, 3000, 8000, 8888];
const NON_HTTP_PORTS = new Set([
  5432,5433, 3306, 6379,
  9042,9160,7000,7001,7199,
  27017,27018,27019,
  11211, 5984,
  9200,9300,
  8086, 5672,15672, 9092,9093, 2181,
  22,21,25,53,110,143,
]);
const NON_HTTP_OVERRIDES = new Set([9200, 15672]); // these *are* HTTP

function inferDockerUrl(c) {
  if (c.labels?.['homelab.url']) return c.labels['homelab.url'];
  const published = (c.ports || []).filter((p) => p.PublicPort && p.Type === 'tcp');
  const httpish = published.filter((p) =>
    NON_HTTP_OVERRIDES.has(p.PrivatePort) ||
    NON_HTTP_OVERRIDES.has(p.PublicPort) ||
    (!NON_HTTP_PORTS.has(p.PrivatePort) && !NON_HTTP_PORTS.has(p.PublicPort))
  );
  if (!httpish.length) return null;
  for (const pref of PREFER) {
    const m = httpish.find((p) => p.PrivatePort === pref || p.PublicPort === pref);
    if (m) {
      const proto = HTTPS_PORTS.has(m.PrivatePort) || HTTPS_PORTS.has(m.PublicPort) ? 'https' : 'http';
      return `${proto}://localhost:${m.PublicPort}`;
    }
  }
  httpish.sort((a, b) => a.PublicPort - b.PublicPort);
  return `http://localhost:${httpish[0].PublicPort}`;
}

function dockerStatus(c) {
  if (c.state !== 'running') return 'down';
  if (c.health === 'unhealthy') return 'unhealthy';
  if (c.health === 'starting')  return 'idle';
  return 'up';
}

// ─── systemd noise filter ─────────────────────────────────────────────────
const SYSTEMD_NOISE = new RegExp(
  '^(' +
  [
    'systemd-.+','user@.+','user-runtime-dir@.+','session-.+',
    'getty@.+','serial-getty@.+','console-getty',
    'dbus.*','polkit.*','polkitd','udisks.*','NetworkManager.*',
    'ModemManager','snapd.*','packagekit','colord','cups.*',
    'gdm.*','gnome-.+','switcheroo-control','upower','wpa_supplicant',
    'bluetooth','avahi-.+','thermald','fwupd','unattended-upgrades',
    'apparmor','apport.*','acpid','rtkit-daemon','kerneloops',
    'irqbalance','chrony','cron','rsyslog','kmod-static-nodes',
    'com\\.system76\\..+','pop-upgrade','nvidia-persistenced',
    'touchegg','plymouth-.+','iio-sensor-proxy',
    'fstrim','logrotate','mdmonitor',
    'cockpit-wsinstance-.+',
    'accounts-daemon','alsa-restore','alsa-state','binfmt-support',
    'blk-availability','console-setup','finalrd','ifupdown-pre',
    'keyboard-setup','lvm2-monitor','lvm2-.+','netfilter-persistent',
    'networkd-dispatcher','networking','ifup@.+','ifupdown',
    'nvidia-powerd','qemu-kvm','multipathd','iscsid','open-iscsi',
    'rpcbind','rpc-.+','nfs-.+','auditd',
    'mountkernfs','mountnfs','modprobe@.+',
  ].join('|') +
  ')(\\.service)?$'
);

function isInterestingUnit(u) {
  if (u.load === 'not-found') return false;
  const bare = u.unit.replace(/\.service$/, '');
  if (SYSTEMD_NOISE.test(bare) || SYSTEMD_NOISE.test(u.unit)) return false;
  if (u.active === 'inactive' && u.sub === 'dead') return false;
  if (['exited','plugged','mounted'].includes(u.sub)) return false;
  return true;
}

function unitStatus(u) {
  if (u.active === 'active')     return 'up';
  if (u.active === 'failed')     return 'down';
  if (['activating','reloading'].includes(u.active)) return 'idle';
  return 'down';
}

// ─── public api ───────────────────────────────────────────────────────────
async function discover() {
  const [containers, units] = await Promise.all([
    listContainers(),
    listAllUnits().catch(() => []),
  ]);
  const services = [];

  for (const c of containers) {
    services.push({
      id:          `docker:${c.name}`,
      kind:        'docker',
      ref:         c.name,
      name:        prettyName(c.name),
      category:    categorize(c.name),
      status:      dockerStatus(c),
      url:         inferDockerUrl(c),
      description: null,
      detail: {
        container: c.name,
        state:     c.state,
        status:    c.status,
        health:    c.health,
        image:     c.image,
        ports:     c.ports,
        labels:    c.labels,
      },
    });
  }
  for (const u of units) {
    if (!isInterestingUnit(u)) continue;
    const bare = u.unit.replace(/\.service$/, '');
    services.push({
      id:          `unit:${u.unit}`,
      kind:        'systemd',
      ref:         u.unit,
      name:        prettyName(bare),
      category:    categorize(bare),
      status:      unitStatus(u),
      url:         null,
      description: u.description || null,
      detail: {
        unit:        u.unit,
        active:      u.active,
        sub:         u.sub,
        description: u.description,
      },
    });
  }
  return services;
}

export const discoveryService = {
  list: ttlCache(discover, 3000),
};
