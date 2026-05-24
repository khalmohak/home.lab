import React from 'react';
import { toast } from 'sonner';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Folder, File as FileIcon, FileCode, FileText, FileJson, Image as ImageIcon,
  ArrowLeft, ArrowRight, ArrowUp, RotateCw, ChevronRight, HardDrive, Home,
  AlertCircle, X, FolderPlus, Upload, Edit2, Trash2, MoreHorizontal,
  Copy, Eye, Pencil, FilePlus, Download,
} from 'lucide-react';
import { cn } from '../../lib/cn.js';
import { fsApi } from '../../services/index.js';
import { CodeView, CodeEditor, detectLanguage } from './CodeEditor.jsx';
import { DockerIcon } from './DockerIcon.jsx';
import { EmptyState } from './EmptyState.jsx';
import { Skeleton } from './Skeleton.jsx';
import { Sheet } from './Sheet.jsx';
import { ConfirmDialog } from './ConfirmDialog.jsx';

// ─── helpers ──────────────────────────────────────────────────────────────
function fmtSize(bytes) {
  if (bytes == null || isNaN(bytes)) return '—';
  const units = ['B', 'K', 'M', 'G', 'T'];
  let i = 0; let v = bytes;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${i === 0 ? v : v.toFixed(1)}${units[i]}`;
}
function fmtMtime(epoch) {
  if (!epoch) return '—';
  const d = new Date(epoch * 1000);
  const now = Date.now();
  const diff = (now - d.getTime()) / 1000;
  if (diff < 60) return `${diff|0}s ago`;
  if (diff < 3600) return `${(diff/60)|0}m ago`;
  if (diff < 86400) return `${(diff/3600)|0}h ago`;
  if (diff < 86400 * 7) return `${(diff/86400)|0}d ago`;
  return d.toISOString().slice(0, 10);
}
function iconFor(entry) {
  if (entry.type === 'dir')  return Folder;
  if (entry.type === 'link') return FileIcon;
  const ext = (entry.name.split('.').pop() || '').toLowerCase();
  if (['png','jpg','jpeg','gif','svg','webp','ico'].includes(ext)) return ImageIcon;
  if (['json','yaml','yml','toml'].includes(ext))                 return FileJson;
  if (['md','markdown','txt','log'].includes(ext))                return FileText;
  if (['js','jsx','ts','tsx','py','rb','go','rs','sh','bash','conf','ini','service','timer','socket','nginx'].includes(ext)) return FileCode;
  if (entry.name.toLowerCase() === 'dockerfile')                  return FileCode;
  return FileIcon;
}
function rootIcon(kind) {
  if (kind === 'docker') return DockerIcon;
  return HardDrive;
}

function joinPath(parent, name) {
  if (parent === '/' || parent === '') return '/' + name;
  return parent.replace(/\/$/, '') + '/' + name;
}

// ─── main component ───────────────────────────────────────────────────────
// Props:
//   initialRoot — default 'host'
//   initialPath — default '/'
//   pickerMode  — if true, clicking a file calls onPick(file) instead of opening preview
//   onPick      — pickerMode callback
//   onPathChange — (root, path) => void
// Pinned locations + recent are persisted to localStorage under these keys
// only when `enableRecent` / `pinned` are provided — that way embedded uses
// (eg. service drawer picker) don't pollute the recent list.
const RECENT_LS_KEY = 'homelab.files.recent';

function loadRecentFromStorage() {
  try { return JSON.parse(localStorage.getItem(RECENT_LS_KEY)) || []; }
  catch { return []; }
}
function saveRecentToStorage(list) {
  try { localStorage.setItem(RECENT_LS_KEY, JSON.stringify(list.slice(0, 8))); } catch {}
}

export function FileBrowser({
  initialRoot = 'host',
  initialPath = '/',
  pickerMode = false,
  onPick,
  onPathChange,
  className,
  rootsFilter,
  enableWriteOps = false,
  pinned = null,        // [{ root, path, label }] — pinned shortcut list
  enableRecent = false, // when true, FileBrowser tracks + persists recent
}) {
  const [roots, setRoots]   = React.useState([]);
  const [root, setRoot]     = React.useState(initialRoot);
  const [path, setPath]     = React.useState(initialPath);
  const [data, setData]     = React.useState(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError]   = React.useState(null);
  const [filter, setFilter] = React.useState('');
  const [preview, setPreview] = React.useState(null); // {root, path}
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [renameTarget, setRenameTarget] = React.useState(null);   // entry
  const [deleteTarget, setDeleteTarget] = React.useState(null);   // entry
  const [mkdirOpen, setMkdirOpen]       = React.useState(false);
  const [newFileOpen, setNewFileOpen]   = React.useState(false);
  const [openByPathOpen, setOpenByPathOpen] = React.useState(false);
  const [dragOver, setDragOver]         = React.useState(false);
  const [uploading, setUploading]       = React.useState(null);   // { done, total, name }
  const [selectedIdx, setSelectedIdx]   = React.useState(0);
  const [addressEdit, setAddressEdit]   = React.useState(false);  // editable breadcrumb mode
  const [menu, setMenu]                 = React.useState(null);   // { x, y, entry|null }
  const [recent, setRecent] = React.useState(() => enableRecent ? loadRecentFromStorage() : []);
  // Don't record the initial location into `recent`; only user-initiated
  // navigations after first load count.
  const firstFetchRef = React.useRef(true);

  const fileInputRef    = React.useRef(null);
  const addressInputRef = React.useRef(null);
  const dragDepthRef    = React.useRef(0);
  const listRef         = React.useRef(null);
  const containerRef    = React.useRef(null);

  // History — array of {root,path}, with a cursor pointing at the current pos.
  // Mutated by `navigate` / `goBack` / `goForward`; never restored from React
  // state so we can navigate without triggering renders for the history ref.
  const historyRef = React.useRef([{ root: initialRoot, path: initialPath }]);
  const cursorRef  = React.useRef(0);
  const [historyTick, setHistoryTick] = React.useState(0);  // re-render when nav state changes
  const canBack    = cursorRef.current > 0;
  const canForward = cursorRef.current < historyRef.current.length - 1;

  React.useEffect(() => {
    fsApi.roots()
      .then((rs) => setRoots(rootsFilter ? rs.filter(rootsFilter) : rs))
      .catch(() => {});
  }, [rootsFilter]);

  React.useEffect(() => {
    setLoading(true); setError(null);
    let cancelled = false;
    fsApi.entries(root, path)
      .then((j) => {
        if (cancelled) return;
        setData(j);
        onPathChange?.(root, path);
        // Track recent — skip the very first successful load so the starting
        // location doesn't auto-populate recent on every page visit.
        if (enableRecent && !firstFetchRef.current) {
          setRecent((cur) => {
            const next = [{ root, path }, ...cur.filter((p) => !(p.root === root && p.path === path))];
            const trimmed = next.slice(0, 8);
            saveRecentToStorage(trimmed);
            return trimmed;
          });
        }
        firstFetchRef.current = false;
      })
      .catch((err) => { if (!cancelled) setError(err.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [root, path, refreshTick, enableRecent]);

  const filtered = React.useMemo(() => {
    if (!data?.entries) return [];
    if (!filter) return data.entries;
    const q = filter.toLowerCase();
    return data.entries.filter((e) => e.name.toLowerCase().includes(q));
  }, [data, filter]);

  // ─── navigation ─────────────────────────────────────────────────────────
  const navigate = React.useCallback((nextRoot, nextPath) => {
    const top = historyRef.current[cursorRef.current];
    if (top && top.root === nextRoot && top.path === nextPath) {
      // already there — still trigger a refresh so users get fresh data
      setRefreshTick((t) => t + 1);
      return;
    }
    historyRef.current = historyRef.current.slice(0, cursorRef.current + 1);
    historyRef.current.push({ root: nextRoot, path: nextPath });
    cursorRef.current = historyRef.current.length - 1;
    setRoot(nextRoot); setPath(nextPath); setSelectedIdx(0);
    setHistoryTick((t) => t + 1);
  }, []);

  const goBack = React.useCallback(() => {
    if (cursorRef.current <= 0) return;
    cursorRef.current--;
    const { root: r, path: p } = historyRef.current[cursorRef.current];
    setRoot(r); setPath(p); setSelectedIdx(0);
    setHistoryTick((t) => t + 1);
  }, []);

  const goForward = React.useCallback(() => {
    if (cursorRef.current >= historyRef.current.length - 1) return;
    cursorRef.current++;
    const { root: r, path: p } = historyRef.current[cursorRef.current];
    setRoot(r); setPath(p); setSelectedIdx(0);
    setHistoryTick((t) => t + 1);
  }, []);

  const goParent = React.useCallback(() => {
    if (!data?.parent) return;
    navigate(root, data.parent);
  }, [data, root, navigate]);

  const refresh = React.useCallback(() => setRefreshTick((t) => t + 1), []);

  const onEntryClick = (e) => {
    if (e.type === 'dir') {
      navigate(root, joinPath(path, e.name));
    } else {
      const target = { root, path: joinPath(path, e.name), name: e.name, size: e.size };
      if (pickerMode) onPick?.(target);
      else setPreview(target);
    }
  };

  const handleMkdir = async (name) => {
    try {
      await fsApi.mkdir(root, joinPath(path, name));
      toast.success(`created ${name}/`);
      refresh();
    } catch (e) { toast.error(e.message); }
  };

  const handleNewFile = async (name) => {
    try {
      await fsApi.write(root, joinPath(path, name), '');
      toast.success(`created ${name}`);
      refresh();
      // auto-open the new file in the editor
      setPreview({ root, path: joinPath(path, name), name, size: 0 });
    } catch (e) { toast.error(e.message); }
  };

  const handleRename = async (entry, newName) => {
    try {
      const from = joinPath(path, entry.name);
      const to   = joinPath(path, newName);
      await fsApi.rename(root, from, to);
      toast.success(`renamed ${entry.name} → ${newName}`);
      refresh();
    } catch (e) { toast.error(e.message); }
  };

  const handleDelete = async (entry) => {
    try {
      await fsApi.remove(root, joinPath(path, entry.name), { recursive: entry.type === 'dir' });
      toast.success(`removed ${entry.name}`);
      refresh();
    } catch (e) { toast.error(e.message); }
  };

  const handleDownload = async (entry) => {
    try {
      await fsApi.download(root, joinPath(path, entry.name));
    } catch (e) { toast.error(e.message); }
  };

  // Open an arbitrary file path directly in the editor — supports either a
  // bare path against the current root, or `<root>:<path>` to switch roots.
  // Used by the toolbar's "open file" button and ⌘O.
  const handleOpenByPath = (raw) => {
    let r = root;
    let p = raw.trim();
    const m = p.match(/^([a-z0-9_-]+(?::[a-z0-9_.-]+)?):(\/.*)/i);
    if (m) { r = m[1]; p = m[2]; }
    if (!p.startsWith('/')) p = '/' + p;
    const name = p.split('/').pop() || p;
    setPreview({ root: r, path: p, name, autoEdit: true });
  };

  const handleUpload = async (files) => {
    if (!files || files.length === 0) return;
    if (!data?.writable) { toast.error('this root is read-only'); return; }
    let uploaded = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      setUploading({ done: i, total: files.length, name: f.name });
      try { await fsApi.upload(root, path, f); uploaded++; }
      catch (e) { toast.error(`${f.name}: ${e.message}`); }
    }
    setUploading(null);
    if (uploaded) toast.success(`uploaded ${uploaded} file${uploaded === 1 ? '' : 's'}`);
    refresh();
  };

  // ─── keyboard shortcuts ─────────────────────────────────────────────────
  // Triggered when focus is anywhere inside the browser container (not on
  // text inputs, where we let the input own its keys). Selection navigation
  // (arrows/Enter) only fires when the list area itself has focus.
  React.useEffect(() => {
    const onKey = (e) => {
      // skip when the user is typing in a regular input/textarea/contenteditable
      const t = e.target;
      const inText = t && (
        t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' ||
        t.isContentEditable
      );
      if (e.key === '/' && !inText) {
        e.preventDefault();
        const el = document.querySelector('input[placeholder="filter…  /"]');
        el?.focus();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'l') {
        e.preventDefault();
        setAddressEdit(true);
        setTimeout(() => addressInputRef.current?.focus(), 0);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        setOpenByPathOpen(true);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === '[') { e.preventDefault(); goBack(); return; }
      if ((e.metaKey || e.ctrlKey) && e.key === ']') { e.preventDefault(); goForward(); return; }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'r') {
        // intercept refresh ONLY if our list area is focused, otherwise let
        // the browser reload (users might want that).
        if (listRef.current?.contains(document.activeElement)) {
          e.preventDefault();
          refresh();
        }
        return;
      }
      if (inText) return;

      // selection nav — only when the list area is focused
      if (!listRef.current?.contains(document.activeElement)) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Home') {
        e.preventDefault(); setSelectedIdx(0);
      } else if (e.key === 'End') {
        e.preventDefault(); setSelectedIdx(filtered.length - 1);
      } else if (e.key === 'Enter') {
        const sel = filtered[selectedIdx];
        if (sel) { e.preventDefault(); onEntryClick(sel); }
      } else if (e.key === 'Backspace') {
        e.preventDefault(); goParent();
      } else if (e.key === 'F2') {
        const sel = filtered[selectedIdx];
        if (sel && enableWriteOps && data?.writable) {
          e.preventDefault(); setRenameTarget(sel);
        }
      } else if (e.key === 'Delete') {
        const sel = filtered[selectedIdx];
        if (sel && enableWriteOps && data?.writable) {
          e.preventDefault(); setDeleteTarget(sel);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [filtered, selectedIdx, goBack, goForward, goParent, refresh, enableWriteOps, data]);

  // Keep selected index in range as the listing changes.
  React.useEffect(() => {
    if (selectedIdx >= filtered.length) setSelectedIdx(Math.max(0, filtered.length - 1));
  }, [filtered.length, selectedIdx]);

  // Mouse side-buttons (button 3 = back, button 4 = forward on most mice).
  // We must call preventDefault in `mousedown` — Chrome triggers browser
  // history navigation on `mousedown`. The handler is attached to the whole
  // FileBrowser so the buttons work anywhere inside it.
  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onDown = (e) => {
      if (e.button === 3) { e.preventDefault(); goParent(); }
      else if (e.button === 4) { e.preventDefault(); goForward(); }
    };
    const onAux = (e) => {
      if (e.button === 3 || e.button === 4) e.preventDefault();
    };
    el.addEventListener('mousedown', onDown);
    el.addEventListener('auxclick',  onAux);
    return () => {
      el.removeEventListener('mousedown', onDown);
      el.removeEventListener('auxclick',  onAux);
    };
  }, [goParent, goForward]);

  // Scroll the selected row into view when it changes via keyboard.
  React.useEffect(() => {
    const sel = listRef.current?.querySelector(`[data-row-idx="${selectedIdx}"]`);
    sel?.scrollIntoView({ block: 'nearest' });
  }, [selectedIdx, filtered.length]);

  // Drag-and-drop wiring. We track dragenter/leave depth so flicker over child
  // elements doesn't clear the overlay.
  const onDragEnter = (e) => {
    if (!enableWriteOps || !data?.writable) return;
    if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current++;
    setDragOver(true);
  };
  const onDragOver = (e) => {
    if (!enableWriteOps || !data?.writable) return;
    if (Array.from(e.dataTransfer?.types || []).includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  };
  const onDragLeave = () => {
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragOver(false);
  };
  const onDrop = (e) => {
    if (!enableWriteOps || !data?.writable) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragOver(false);
    const files = [...(e.dataTransfer?.files || [])];
    if (files.length) handleUpload(files);
  };

  // breadcrumb segments
  const segs = React.useMemo(() => {
    if (!path || path === '/') return [];
    return path.split('/').filter(Boolean);
  }, [path]);

  return (
    <div ref={containerRef} className={cn('flex flex-col lg:flex-row gap-3 h-full min-h-[480px]', className)}>
      {/* sidebar — roots, plus (in page mode) pinned + recent */}
      <aside className="lg:w-52 shrink-0 lg:overflow-y-auto rounded-xl border border-border bg-surface/30 p-2 flex flex-col gap-3">
        <SidebarSection title="roots">
          {roots.length === 0 && (
            <div className="px-2 py-2 font-mono text-[10.5px] text-text-dimmer">loading…</div>
          )}
          {roots.map((r) => {
            const Icon = rootIcon(r.kind);
            const active = r.id === root && (path === '/' || !pinned);
            return (
              <button
                key={r.id}
                onClick={() => navigate(r.id, '/')}
                className={cn(
                  'w-full flex items-center gap-2 rounded-md px-2.5 py-1.5 font-mono text-[12px] tracking-[0.02em] transition-colors text-left',
                  active
                    ? 'bg-surface-3 text-text-bright shadow-[inset_0_0_0_1px_var(--color-border-strong)]'
                    : 'text-text-dim hover:text-text hover:bg-surface-2',
                )}
              >
                <Icon size={13} strokeWidth={1.7} className={cn(active && 'text-info')} />
                <span className="truncate flex-1">{r.label}</span>
                {r.writable && <span className="text-[9px] text-up tracking-wider">rw</span>}
              </button>
            );
          })}
        </SidebarSection>

        {pinned && pinned.length > 0 && (
          <SidebarSection title="pinned">
            {pinned.map((p) => (
              <JumpItem
                key={`p|${p.root}|${p.path}`}
                pin={p}
                active={root === p.root && path === p.path}
                onClick={() => navigate(p.root, p.path)}
              />
            ))}
          </SidebarSection>
        )}

        {enableRecent && recent.length > 0 && (
          <SidebarSection title="recent">
            {recent.map((p) => {
              const label = p.path === '/' ? '/' : p.path.split('/').pop() || p.path;
              return (
                <JumpItem
                  key={`r|${p.root}|${p.path}`}
                  pin={{ ...p, label }}
                  active={root === p.root && path === p.path}
                  onClick={() => navigate(p.root, p.path)}
                />
              );
            })}
          </SidebarSection>
        )}
      </aside>

      {/* main listing — also the drop target for uploads */}
      <div
        className={cn(
          'relative flex-1 min-w-0 flex flex-col rounded-xl border bg-surface/30 transition-colors',
          dragOver ? 'border-info shadow-[0_0_0_3px_rgba(127,184,255,0.18)]' : 'border-border',
        )}
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        {/* drag overlay */}
        {dragOver && (
          <div className="absolute inset-0 z-10 grid place-items-center bg-info/8 backdrop-blur-[1px] pointer-events-none rounded-xl border-2 border-dashed border-info">
            <div className="text-center">
              <Upload size={28} className="mx-auto text-info mb-2" strokeWidth={1.6} />
              <p className="font-mono text-sm text-text-bright">drop to upload</p>
              <p className="font-mono text-[11px] text-text-dim mt-1">into <span className="text-text">{root}{path}</span></p>
            </div>
          </div>
        )}
        {/* upload progress strip */}
        {uploading && (
          <div className="absolute top-0 inset-x-0 z-10 px-4 py-1.5 bg-info/10 border-b border-info/30 font-mono text-[10.5px] text-info flex items-center gap-3">
            <Upload size={11} className="animate-pulse" />
            <span>uploading {uploading.done + 1} / {uploading.total}</span>
            <span className="text-text-dim truncate">{uploading.name}</span>
          </div>
        )}
        {/* nav chrome — back/forward · parent · address bar · actions */}
        <div className="flex items-center gap-1 px-3 py-2.5 border-b border-border">
          <NavBtn onClick={goBack}    disabled={!canBack}    title="back (⌘[)"     icon={ArrowLeft} />
          <NavBtn onClick={goForward} disabled={!canForward} title="forward (⌘])" icon={ArrowRight} />
          <NavBtn onClick={goParent}  disabled={!data?.parent} title="parent (backspace)" icon={ArrowUp} />
          <NavBtn onClick={() => navigate(root, '/')} title="root" icon={Home} />

          <AddressBar
            root={root}
            path={path}
            editing={addressEdit}
            inputRef={addressInputRef}
            onEdit={() => setAddressEdit(true)}
            onCancel={() => setAddressEdit(false)}
            onSubmit={(p) => { setAddressEdit(false); navigate(root, p); }}
            onCrumbClick={(p) => navigate(root, p)}
          />

          <div className="relative ml-1">
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') { setFilter(''); e.target.blur(); } }}
              placeholder="filter…  /"
              className="w-36 rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-xs text-text placeholder:text-text-dimmer focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] outline-none transition-all"
            />
            {filter && (
              <button
                onClick={() => setFilter('')}
                className="absolute right-1 top-1/2 -translate-y-1/2 grid h-4 w-4 place-items-center rounded text-text-dimmer hover:text-text"
                title="clear filter"
              >
                <X size={10} />
              </button>
            )}
          </div>

          <NavBtn onClick={() => setOpenByPathOpen(true)} title="open file by path (⌘O)" icon={FileText} />
          {enableWriteOps && data?.writable && (
            <>
              <NavBtn onClick={() => setMkdirOpen(true)}             title="new folder"  icon={FolderPlus} />
              <NavBtn onClick={() => setNewFileOpen(true)}           title="new file"    icon={FilePlus} />
              <NavBtn onClick={() => fileInputRef.current?.click()}  title="upload files (or drag here)" icon={Upload} />
              <input
                ref={fileInputRef}
                type="file"
                multiple
                hidden
                onChange={(e) => { handleUpload([...e.target.files]); e.target.value = ''; }}
              />
            </>
          )}
          <NavBtn onClick={refresh} title="refresh (⌘R)" icon={RotateCw} spinning={loading} />
        </div>

        {/* entries */}
        <div
          ref={listRef}
          tabIndex={0}
          className="flex-1 min-h-0 overflow-y-auto outline-none focus:bg-surface/10"
          onContextMenu={(e) => {
            // Empty-area menu (in writable roots) — fires only when the click
            // lands directly on the scroller, not on a row.
            if (e.target !== e.currentTarget) return;
            if (!enableWriteOps || !data?.writable) return;
            e.preventDefault();
            setMenu({ x: e.clientX, y: e.clientY, entry: null });
          }}
        >
          {/* Slim progress strip during a refresh of existing data so the
              user gets feedback without losing the current rows. */}
          {loading && data && (
            <div className="h-[2px] bg-info/20 relative overflow-hidden">
              <div className="absolute inset-y-0 w-1/3 bg-info animate-[scan_1.4s_linear_infinite]" />
            </div>
          )}
          {error ? (
            <div className="p-4">
              <div className="rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4] flex items-start gap-2">
                <AlertCircle size={14} className="mt-0.5 shrink-0" />
                <div className="flex-1">{error}</div>
              </div>
            </div>
          ) : loading && !data ? (
            <SkeletonRows count={10} />
          ) : filtered.length === 0 ? (
            <EmptyState variant="dashed" title={filter ? 'no entries match' : 'empty directory'} className="m-4" />
          ) : (
            <ul className="font-mono text-[12px]">
              {filtered.map((e, i) => {
                const Icon = iconFor(e);
                const canEdit = enableWriteOps && data?.writable;
                const selected = i === selectedIdx;
                return (
                  <li
                    key={`${e.name}-${i}`}
                    data-row-idx={i}
                    className={cn(
                      'group relative border-b border-border/30 last:border-0',
                      selected && 'bg-info/10',
                    )}
                  >
                    <button
                      onClick={() => { setSelectedIdx(i); onEntryClick(e); }}
                      onContextMenu={(ev) => {
                        ev.preventDefault();
                        ev.stopPropagation();
                        setSelectedIdx(i);
                        setMenu({ x: ev.clientX, y: ev.clientY, entry: e });
                      }}
                      className={cn(
                        'w-full flex items-center gap-3 px-3 py-1.5 text-left transition-colors',
                        selected
                          ? 'text-text-bright'
                          : 'hover:bg-surface',
                      )}
                    >
                      <Icon
                        size={13}
                        strokeWidth={1.7}
                        className={cn(
                          'shrink-0',
                          e.type === 'dir' ? 'text-info' : 'text-text-dim',
                        )}
                      />
                      <span className={cn(
                        'flex-1 min-w-0 truncate',
                        e.type === 'dir' ? 'text-text-bright' : 'text-text',
                      )}>
                        {e.name}
                        {e.target && <span className="text-text-faint"> → {e.target}</span>}
                      </span>
                      <span className="hidden md:inline w-14 text-right text-text-dimmer tabular-nums">
                        {e.type === 'dir' ? '' : fmtSize(e.size)}
                      </span>
                      <span className="hidden lg:inline w-24 text-right text-text-dimmer tabular-nums">
                        {fmtMtime(e.mtime)}
                      </span>
                      <span className={cn(
                        'hidden lg:inline w-12 text-right text-text-faint tabular-nums',
                        canEdit && 'group-hover:opacity-0 transition-opacity',
                      )}>
                        {e.mode}
                      </span>
                    </button>
                    {/* Hover actions. Download is always available (even on
                        read-only roots); rename/delete only when writable. */}
                    {e.type !== 'dir' && (
                      <div className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 bg-surface-2 rounded-md border border-border px-1 py-0.5">
                        <button
                          onClick={(ev) => { ev.stopPropagation(); handleDownload(e); }}
                          className="grid h-5 w-5 place-items-center rounded text-text-dim hover:text-info hover:bg-info/5 transition-colors"
                          title="download"
                        >
                          <Download size={10} />
                        </button>
                        {canEdit && (
                          <>
                            <button
                              onClick={(ev) => { ev.stopPropagation(); setRenameTarget(e); }}
                              className="grid h-5 w-5 place-items-center rounded text-text-dim hover:text-text hover:bg-surface transition-colors"
                              title="rename (F2)"
                            >
                              <Edit2 size={10} />
                            </button>
                            <button
                              onClick={(ev) => { ev.stopPropagation(); setDeleteTarget(e); }}
                              className="grid h-5 w-5 place-items-center rounded text-text-dim hover:text-down hover:bg-down/5 transition-colors"
                              title="delete (Del)"
                            >
                              <Trash2 size={10} />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                    {e.type === 'dir' && canEdit && (
                      <div className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 bg-surface-2 rounded-md border border-border px-1 py-0.5">
                        <button
                          onClick={(ev) => { ev.stopPropagation(); setRenameTarget(e); }}
                          className="grid h-5 w-5 place-items-center rounded text-text-dim hover:text-text hover:bg-surface transition-colors"
                          title="rename (F2)"
                        >
                          <Edit2 size={10} />
                        </button>
                        <button
                          onClick={(ev) => { ev.stopPropagation(); setDeleteTarget(e); }}
                          className="grid h-5 w-5 place-items-center rounded text-text-dim hover:text-down hover:bg-down/5 transition-colors"
                          title="delete (Del)"
                        >
                          <Trash2 size={10} />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* status bar */}
        <div className="px-3 py-2 border-t border-border font-mono text-[10.5px] text-text-dimmer flex items-center gap-3">
          <span>{data ? `${data.entries.length} items` : ''}</span>
          {data && filter && <span>· {filtered.length} match</span>}
          <span className="ml-auto">{data?.writable ? 'writable' : 'read-only'}</span>
        </div>
      </div>

      {/* preview pane (modal sheet) — editable when the root allows writes */}
      <FilePreview
        target={preview}
        roots={roots}
        enableWriteOps={enableWriteOps}
        onClose={() => setPreview(null)}
        onSaved={refresh}
      />

      {/* write-op dialogs */}
      <PromptDialog
        open={mkdirOpen}
        title="new folder"
        description={`create a new folder under ${root}${path}`}
        placeholder="folder-name"
        confirmLabel="create"
        onClose={() => setMkdirOpen(false)}
        onConfirm={(name) => { setMkdirOpen(false); handleMkdir(name); }}
      />
      <PromptDialog
        open={newFileOpen}
        title="new file"
        description={`create a new file under ${root}${path} (opens in the editor)`}
        placeholder="filename.txt"
        confirmLabel="create"
        onClose={() => setNewFileOpen(false)}
        onConfirm={(name) => { setNewFileOpen(false); handleNewFile(name); }}
      />
      <PromptDialog
        open={openByPathOpen}
        title="open file"
        description={`type an absolute path to open in the editor — use \`data:/file\` to target another root (current: ${root})`}
        placeholder="/etc/hosts"
        initialValue={path === '/' ? '/' : path + '/'}
        confirmLabel="open"
        onClose={() => setOpenByPathOpen(false)}
        onConfirm={(p) => { setOpenByPathOpen(false); handleOpenByPath(p); }}
      />
      <PromptDialog
        open={!!renameTarget}
        title={`rename ${renameTarget?.name || ''}`}
        description={`rename inside ${root}${path}`}
        placeholder="new-name"
        initialValue={renameTarget?.name}
        confirmLabel="rename"
        onClose={() => setRenameTarget(null)}
        onConfirm={(name) => { handleRename(renameTarget, name); setRenameTarget(null); }}
      />
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        title={deleteTarget
          ? `delete ${deleteTarget.type === 'dir' ? 'directory' : 'file'} ${deleteTarget.name}?`
          : ''}
        description={deleteTarget?.type === 'dir'
          ? 'recursively deletes the directory and everything inside it. unrecoverable.'
          : 'deletes the file. unrecoverable.'}
        confirmLabel="delete"
        variant="danger"
        onConfirm={() => { handleDelete(deleteTarget); }}
      />

      {/* right-click context menu */}
      <ContextMenu
        menu={menu}
        onClose={() => setMenu(null)}
        canEdit={enableWriteOps && data?.writable}
        onOpen={(entry) => { onEntryClick(entry); setMenu(null); }}
        onDownload={(entry) => { handleDownload(entry); setMenu(null); }}
        onRename={(entry) => { setRenameTarget(entry); setMenu(null); }}
        onDelete={(entry) => { setDeleteTarget(entry); setMenu(null); }}
        onCopyPath={(entry) => {
          const full = joinPath(path, entry.name);
          navigator.clipboard?.writeText(full);
          toast.success(`copied ${full}`);
          setMenu(null);
        }}
        onCopyName={(entry) => {
          navigator.clipboard?.writeText(entry.name);
          toast.success(`copied ${entry.name}`);
          setMenu(null);
        }}
        onNewFolder={() => { setMkdirOpen(true); setMenu(null); }}
        onNewFile={()   => { setNewFileOpen(true); setMenu(null); }}
        onUpload={()    => { fileInputRef.current?.click(); setMenu(null); }}
        onRefresh={()   => { refresh(); setMenu(null); }}
      />
    </div>
  );
}

