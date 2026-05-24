import React from 'react';
import Editor, { DiffEditor, useMonaco } from '@monaco-editor/react';
import { cn } from '../../lib/cn.js';

// Monaco language inference from path/extension.
const EXT_TO_LANG = {
  yml: 'yaml', yaml: 'yaml',
  json: 'json', jsonc: 'jsonc',
  ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript',
  py: 'python', go: 'go', rs: 'rust', rb: 'ruby', php: 'php',
  sh: 'shell', bash: 'shell', zsh: 'shell',
  conf: 'ini', ini: 'ini', toml: 'ini', properties: 'ini', cfg: 'ini',
  env: 'shell',
  service: 'ini', timer: 'ini', socket: 'ini', mount: 'ini', target: 'ini',
  nginx: 'nginx',
  dockerfile: 'dockerfile',
  md: 'markdown', markdown: 'markdown',
  sql: 'sql',
  xml: 'xml', html: 'html', css: 'css', scss: 'scss',
  log: 'log',
  txt: 'plaintext',
};

export function detectLanguage(path = '', explicitLang) {
  if (explicitLang) return explicitLang;
  const base = path.split('/').pop() || '';
  const lower = base.toLowerCase();
  if (lower === 'dockerfile') return 'dockerfile';
  if (lower.startsWith('docker-compose') || lower === 'compose.yml' || lower === 'compose.yaml') return 'yaml';
  if (lower === 'nginx.conf') return 'nginx';
  if (lower.startsWith('.env')) return 'shell';
  const ext = lower.includes('.') ? lower.split('.').pop() : lower;
  return EXT_TO_LANG[ext] || 'plaintext';
}

// Theme tuned to the dashboard palette. Defined once globally.
let themeRegistered = false;
function registerTheme(monaco) {
  if (themeRegistered) return;
  monaco.editor.defineTheme('homelab', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment',  foreground: '535963', fontStyle: 'italic' },
      { token: 'keyword',  foreground: 'c084fc' },
      { token: 'string',   foreground: 'f5b942' },
      { token: 'number',   foreground: '3ddc97' },
      { token: 'type',     foreground: '7fb8ff' },
      { token: 'function', foreground: '67e8f9' },
      { token: 'variable', foreground: 'e7ecef' },
      { token: 'tag',      foreground: '7fb8ff' },
      { token: 'attribute.name',  foreground: 'c084fc' },
      { token: 'attribute.value', foreground: 'f5b942' },
    ],
    colors: {
      'editor.background': '#07080a',
      'editor.foreground': '#e7ecef',
      'editor.lineHighlightBackground': '#0f1115',
      'editor.lineHighlightBorder': '#00000000',
      'editorLineNumber.foreground': '#353a42',
      'editorLineNumber.activeForeground': '#7fb8ff',
      'editorCursor.foreground': '#3ddc97',
      'editor.selectionBackground': '#7fb8ff40',
      'editor.inactiveSelectionBackground': '#7fb8ff20',
      'editor.findMatchBackground': '#f5b94250',
      'editor.findMatchHighlightBackground': '#f5b94225',
      'editorIndentGuide.background1': '#1f242c',
      'editorIndentGuide.activeBackground1': '#2c333d',
      'editorBracketMatch.background': '#7fb8ff20',
      'editorBracketMatch.border': '#7fb8ff80',
      'editorGutter.background': '#07080a',
      'scrollbar.shadow': '#00000000',
      'scrollbarSlider.background': '#1f242c80',
      'scrollbarSlider.hoverBackground': '#2c333daa',
      'scrollbarSlider.activeBackground': '#535963aa',
      'editorWidget.background': '#0f1115',
      'editorWidget.border': '#2c333d',
      'editorSuggestWidget.background': '#0f1115',
      'editorSuggestWidget.border': '#2c333d',
      'editorSuggestWidget.selectedBackground': '#1a1e26',
      'diffEditor.insertedTextBackground': '#3ddc9720',
      'diffEditor.removedTextBackground': '#f06c6c20',
      'diffEditor.insertedLineBackground': '#3ddc9710',
      'diffEditor.removedLineBackground': '#f06c6c10',
    },
  });
  themeRegistered = true;
}

