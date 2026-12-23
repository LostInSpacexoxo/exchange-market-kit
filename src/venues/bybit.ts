import { candle, ticker, first, percent, interest, mark } from '../normalize.js';
import type { Venue } from '../venue.js';
const intervals = {
  '1m': '1',
  '5m': '5',
  '15m': '15',
  '1h': '60',
  '4h': '240',
  '1d': 'D',
} as const;
export const bybit: Venue = {
  async candles(i, w, client) {
    const r = await client('bybit').getKline({
      category: i.market === 'spot' ? 'spot' : 'linear',
      symbol: i.exchangeSymbol,
      interval: intervals[w.interval],
      start: w.start,
      end: w.end,
      limit: w.limit,
    });
    return r.result.list.map((v) => candle(w.interval, v[0], v[1], v[2], v[3], v[4], v[5], v[6]));
  },
  async ticker(i, client) {
    const api = client('bybit'),
      symbol = i.exchangeSymbol;
    const r =
      i.market === 'spot'
        ? await api.getTickers({ category: 'spot', symbol })
        : await api.getTickers({ category: 'linear', symbol });
    const v = r.result.list[0];
    return ticker(i, v.lastPrice, {
      bid: v.bid1Price,
      ask: v.ask1Price,
      high24h: v.highPrice24h,
      low24h: v.lowPrice24h,
      volume24h: v.volume24h,
      quoteVolume24h: v.turnover24h,
      changePercent24h: percent(v.price24hPcnt),
      timestamp: r.time,
    });
  },
  async oi(i, client) {
    const r = await client('bybit').getTickers({ category: 'linear', symbol: i.exchangeSymbol }),
      v = first(r.result.list);
    return interest(i, v.openInterest, undefined, v.openInterestValue, r.time);
  },
  async mark(i, client) {
    const r = await client('bybit').getTickers({ category: 'linear', symbol: i.exchangeSymbol }),
      v = first(r.result.list);
    return mark(i, v.markPrice, v.indexPrice, v.fundingRate, v.nextFundingTime, r.time);
  },
};
