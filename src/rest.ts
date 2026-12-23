import { clientPool, type ClientOverrides } from './clients.js';
import { instrument } from './symbols.js';
import {
  minutes,
  type Interval,
  type Exchange,
  type SymbolInput,
  type CandleOptions,
  type Candle,
  type Market,
} from './types.js';
import type { Venue, Window } from './venue.js';
import { gate } from './venues/gate.js';
import { kucoin } from './venues/kucoin.js';
import { coinbase } from './venues/coinbase.js';
import { hyperliquid } from './venues/hyperliquid.js';
import { kraken } from './venues/kraken.js';
import { htx } from './venues/htx.js';
import { binance } from './venues/binance.js';
import { bybit } from './venues/bybit.js';
import { okx } from './venues/okx.js';
import { bitget } from './venues/bitget.js';
const venues: Record<Exchange, Venue> = {
  gate,
  kucoin,
  coinbase,
  hyperliquid,
  kraken,
  htx,
  binance,
  bybit,
  okx,
  bitget,
};
export function checkInterval(interval: string): asserts interval is Interval {
  if (!Object.hasOwn(minutes, interval)) throw new Error('Unknown interval: ' + interval);
}
function range(o: CandleOptions): Window {
  checkInterval(o.interval);
  const limit = o.limit ?? 100;
  if (!Number.isSafeInteger(limit) || limit < 1)
    throw new Error('limit must be a positive safe integer');
  for (const t of [o.startTime, o.endTime])
    if (t !== undefined && (!Number.isSafeInteger(t) || t < 0))
      throw new Error('Expected Unix milliseconds');
  const step = minutes[o.interval] * 60000;
  const end =
    o.endTime ??
    (o.startTime === undefined
      ? Date.now()
      : Math.min(Date.now(), Math.ceil(o.startTime / step) * step + limit * step - 1));
  if (o.startTime !== undefined && o.startTime > end) throw new Error('startTime exceeds endTime');
  const start = o.startTime ?? Math.max(0, (Math.floor(end / step) - limit + 1) * step);
  return { interval: o.interval, limit, start, end };
}
export function createMarketData(clients: ClientOverrides = {}) {
  const client = clientPool(clients);
  return {
    async fetchCandles(exchange: Exchange, symbol: SymbolInput, options: CandleOptions) {
      const i = instrument(exchange, symbol, options.market),
        w = range(options);
      const step = minutes[w.interval] * 60000;
      const bars = new Map<number, Candle>();
      let end = w.end;
      // The smallest supported history page is 100 bars. Walk explicit
      // ranges backwards so limit selects the latest available observations.
      while (end >= w.start && bars.size < w.limit) {
        const lastBucket = Math.floor(end / step);
        const start = Math.max(w.start, (lastBucket - 99) * step);
        const limit = lastBucket - Math.floor(start / step) + 1;
        const rows = await venues[exchange].candles(i, { ...w, start, end, limit }, client);
        for (const row of rows)
          if (row.openTime >= start && row.openTime <= end) bars.set(row.openTime, row);
        end = start - 1;
      }
      return [...bars.values()].sort((a, b) => a.openTime - b.openTime).slice(-w.limit);
    },
    async fetchTicker(exchange: Exchange, symbol: SymbolInput, options: { market?: Market } = {}) {
      const i = instrument(exchange, symbol, options.market);
      return venues[exchange].ticker(i, client);
    },
    async fetchOpenInterest(exchange: Exchange, symbol: SymbolInput) {
      const i = instrument(exchange, symbol, 'perp');
      return venues[exchange].oi(i, client);
    },
    async fetchMarkIndexPrice(exchange: Exchange, symbol: SymbolInput) {
      const i = instrument(exchange, symbol, 'perp');
      return venues[exchange].mark(i, client);
    },
  };
}
export const { fetchCandles, fetchTicker, fetchOpenInterest, fetchMarkIndexPrice } =
  createMarketData();
