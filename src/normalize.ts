import {
  minutes,
  type Interval,
  type Candle,
  type Instrument,
  type Ticker,
  type OpenInterest,
  type MarkIndexPrice,
} from './types.js';

export function num(value: unknown): number {
  if ((typeof value !== 'string' || !value.trim()) && typeof value !== 'number')
    throw new Error('Expected a numeric market data field');
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error('Non-finite market data field');
  return n;
}
export function optional(value: unknown): number | undefined {
  return value == null || value === '' ? undefined : num(value);
}
export function percent(fraction: unknown) {
  const value = optional(fraction);
  return value === undefined ? undefined : value * 100;
}
export function candle(
  interval: Interval,
  time: unknown,
  open: unknown,
  high: unknown,
  low: unknown,
  close: unknown,
  volume: unknown,
  quote?: unknown,
): Candle {
  const openTime = num(time);
  return {
    openTime,
    closeTime: openTime + minutes[interval] * 60000 - 1,
    open: num(open),
    high: num(high),
    low: num(low),
    close: num(close),
    volume: num(volume),
    ...(optional(quote) === undefined ? {} : { quoteVolume: num(quote) }),
  };
}
export function ticker(
  i: Instrument,
  last: unknown,
  fields: Partial<Record<Exclude<keyof Ticker, keyof Instrument | 'last'>, unknown>> = {},
): Ticker {
  const result: Ticker = { ...i, last: num(last), timestamp: Date.now() };
  for (const [k, v] of Object.entries(fields)) {
    const value = optional(v);
    if (value !== undefined) Object.assign(result, { [k]: value });
  }
  return result;
}
export function interest(
  { exchange, symbol, exchangeSymbol }: Instrument,
  base: unknown,
  contracts?: unknown,
  usd?: unknown,
  time?: unknown,
): OpenInterest {
  return {
    exchange,
    symbol,
    exchangeSymbol,
    openInterestBase: num(base),
    openInterestContracts: optional(contracts),
    openInterestUsd: optional(usd),
    timestamp: optional(time) ?? Date.now(),
  };
}
export function mark(
  { exchange, symbol, exchangeSymbol }: Instrument,
  price: unknown,
  index?: unknown,
  funding?: unknown,
  next?: unknown,
  time?: unknown,
): MarkIndexPrice {
  return {
    exchange,
    symbol,
    exchangeSymbol,
    markPrice: num(price),
    indexPrice: optional(index),
    fundingRate: optional(funding),
    nextFundingTime: optional(next),
    timestamp: optional(time) ?? Date.now(),
  };
}
export function first<T>(rows: readonly T[], label = 'instrument'): T {
  if (!rows?.length) throw new Error('No data for ' + label);
  return rows[0];
}
