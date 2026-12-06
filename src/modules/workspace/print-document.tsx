"use client";

import {
  Children,
  cloneElement,
  isValidElement,
  memo,
  type ReactElement,
  type ReactNode,
} from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ReviewPageItem } from "./types";
import {
  combineWorkspaceMarkdown,
  formatIsoDate,
  splitIllegibleSegments,
} from "./workspace-utils";

const ALLOWED_MARKDOWN_LINK_PROTOCOLS: ReadonlySet<string> = new Set([
  "https:",
  "http:",
  "mailto:",
]);

export function sanitizeMarkdownLinkHref(
  rawHref: string | undefined | null,
): string | null {
  const trimmed = rawHref?.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (!ALLOWED_MARKDOWN_LINK_PROTOCOLS.has(parsed.protocol)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function transformMarkdownUrl(
  url: string,
  _key: string,
  node: { tagName?: string },
): string {
  if (node.tagName === "img") {
    return "";
  }
  return sanitizeMarkdownLinkHref(url) ?? "";
}

function highlightIllegibleChildren(children: ReactNode): ReactNode {
  return Children.map(children, (child, index) => {
    if (typeof child === "string") {
      const segments = splitIllegibleSegments(child);
      if (!segments.some((segment) => segment.isIllegible)) {
        return child;
      }

      return segments.map((segment, segIndex) =>
        segment.isIllegible ? (
          <mark
            key={`illegible-${index}-${segIndex}`}
            className="illegible-mark"
            title="Trecho sinalizado como ilegível na transcrição"
          >
            {segment.text}
          </mark>
        ) : (
          <span key={`text-${index}-${segIndex}`}>{segment.text}</span>
        ),
      );
    }

    if (isValidElement<{ children?: ReactNode }>(child)) {
      const elementType = child.type;
      if (elementType === "code" || elementType === "pre") {
        return child;
      }

      if (child.props.children !== undefined) {
        return cloneElement(child as ReactElement<{ children?: ReactNode }>, {
          children: highlightIllegibleChildren(child.props.children),
        });
      }
    }

    return child;
  });
}

const markdownComponents: Components = {
  p: ({ children, ...props }) => (
    <p {...props}>{highlightIllegibleChildren(children)}</p>
  ),
  li: ({ children, ...props }) => (
    <li {...props}>{highlightIllegibleChildren(children)}</li>
  ),
  blockquote: ({ children, ...props }) => (
    <blockquote {...props}>{highlightIllegibleChildren(children)}</blockquote>
  ),
  table: ({ children, ...props }) => (
    <div className="editorial-table-wrap">
      <table {...props}>{children}</table>
    </div>
  ),
  td: ({ children, ...props }) => (
    <td {...props}>{highlightIllegibleChildren(children)}</td>
  ),
  th: ({ children, ...props }) => (
    <th {...props}>{highlightIllegibleChildren(children)}</th>
  ),
  h1: ({ children, ...props }) => (
    <h1 {...props}>{highlightIllegibleChildren(children)}</h1>
  ),
  h2: ({ children, ...props }) => (
    <h2 {...props}>{highlightIllegibleChildren(children)}</h2>
  ),
  h3: ({ children, ...props }) => (
    <h3 {...props}>{highlightIllegibleChildren(children)}</h3>
  ),
  h4: ({ children, ...props }) => (
    <h4 {...props}>{highlightIllegibleChildren(children)}</h4>
  ),
  strong: ({ children, ...props }) => (
    <strong {...props}>{highlightIllegibleChildren(children)}</strong>
  ),
  em: ({ children, ...props }) => (
    <em {...props}>{highlightIllegibleChildren(children)}</em>
  ),
  a: ({ href, children, title }) => {
    const safeHref = sanitizeMarkdownLinkHref(href);
    if (!safeHref) {
      return (
        <span className="underline decoration-dotted underline-offset-2">
          {highlightIllegibleChildren(children)}
        </span>
      );
    }
    return (
      <a
        href={safeHref}
        title={title}
        target="_blank"
        rel="noopener noreferrer"
      >
        {highlightIllegibleChildren(children)}
      </a>
    );
  },
  img: ({ alt }) => {
    const label = alt?.trim();
    return (
      <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-1.5 py-0.5 font-mono text-xs text-[var(--fg-muted)]">
        {label ? `[imagem omitida: ${label}]` : "[imagem omitida]"}
      </span>
    );
  },
};

interface EditorialMarkdownProps {
  content: string;
  className?: string;
}

export const EditorialMarkdown = memo(function EditorialMarkdown({
  content,
  className = "",
}: EditorialMarkdownProps) {
  if (!content.trim()) {
    return (
      <p className="text-sm italic text-[var(--fg-secondary)]">
        Página sem texto transcrito.
      </p>
    );
  }

  return (
    <div className={`prose editorial-prose max-w-none ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={markdownComponents}
        urlTransform={transformMarkdownUrl}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});

interface PrintDocumentProps {
  title: string;
  pages: readonly ReviewPageItem[];
  pageBreakBetweenPages: boolean;
}

export const PrintDocument = memo(function PrintDocument({
  title,
  pages,
  pageBreakBetweenPages,
}: PrintDocumentProps) {
  const displayTitle = title.trim() || "Anotações transcritas";
  const dateLabel = formatIsoDate();
  const combinedMarkdown = combineWorkspaceMarkdown(pages);

  return (
    <article
      aria-label="Documento formatado para impressão"
      data-print-surface="light"
      className="print-document hidden print:block print:bg-[var(--bg-surface)] print:text-[var(--fg-primary)]"
    >
      <header className="mb-6 border-b border-[var(--border-subtle)] pb-3">
        <h1 className="break-words font-serif text-2xl font-semibold tracking-tight text-[var(--fg-primary)]">
          {displayTitle}
        </h1>
        <p className="mt-1 font-mono text-[10pt] text-[var(--fg-secondary)] tabular-nums">
          {pages.length} {pages.length === 1 ? "página" : "páginas"} · Gerado em{" "}
          {dateLabel}
        </p>
      </header>

      {pageBreakBetweenPages ? (
        <div>
          {pages.map((page, index) => (
            <section
              key={page.id}
              className={index > 0 ? "print-page-break" : ""}
            >
              {pages.length > 1 ? (
                <p className="mb-3 break-words font-mono text-[9pt] uppercase tracking-[0.12em] text-[var(--fg-muted)] tabular-nums">
                  Página {String(page.pageNumber).padStart(2, "0")} ·{" "}
                  {page.fileName}
                </p>
              ) : null}
              <EditorialMarkdown content={page.markdown} />
            </section>
          ))}
        </div>
      ) : (
        <EditorialMarkdown content={combinedMarkdown} />
      )}
    </article>
  );
});
