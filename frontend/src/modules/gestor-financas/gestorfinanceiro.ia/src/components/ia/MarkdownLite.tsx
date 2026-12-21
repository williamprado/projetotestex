import { Fragment, ReactNode } from "react";

// Renderização segura do Markdown básico que a IA Financeira devolve
// (títulos, listas, negrito, código inline). Sem HTML cru e sem
// dangerouslySetInnerHTML: tudo vira nós React.

const renderInline = (text: string, keyPrefix: string): ReactNode[] => {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let index = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(<Fragment key={`${keyPrefix}-t${index++}`}>{text.slice(last, match.index)}</Fragment>);
    const token = match[0];
    if (token.startsWith("**")) {
      nodes.push(<strong key={`${keyPrefix}-b${index++}`}>{token.slice(2, -2)}</strong>);
    } else {
      nodes.push(
        <code key={`${keyPrefix}-c${index++}`} className="rounded bg-black/5 px-1 py-0.5 text-[0.9em]">
          {token.slice(1, -1)}
        </code>
      );
    }
    last = match.index + token.length;
  }
  if (last < text.length) nodes.push(<Fragment key={`${keyPrefix}-t${index++}`}>{text.slice(last)}</Fragment>);
  return nodes;
};

interface MarkdownLiteProps {
  content: string;
  className?: string;
}

export const MarkdownLite = ({ content, className }: MarkdownLiteProps) => {
  const lines = String(content || "").replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flushList = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    blocks.push(
      <Tag key={`l${blocks.length}`} className={`${list.ordered ? "list-decimal" : "list-disc"} pl-5 space-y-0.5`}>
        {list.items.map((item, i) => (
          <li key={i}>{renderInline(item, `l${blocks.length}-${i}`)}</li>
        ))}
      </Tag>
    );
    list = null;
  };

  lines.forEach((raw, i) => {
    const line = raw.trimEnd();
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);

    if (heading) {
      flushList();
      const level = heading[1].length;
      const cls = level <= 2 ? "font-bold text-base mt-2" : "font-semibold mt-1";
      blocks.push(<p key={`h${i}`} className={cls}>{renderInline(heading[2], `h${i}`)}</p>);
      return;
    }
    if (bullet || numbered) {
      const ordered = Boolean(numbered);
      const text = (numbered || bullet)![1];
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { ordered, items: [] };
      }
      list.items.push(text);
      return;
    }
    flushList();
    if (!line.trim()) {
      blocks.push(<div key={`s${i}`} className="h-2" />);
      return;
    }
    blocks.push(<p key={`p${i}`}>{renderInline(line, `p${i}`)}</p>);
  });
  flushList();

  return <div className={className}>{blocks}</div>;
};

export default MarkdownLite;
