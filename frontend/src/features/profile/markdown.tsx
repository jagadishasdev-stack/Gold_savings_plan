import { Fragment } from 'react';

/**
 * Tiny, safe Markdown renderer for policy documents (headings, paragraphs,
 * lists, blockquotes, bold). Produces React elements — no raw HTML injection.
 */
export function Markdown({ source }: { source: string }) {
  const blocks = source.replace(/\r/g, '').split(/\n{2,}/);
  return (
    <div className="space-y-4 text-[15.5px] leading-[1.8] text-ink-2">
      {blocks.map((block, i) => {
        const b = block.trim();
        if (b.startsWith('### ')) return <h3 key={i} className="pt-2 font-display text-xl font-semibold text-ink">{inline(b.slice(4))}</h3>;
        if (b.startsWith('## ')) return <h2 key={i} className="pt-4 font-display text-2xl font-semibold text-ink">{inline(b.slice(3))}</h2>;
        if (b.startsWith('# ')) return <h2 key={i} className="pt-4 font-display text-3xl font-semibold text-ink">{inline(b.slice(2))}</h2>;
        if (b.startsWith('> ')) return <blockquote key={i} className="rounded-lg border-l-2 border-brand bg-brand-soft/40 px-4 py-3 text-sm text-ink-2">{inline(b.replace(/^>\s?/gm, ''))}</blockquote>;
        if (/^[-*] /m.test(b)) {
          return (
            <ul key={i} className="list-disc space-y-1.5 pl-5 marker:text-brand">
              {b.split('\n').map((l, j) => <li key={j}>{inline(l.replace(/^[-*]\s/, ''))}</li>)}
            </ul>
          );
        }
        return <p key={i}>{inline(b)}</p>;
      })}
    </div>
  );
}

function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i} className="font-semibold text-ink">{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>,
  );
}
