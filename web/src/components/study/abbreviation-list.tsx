"use client";

import { useState } from "react";
import { Field, TextInput } from "@/components/ui/forms";
import { EmptyState } from "@/components/ui/primitives";
import { findAbbreviations } from "@/lib/abbreviations";

export function AbbreviationList() {
  const [query, setQuery] = useState("");
  const groups = findAbbreviations(query);
  return (
    <div className="space-y-6">
      <Field id="abbreviation" label="Find an abbreviation or a word">
        <TextInput
          id="abbreviation"
          type="search"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </Field>
      <p role="status" className="sr-only">
        {query && `${groups.reduce((n, g) => n + g.items.length, 0)} found`}
      </p>
      {groups.length === 0 && <EmptyState title="No abbreviation matches." />}
      {groups.map((g) => (
        <section key={g.title} aria-label={g.title} className="space-y-2">
          <h2 className="text-lg font-medium">{g.title}</h2>
          <dl className="card divide-y divide-border">
            {g.items.map(([short, meaning]) => (
              <div key={short} className="flex gap-4 px-4 py-2.5">
                <dt className="w-24 shrink-0 font-medium">{short}</dt>
                <dd className="min-w-0 text-text-2">{meaning}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