const COMMON_OPTIONS = {
  fontFamily: '"JetBrains Mono", "SF Mono", ui-monospace, Menlo, monospace',
  fontSize: 12.5,
  lineHeight: 1.55,
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  smoothScrolling: true,
  cursorBlinking: 'smooth',
  cursorSmoothCaretAnimation: 'on',
  renderLineHighlight: 'line',
  scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
  padding: { top: 12, bottom: 12 },
  fixedOverflowWidgets: true,
  wordWrap: 'off',
  tabSize: 2,
};

// Monaco wrapper. Used everywhere we edit files (compose, unit files, env, etc).
//
// Props:
//   value, onChange — controlled value
//   path            — used for language detection + file URI
//   language        — explicit override
//   readOnly        — non-editable mode
//   height          — default '100%'
//   onReady         — (editor, monaco) => void  for advanced consumers
export function CodeEditor({
  value,
  onChange,
  path,
  language,
  readOnly = false,
  height = '100%',
  onReady,
  className,
  options,
}) {
  const monaco = useMonaco();
  React.useEffect(() => { if (monaco) registerTheme(monaco); }, [monaco]);

  return (
    <div className={cn('h-full w-full rounded-lg border border-border overflow-hidden bg-bg', className)}>
      <Editor
        height={height}
        value={value}
        onChange={onChange}
        path={path}
        language={detectLanguage(path, language)}
        theme="homelab"
        loading={<EditorLoading />}
        onMount={(editor, m) => { registerTheme(m); onReady?.(editor, m); }}
        options={{ ...COMMON_OPTIONS, readOnly, ...(options || {}) }}
      />
    </div>
  );
}

// Read-only view (less ceremony than CodeEditor for "just show this code").
export function CodeView({ value, path, language, height = '100%', className }) {
  return (
    <CodeEditor
      value={value}
      path={path}
      language={language}
      readOnly
      height={height}
      className={className}
      options={{ lineNumbers: 'on', folding: true, glyphMargin: false, renderLineHighlight: 'none' }}
    />
  );
}

// Side-by-side diff.
//
// Props:
//   original, modified — string values
//   path, language     — for syntax highlighting
//   readOnly           — both panes are read-only (default true; set false to make `modified` editable)
//   onChange           — (newModifiedValue) => void, only fires when !readOnly
export function DiffView({
  original = '',
  modified = '',
  path,
  language,
  readOnly = true,
  onChange,
  height = '100%',
  className,
}) {
  const monaco = useMonaco();
  React.useEffect(() => { if (monaco) registerTheme(monaco); }, [monaco]);

  const handleMount = (editor, m) => {
    registerTheme(m);
    if (!readOnly && onChange) {
      const modifiedEditor = editor.getModifiedEditor();
      modifiedEditor.onDidChangeModelContent(() => onChange(modifiedEditor.getValue()));
    }
  };

  return (
    <div className={cn('h-full w-full rounded-lg border border-border overflow-hidden bg-bg', className)}>
      <DiffEditor
        height={height}
        original={original}
        modified={modified}
        language={detectLanguage(path, language)}
        theme="homelab"
        loading={<EditorLoading />}
        onMount={handleMount}
        options={{
          ...COMMON_OPTIONS,
          readOnly: true,
          originalEditable: false,
          renderSideBySide: true,
          renderOverviewRuler: false,
          diffWordWrap: 'off',
        }}
      />
    </div>
  );
}

function EditorLoading() {
  return (
    <div className="h-full w-full grid place-items-center bg-bg font-mono text-xs text-text-dimmer">
      $ loading_editor…
    </div>
  );
}