function PromptDialog({ open, title, description, placeholder, initialValue, confirmLabel = 'ok', onClose, onConfirm }) {
  const [v, setV] = React.useState(initialValue || '');
  React.useEffect(() => { if (open) setV(initialValue || ''); }, [open, initialValue]);
  if (!open) return null;
  const submit = () => { const t = v.trim(); if (t) onConfirm?.(t); };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-bg/80 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-[92vw] max-w-md rounded-xl border border-border bg-surface p-5"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') onClose?.(); }}
      >
        <h2 className="font-mono text-base text-text-bright tracking-tight">{title}</h2>
        {description && <p className="mt-1 text-sm text-text-dim">{description}</p>}
        <input
          autoFocus
          value={v}
          onChange={(e) => setV(e.target.value)}
          placeholder={placeholder}
          className="mt-4 w-full rounded-md border border-border bg-bg px-3 py-1.5 font-mono text-sm text-text placeholder:text-text-dimmer outline-none focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] transition-all"
        />
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-md border border-border bg-surface px-3.5 py-1.5 font-mono text-[12px] text-text-dim hover:text-text hover:border-border-strong">cancel</button>
          <button onClick={submit} disabled={!v.trim()} className="rounded-md border border-info/40 bg-info/10 px-3.5 py-1.5 font-mono text-[12px] text-info hover:bg-info/20 disabled:opacity-50">{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

// ─── preview / editor pane ────────────────────────────────────────────────
function FilePreview({ target, onClose, roots = [], enableWriteOps = false, onSaved }) {
  // Resolve writability from the target's own root — needed when the user
  // opens a file via "open by path" that lives in a different root than the
  // directory they're browsing.
  const targetRoot = roots.find((r) => r.id === target?.root);
  const writable = enableWriteOps && targetRoot ? !!targetRoot.writable : enableWriteOps;
  const [data, setData] = React.useState(null);
  const [error, setError] = React.useState(null);
  const [loading, setLoading] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [forceText, setForceText] = React.useState(false);  // override binary detection

  React.useEffect(() => {
    if (!target) return;
    setLoading(true); setError(null); setData(null); setEditing(false); setDraft(''); setForceText(false);
    fsApi.read(target.root, target.path)
      .then((d) => {
        setData(d);
        setDraft(d.content || '');
        // Auto-open editor when the caller asked for it AND the file is
        // actually editable. This is the default for plain file clicks now —
        // read-only view is rare for files you can edit.
        const autoEdit = target.autoEdit !== false;
        if (autoEdit && writable && !d.binary && !d.truncated) {
          setEditing(true);
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [target?.root, target?.path, writable]);

  const dirty = editing && data && draft !== data.content;
  const shownAsText = data && (!data.binary || forceText);
  const canEdit = writable && shownAsText && !data?.truncated;

  const handleDownload = async () => {
    try { await fsApi.download(target.root, target.path); }
    catch (e) { toast.error(e.message); }
  };

  const save = React.useCallback(async () => {
    if (!dirty || saving) return;
    setSaving(true);
    try {
      await fsApi.write(target.root, target.path, draft);
      setData((d) => ({ ...d, content: draft, size: new TextEncoder().encode(draft).length }));
      toast.success(`saved ${target.name}`);
      onSaved?.();
    } catch (e) { toast.error(e.message); }
    finally { setSaving(false); }
  }, [target, draft, dirty, saving, onSaved]);

  // ⌘S / Ctrl+S in the sheet saves.
  React.useEffect(() => {
    if (!target) return;
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (editing && dirty) save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, editing, dirty, save]);

  const requestClose = () => {
    if (dirty && target && !confirm(`${target.name} has unsaved changes. discard?`)) return;
    onClose?.();
  };

  return (
    <Sheet
      open={!!target}
      onOpenChange={(o) => { if (!o) requestClose(); }}
      size="lg"
      closeOnInteractOutside={!dirty}
      header={
        <header className="flex items-center justify-between gap-3 px-6 py-4 border-b border-border">
          <div className="min-w-0">
            <Dialog.Title asChild>
              <h2 className="font-mono text-sm text-text-bright tracking-tight truncate">
                {target?.name || 'file'}
                {dirty && <span className="text-warn ml-2" title="unsaved changes">●</span>}
              </h2>
            </Dialog.Title>
            <Dialog.Description asChild>
              <p className="mt-0.5 font-mono text-[10.5px] text-text-dim truncate">
                {target?.root || ''} · {target?.path || ''}
              </p>
            </Dialog.Description>
          </div>
          <div className="flex items-center gap-2">
            {data && (
              <span className="font-mono text-[10.5px] text-text-dimmer">
                {fmtSize(data.size)}
                {data.truncated && <span className="text-warn ml-1">· truncated</span>}
              </span>
            )}
            {data && (
              <button
                onClick={handleDownload}
                title="download"
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface text-text-dim hover:text-info hover:border-info/40 hover:bg-info/5 px-2 py-1 font-mono text-[11px] transition-colors"
              >
                <Download size={11} /> download
              </button>
            )}
            {canEdit && !editing && (
              <button
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-info/40 bg-info/15 text-info hover:bg-info/25 px-2.5 py-1 font-mono text-[11px] transition-colors shadow-[0_0_0_1px_rgba(127,184,255,0.15)]"
                title="open editor (writable text file)"
              >
                <Pencil size={11} /> edit
              </button>
            )}
            {editing && (
              <>
                <button
                  onClick={save}
                  disabled={!dirty || saving}
                  className="inline-flex items-center gap-1.5 rounded-md border border-up/40 bg-up/10 text-up hover:bg-up/15 px-2.5 py-1 font-mono text-[11px] transition-colors disabled:opacity-50"
                  title="save (⌘S)"
                >
                  {saving ? '…' : 'save'}
                </button>
                <button
                  onClick={() => {
                    if (dirty && !confirm('discard changes?')) return;
                    setDraft(data?.content || '');
                    setEditing(false);
                  }}
                  className="rounded-md border border-border bg-surface text-text-dim hover:text-text hover:border-border-strong px-2.5 py-1 font-mono text-[11px] transition-colors"
                >
                  cancel
                </button>
              </>
            )}
            <button
              onClick={requestClose}
              className="grid h-8 w-8 place-items-center rounded-md border border-border bg-surface text-text-dim hover:text-text hover:border-border-strong transition-colors"
            >
              <X size={14} />
            </button>
          </div>
        </header>
      }
    >
      <div className="flex-1 min-h-0 p-4">
        {loading && <Skeleton className="h-full w-full" />}
        {error && (
          <div className="rounded-md border border-down/25 bg-down/5 px-3 py-2 font-mono text-xs text-[#ffb4b4]">{error}</div>
        )}
        {data?.binary && !forceText && (
          <EmptyState
            variant="dashed"
            title="binary file"
            description={`${fmtSize(data.size)} — preview disabled`}
            action={
              <div className="flex gap-2 justify-center">
                <button
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 rounded-md border border-info/40 bg-info/10 text-info hover:bg-info/15 px-3 py-1.5 font-mono text-[11.5px] transition-colors"
                >
                  <Download size={12} /> download
                </button>
                <button
                  onClick={() => setForceText(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface text-text-dim hover:text-text hover:border-border-strong px-3 py-1.5 font-mono text-[11.5px] transition-colors"
                  title="open in editor anyway — useful when binary detection is wrong"
                >
                  <Eye size={12} /> view as text
                </button>
              </div>
            }
          />
        )}
        {shownAsText && target && (
          editing ? (
            <CodeEditor
              value={draft}
              onChange={(v) => setDraft(v ?? '')}
              path={target.path}
            />
          ) : (
            <CodeView value={data.content} path={target.path} />
          )
        )}
        {data?.truncated && (
          <p className="mt-2 font-mono text-[10.5px] text-warn">
            file is larger than the read cap — only the first chunk is shown.
            saving here would overwrite the full file with just that chunk, so editing is disabled.
          </p>
        )}
      </div>
    </Sheet>
  );
}

// ─── nav button (single visual style for all icon-only toolbar buttons) ──
function NavBtn({ icon: Icon, onClick, disabled, title, spinning }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="grid h-7 w-7 place-items-center rounded text-text-dim hover:text-text hover:bg-surface disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
    >
      <Icon size={13} className={cn(spinning && 'animate-spin')} />
    </button>
  );
}

// ─── address bar — clickable breadcrumb that becomes an editable input ───
function AddressBar({ root, path, editing, inputRef, onEdit, onCancel, onSubmit, onCrumbClick }) {
  const [draft, setDraft] = React.useState(path);
  React.useEffect(() => { if (editing) setDraft(path); }, [editing, path]);
  const segs = path === '/' ? [] : path.split('/').filter(Boolean);

  if (editing) {
    return (
      <input
        ref={inputRef}
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => onCancel?.()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            const v = draft.trim() || '/';
            onSubmit?.(v.startsWith('/') ? v : '/' + v);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onCancel?.();
          }
        }}
        className="flex-1 min-w-0 mx-1 rounded-md border border-info/40 bg-bg px-2.5 py-1 font-mono text-[12px] text-text outline-none focus:shadow-[0_0_0_3px_rgba(127,184,255,0.12)]"
      />
    );
  }
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onEdit}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onEdit?.(); }}
      title="click to edit — paste a path and press enter"
      className="flex-1 min-w-0 mx-1 flex items-center gap-1 rounded-md border border-border bg-bg/40 hover:bg-bg hover:border-border-strong px-2.5 py-1 overflow-x-auto font-mono text-[12px] text-text-dim no-scrollbar cursor-text transition-colors"
    >
      <button
        onClick={(e) => { e.stopPropagation(); onCrumbClick?.('/'); }}
        className="shrink-0 text-text hover:text-text-bright transition-colors"
      >
        {root}
      </button>
      {segs.map((s, i) => {
        const target = '/' + segs.slice(0, i + 1).join('/');
        const isLast = i === segs.length - 1;
        return (
          <React.Fragment key={i}>
            <ChevronRight size={11} className="text-text-faint shrink-0" />
            <button
              onClick={(e) => { e.stopPropagation(); onCrumbClick?.(target); }}
              className={cn(
                'shrink-0 transition-colors',
                isLast ? 'text-text-bright' : 'hover:text-text-bright',
              )}
            >
              {s}
            </button>
          </React.Fragment>
        );
      })}
      <span className="ml-auto shrink-0 text-text-faint text-[10px] opacity-0 group-hover:opacity-100">⌘L</span>
    </div>
  );
}

