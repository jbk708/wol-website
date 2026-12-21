import { useEffect, useRef, useState } from "react";
import { fetchJson } from "../api.ts";
import { COLUMN_LABELS, type FacetValue, type Suggestion } from "../genomes.ts";
import { DEBOUNCE_MS } from "./GenomeSearchBox.tsx";

type Option = { value: string; count: number };

function facetOptions(values: FacetValue[]): Option[] {
  return values.map(({ value, count }) => ({ value: String(value), count }));
}

function suggestionOptions(suggestions: Suggestion[]): Option[] {
  return suggestions.map(({ value, genome_count }) => ({
    value,
    count: genome_count ?? 0,
  }));
}

export default function TaxonFilter({
  rank,
  value,
  topValues,
  setValue,
}: {
  rank: string;
  value: string;
  topValues: FacetValue[];
  setValue: (value: string | null) => void;
}) {
  const [text, setText] = useState(value);
  const [shownValue, setShownValue] = useState(value);
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<Option[]>();
  const [active, setActive] = useState(-1);
  const timer = useRef(0);
  const latestText = useRef("");

  // A new value from the URL (a choice, Clear, back/forward) replaces the typed text.
  if (value !== shownValue) {
    setShownValue(value);
    setText(value);
    setFound(undefined);
  }

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const options = found ?? facetOptions(topValues);
  const label = COLUMN_LABELS[rank];
  const inputId = `taxon-filter-${rank}`;
  const listId = `${inputId}-options`;

  function search(query: string) {
    fetchJson<Suggestion[]>(
      `/api/genomes/suggest?q=${encodeURIComponent(query)}&rank=${rank}`,
    )
      .then((items) => {
        if (latestText.current === query) {
          setFound(suggestionOptions(items));
          setActive(-1);
        }
      })
      .catch(() => setFound([]));
  }

  function change(next: string) {
    setText(next);
    setOpen(true);
    setActive(-1);
    latestText.current = next.trim();
    window.clearTimeout(timer.current);
    if (next.trim() === "") {
      setFound(undefined);
      return;
    }
    timer.current = window.setTimeout(() => search(next.trim()), DEBOUNCE_MS);
  }

  function close() {
    window.clearTimeout(timer.current);
    latestText.current = "";
    setOpen(false);
    setActive(-1);
    setText(value);
    setFound(undefined);
  }

  function choose(option: Option) {
    close();
    setText(option.value);
    setValue(option.value);
  }

  function keyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (options.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((active + step + options.length) % options.length);
    } else if (event.key === "Escape") {
      close();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (open && options[active]) choose(options[active]);
    }
  }

  const expanded = open && options.length > 0;
  return (
    <div className="filter-field taxon-filter">
      <label htmlFor={inputId}>{label}</label>
      <div className="taxon-input">
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            expanded && active >= 0 ? `${listId}-${active}` : undefined
          }
          autoComplete="off"
          placeholder="Any"
          value={text}
          onChange={(e) => change(e.target.value)}
          onFocus={() => setOpen(true)}
          onKeyDown={keyDown}
          onBlur={close}
        />
        {value && (
          <button
            type="button"
            className="taxon-clear"
            aria-label={`Clear ${label.toLowerCase()} filter`}
            title={`Clear ${label.toLowerCase()} filter`}
            onClick={() => setValue(null)}
          >
            ×
          </button>
        )}
      </div>
      {expanded && (
        <ul id={listId} role="listbox" aria-label={`${label} names`}>
          {options.map((option, index) => (
            <li
              key={option.value}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(option);
              }}
            >
              <span>{option.value}</span>{" "}
              <small>{option.count.toLocaleString("en-US")}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
