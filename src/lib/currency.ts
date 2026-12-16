/*
Multi-currency support for financial reporting. Six supported reporting
currencies with correct symbols and decimal precision (JPY has none).

Core rules enforced here:
- A workspace has one reporting currency; amounts are formatted in that
  currency using its own symbol and precision.
- Amounts are NEVER silently converted. Conversion is not performed
  anywhere in this module; if it is ever enabled, the original currency
  and the rate, source and date of the rate must be stored alongside.
- Sums that would mix currencies are refused rather than guessed.
*/
export const SUPPORTED_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'JPY', 'CNY'] as const;
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  decimals: number;
  label: string;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyMeta> = {
  INR: { code: 'INR', symbol: '₹', decimals: 2, label: 'Indian Rupee' },
  USD: { code: 'USD', symbol: '$', decimals: 2, label: 'US Dollar' },
  EUR: { code: 'EUR', symbol: '€', decimals: 2, label: 'Euro' },
  GBP: { code: 'GBP', symbol: '£', decimals: 2, label: 'British Pound' },
  JPY: { code: 'JPY', symbol: '¥', decimals: 0, label: 'Japanese Yen' },
  CNY: { code: 'CNY', symbol: '¥', decimals: 2, label: 'Chinese Yuan' },
};

export function isSupportedCurrency(value: unknown): value is CurrencyCode {
  return typeof value === 'string' && (SUPPORTED_CURRENCIES as readonly string[]).includes(value);
}

/** Normalizes free-text currency input to a supported code, or null. */
export function normalizeCurrency(value: string | null | undefined): CurrencyCode | null {
  if (!value) return null;
  const upper = value.trim().toUpperCase();
  return isSupportedCurrency(upper) ? upper : null;
}

/** Formats an amount already expressed in `currency` — no conversion happens. */
export function formatMoney(amount: number, currency: CurrencyCode): string {
  const meta = CURRENCIES[currency];
  const fixed = amount.toFixed(meta.decimals);
  const [intPart, decPart] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${meta.symbol}${grouped}${decPart ? `.${decPart}` : ''}`;
}

export interface MonetaryValue {
  amount: number;
  currency: CurrencyCode;
}

/**
 * Currency-safe addition: refuses to sum amounts in different currencies
 * instead of silently assuming a rate. Throws with a clear message.
 */
export function assertSameCurrency(values: MonetaryValue[]): CurrencyCode {
  if (values.length === 0) throw new Error('No amounts to sum.');
  const first = values[0].currency;
  const mixed = values.find((v) => v.currency !== first);
  if (mixed) {
    throw new Error(
      `Mixed currencies: cannot add ${mixed.currency} amounts to ${first} amounts. ` +
        'Set a consistent currency for these products, or enable explicit conversion with a recorded rate.'
    );
  }
  return first;
}

export function sumSameCurrency(values: MonetaryValue[]): MonetaryValue {
  const currency = assertSameCurrency(values);
  return { amount: values.reduce((s, v) => s + v.amount, 0), currency };
}

/**
 * Record of an explicit, user-approved conversion. The app never converts
 * silently: whenever a value is shown in a different currency than it was
 * recorded in, this provenance must accompany it.
 */
export interface ConversionRecord {
  originalCurrency: CurrencyCode;
  reportingCurrency: CurrencyCode;
  rate: number;
  rateSource: string;
  rateDate: string; // ISO date
}

export function conversionLabel(c: ConversionRecord): string {
  return `Converted from ${c.originalCurrency} at ${c.rate} (${c.rateSource}, ${c.rateDate}).`;
}
