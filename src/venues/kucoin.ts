import { candle, ticker, num, percent, interest, mark } from '../normalize.js';
import { minutes } from '../types.js';
import type { Venue } from '../venue.js';
const bars = {
  '1m': '1min',
  '5m': '5min',
  '15m': '15min',
  '1h': '1hour',
  '4h': '4hour',
  '1d': '1day',
} as const;
export const kucoin: Venue = {
  async candles(i, w, client) {
    const symbol = i.exchangeSymbol;
    if (i.market === 'spot') {
      const r = await client('kucoinSpot').getKlines({
        symbol,
        type: bars[w.interval],
        startAt: Math.floor(w.start / 1000),
        endAt: Math.floor(w.end / 1000),
      });
      return r.data.map((v) =>
        candle(w.interval, num(v[0]) * 1000, v[1], v[3], v[4], v[2], v[5], v[6]),
      );
    }
    const api = client('kucoinPerp');
    const [r, contract] = await Promise.all([
      api.getKlines({ symbol, granularity: minutes[w.interval], from: w.start, to: w.end }),
      api.getSymbol({ symbol }),
    ]);
    return r.data.map((v) =>
      candle(
        w.interval,
        v[0],
        v[1],
        v[2],
        v[3],
        v[4],
        num(v[5]) * num(contract.data.multiplier),
        v[6],
      ),
    );
  },
  async ticker(i, client) {
    const symbol = i.exchangeSymbol;
    if (i.market === 'spot') {
      const { data: v } = await client('kucoinSpot').get24hrStats({ symbol });
      return ticker(i, v.last, {
        bid: v.buy,
        ask: v.sell,
        high24h: v.high,
        low24h: v.low,
        volume24h: v.vol,
        quoteVolume24h: v.volValue,
        changePercent24h: percent(v.changeRate),
        timestamp: v.time,
      });
    }
    const { data: v } = await client('kucoinPerp').getSymbol({ symbol });
    return ticker(i, v.lastTradePrice, {
      high24h: v.highPrice,
      low24h: v.lowPrice,
      volume24h: v.volumeOf24h,
      quoteVolume24h: v.turnoverOf24h,
      changePercent24h: percent(v.priceChgPct),
    });
  },
  async oi(i, client) {
    const { data: v } = await client('kucoinPerp').getSymbol({ symbol: i.exchangeSymbol });
    return interest(i, num(v.openInterest) * num(v.multiplier), v.openInterest);
  },
  async mark(i, client) {
    const { data: v } = await client('kucoinPerp').getSymbol({ symbol: i.exchangeSymbol });
    return mark(
      i,
      v.markPrice,
      v.indexPrice,
      v.fundingFeeRate,
      'nextFundingRateDateTime' in v
        ? v.nextFundingRateDateTime
        : v.effectiveFundingRateCycleStartTime && v.currentFundingRateGranularity
          ? v.effectiveFundingRateCycleStartTime + v.currentFundingRateGranularity
          : undefined,
    );
  },
};
