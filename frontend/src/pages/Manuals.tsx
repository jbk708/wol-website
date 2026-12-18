import { useEffect, useState } from "react";
import { Link } from "react-router";
import { fetchJson } from "../api.ts";
import type { ContentSummary } from "../content.ts";
import ContentPage from "./ContentPage.tsx";

const MANUALS_INDEX = "manuals/index";

export default function Manuals() {
  return (
    <ContentPage path={MANUALS_INDEX}>
      <ManualList />
    </ContentPage>
  );
}

function ManualList() {
  const [manuals, setManuals] = useState<ContentSummary[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchJson<{ pages: ContentSummary[] }>("/api/content")
      .then((data) =>
        setManuals(
          data.pages.filter(
            (page) =>
              page.path.startsWith("manuals/") && page.path !== MANUALS_INDEX,
          ),
        ),
      )
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) {
    return <p role="alert">Could not load the list of manuals: {error}</p>;
  }
  return (
    <ul className="manual-list">
      {manuals.map((manual) => (
        <li key={manual.path}>
          <Link to={`/${manual.path}`}>{manual.title}</Link>
          <p>{manual.description}</p>
        </li>
      ))}
    </ul>
  );
}
