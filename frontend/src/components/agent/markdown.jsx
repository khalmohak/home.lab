import React from 'react';

// Tiny markdown-ish renderer. Handles what the agent actually emits:
//   - triple-backtick code fences with optional language
//   - inline `code`
//   - **bold**
//   - bullet (- ) and numbered (1. ) lists
//   - headings (#, ##, ###)
//   - blank lines as paragraph breaks
// Anything else falls through as plain text. Good enough for a chat UI; if
// the agent starts emitting tables we'll swap in react-markdown.

function renderInline(text, keyPrefix = '') {
  // Split on ` ` for inline code and ** ** for bold. Process sequentially.
  const out = [];
  let remaining = text;
  let i = 0;
  while (remaining.length) {
    const code = remaining.match(/^`([^`]+)`/);
    const bold = remaining.match(/^\*\*([^*]+)\*\*/);
    if (code) {
      out.push(<code key={`${keyPrefix}c${i++}`} className="font-mono px-1 py-px rounded bg-surface-3 text-info text-[12.5px]">{code[1]}</code>);
      remaining = remaining.slice(code[0].length);
    } else if (bold) {
      out.push(<strong key={`${keyPrefix}b${i++}`} className="text-text-bright font-semibold">{bold[1]}</strong>);
      remaining = remaining.slice(bold[0].length);
    } else {
      // consume up to the next backtick or **
      const next = remaining.search(/`|\*\*/);
      const chunk = next === -1 ? remaining : remaining.slice(0, next);
      out.push(<React.Fragment key={`${keyPrefix}t${i++}`}>{chunk}</React.Fragment>);
      remaining = next === -1 ? '' : remaining.slice(chunk.length);
    }
  }
  return out;
}

export function Markdown({ text }) {
  if (!text) return null;
  // Split out fenced code blocks first.
  const blocks = [];
  const fenceRe = /```(\w+)?\n?([\s\S]*?)```/g;
  let last = 0;
  let m;
  while ((m = fenceRe.exec(text)) !== null) {
    if (m.index > last) blocks.push({ type: 'text', body: text.slice(last, m.index) });
    blocks.push({ type: 'code', lang: m[1] || '', body: m[2].replace(/\n$/, '') });
    last = m.index + m[0].length;
  }
  if (last < text.length) blocks.push({ type: 'text', body: text.slice(last) });

  return (
    <div className="space-y-3 text-[13.5px] leading-relaxed">
      {blocks.map((b, bi) => {
        if (b.type === 'code') {
          return (
            <div key={bi} className="rounded border border-border-strong bg-surface overflow-hidden">
              {b.lang && (
                <div className="px-3 py-1 text-[10.5px] font-mono text-text-dimmer border-b border-border-strong flex justify-between items-center">
                  <span>{b.lang}</span>
                </div>
              )}
              <pre className="px-3 py-2 text-[12.5px] font-mono text-text-bright overflow-x-auto whitespace-pre">{b.body}</pre>
            </div>
          );
        }
        // text block — split on blank lines into paragraphs, each line may be a list item or heading
        const paragraphs = b.body.split(/\n\s*\n/);
        return (
          <div key={bi} className="space-y-2">
            {paragraphs.map((p, pi) => {
              const lines = p.split('\n');
              // Heading? (only on first line)
              const h = lines[0].match(/^(#{1,3})\s+(.+)$/);
              if (h && lines.length === 1) {
                const level = h[1].length;
                const cls = level === 1 ? 'text-[15px] font-semibold text-text-bright'
                  : level === 2 ? 'text-[14px] font-semibold text-text-bright'
                  : 'text-[13.5px] font-semibold text-text';
                return <div key={pi} className={cls}>{renderInline(h[2], `h${pi}_`)}</div>;
              }
              // list?
              const isList = lines.every((l) => /^\s*(-|\*|\d+\.)\s+/.test(l));
              if (isList) {
                return (
                  <ul key={pi} className="list-none space-y-1 pl-1">
                    {lines.map((l, li) => {
                      const item = l.replace(/^\s*(-|\*|\d+\.)\s+/, '');
                      return (
                        <li key={li} className="flex gap-2">
                          <span className="text-info shrink-0 select-none">›</span>
                          <span>{renderInline(item, `l${pi}_${li}_`)}</span>
                        </li>
                      );
                    })}
                  </ul>
                );
              }
              // plain paragraph (preserve hard line breaks)
              return (
                <p key={pi} className="whitespace-pre-wrap">
                  {lines.flatMap((line, li) => {
                    const inline = renderInline(line, `p${pi}_${li}_`);
                    return li === 0 ? inline : [<br key={`${pi}_${li}_br`} />, ...inline];
                  })}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
