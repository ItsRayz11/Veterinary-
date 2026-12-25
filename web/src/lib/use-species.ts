"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/client-api";

export interface SpeciesOption {
  slug: string;
  name: string;
}

let cached: Promise<SpeciesOption[]> | null = null;

/** The animals the site knows, asked for once per visit. Empty until loaded or when unreachable. */
export function useSpecies(): SpeciesOption[] {
  const [rows, setRows] = useState<SpeciesOption[]>([]);
  useEffect(() => {
    let live = true;
    cached ??= apiFetch<SpeciesOption[]>("/species/").then((d) => d ?? []);
    cached
      .then((d) => live && setRows(d))
      .catch(() => {
        cached = null; // ask again next time
      });
    return () => {
      live = false;
    };
  }, []);
  return rows;
}
