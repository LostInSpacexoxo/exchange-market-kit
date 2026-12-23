import { candle, ticker, first, percent, interest, mark } from '../normalize.js';
import type { Venue } from '../venue.js';
const spot = {
  '1m': '1min',
  '5m': '5min',
  '15m': '15min',
  '1h': '1h',
  '4h': '4h',
  '1d': '1Dutc',
} as const;
const futures = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '1h': '1H',
  '4h': '4H',
  '1d': '1Dutc',
} as const;
export const productType = (symbol: string) => {
  if (symbol.endsWith('USDC')) return 'USDC-FUTURES' as const;
  if (symbol.endsWith('USDT')) return 'USDT-FUTURES' as const;
  throw new Error('Bitget linear contracts require USDT or USDC');
};
export const bitget: Venue = {
  async candles(i, w, client) {
    const api = client('bitget'),
      symbol = i.exchangeSymbol;
    const params = {
      symbol,
      limit: String(w.limit),
      startTime: String(w.start),
      endTime: String(w.end),
    };
    const r =
      i.market === 'spot'
        ? await api.getSpotCandles({ ...params, granularity: spot[w.interval] })
        : await api.getFuturesCandles({
            ...params,
            granularity: futures[w.interval],
            productType: productType(symbol),
          });
    return r.data.map((v) =>
      candle(w.interval, v[0], v[1], v[2], v[3], v[4], v[5], i.market === 'spot' ? v[7] : v[6]),
    );
  },
  async ticker(i, client) {
    const api = client('bitget'),
      symbol = i.exchangeSymbol;
    const v =
      i.market === 'spot'
        ? first((await api.getSpotTicker({ symbol })).data)
        : first((await api.getFuturesTicker({ symbol, productType: productType(symbol) })).data);
    return ticker(i, v.lastPr, {
      bid: v.bidPr,
      ask: v.askPr,
      high24h: v.high24h,
      low24h: v.low24h,
      volume24h: v.baseVolume,
      quoteVolume24h: v.quoteVolume,
      changePercent24h: percent(v.change24h),
      timestamp: v.ts,
    });
  },
  async oi(i, client) {
    const r = await client('bitget').getFuturesOpenInterest({
      symbol: i.exchangeSymbol,
      productType: productType(i.exchangeSymbol),
    });
    return interest(i, first(r.data.openInterestList).size, undefined, undefined, r.data.ts);
  },
  async mark(i, client) {
    const api = client('bitget'),
      params = { symbol: i.exchangeSymbol, productType: productType(i.exchangeSymbol) };
    const [price, rate] = await Promise.all([
      api.getFuturesSymbolPrice(params),
      api.getFuturesCurrentFundingRate(params),
    ]);
    const v = first(price.data),
      f = first(rate.data);
    return mark(i, v.markPrice, v.indexPrice, f.fundingRate, f.nextUpdate, v.ts);
  },
};
