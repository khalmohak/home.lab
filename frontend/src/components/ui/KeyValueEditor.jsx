import React from 'react';
import { Plus, X, GripVertical } from 'lucide-react';
import { cn } from '../../lib/cn.js';

// Editable list of key-value pairs. Used for env vars, container labels,
// custom service metadata, query params, etc.
//
// Value model: array of { key, value, disabled? } objects (preserves order,
// allows duplicate keys, easy diff).
//
// Usage:
//   const [pairs, setPairs] = useState([{key:'PORT', value:'3000'}]);
//   <KeyValueEditor value={pairs} onChange={setPairs} />
//   // or, dictionary mode:
//   <KeyValueEditor.Dict value={{PORT:'3000'}} onChange={obj => ...} />
export function KeyValueEditor({
  value = [],
  onChange,
  keyPlaceholder = 'KEY',
  valuePlaceholder = 'value',
  className,
  allowEmpty = true,
  monospace = true,
  toggleable = false, // adds enable/disable checkbox per row
}) {
  const update = (i, patch) => onChange?.(value.map((row, j) => j === i ? { ...row, ...patch } : row));
  const remove = (i)        => onChange?.(value.filter((_, j) => j !== i));
  const add    = ()         => onChange?.([...value, { key: '', value: '' }]);

  const inputCls = cn(
    'min-w-0 flex-1 rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs text-text placeholder:text-text-dimmer outline-none focus:border-info focus:shadow-[0_0_0_3px_rgba(127,184,255,0.08)] transition-all',
    monospace && 'font-mono',
  );

  return (
    <div className={cn('space-y-1.5', className)}>
      {value.map((row, i) => (
        <div key={i} className="group flex items-center gap-1.5">
          <GripVertical size={12} className="text-text-faint shrink-0 cursor-grab opacity-50" />
          {toggleable && (
            <input
              type="checkbox"
              checked={!row.disabled}
              onChange={() => update(i, { disabled: !row.disabled })}
              className="accent-info"
            />
          )}
          <input
            value={row.key}
            placeholder={keyPlaceholder}
            onChange={(e) => update(i, { key: e.target.value })}
            className={cn(inputCls, 'max-w-[40%] text-text-bright')}
          />
          <span className="text-text-faint font-mono">=</span>
          <input
            value={row.value}
            placeholder={valuePlaceholder}
            onChange={(e) => update(i, { value: e.target.value })}
            className={inputCls}
          />
          <button
            onClick={() => remove(i)}
            disabled={!allowEmpty && value.length === 1}
            className="grid h-7 w-7 place-items-center rounded text-text-dimmer hover:text-down hover:bg-down/10 transition-colors disabled:opacity-30"
            title="remove"
          >
            <X size={12} />
          </button>
        </div>
      ))}
      <button
        onClick={add}
        className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-border bg-surface/40 px-2.5 py-1.5 font-mono text-[11px] text-text-dim hover:text-text hover:border-border-strong transition-colors"
      >
        <Plus size={12} />
        add
      </button>
    </div>
  );
}

KeyValueEditor.Dict = function DictKV({ value = {}, onChange, ...rest }) {
  const pairs = React.useMemo(() => Object.entries(value).map(([k, v]) => ({ key: k, value: String(v ?? '') })), [value]);
  const onPairs = (next) => {
    const out = {};
    for (const { key, value: v, disabled } of next) {
      if (disabled || !key) continue;
      out[key] = v;
    }
    onChange?.(out);
  };
  return <KeyValueEditor value={pairs} onChange={onPairs} {...rest} />;
};
