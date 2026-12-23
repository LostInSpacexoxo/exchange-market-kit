import { candle, ticker, first, num, interest, mark } from '../normalize.js';
import { minutes } from '../types.js';
import type { Venue } from '../venue.js';
export const periods = {
  '1m': '1min',
  '5m': '5min',
  '15m': '15min',
  '1h': '60min',
  '4h': '4hour',
  '1d': '1day',
} as const;
export const htx: Venue = {
  async candles(i, w, client) {
    const period = periods[w.interval],
      size = w.limit;
    if (i.market === 'spot') {
      // This endpoint only accepts a count back from the current bar.
      const history = Math.ceil((Date.now() - w.start) / (minutes[w.interval] * 60000)) + 1;
      const r = await client('htxSpot').getKlines({
        symbol: i.exchangeSymbol,
        period,
        size: Math.min(2000, Math.max(size, history)),
      });
      return r.data.map((v) =>
        candle(w.interval, v.id * 1000, v.open, v.high, v.low, v.close, v.amount, v.vol),
      );
    }
    const r = await client('htxPerp').getLinearSwapKlines({
      contract_code: i.exchangeSymbol,
      period,
      size,
      from: Math.floor(w.start / 1000),
      to: Math.floor(w.end / 1000),
    });
    return r.data.map((v) =>
      candle(w.interval, v.id * 1000, v.open, v.high, v.low, v.close, v.amount, v.trade_turnover),
    );
  },
  async ticker(i, client) {
    const r =
      i.market === 'spot'
        ? await client('htxSpot').getTicker({ symbol: i.exchangeSymbol })
        : await client('htxPerp').getLinearSwapTicker({ contract_code: i.exchangeSymbol });
    const v = r.tick;
    return ticker(i, v.close, {
      bid: v.bid?.[0],
      ask: v.ask?.[0],
      high24h: v.high,
      low24h: v.low,
      volume24h: v.amount,
      quoteVolume24h:
        i.market === 'spot' ? v.vol : 'trade_turnover' in v ? v.trade_turnover : undefined,
      changePercent24h: num(v.open) > 0 ? (num(v.close) / num(v.open) - 1) * 100 : undefined,
      timestamp: r.ts,
    });
  },
  async oi(i, client) {
    const r = await client('htxPerp').getLinearSwapOpenInterest({
        contract_code: i.exchangeSymbol,
      }),
      v = first(r.data);
    return interest(i, v.amount, v.volume, v.value, r.ts);
  },
  async mark(i, client) {
    const api = client('htxPerp'),
      params = { contract_code: i.exchangeSymbol };
    const [p, index, f] = await Promise.all([
      api.getLinearSwapMarkKlines({ ...params, period: '1min', size: 1 }),
      api.getLinearSwapIndexPrice(params),
      api.getLinearSwapFundingRate(params),
    ]);
    return mark(
      i,
      first(p.data).close,
      first(index.data).index_price,
      f.data.funding_rate,
      f.data.funding_time,
      p.ts,
    );
  },
};
