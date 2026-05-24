import React from 'react';
import { ArrowUp, ArrowDown, ArrowUpDown, Search } from 'lucide-react';
import { cn } from '../../lib/cn.js';
import { EmptyState } from './EmptyState.jsx';

// Generic sortable / filterable / selectable table.
//
// columns: [{
//   key:      string            (required; field on row, or use accessor)
//   label:    string            (header text)
//   accessor: (row) => value    (optional; for derived columns)
//   render:   (row) => ReactNode (optional; defaults to accessor or row[key])
//   sortable: boolean           (default false)
//   sortFn:   (a, b) => number  (optional custom compare)
//   width:    string            (Tailwind class, e.g. 'w-24')
//   align:    'left'|'right'|'center'
//   className: extra cell classes
//   headerClassName: extra header classes
// }]
//
// props:
//   data, columns
//   getRowId        — (row) => string  (default: row.id)
//   onRowClick      — (row) => void
//   sort, onSortChange  — controlled { key, dir }, OR provide defaultSort
//   defaultSort     — { key, dir }
//   selectable      — bool; enables checkbox column
//   selection, onSelectionChange — controlled Set<id>
//   search, onSearchChange — controlled; if undefined a built-in input shows
//   searchPlaceholder, searchKeys
//   bulkActions     — ReactNode rendered when any row is selected
//   toolbar         — ReactNode at the top right
//   empty           — ReactNode shown when 0 rows
//   stickyHeader    — bool (default true)
//   dense           — tighter row padding
//   className
export function DataTable({
  data = [],
  columns,
  getRowId = (r) => r.id,
  onRowClick,
  sort: sortProp,
  onSortChange,
  defaultSort,
  selectable = false,
  selection: selProp,
  onSelectionChange,
  search: searchProp,
  onSearchChange,
  searchPlaceholder = 'search…',
  searchKeys,
  bulkActions,
  toolbar,
  empty,
  stickyHeader = true,
  dense = false,
  className,
  rowClassName,
}) {
  const [sortState, setSortState] = React.useState(defaultSort || { key: null, dir: 'asc' });
  const sort = sortProp || sortState;
  const setSort = (next) => { onSortChange ? onSortChange(next) : setSortState(next); };

  const [selectionState, setSelectionState] = React.useState(() => new Set());
  const selection = selProp || selectionState;
  const setSelection = (next) => { onSelectionChange ? onSelectionChange(next) : setSelectionState(next); };

  const [innerSearch, setInnerSearch] = React.useState('');
  const search = searchProp !== undefined ? searchProp : innerSearch;
  const setSearch = (v) => { onSearchChange ? onSearchChange(v) : setInnerSearch(v); };

  const colMap = React.useMemo(() => new Map(columns.map((c) => [c.key, c])), [columns]);

  const filtered = React.useMemo(() => {
    if (!search) return data;
    const q = search.toLowerCase();
    const keys = searchKeys || columns.filter(c => !c.render || c.accessor).map(c => c.key);
    return data.filter((row) => keys.some((k) => {
      const col = colMap.get(k);
      const v = col?.accessor ? col.accessor(row) : row[k];
      return String(v ?? '').toLowerCase().includes(q);
    }));
  }, [data, search, searchKeys, columns, colMap]);

  const sorted = React.useMemo(() => {
    if (!sort?.key) return filtered;
    const col = colMap.get(sort.key);
    if (!col) return filtered;
    const dir = sort.dir === 'asc' ? 1 : -1;
    const get = (r) => col.accessor ? col.accessor(r) : r[col.key];
    const cmp = col.sortFn || ((a, b) => {
      const av = get(a), bv = get(b);
      if (av == null && bv == null) return 0;
      if (av == null) return -1;
      if (bv == null) return 1;
      if (typeof av === 'number' && typeof bv === 'number') return av - bv;
      return String(av).localeCompare(String(bv));
    });
    return [...filtered].sort((a, b) => cmp(a, b) * dir);
  }, [filtered, sort, colMap]);

  const toggleSort = (key) => {
    const col = colMap.get(key);
    if (!col?.sortable) return;
    setSort(sort.key === key
      ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' }
      : { key, dir: 'asc' });
  };

  const allRows = sorted;
  const allSelected = allRows.length > 0 && allRows.every((r) => selection.has(getRowId(r)));
  const someSelected = !allSelected && allRows.some((r) => selection.has(getRowId(r)));

  const toggleAll = () => {
    if (allSelected) {
      setSelection(new Set([...selection].filter((id) => !allRows.find((r) => getRowId(r) === id))));
    } else {
      const next = new Set(selection);
      for (const r of allRows) next.add(getRowId(r));
      setSelection(next);
    }
  };
  const toggleOne = (id) => {
    const next = new Set(selection);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelection(next);
  };

  const cellPad = dense ? 'px-3 py-1.5' : 'px-3 py-2.5';

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {(searchProp === undefined || toolbar || (selection.size > 0 && bulkActions)) && (
        <div className="flex flex-wrap items-center gap-2">
          {searchProp === undefined && (
            <div className="relative">
              <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-dimmer pointer-events-none" />
              <input
                type="search"
                placeholder={searchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-7 pr-3 py-1.5 min-w-[220px] rounded-full border border-border bg-surface font-mono text-xs text-text placeholder:text-text-dimmer outline-none focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] transition-all"
              />
            </div>
          )}
          {toolbar}
          <div className="flex-1" />
          {selection.size > 0 && bulkActions && (
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] text-text-dim">{selection.size} selected</span>
              {bulkActions}
              <button
                onClick={() => setSelection(new Set())}
                className="font-mono text-[11px] text-text-dimmer hover:text-text-dim transition-colors px-2"
              >
                clear
              </button>
            </div>
          )}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-border bg-surface/30">
        <table className="w-full text-left font-mono text-[12px]">
          <thead className={cn('border-b border-border bg-surface', stickyHeader && 'sticky top-0 z-[1]')}>
            <tr>
              {selectable && (
                <th className="w-8 px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    ref={(el) => { if (el) el.indeterminate = someSelected; }}
                    onChange={toggleAll}
                    className="accent-info"
                  />
                </th>
              )}
              {columns.map((col) => {
                const align = col.align === 'right' ? 'text-right'
                            : col.align === 'center' ? 'text-center'
                            : 'text-left';
                return (
                  <th
                    key={col.key}
                    className={cn(
                      cellPad, align,
                      'font-mono text-[10px] uppercase tracking-[0.16em] text-text-dimmer',
                      col.width,
                      col.sortable && 'cursor-pointer select-none hover:text-text',
                      col.headerClassName,
                    )}
                    onClick={() => toggleSort(col.key)}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {col.label}
                      {col.sortable && (sort.key === col.key
                        ? sort.dir === 'asc' ? <ArrowUp size={10} /> : <ArrowDown size={10} />
                        : <ArrowUpDown size={10} className="opacity-30" />
                      )}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={columns.length + (selectable ? 1 : 0)}>
                  {empty || <EmptyState variant="inline" title={search ? 'no rows match the filter' : 'no rows'} />}
                </td>
              </tr>
            ) : sorted.map((row) => {
              const id = getRowId(row);
              const isSel = selection.has(id);
              const extraCls = typeof rowClassName === 'function' ? rowClassName(row) : rowClassName;
              return (
                <tr
                  key={id}
                  onClick={() => onRowClick?.(row)}
                  className={cn(
                    'border-b border-border/60 last:border-0 transition-colors',
                    isSel ? 'bg-info/5' : 'hover:bg-surface',
                    onRowClick && 'cursor-pointer',
                    extraCls,
                  )}
                >
                  {selectable && (
                    <td className={cellPad}>
                      <input
                        type="checkbox"
                        checked={isSel}
                        onChange={() => toggleOne(id)}
                        onClick={(e) => e.stopPropagation()}
                        className="accent-info"
                      />
                    </td>
                  )}
                  {columns.map((col) => {
                    const align = col.align === 'right' ? 'text-right'
                                : col.align === 'center' ? 'text-center'
                                : 'text-left';
                    const v = col.accessor ? col.accessor(row) : row[col.key];
                    return (
                      <td
                        key={col.key}
                        className={cn(cellPad, align, 'text-text-dim', col.className)}
                      >
                        {col.render ? col.render(row, v) : v ?? <span className="text-text-faint">—</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
