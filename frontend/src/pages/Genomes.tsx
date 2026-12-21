import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { fetchJson } from "../api.ts";
import {
  ALL_COLUMNS,
  CATEGORY_FACETS,
  COLUMN_LABELS,
  type Facets,
  PAGE_SIZE,
  RANKS,
  type SearchResult,
  type Suggestion,
  exportUrl,
  filterParams,
  formatValue,
  readColumns,
  readPage,
  searchColumns,
  searchQuery,
  withChanges,
} from "../genomes.ts";
import GenomeSearchBox from "./GenomeSearchBox.tsx";
import TaxonFilter from "./TaxonFilter.tsx";
import useDocumentTitle from "../useDocumentTitle.ts";

type Loaded<T> = { key: string; data?: T; error?: string };

function useApi<T>(url: string): Loaded<T> | undefined {
  const [loaded, setLoaded] = useState<Loaded<T>>();
  useEffect(() => {
    let current = true;
    fetchJson<T>(url)
      .then((data) => current && setLoaded({ key: url, data }))
      .catch(
        (e: Error) => current && setLoaded({ key: url, error: e.message }),
      );
    return () => {
      current = false;
    };
  }, [url]);
  return loaded;
}

export default function Genomes() {
  const [params, setParams] = useSearchParams();
  useDocumentTitle("Genomes");
  const navigate = useNavigate();
  const searchUrl = `/api/genomes?${searchQuery(params)}`;
  const facetsUrl = `/api/genomes/facets?${filterParams(params)}`;
  const search = useApi<SearchResult>(searchUrl);
  const facets = useApi<Facets>(facetsUrl);

  function update(changes: Record<string, string | string[] | null>) {
    setParams(withChanges(params, changes));
  }

  function chooseSuggestion(suggestion: Suggestion) {
    if (suggestion.kind === "genome") {
      navigate(`/genomes/${suggestion.value}`);
    } else if (suggestion.rank) {
      update({ q: null, [suggestion.rank]: suggestion.value });
    }
  }

  const loading = search?.key !== searchUrl;
  const result = search?.data;
  const hasFilters = filterParams(params).size > 0;
  const columns = readColumns(params);

  return (
    <>
      <h1>Genomes</h1>
      <p>
        Search the genomes in WoL3. Use the filters to narrow the list. The page
        address keeps your search, so you can copy it to share the results.
      </p>
      <GenomeSearchBox
        value={params.get("q") ?? ""}
        onSearch={(text) =>
          setParams((current) =>
            (current.get("q") ?? "") === text.trim()
              ? current
              : withChanges(current, { q: text.trim() }),
          )
        }
        onChoose={chooseSuggestion}
        searchWhileTyping
      />
      <div className="genome-browser">
        <FilterSidebar
          params={params}
          facets={facets?.data}
          update={update}
          hasFilters={hasFilters}
          clear={() => setParams(new URLSearchParams())}
        />
        <section aria-label="Results" className="genome-results">
          {!loading && search?.error && (
            <p role="alert">Could not load the genomes: {search.error}</p>
          )}
          <div className="results-bar">
            <p aria-live="polite">
              {loading
                ? "Loading…"
                : result &&
                  `${result.total.toLocaleString("en-US")} genomes found`}
            </p>
            <ColumnPicker
              columns={columns}
              setColumns={(next) => update({ columns: next })}
            />
            <span className="downloads">
              Download: <a href={exportUrl(params, "tsv", columns)}>TSV</a>{" "}
              <a href={exportUrl(params, "csv", columns)}>CSV</a>{" "}
              <a href={exportUrl(params, "tsv")}>All columns (TSV)</a>
            </span>
          </div>
          <p className="help">
            A download has all matching genomes, not only this page. TSV and CSV
            have the columns in the table. &ldquo;All columns&rdquo; has every
            column. TSV means tab-separated values. CSV means comma-separated
            values.
          </p>
          {search?.data && (
            <>
              <ResultsTable
                result={search.data}
                columns={searchColumns(search.key)}
                sort={params.get("sort") ?? "genome_id"}
                direction={params.get("direction") ?? "asc"}
                setSort={(sort, direction) => update({ sort, direction })}
              />
              <Pagination
                page={readPage(params)}
                total={search.data.total}
                setPage={(page) => update({ page: String(page) })}
              />
            </>
          )}
          <p className="help">
            Completeness, contamination and quality score come from CheckM2, a
            tool that estimates genome quality. To learn what each column means,
            read{" "}
            <Link to="/manuals/metadata-columns">Genome metadata columns</Link>.
          </p>
        </section>
      </div>
    </>
  );
}

// Small screens start with the filters closed, so the results are visible.
function narrowScreen(): boolean {
  return window.matchMedia?.("(max-width: 45rem)").matches ?? false;
}

