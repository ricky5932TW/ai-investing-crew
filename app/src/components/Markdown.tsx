'use client';

import { memo, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import type { ReactNode } from 'react';

type CellAlign = 'left' | 'right' | 'center' | undefined;

interface TableData {
  headers: string[];
  align: CellAlign[];
  rows: string[][];
}

type Block = { type: 'markdown'; content: string } | { type: 'table'; table: TableData };

function splitTableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, '|'));
}

function isSeparatorRow(line: string): boolean {
  const cells = splitTableCells(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.replace(/\s+/g, '')));
}

function parseAlign(line: string): CellAlign[] {
  return splitTableCells(line).map((cell) => {
    const value = cell.trim();
    if (value.startsWith(':') && value.endsWith(':')) return 'center';
    if (value.endsWith(':')) return 'right';
    if (value.startsWith(':')) return 'left';
    return undefined;
  });
}

/** 分隔列欄數常與標題列不一致（模型多打或少打 |），以標題欄數為準截長補短。 */
function fitAlign(align: CellAlign[], columns: number): CellAlign[] {
  return Array.from({ length: columns }, (_, index) => align[index]);
}

function normalizeRow(cells: string[], columns: number): string[] {
  return Array.from({ length: columns }, (_, index) => cells[index] ?? '');
}

/** 標準 GFM 表格（標題列 + 分隔列 + 資料列）。 */
function parseTableLines(lines: string[]): TableData | null {
  if (lines.length < 2) return null;
  const headers = splitTableCells(lines[0]);
  if (headers.length < 2) return null;

  let rowStart = 1;
  let align: CellAlign[] = [];
  if (isSeparatorRow(lines[1])) {
    align = fitAlign(parseAlign(lines[1]), headers.length);
    rowStart = 2;
  }

  const rows = lines
    .slice(rowStart)
    .filter((line) => !isSeparatorRow(line))
    .map((line) => normalizeRow(splitTableCells(line), headers.length))
    .filter((row) => row.some((cell) => cell.length > 0));

  return { headers, align, rows };
}

/**
 * 修復模型常見的「表格全部黏成一行」：
 * | 標題 | 標題 |---|---| 資料 | 資料 |
 * 把分隔列抽出來，再依標題欄數把後方資料切成每一列。
 */
function parseMergedTableLine(line: string): TableData | null {
  const separatorMatch = /\|(?:\s*:?-{3,}:?\s*\|)+/.exec(line);
  if (!separatorMatch) return null;

  const separator = separatorMatch[0];
  const before = line.slice(0, separatorMatch.index);
  const after = line.slice(separatorMatch.index + separator.length);
  const headers = splitTableCells(before);
  const align = fitAlign(parseAlign(separator), headers.length);
  if (headers.length < 2 || align.length === 0) return null;

  const bodyCells = splitTableCells(after);
  const rows: string[][] = [];
  for (let index = 0; index < bodyCells.length; index += headers.length) {
    const row = normalizeRow(bodyCells.slice(index, index + headers.length), headers.length);
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }
  if (rows.length === 0) return null;
  return { headers, align, rows };
}

function splitMarkdownBlocks(content: string): Block[] {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let buffer: string[] = [];
  let inFence = false;

  const flush = () => {
    const text = buffer.join('\n').trim();
    if (text) blocks.push({ type: 'markdown', content: text });
    buffer = [];
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();
    const pipeCount = (trimmed.match(/\|/g) ?? []).length;

    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inFence = !inFence;
      buffer.push(line);
      continue;
    }
    if (inFence) {
      buffer.push(line);
      continue;
    }

    if (trimmed.startsWith('|') && pipeCount >= 2) {
      // 先處理「標題與分隔列黏在同一行」的破損表格
      const merged = parseMergedTableLine(trimmed);
      if (merged) {
        flush();
        blocks.push({ type: 'table', table: merged });
        continue;
      }

      // 收集連續的 | ... | 列；至少兩列才視為表格
      const tableLines = [line];
      let next = index + 1;
      while (next < lines.length && lines[next].trim().startsWith('|')) {
        tableLines.push(lines[next]);
        next += 1;
      }
      const table = tableLines.length >= 2 ? parseTableLines(tableLines) : null;
      if (table) {
        flush();
        blocks.push({ type: 'table', table });
        index = next - 1;
        continue;
      }
    }

    buffer.push(line);
  }

  flush();
  return blocks;
}

