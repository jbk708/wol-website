import {
  type MouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router";
import { HttpError, fetchJson } from "../api.ts";
import {
  type ContentPage as Page,
  type TocEntry,
  takeInitialPage,
} from "../content.ts";
import CopyButton from "../CopyButton.tsx";
import useDocumentTitle from "../useDocumentTitle.ts";
import NotFound from "./NotFound.tsx";

export default function ContentPage({
  path,
  showToc = false,
  children,
}: {
  path: string;
  showToc?: boolean;
  children?: ReactNode;
}) {
  const [page, setPage] = useState<Page | null>(() => takeInitialPage(path));
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let current = true;
    fetchJson<Page>(`/api/content/${path}`)
      .then((data) => current && setPage(data))
      .catch((e: Error) => current && setError(e));
    return () => {
      current = false;
    };
  }, [path]);

  useDocumentTitle(page?.title);

  if (error instanceof HttpError && error.status === 404) {
    return <NotFound />;
  }
  if (error) {
    return <p role="alert">Could not load this page: {error.message}</p>;
  }
  if (!page) {
    return null;
  }
  return (
    <div className={showToc ? "with-toc" : undefined}>
      {showToc && <Toc entries={page.toc} />}
      <article>
        <Markdown html={page.html} />
        {children}
      </article>
    </div>
  );
}

function Toc({ entries }: { entries: TocEntry[] }) {
  return (
    <nav className="toc" aria-label="On this page">
      <p>On this page</p>
      <ul>
        {entries.map((entry) => (
          <li key={entry.id} className={`toc-level-${entry.level}`}>
            <a href={`#${entry.id}`}>{entry.text}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Markdown({ html }: { html: string }) {
  const navigate = useNavigate();
  const { hash } = useLocation();
  const [codeBlocks, setCodeBlocks] = useState<HTMLElement[]>([]);

  // The ref callback changes with html, so it runs again after React swaps the markup.
  const findCodeBlocks = useCallback(
    (node: HTMLDivElement | null) => {
      if (node && html) {
        setCodeBlocks([...node.querySelectorAll<HTMLElement>(".code-block")]);
      }
    },
    [html],
  );

  useEffect(() => {
    if (hash) {
      document
        .getElementById(decodeURIComponent(hash.slice(1)))
        ?.scrollIntoView();
    }
  }, [hash, html]);

  // Markdown links are plain <a> tags; route site links through the router
  // so they do not reload the whole app.
  function followSiteLink(event: MouseEvent) {
    const href = (event.target as Element).closest("a")?.getAttribute("href");
    const modified =
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    if (!href?.startsWith("/") || href.startsWith("//") || modified) return;
    event.preventDefault();
    navigate(href);
  }

  return (
    <>
      <div
        className="markdown"
        ref={findCodeBlocks}
        onClick={followSiteLink}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {codeBlocks.map((block, i) =>
        createPortal(
          <CopyButton
            label="Copy code"
            text={block.querySelector("code")?.textContent ?? ""}
          />,
          block,
          i,
        ),
      )}
    </>
  );
}
