// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/limitcost-strings.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Price parsing and money formatting for token costs.

export type Price = { perMillion: number; unit: string }

/** Parses a price from a setting: "3 $", "$3", "250 ₽", "2.5"; empty, zero or missing number returns null. */
export function parsePrice(text: unknown): Price | null {
  if (typeof text !== 'string') return null
  const m = text.trim().match(/^([^\d.,-]*)\s*(\d+(?:[.,]\d+)?)\s*(.*)$/)
  if (!m) return null
  const value = Number(m[2].replace(',', '.'))
  if (!Number.isFinite(value) || value <= 0) return null
  const unit = (m[1].trim() || m[3].trim()).slice(0, 8)
  return { perMillion: value, unit }
}

/** Formats a money amount: `<amount rounded to 2 decimals> <unit>`. */
export function formatMoney(tokens: number, price: Price): string {
  const v = (tokens / 1e6) * price.perMillion
  const s = v.toFixed(2)
  return price.unit ? `${s} ${price.unit}` : s
}
