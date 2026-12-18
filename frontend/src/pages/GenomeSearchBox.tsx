import { useEffect, useRef, useState } from "react";
import { fetchJson } from "../api.ts";
import type { Suggestion } from "../genomes.ts";

export const DEBOUNCE_MS = 300;

export default function GenomeSearchBox({
  value,
  onSearch,
  onChoose,
  searchWhileTyping = false,
}: {
  value: string;
  onSearch: (text: string) => void;
  onChoose: (suggestion: Suggestion) => void;
  searchWhileTyping?: boolean;
}) {
  const [text, setText] = useState(value);
  const [shownValue, setShownValue] = useState(value);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const timer = useRef(0);
  const latestText = useRef(value);

  // Back/forward changes the URL; the box then shows the new search text.
  if (value !== shownValue) {
    setShownValue(value);
    setText(value);
  }

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function loadSuggestions(query: string) {
    if (query.trim() === "") {
      setSuggestions([]);
      return;
    }
    fetchJson<Suggestion[]>(
      `/api/genomes/suggest?q=${encodeURIComponent(query)}`,
    )
      .then((items) => {
        if (latestText.current === query) {
          setSuggestions(items);
          setActive(-1);
        }
      })
      .catch(() => setSuggestions([]));
  }

  function change(next: string) {
    setText(next);
    latestText.current = next;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (searchWhileTyping) {
        onSearch(next);
      }
      loadSuggestions(next);
    }, DEBOUNCE_MS);
  }

  function close() {
    window.clearTimeout(timer.current);
    latestText.current = "";
    setSuggestions([]);
  }

  function submit() {
    close();
    onSearch(text);
  }

  function choose(suggestion: Suggestion) {
    close();
    onChoose(suggestion);
  }

  function keyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && suggestions.length > 0) {
      event.preventDefault();
      setActive((active + 1) % suggestions.length);
    } else if (event.key === "ArrowUp" && suggestions.length > 0) {
      event.preventDefault();
      setActive((active - 1 + suggestions.length) % suggestions.length);
    } else if (event.key === "Escape") {
      setSuggestions([]);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (active >= 0 && suggestions[active]) {
        choose(suggestions[active]);
      } else {
        submit();
      }
    }
  }

  const open = suggestions.length > 0;
  return (
    <form
      role="search"
      className="search-box"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label htmlFor="genome-search">
        Search by genome ID, accession, organism, or taxon name
      </label>
      <div className="search-field">
        <input
          id="genome-search"
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls="genome-suggestions"
          aria-autocomplete="list"
          aria-activedescendant={
            active >= 0 ? `genome-suggestion-${active}` : undefined
          }
          autoComplete="off"
          placeholder="For example: Escherichia or G000005825"
          value={text}
          onChange={(e) => change(e.target.value)}
          onKeyDown={keyDown}
          onBlur={() => setSuggestions([])}
        />
        <button type="submit" className="button-primary">
          Search
        </button>
      </div>
      {open && (
        <ul id="genome-suggestions" role="listbox">
          {suggestions.map((suggestion, index) => (
            <li
              key={`${suggestion.kind}-${suggestion.rank}-${suggestion.value}`}
              id={`genome-suggestion-${index}`}
              role="option"
              aria-selected={index === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(suggestion);
              }}
            >
              <span>{suggestion.value}</span>{" "}
              <small>
                {suggestion.kind === "genome"
                  ? "genome"
                  : `${suggestion.rank}, ${suggestion.genome_count?.toLocaleString("en-US")} genomes`}
              </small>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