// ─── skeleton row stack used while the first page is loading ─────────────
function SkeletonRows({ count = 10 }) {
  return (
    <ul className="font-mono text-[12px]">
      {Array.from({ length: count }).map((_, i) => (
        <li key={i} className="flex items-center gap-3 px-3 py-1.5 border-b border-border/30 last:border-0">
          <Skeleton className="h-3 w-3 rounded-sm" />
          <Skeleton className="h-3 flex-1 max-w-[40%] rounded-sm" />
          <Skeleton className="hidden md:block h-3 w-14 rounded-sm" />
          <Skeleton className="hidden lg:block h-3 w-24 rounded-sm" />
          <Skeleton className="hidden lg:block h-3 w-12 rounded-sm" />
        </li>
      ))}
    </ul>
  );
}

// ─── context menu (right-click) ──────────────────────────────────────────
// `menu` is null when closed, otherwise { x, y, entry|null }. Closes on
// Escape, outside click, blur, and scroll.
function ContextMenu({
  menu, onClose, canEdit,
  onOpen, onDownload, onRename, onDelete, onCopyPath, onCopyName,
  onNewFolder, onNewFile, onUpload, onRefresh,
}) {
  const ref = React.useRef(null);
  // Adjust position so the menu fits on screen.
  const [pos, setPos] = React.useState(null);
  React.useEffect(() => {
    if (!menu) { setPos(null); return; }
    requestAnimationFrame(() => {
      const node = ref.current;
      if (!node) return;
      const w = node.offsetWidth;
      const h = node.offsetHeight;
      const x = Math.min(menu.x, window.innerWidth - w - 8);
      const y = Math.min(menu.y, window.innerHeight - h - 8);
      setPos({ x, y });
    });
  }, [menu]);

  React.useEffect(() => {
    if (!menu) return;
    const close = (e) => {
      if (!ref.current?.contains(e.target)) onClose?.();
    };
    const esc = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('mousedown', close, true);
    document.addEventListener('keydown', esc);
    window.addEventListener('scroll', onClose, true);
    return () => {
      document.removeEventListener('mousedown', close, true);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  // Items vary depending on whether the menu is for an entry or the empty area.
  const items = menu.entry
    ? [
        { id: 'open',  label: menu.entry.type === 'dir' ? 'open' : 'open in editor', icon: menu.entry.type === 'dir' ? Folder : Eye, run: () => onOpen?.(menu.entry) },
        ...(menu.entry.type !== 'dir' ? [{ id: 'dl', label: 'download', icon: Download, run: () => onDownload?.(menu.entry) }] : []),
        { sep: true },
        { id: 'rename', label: 'rename',   icon: Pencil,  run: () => onRename?.(menu.entry), disabled: !canEdit },
        { id: 'cpath',  label: 'copy path',  icon: Copy,    run: () => onCopyPath?.(menu.entry) },
        { id: 'cname',  label: 'copy name',  icon: Copy,    run: () => onCopyName?.(menu.entry) },
        { sep: true },
        { id: 'delete', label: 'delete',     icon: Trash2,  run: () => onDelete?.(menu.entry), disabled: !canEdit, danger: true },
      ]
    : [
        { id: 'newfile',   label: 'new file',     icon: FilePlus,   run: () => onNewFile?.() },
        { id: 'newfolder', label: 'new folder',   icon: FolderPlus, run: () => onNewFolder?.() },
        { id: 'upload',    label: 'upload files…', icon: Upload,    run: () => onUpload?.() },
        { sep: true },
        { id: 'refresh',   label: 'refresh',      icon: RotateCw,  run: () => onRefresh?.() },
      ];

  return (
    <div
      ref={ref}
      style={pos ? { left: pos.x, top: pos.y, opacity: 1 } : { left: -9999, top: -9999, opacity: 0 }}
      className="fixed z-[100] min-w-[200px] rounded-lg border border-border bg-surface-2 shadow-[0_8px_32px_rgba(0,0,0,0.6)] py-1 font-mono text-[12px]"
    >
      {items.map((it, i) => it.sep ? (
        <div key={`sep-${i}`} className="my-1 h-px bg-border" />
      ) : (
        <button
          key={it.id}
          disabled={it.disabled}
          onClick={() => !it.disabled && it.run?.()}
          className={cn(
            'w-full flex items-center gap-2.5 px-3 py-1.5 text-left transition-colors',
            it.disabled
              ? 'text-text-faint cursor-not-allowed'
              : it.danger
                ? 'text-down hover:bg-down/10'
                : 'text-text hover:bg-surface-3',
          )}
        >
          {it.icon && <it.icon size={12} strokeWidth={1.7} className="shrink-0 opacity-80" />}
          <span className="flex-1">{it.label}</span>
        </button>
      ))}
    </div>
  );
}

// ─── sidebar primitives ──────────────────────────────────────────────────
function SidebarSection({ title, children }) {
  return (
    <div>
      <div className="px-2 pt-0.5 pb-1.5 font-mono text-[9.5px] uppercase tracking-[0.2em] text-text-faint">
        {title}
      </div>
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

function JumpItem({ pin, active, onClick }) {
  return (
    <button
      onClick={onClick}
      title={`${pin.root}${pin.path}`}
      className={cn(
        'w-full text-left rounded-md px-2.5 py-1 font-mono transition-colors',
        active
          ? 'bg-info/10 text-text-bright shadow-[inset_0_0_0_1px_rgba(127,184,255,0.3)]'
          : 'text-text-dim hover:text-text hover:bg-surface-2',
      )}
    >
      <div className="text-[12px] leading-[1.2] truncate">{pin.label}</div>
      <div className="text-[9.5px] text-text-dimmer leading-[1.2] truncate">{pin.path}</div>
    </button>
  );
}
