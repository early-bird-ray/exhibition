import { useCallback, useMemo, useState } from "react";
import styles from "./MarkdownViewer.module.css";

export interface MarkdownViewerProps {
  markdown: string;
}

/** Simple Markdown → HTML renderer for controlled content */
function renderMarkdown(md: string): string {
  let html = md;

  // Escape HTML entities first
  html = html
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Code blocks (``` ... ```)
  html = html.replace(/```\n([\s\S]*?)```/g, (_match, code: string) => {
    return `<pre class="${styles.codeBlock}"><code>${code.trimEnd()}</code></pre>`;
  });

  // Tables
  html = html.replace(
    /(?:^|\n)(\|.+\|)\n(\|[-| :]+\|)\n((?:\|.+\|\n?)+)/g,
    (_match, headerRow: string, _sep: string, bodyRows: string) => {
      const headers = headerRow
        .split("|")
        .filter((c: string) => c.trim())
        .map((c: string) => `<th>${c.trim()}</th>`)
        .join("");
      const rows = bodyRows
        .trim()
        .split("\n")
        .map((row: string) => {
          const cells = row
            .split("|")
            .filter((c: string) => c.trim())
            .map((c: string) => `<td>${c.trim()}</td>`)
            .join("");
          return `<tr>${cells}</tr>`;
        })
        .join("");
      return `<table class="${styles.table}"><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table>`;
    },
  );

  // Headers
  html = html.replace(/^## (.+)$/gm, `<h2 class="${styles.h2}">$1</h2>`);
  html = html.replace(/^# (.+)$/gm, `<h1 class="${styles.h1}">$1</h1>`);

  // Horizontal rule
  html = html.replace(/^---$/gm, `<hr class="${styles.hr}" />`);

  // Blockquote
  html = html.replace(/^&gt; (.+)$/gm, `<blockquote class="${styles.blockquote}">$1</blockquote>`);

  // Bold
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

  // Italic
  html = html.replace(/\*(.+?)\*/g, "<em>$1</em>");

  // Inline code
  html = html.replace(/`([^`]+)`/g, `<code class="${styles.inlineCode}">$1</code>`);

  // Paragraphs: wrap remaining loose lines
  html = html
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return "";
      if (
        trimmed.startsWith("<h") ||
        trimmed.startsWith("<table") ||
        trimmed.startsWith("<pre") ||
        trimmed.startsWith("<hr") ||
        trimmed.startsWith("<blockquote") ||
        trimmed.startsWith("</")
      ) {
        return trimmed;
      }
      return `<p class="${styles.paragraph}">${trimmed}</p>`;
    })
    .join("\n");

  return html;
}

export function MarkdownViewer({ markdown }: MarkdownViewerProps) {
  const [copied, setCopied] = useState(false);
  const html = useMemo(() => renderMarkdown(markdown), [markdown]);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
      const ta = document.createElement("textarea");
      ta.value = markdown;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [markdown]);

  return (
    <div className={styles.viewer}>
      <div className={styles.toolbar}>
        <span className={styles.toolbarLabel}>Markdown</span>
        <button type="button" className={styles.copyBtn} onClick={handleCopy}>
          {copied ? "복사됨!" : "마크다운 복사"}
        </button>
      </div>
      <div
        className={styles.content}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