function renderInline(text: string): ReactNode {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g);
  return tokens.map((token, index) => {
    if (token.startsWith('**') && token.endsWith('**')) {
      return <strong key={index}>{token.slice(2, -2)}</strong>;
    }
    if (token.startsWith('`') && token.endsWith('`')) {
      return <code key={index}>{token.slice(1, -1)}</code>;
    }
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
    if (link) {
      return (
        <a
          key={index}
          href={link[2]}
          target="_blank"
          rel="noreferrer"
          className="underline decoration-[var(--aw-accent-sky)] underline-offset-2 hover:text-[var(--aw-accent-sky)]"
        >
          {link[1]}
        </a>
      );
    }
    return <span key={index}>{token}</span>;
  });
}

const MarkdownTable = memo(function MarkdownTable({ table }: { table: TableData }) {
  return (
    <div className="my-3 overflow-x-auto border border-[var(--aw-border-dim)]">
      <table className="w-full min-w-[560px]">
        <thead>
          <tr>
            {table.headers.map((header, index) => (
              <th key={index} style={{ textAlign: table.align[index] }}>
                {renderInline(header)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rowIndex) => (
            <tr
              key={rowIndex}
              className={rowIndex % 2 === 1 ? 'bg-[var(--aw-bg-elevated)]/45' : undefined}
            >
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} style={{ textAlign: table.align[cellIndex] }}>
                  {renderInline(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});

const MemoMarkdownBlock = memo(function MemoMarkdownBlock({ content }: { content: string }) {
  return <ReactMarkdown>{content}</ReactMarkdown>;
});

export const Markdown = memo(function Markdown({ content }: { content: string }) {
  const blocks = useMemo(() => splitMarkdownBlocks(content), [content]);
  return (
    <div className="text-[14.5px] leading-[1.75] text-[var(--aw-text-primary)] tracking-[0.01em] [&_blockquote]:my-2 [&_blockquote]:border-l-[3px] [&_blockquote]:border-[var(--aw-accent-gold)] [&_blockquote]:bg-[var(--aw-bg-elevated)]/60 [&_blockquote]:py-1 [&_blockquote]:pl-3 [&_blockquote]:pr-2 [&_blockquote]:text-[var(--aw-text-secondary)] [&_code]:rounded-none [&_code]:border [&_code]:border-[var(--aw-border-dim)] [&_code]:bg-[var(--aw-bg-void)] [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_h1]:mb-2 [&_h1]:mt-4 [&_h1]:border-b [&_h1]:border-[var(--aw-border-dim)] [&_h1]:pb-1 [&_h1]:text-base [&_h1]:font-bold [&_h1]:text-[var(--aw-accent-gold-hi)] [&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-[15px] [&_h2]:font-bold [&_h2]:text-[var(--aw-accent-gold)] [&_h3]:mb-1.5 [&_h3]:mt-3 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-[var(--aw-text-primary)] [&_li]:my-1 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-none [&_pre]:border [&_pre]:border-[var(--aw-border-dim)] [&_pre]:bg-[var(--aw-bg-void)] [&_pre]:p-3 [&_pre]:font-mono [&_pre_code]:border-0 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_strong]:font-semibold [&_table]:my-0 [&_table]:w-full [&_table]:border-collapse [&_table]:text-[13px] [&_table]:tabular-nums [&_tbody_tr:hover]:bg-[var(--aw-bg-hover)] [&_tbody_tr:nth-child(even)]:bg-[var(--aw-bg-elevated)]/45 [&_td]:border [&_td]:border-[var(--aw-border-dim)] [&_td]:px-2.5 [&_td]:py-1.5 [&_td]:align-top [&_th]:border [&_th]:border-[var(--aw-border-strong)] [&_th]:bg-[var(--aw-bg-elevated)] [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-mono [&_th]:text-xs [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-wider [&_th]:text-[var(--aw-accent-gold)] [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5">
      {blocks.map((block, index) =>
        block.type === 'table' ? (
          <MarkdownTable key={`table-${index}`} table={block.table} />
        ) : (
          <MemoMarkdownBlock key={`markdown-${index}`} content={block.content} />
        ),
      )}
    </div>
  );
});
