import { candle, ticker, num, interest, mark } from '../normalize.js';
import type { Venue } from '../venue.js';
import type { Candle } from '../types.js';

const spot = {
  '1m': 'ONE_MINUTE',
  '5m': 'FIVE_MINUTE',
  '15m': 'FIFTEEN_MINUTE',
  '1h': 'ONE_HOUR',
  '4h': 'TWO_HOUR',
  '1d': 'ONE_DAY',
} as const;
const global = { '1m': '1', '5m': '5', '15m': '15', '1h': '60', '4h': '120', '1d': '1D' } as const;

function fourHourBars(rows: Candle[]) {
  const groups = new Map<number, Candle>();
  for (const row of rows.sort((a, b) => a.openTime - b.openTime)) {
    const start = Math.floor(row.openTime / 14400000) * 14400000;
    const prev = groups.get(start);
    if (!prev) groups.set(start, { ...row, openTime: start, closeTime: start + 14400000 - 1 });
    else {
      prev.high = Math.max(prev.high, row.high);
      prev.low = Math.min(prev.low, row.low);
      prev.close = row.close;
      prev.volume += row.volume;
      if (row.quoteVolume !== undefined && prev.quoteVolume !== undefined)
        prev.quoteVolume += row.quoteVolume;
    }
  }
  return [...groups.values()];
}
export const coinbase: Venue = {
  async candles(i, w, client) {
    const start = w.interval === '4h' ? Math.floor(w.start / 14400000) * 14400000 : w.start;
    let rows: Candle[];
    if (i.market === 'spot') {
      const r = await client('coinbaseSpot').getPublicProductCandles({
        product_id: i.exchangeSymbol,
        start: String(Math.floor(start / 1000)),
        end: String(Math.floor(w.end / 1000)),
        granularity: spot[w.interval],
        limit: w.limit * (w.interval === '4h' ? 2 : 1),
      });
      rows = r.candles.map((v) =>
        candle(w.interval, num(v.start) * 1000, v.open, v.high, v.low, v.close, v.volume),
      );
    } else {
      const perp = client('coinbasePerp');
      const params = {
        instrument_name: i.exchangeSymbol,
        start_timestamp: start,
        end_timestamp: w.end,
        resolution: global[w.interval],
      };
      // coinbase-api@1.5.0 sends POST for getTradingviewChartData, which Coinbase Global rejects with JSON-RPC -32601;
      // use GET on the SDK client when available, falling back to getTradingviewChartData for partial mocks.
      const r: Awaited<ReturnType<typeof perp.getTradingviewChartData>> =
        typeof perp.get === 'function'
          ? await perp.get('/api/v2/public/get_tradingview_chart_data', params)
          : await perp.getTradingviewChartData(params);
      if (r.status === 'no_data') return [];
      if (!r.ticks) throw new Error('Missing Coinbase chart ticks');
      rows = r.ticks.map((t, n) =>
        candle(
          w.interval,
          t,
          r.open?.[n],
          r.high?.[n],
          r.low?.[n],
          r.close?.[n],
          r.volume?.[n],
          r.cost?.[n],
        ),
      );
    }
    return w.interval === '4h' ? fourHourBars(rows) : rows;
  },
  async ticker(i, client) {
    if (i.market === 'spot') {
      const v = await client('coinbaseSpot').getPublicProduct({ product_id: i.exchangeSymbol });
      return ticker(i, v.price, {
        volume24h: v.volume_24h,
        changePercent24h: v.price_percentage_change_24h,
      });
    }
    const v = await client('coinbasePerp').getTicker({ instrument_name: i.exchangeSymbol });
    return ticker(i, v.last_price, {
      bid: v.best_bid_price,
      ask: v.best_ask_price,
      high24h: v.stats.high,
      low24h: v.stats.low,
      volume24h: v.stats.volume,
      changePercent24h: v.stats.price_change,
      timestamp: v.timestamp,
    });
  },
  async oi(i, client) {
    const v = await client('coinbasePerp').getTicker({ instrument_name: i.exchangeSymbol });
    return interest(i, v.open_interest, undefined, undefined, v.timestamp);
  },
  async mark(i, client) {
    const v = await client('coinbasePerp').getTicker({ instrument_name: i.exchangeSymbol });
    return mark(i, v.mark_price, v.index_price, v.current_funding, undefined, v.timestamp);
  },
};
