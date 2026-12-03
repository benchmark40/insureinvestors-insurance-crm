"use server";

/**
 * Mortgagee typeahead over the Mortgagee reference table (falls back to the
 * bundled clause list until the table is loaded).
 */

import type { MortgageeSuggestion } from "@insureinvestorsv2/lib/src/mortgagees";

import { searchMortgageeRecords } from "@/lib/reference/mortgagees";
import { requireAuth } from "@/lib/require-auth";

export type { MortgageeSuggestion };

export async function searchMortgagees(query: string): Promise<MortgageeSuggestion[]> {
  await requireAuth();
  return searchMortgageeRecords(query);
}
