import { candle, ticker, first, num, interest, mark } from '../normalize.js';
import type { Venue } from '../venue.js';
export function contractParams(contract: string) {
  const quote = contract.split('_')[1]?.toLowerCase();
  if (quote !== 'usdt' && quote !== 'usd1') throw new Error('Unsupported Gate linear settlement');
  return { contract, settle: quote as 'usdt' | 'usd1' };
}
export const gate: Venue = {
  async candles(i, w, client) {
    const api = client('gate'),
      range = {
        interval: w.interval,
        from: Math.floor(w.start / 1000),
        to: Math.floor(w.end / 1000),
      };
    if (i.market === 'spot') {
      const rows = await api.getSpotCandles({ ...range, currency_pair: i.exchangeSymbol });
      return rows.map((v) =>
        candle(w.interval, num(v[0]) * 1000, v[5], v[3], v[4], v[2], v[6], v[1]),
      );
    }
    const p = contractParams(i.exchangeSymbol);
    const [rows, contract] = await Promise.all([
      api.getFuturesCandles({ ...range, ...p }),
      api.getFuturesContract(p),
    ]);
    return rows.map((v) =>
      candle(
        w.interval,
        v.t * 1000,
        v.o,
        v.h,
        v.l,
        v.c,
        num(v.v) * num(contract.quanto_multiplier),
        v.sum,
      ),
    );
  },
  async ticker(i, client) {
    const api = client('gate');
    const v =
      i.market === 'spot'
        ? first(await api.getSpotTicker({ currency_pair: i.exchangeSymbol }))
        : first(await api.getFuturesTickers(contractParams(i.exchangeSymbol)));
    return ticker(i, v.last, {
      bid: v.highest_bid,
      ask: v.lowest_ask,
      high24h: v.high_24h,
      low24h: v.low_24h,
      volume24h: 'base_volume' in v ? v.base_volume : v.volume_24h_base,
      quoteVolume24h: 'quote_volume' in v ? v.quote_volume : v.volume_24h_quote,
      changePercent24h: v.change_percentage,
    });
  },
  async oi(i, client) {
    const c = await client('gate').getFuturesContract(contractParams(i.exchangeSymbol));
    return interest(i, num(c.position_size) * num(c.quanto_multiplier), c.position_size);
  },
  async mark(i, client) {
    const c = await client('gate').getFuturesContract(contractParams(i.exchangeSymbol));
    return mark(
      i,
      c.mark_price,
      c.index_price,
      c.funding_rate,
      c.funding_next_apply == null ? undefined : c.funding_next_apply * 1000,
    );
  },
};
