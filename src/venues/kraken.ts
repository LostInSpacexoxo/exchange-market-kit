import { candle, ticker, first, num, interest, mark } from '../normalize.js';
import { minutes } from '../types.js';
import type { Venue } from '../venue.js';
function restPair(symbol: string) {
  return symbol
    .split('/')
    .map((asset) => (asset === 'BTC' ? 'XBT' : asset === 'DOGE' ? 'XDG' : asset))
    .join('');
}
export const kraken: Venue = {
  async candles(i, w, client) {
    if (i.market === 'spot') {
      const r = await client('krakenSpot').getCandles({
        pair: restPair(i.exchangeSymbol),
        interval: minutes[w.interval],
        since: Math.floor(w.start / 1000),
      });
      const rows = Object.values(r.result).find(Array.isArray);
      if (!rows) throw new Error('Missing Kraken candles');
      return rows.map((v) => candle(w.interval, v[0] * 1000, v[1], v[2], v[3], v[4], v[6]));
    }
    const r = await client('krakenPerp').getCandles({
      tickType: 'trade',
      symbol: i.exchangeSymbol,
      resolution: w.interval,
      from: Math.floor(w.start / 1000),
      to: Math.floor(w.end / 1000),
      count: w.limit,
    });
    return r.candles.map((v) =>
      candle(w.interval, v.time, v.open, v.high, v.low, v.close, v.volume),
    );
  },
  async ticker(i, client) {
    if (i.market === 'spot') {
      const r = await client('krakenSpot').getTicker({ pair: restPair(i.exchangeSymbol) });
      const v = first(Object.values(r.result));
      return ticker(i, v.c[0], {
        ask: v.a[0],
        bid: v.b[0],
        high24h: v.h[1],
        low24h: v.l[1],
        volume24h: v.v[1],
      });
    }
    const r = await client('krakenPerp').getTicker({ symbol: i.exchangeSymbol }),
      v = r.ticker;
    return ticker(i, v.last, {
      bid: v.bid,
      ask: v.ask,
      high24h: v.high24h,
      low24h: v.low24h,
      volume24h: v.vol24h,
      quoteVolume24h: v.volumeQuote,
      changePercent24h: v.change24h,
      timestamp: Date.parse(r.serverTime),
    });
  },
  async oi(i, client) {
    const r = await client('krakenPerp').getTicker({ symbol: i.exchangeSymbol });
    return interest(i, r.ticker.openInterest, undefined, undefined, Date.parse(r.serverTime));
  },
  async mark(i, client) {
    const r = await client('krakenPerp').getTicker({ symbol: i.exchangeSymbol }),
      v = r.ticker;
    const rate = v.fundingRate == null ? undefined : num(v.fundingRate) / num(v.indexPrice);
    return mark(i, v.markPrice, v.indexPrice, rate, undefined, Date.parse(r.serverTime));
  },
};
