import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { filterPeople, matchesSearch } from "@/lib/pickerSearch";

// A pick-list with a search box: type part of a name or phone number to narrow the list, then choose with the mouse or the keyboard
// (arrow keys and Enter). `extras` are fixed choices shown above the people, such as "No porter needed".
export default function PorterPicker({ id, value, onChange, porters, extras = [], placeholder = "Choose a porter", emptyText = "No porters on the list yet", disabled = false }) {
  const listId = useId();
  const wrapRef = useRef(null);
  const listRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const options = useMemo(() => {
    const keep = extras.filter((e) => !query.trim() || matchesSearch({ full_name: e.label }, query));
    return [...keep.map((e) => ({ value: e.value, label: e.label })), ...filterPeople(porters, query).map((p) => ({ value: p.id, label: p.full_name, hint: p.phone_number }))];
  }, [porters, extras, query]);

  const selected = extras.find((e) => e.value === value)?.label ?? porters.find((p) => p.id === value)?.full_name ?? "";

  useEffect(() => { setActive(0); }, [query, open]);
  useEffect(() => {
    if (open) listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const close = () => { setOpen(false); setQuery(""); };
  const choose = (opt) => { onChange(opt.value); close(); };

  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); if (!open) setOpen(true); else setActive((a) => Math.min(a + 1, options.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") { if (open) { e.preventDefault(); if (options[active]) choose(options[active]); } }
    else if (e.key === "Escape") { if (open) { e.preventDefault(); e.stopPropagation(); close(); } }
    else if (e.key === "Tab") close();
  };

  return (
    <div ref={wrapRef} className="relative" onBlur={(e) => { if (!wrapRef.current?.contains(e.relatedTarget)) close(); }}>
      <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
      <Input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        disabled={disabled}
        className="pl-9 pr-9"
        placeholder={selected ? "" : placeholder}
        value={open ? query : selected}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
        onKeyDown={onKeyDown}
      />
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
      {open && (
        <ul id={listId} ref={listRef} role="listbox" className="absolute z-50 mt-1 max-h-60 w-full overflow-auto rounded-md border border-border bg-popover text-popover-foreground shadow-md p-1">
          {options.length === 0 ? (
            <li role="presentation" className="px-3 py-2 text-sm text-muted-foreground">
              {porters.length === 0 ? emptyText : `No porter matches “${query.trim()}”`}
            </li>
          ) : options.map((o, i) => (
            <li
              key={o.value}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={o.value === value}
              data-active={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(o)}
              onMouseMove={() => setActive(i)}
              className={cn("flex cursor-pointer items-center justify-between gap-3 rounded-sm px-3 py-2 text-sm", i === active && "bg-accent text-accent-foreground")}
            >
              <span className="truncate">{o.label}{o.hint && <span className="ml-2 text-xs text-muted-foreground tabular">{o.hint}</span>}</span>
              {o.value === value && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
