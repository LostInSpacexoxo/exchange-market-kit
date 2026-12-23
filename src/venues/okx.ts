import { candle, ticker, first, num, interest, mark } from '../normalize.js';
import { minutes } from '../types.js';
import type { Venue } from '../venue.js';
const bars = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '1h': '1H',
  '4h': '4H',
  '1d': '1Dutc',
} as const;
export const okx: Venue = {
  async candles(i, w, client) {
    const api = client('okx');
    const params = {
      instId: i.exchangeSymbol,
      bar: bars[w.interval],
      before: String(w.start - 1),
      after: String(w.end + 1),
      limit: String(w.limit),
    };
    const recent = w.start >= Date.now() - 1440 * minutes[w.interval] * 60000;
    const rows = recent ? await api.getCandles(params) : await api.getHistoricCandles(params);
    return rows.map((v) =>
      candle(w.interval, v[0], v[1], v[2], v[3], v[4], i.market === 'spot' ? v[5] : v[6], v[7]),
    );
  },
  async ticker(i, client) {
    const v = first(await client('okx').getTicker({ instId: i.exchangeSymbol }));
    return ticker(i, v.last, {
      bid: v.bidPx,
      ask: v.askPx,
      high24h: v.high24h,
      low24h: v.low24h,
      volume24h: i.market === 'spot' ? v.vol24h : v.volCcy24h,
      quoteVolume24h: i.market === 'spot' ? v.volCcy24h : undefined,
      changePercent24h:
        Number(v.open24h) > 0 ? (num(v.last) / num(v.open24h) - 1) * 100 : undefined,
      timestamp: v.ts,
    });
  },
  async oi(i, client) {
    const v = first(
      await client('okx').getOpenInterest({ instType: 'SWAP', instId: i.exchangeSymbol }),
    );
    return interest(i, v.oiCcy, v.oi, v.oiUsd, v.ts);
  },
  async mark(i, client) {
    const api = client('okx'),
      instId = i.exchangeSymbol;
    const [prices, indices, rates] = await Promise.all([
      api.getMarkPrice({ instType: 'SWAP', instId }),
      api.getIndexTickers({ instId: instId.replace(/-SWAP$/, '') }),
      api.getFundingRate({ instId }),
    ]);
    const v = first(prices),
      f = first(rates);
    return mark(i, v.markPx, first(indices).idxPx, f.fundingRate, f.fundingTime, v.ts);
  },
};