function FilterSidebar({
  params,
  facets,
  update,
  hasFilters,
  clear,
}: {
  params: URLSearchParams;
  facets?: Facets;
  update: (changes: Record<string, string | string[] | null>) => void;
  hasFilters: boolean;
  clear: () => void;
}) {
  return (
    <aside className="genome-filters" aria-label="Filters">
      <details className="card" open={!narrowScreen()}>
        <summary>
          <h2>Filters</h2>
        </summary>
        {hasFilters && (
          <button type="button" onClick={clear}>
            Clear all filters
          </button>
        )}
        <h3>Taxonomy</h3>
        <p className="help">
          Type a name to search all taxa at that rank. Before you type, the list
          shows the 20 largest taxa for your other filters. The numbers are
          genome counts.
        </p>
        {RANKS.map((rank) => (
          <TaxonFilter
            key={rank}
            rank={rank}
            value={params.get(rank) ?? ""}
            topValues={facets?.[rank] ?? []}
            setValue={(value) => update({ [rank]: value })}
          />
        ))}
        {CATEGORY_FACETS.map((name) => (
          <CheckboxFacet
            key={name}
            name={name}
            selected={params.getAll(name)}
            values={facets?.[name] ?? []}
            setSelected={(values) => update({ [name]: values })}
          />
        ))}
        <p className="help">
          NCBI (National Center for Biotechnology Information) keeps two genome
          databases: RefSeq and GenBank. If a genome is in both, WoL3 uses the
          RefSeq copy.
        </p>
        <label className="filter-field">
          {COLUMN_LABELS.in_wol2}
          <select
            value={params.get("in_wol2") ?? ""}
            onChange={(e) => update({ in_wol2: e.target.value })}
          >
            <option value="">Any</option>
            {(facets?.in_wol2 ?? []).map(({ value, count }) => (
              <option key={String(value)} value={String(value)}>
                {value ? "Yes" : "No"} ({count.toLocaleString("en-US")})
              </option>
            ))}
          </select>
        </label>
        <p className="help">WoL2 is the previous release of Web of Life.</p>
      </details>
    </aside>
  );
}

function CheckboxFacet({
  name,
  selected,
  values,
  setSelected,
}: {
  name: string;
  selected: string[];
  values: { value: string | boolean; count: number }[];
  setSelected: (values: string[]) => void;
}) {
  function toggle(value: string, checked: boolean) {
    setSelected(
      checked ? [...selected, value] : selected.filter((v) => v !== value),
    );
  }

  return (
    <fieldset>
      <legend>{COLUMN_LABELS[name]}</legend>
      {values.map((item) => {
        const value = String(item.value);
        return (
          <label key={value} className="checkbox">
            <input
              type="checkbox"
              checked={selected.includes(value)}
              onChange={(e) => toggle(value, e.target.checked)}
            />{" "}
            {value} ({item.count.toLocaleString("en-US")})
          </label>
        );
      })}
    </fieldset>
  );
}

function ColumnPicker({
  columns,
  setColumns,
}: {
  columns: string[];
  setColumns: (columns: string[] | null) => void;
}) {
  const [open, setOpen] = useState(false);

  function toggle(name: string, checked: boolean) {
    const next = ALL_COLUMNS.filter((column) =>
      column === name ? checked : columns.includes(column),
    );
    setColumns(next.length > 0 ? next : null);
  }

  return (
    <details
      className="column-picker"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>Columns</summary>
      <div className="column-picker-toolbar">
        <button type="button" onClick={() => setColumns(ALL_COLUMNS)}>
          Select all
        </button>
        <button type="button" onClick={() => setColumns(null)}>
          Reset to default columns
        </button>
      </div>
      <div className="column-picker-grid">
        {ALL_COLUMNS.map((name) => (
          <label key={name} className="checkbox">
            <input
              type="checkbox"
              checked={columns.includes(name)}
              onChange={(e) => toggle(name, e.target.checked)}
            />{" "}
            {COLUMN_LABELS[name]}
          </label>
        ))}
      </div>
    </details>
  );
}

function ResultsTable({
  result,
  columns,
  sort,
  direction,
  setSort,
}: {
  result: SearchResult;
  columns: string[];
  sort: string;
  direction: string;
  setSort: (sort: string, direction: string) => void;
}) {
  if (result.rows.length === 0) {
    return <p>No genomes match this search.</p>;
  }
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {columns.map((name) => {
              const sorted = name === sort;
              return (
                <th
                  key={name}
                  aria-sort={
                    sorted
                      ? direction === "desc"
                        ? "descending"
                        : "ascending"
                      : undefined
                  }
                >
                  <button
                    type="button"
                    className="sort-button"
                    onClick={() =>
                      setSort(
                        name,
                        sorted && direction === "asc" ? "desc" : "asc",
                      )
                    }
                  >
                    {COLUMN_LABELS[name]}
                    {sorted && (direction === "desc" ? " ▼" : " ▲")}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {result.rows.map((row) => (
            <tr key={String(row.genome_id)}>
              {columns.map((name) => (
                <td
                  key={name}
                  className={
                    name === "genome_id" || typeof row[name] === "number"
                      ? "num"
                      : undefined
                  }
                >
                  {name === "genome_id" ? (
                    <Link to={`/genomes/${row.genome_id}`}>
                      {row.genome_id}
                    </Link>
                  ) : (
                    formatValue(name, row[name])
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Pagination({
  page,
  total,
  setPage,
}: {
  page: number;
  total: number;
  setPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <nav aria-label="Pages" className="pagination">
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => setPage(page - 1)}
      >
        Previous
      </button>
      <span>
        Page {page.toLocaleString("en-US")} of {pages.toLocaleString("en-US")}
      </span>
      <button
        type="button"
        disabled={page >= pages}
        onClick={() => setPage(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}
