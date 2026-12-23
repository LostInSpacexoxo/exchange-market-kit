import { candle, ticker, interest, mark } from '../normalize.js';
import type { Venue } from '../venue.js';

export const binance: Venue = {
  async candles(i, w, client) {
    const api = client(i.market === 'spot' ? 'binanceSpot' : 'binancePerp');
    const rows = await api.getKlines({
      symbol: i.exchangeSymbol,
      interval: w.interval,
      limit: w.limit,
      startTime: w.start,
      endTime: w.end,
    });
    return rows.map((r) => candle(w.interval, r[0], r[1], r[2], r[3], r[4], r[5], r[7]));
  },
  async ticker(i, client) {
    const api = client(i.market === 'spot' ? 'binanceSpot' : 'binancePerp');
    const r = await api.get24hrChangeStatistics({ symbol: i.exchangeSymbol });
    return ticker(i, r.lastPrice, {
      bid: 'bidPrice' in r ? r.bidPrice : undefined,
      ask: 'askPrice' in r ? r.askPrice : undefined,
      high24h: r.highPrice,
      low24h: r.lowPrice,
      volume24h: r.volume,
      quoteVolume24h: r.quoteVolume,
      changePercent24h: 'priceChangePercent' in r ? r.priceChangePercent : undefined,
      timestamp: r.closeTime,
    });
  },
  async oi(i, client) {
    const r = await client('binancePerp').getOpenInterest({ symbol: i.exchangeSymbol });
    return interest(i, r.openInterest, undefined, undefined, r.time);
  },
  async mark(i, client) {
    const r = await client('binancePerp').getMarkPrice({ symbol: i.exchangeSymbol });
    return mark(i, r.markPrice, r.indexPrice, r.lastFundingRate, r.nextFundingTime, r.time);
  },
};
