import { clientPool, type ClientOverrides } from './clients.js';
import { instrument } from './symbols.js';
import { minutes, type Interval, type Exchange, type SymbolInput, type CandleOptions, type Market } from './types.js';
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
const venues: Record<Exchange,Venue> = {gate,kucoin,coinbase,hyperliquid,kraken,htx,binance,bybit,okx,bitget};
export function checkInterval(interval: string): asserts interval is Interval {
  if (!Object.hasOwn(minutes,interval)) throw new Error('Unknown interval: ' + interval);
}
function range(o: CandleOptions): Window {
  checkInterval(o.interval);
  const limit = o.limit ?? 100;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('limit must be an integer from 1 to 100');
  for (const t of [o.startTime,o.endTime]) if (t !== undefined && (!Number.isSafeInteger(t) || t < 0)) throw new Error('Expected Unix milliseconds');
  const step = minutes[o.interval]*60000;
  const end = o.endTime ?? (o.startTime === undefined ? Date.now() : Math.min(Date.now(),Math.ceil(o.startTime/step)*step+limit*step-1));
  if (o.startTime !== undefined && o.startTime > end) throw new Error('startTime exceeds endTime');
  const start = Math.max(0,o.startTime ?? 0,(Math.floor(end/step)-limit+1)*step);
  return {interval:o.interval,limit,start,end};
}
export function createMarketData(clients: ClientOverrides = {}) {
  const client = clientPool(clients);
  return {
    async fetchCandles(exchange:Exchange,symbol:SymbolInput,options:CandleOptions) {
      const i = instrument(exchange,symbol,options.market), w = range(options);
      const rows = await venues[exchange].candles(i,w,client);
      return [...new Map(rows.filter(r => r.openTime>=w.start && r.openTime<=w.end).map(r => [r.openTime,r])).values()].sort((a,b)=>a.openTime-b.openTime).slice(-w.limit);
    },
    async fetchTicker(exchange:Exchange,symbol:SymbolInput,options:{market?:Market}={}) {
      const i = instrument(exchange,symbol,options.market);
      return venues[exchange].ticker(i,client);
    },
    async fetchOpenInterest(exchange:Exchange,symbol:SymbolInput) {
      const i = instrument(exchange,symbol,'perp');
      return venues[exchange].oi(i,client);
    },
    async fetchMarkIndexPrice(exchange:Exchange,symbol:SymbolInput) {
      const i = instrument(exchange,symbol,'perp');
      return venues[exchange].mark(i,client);
    }
  };
}
export const {fetchCandles,fetchTicker,fetchOpenInterest,fetchMarkIndexPrice} = createMarketData();
