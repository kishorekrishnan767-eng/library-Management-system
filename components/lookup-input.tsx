"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useState, type InputHTMLAttributes, type KeyboardEvent } from "react";
import type { Suggestion } from "@/app/api/lookup/route";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "onSelect"> & {
  types: ("member" | "copy" | "book")[];
  value: string;
  onValueChange: (value: string) => void;
  onSelect?: (suggestion: Suggestion) => void;
  wrapperClassName?: string;
};

/** A text input with type-ahead from the library records. Scanners and free typing work as usual. */
export function LookupInput({ types, value, onValueChange, onSelect, wrapperClassName = "", className = "field", onKeyDown, ...input }: Props) {
  const listId = useId();
  const [results, setResults] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const term = value.trim();
  const type = types.join(",");

  useEffect(() => {
    if (!open || term.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/lookup?type=${type}&q=${encodeURIComponent(term)}`, { signal: controller.signal });
        if (!response.ok) return;
        setResults(((await response.json()) as { results: Suggestion[] }).results);
        setActive(-1);
      } catch {
        // A newer keystroke cancelled this request.
      }
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [term, type, open]);

  // A complete value (typed or scanned) needs no suggestions, and the list would cover the buttons below.
  const complete = !onSelect && results.some((result) => result.value.toUpperCase() === term.toUpperCase());
  const visible = open && term.length >= 2 && results.length > 0 && !complete;

  function choose(suggestion: Suggestion) {
    setOpen(false);
    if (onSelect) onSelect(suggestion);
    else onValueChange(suggestion.value);
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (visible && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => (current + step + results.length) % results.length);
    } else if (visible && event.key === "Enter" && (results[active] || onSelect)) {
      event.preventDefault();
      choose(results[active] ?? results[0]);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
    onKeyDown?.(event);
  }

  return (
    <div className={`relative ${wrapperClassName}`}>
      <input
        {...input}
        className={className}
        value={value}
        autoComplete="off"
        role="combobox"
        aria-expanded={visible}
        aria-controls={listId}
        aria-autocomplete="list"
        onChange={(event) => { onValueChange(event.target.value); setOpen(true); }}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKey}
      />
      <AnimatePresence>
        {visible ? (
          <motion.ul id={listId} role="listbox" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}
            className="absolute inset-x-0 top-full z-40 mt-1 max-h-72 min-w-64 overflow-y-auto rounded-lg border border-line bg-surface py-1 shadow-xl">
            {results.map((result, index) => (
              <li key={`${result.href}-${result.value}`} role="option" aria-selected={index === active}>
                {/* onMouseDown keeps focus in the input until the choice is applied. */}
                <button type="button" tabIndex={-1} onMouseDown={(event) => { event.preventDefault(); choose(result); }} onMouseEnter={() => setActive(index)}
                  className={`block w-full px-3 py-2 text-left ${index === active ? "bg-surface-3" : ""}`}>
                  <span className="block truncate text-sm font-medium text-ink">{result.label}</span>
                  <span className="block truncate text-xs text-muted">{result.detail}</span>
                </button>
              </li>
            ))}
          </motion.ul>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
