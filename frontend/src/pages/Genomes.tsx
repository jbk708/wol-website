import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { fetchJson } from "../api.ts";
import {
  ALL_COLUMNS,
  CATEGORY_FACETS,
  COLUMN_LABELS,
  type Facets,
  PAGE_SIZE,
  RANGE_FILTERS,
  RANKS,
  type SearchResult,
  type Suggestion,
  exportUrl,
  filterParams,
  formatValue,
  readColumns,
  readPage,
  searchQuery,
  withChanges,
} from "../genomes.ts";
import GenomeSearchBox from "./GenomeSearchBox.tsx";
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
              columns={readColumns(params)}
              setColumns={(columns) => update({ columns })}
            />
            <span>
              Download the results: <a href={exportUrl(params, "tsv")}>TSV</a>{" "}
              <a href={exportUrl(params, "csv")}>CSV</a>
            </span>
          </div>
          <p className="help">
            The download has all columns for all matching genomes. TSV means
            tab-separated values. CSV means comma-separated values.
          </p>
          {result && (
            <>
              <ResultsTable
                result={result}
                columns={readColumns(params)}
                sort={params.get("sort") ?? "genome_id"}
                direction={params.get("direction") ?? "asc"}
                setSort={(sort, direction) => update({ sort, direction })}
              />
              <Pagination
                page={readPage(params)}
                total={result.total}
                setPage={(page) => update({ page: String(page) })}
              />
            </>
          )}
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
        {RANKS.map((rank) => (
          <RankSelect
            key={rank}
            rank={rank}
            value={params.get(rank) ?? ""}
            values={facets?.[rank] ?? []}
            setValue={(value) => update({ [rank]: value })}
          />
        ))}
        <p className="help">Each list shows the 20 largest taxa.</p>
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
        <RangeFilters params={params} update={update} />
      </details>
    </aside>
  );
}

function RankSelect({
  rank,
  value,
  values,
  setValue,
}: {
  rank: string;
  value: string;
  values: { value: string | boolean; count: number }[];
  setValue: (value: string) => void;
}) {
  const names = values.map((item) => String(item.value));
  return (
    <label className="filter-field">
      {COLUMN_LABELS[rank]}
      <select value={value} onChange={(e) => setValue(e.target.value)}>
        <option value="">Any</option>
        {value && !names.includes(value) && (
          <option value={value}>{value}</option>
        )}
        {values.map((item) => (
          <option key={String(item.value)} value={String(item.value)}>
            {String(item.value)} ({item.count.toLocaleString("en-US")})
          </option>
        ))}
      </select>
    </label>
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

function RangeFilters({
  params,
  update,
}: {
  params: URLSearchParams;
  update: (changes: Record<string, string | string[] | null>) => void;
}) {
  function apply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const changes: Record<string, string> = {};
    for (const name of RANGE_FILTERS) {
      for (const bound of ["min", "max"]) {
        const key = `${bound}_${name}`;
        changes[key] = String(form.get(key) ?? "").trim();
      }
    }
    update(changes);
  }

  return (
    <form onSubmit={apply} className="range-filters">
      <h3>Quality and size</h3>
      <p className="help">
        CheckM2 is a tool that estimates genome quality. Completeness is the
        percent of expected genes that the genome has. Contamination is the
        percent of extra genes that likely come from other organisms. GC is the
        percent of G and C bases in the genome. A contig is one continuous piece
        of assembled DNA sequence.
      </p>
      {RANGE_FILTERS.map((name) => (
        <fieldset key={name}>
          <legend>{COLUMN_LABELS[name]}</legend>
          {["min", "max"].map((bound) => {
            const key = `${bound}_${name}`;
            const value = params.get(key) ?? "";
            return (
              <label key={`${key}-${value}`}>
                {bound === "min" ? "Min" : "Max"}{" "}
                <input
                  type="number"
                  name={key}
                  step="any"
                  min="0"
                  defaultValue={value}
                  aria-label={`${bound === "min" ? "Minimum" : "Maximum"} ${COLUMN_LABELS[name]}`}
                />
              </label>
            );
          })}
        </fieldset>
      ))}
      <button type="submit" className="button-primary">
        Apply
      </button>
    </form>
  );
}

function ColumnPicker({
  columns,
  setColumns,
}: {
  columns: string[];
  setColumns: (columns: string[] | null) => void;
}) {
  function toggle(name: string, checked: boolean) {
    const next = ALL_COLUMNS.filter((column) =>
      column === name ? checked : columns.includes(column),
    );
    setColumns(next.length > 0 ? next : null);
  }

  return (
    <details className="column-picker">
      <summary>Columns</summary>
      <button type="button" onClick={() => setColumns(null)}>
        Reset to default columns
      </button>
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
