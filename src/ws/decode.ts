import { candle, num, percent, ticker } from '../normalize.js';
import type { Instrument, Ticker, Candle } from '../types.js';
import type { Subscription } from './topics.js';

// Each SDK forwards exchange JSON with a different envelope. Only normalized,
// validated scalars cross this boundary into the public event types.
type Frame = Record<string, any>;
const list = (value: unknown): Frame[] =>
  Array.isArray(value) ? value : value && typeof value === 'object' ? [value] : [];
export interface Trade extends Instrument {
  price: number;
  size: number;
  timestamp: number;
  id?: string;
  side?: 'buy' | 'sell';
}
export type Observation = Trade | Candle | Ticker;

function millis(value: unknown): number {
  if (typeof value === 'string' && value.includes('T')) return num(Date.parse(value));
  const n = num(value);
  // KuCoin classic uses nanoseconds for matches and milliseconds for tickers.
  return Math.floor(n >= 1e17 ? n / 1e6 : n >= 1e14 ? n / 1e3 : n < 1e11 ? n * 1000 : n);
}
function trade(
  i: Instrument,
  price: unknown,
  size: unknown,
  time: unknown,
  id: unknown,
  side: unknown,
  multiplier = 1,
): Trade {
  return {
    ...i,
    price: num(price),
    size: num(Math.abs(num(size)) * multiplier),
    timestamp: millis(time),
    ...(id == null ? {} : { id: String(id) }),
    ...(side === 'buy' || side === 'sell' ? { side } : {}),
  };
}
function trades(s: Subscription, i: Instrument, f: Frame): Trade[] {
  const perp = s.market === 'perp';
  switch (s.exchange) {
    case 'binance':
      return ['trade', 'aggTrade'].includes(f.e) && f.s === s.exchangeSymbol
        ? [trade(i, f.p, f.q, f.T, f.a ?? f.t, f.m ? 'sell' : 'buy')]
        : [];
    case 'bybit':
      return list(f.data)
        .filter((v) => v.s === s.exchangeSymbol)
        .map((v) => trade(i, v.p, v.v, v.T, v.i, v.S?.toLowerCase()));
    case 'bitget':
      return list(f.data).map((v) => trade(i, v.price, v.size, v.ts, v.tradeId, v.side));
    case 'okx':
      return list(f.data).map((v) => trade(i, v.px, v.sz, v.ts, v.tradeId, v.side, s.multiplier));
    case 'kucoin':
      return list(f.data).map((v) =>
        trade(i, v.price, v.size, v.ts ?? v.time, v.tradeId ?? v.sequence, v.side, s.multiplier),
      );
    case 'htx':
      return list(f.tick?.data).map((v) =>
        trade(i, v.price, v.amount, v.ts, v.tradeId ?? v.id, v.direction, s.multiplier),
      );
    case 'gate':
      return list(f.result).map((v) =>
        trade(
          i,
          v.price,
          perp ? v.size : v.amount,
          v.create_time_ms ?? v.create_time,
          v.id,
          perp ? (num(v.size) > 0 ? 'buy' : 'sell') : v.side,
          s.multiplier,
        ),
      );
    case 'hyperliquid':
      return f.channel === 'trades'
        ? list(f.data)
            .filter((v) => v.coin === s.exchangeSymbol)
            .map((v) => trade(i, v.px, v.sz, v.time, v.tid, v.side === 'B' ? 'buy' : 'sell'))
        : [];
    case 'kraken':
      if (perp)
        return (f.feed === 'trade' ? [f] : list(f.trades)).map((v) =>
          trade(i, v.price, v.qty, v.time, v.uid, v.side),
        );
      return list(f.data).map((v) => trade(i, v.price, v.qty, v.timestamp, v.trade_id, v.side));
    case 'coinbase':
      if (perp)
        return list(f.params?.data).map((v) =>
          trade(i, v.price, v.amount, v.timestamp, v.trade_id, v.direction),
        );
      return list(f.events)
        .flatMap((e) => list(e.trades))
        .map((v) =>
          trade(i, v.price, v.size, v.time, v.trade_id, v.side === 'BUY' ? 'sell' : 'buy'),
        );
  }
}
function candles(s: Subscription, f: Frame): Candle[] {
  const bar = candle.bind(null, s.interval),
    perp = s.market === 'perp';
  switch (s.exchange) {
    case 'binance':
      return list(f.k).map((v) => bar(v.t, v.o, v.h, v.l, v.c, v.v, v.q));
    case 'bybit':
      return list(f.data).map((v) =>
        bar(v.start, v.open, v.high, v.low, v.close, v.volume, v.turnover),
      );
    case 'okx':
      return list(f.data).map((v) => bar(v[0], v[1], v[2], v[3], v[4], perp ? v[6] : v[5], v[7]));
    case 'bitget':
      return list(f.data).map((v) => bar(v[0], v[1], v[2], v[3], v[4], v[5], v[6]));
    case 'gate':
      return list(f.result).map((v) =>
        bar(
          num(v.t) * 1000,
          v.o,
          v.h,
          v.l,
          v.c,
          perp ? num(v.v) * s.multiplier : v.a,
          perp ? v.sum : v.v,
        ),
      );
    case 'htx':
      return list(f.tick).map((v) =>
        bar(
          num(v.id) * 1000,
          v.open,
          v.high,
          v.low,
          v.close,
          v.amount,
          perp ? v.trade_turnover : v.vol,
        ),
      );
    case 'hyperliquid':
      return f.channel === 'candle'
        ? list(f.data).map((v) => bar(v.t, v.o, v.h, v.l, v.c, v.v))
        : [];
    case 'kucoin': {
      const v = f.data?.candles;
      return v ? [bar(num(v[0]) * 1000, v[1], v[3], v[4], v[2], v[5], v[6])] : [];
    }
    case 'kraken':
      return list(f.data).map((v) =>
        bar(millis(v.interval_begin), v.open, v.high, v.low, v.close, v.volume),
      );
    case 'coinbase':
      return perp
        ? list(f.params?.data).map((v) =>
            bar(v.tick, v.open, v.high, v.low, v.close, v.volume, v.cost),
          )
        : list(f.events)
            .flatMap((e) => list(e.candles))
            .map((v) => bar(num(v.start) * 1000, v.open, v.high, v.low, v.close, v.volume));
  }
}
function tickers(s: Subscription, i: Instrument, f: Frame): Ticker[] {
  const tick = ticker.bind(null, i),
    perp = s.market === 'perp';
  switch (s.exchange) {
    case 'binance':
      return f.e === '24hrTicker'
        ? [
            tick(f.c, {
              bid: f.b,
              ask: f.a,
              high24h: f.h,
              low24h: f.l,
              volume24h: f.v,
              quoteVolume24h: f.q,
              changePercent24h: f.P,
              timestamp: f.E,
            }),
          ]
        : [];
    case 'bybit':
      return list(f.data).map((v) =>
        tick(v.lastPrice, {
          bid: v.bid1Price,
          ask: v.ask1Price,
          high24h: v.highPrice24h,
          low24h: v.lowPrice24h,
          volume24h: v.volume24h,
          quoteVolume24h: v.turnover24h,
          changePercent24h: percent(v.price24hPcnt),
          timestamp: f.ts,
        }),
      );
    case 'bitget':
      return list(f.data).map((v) =>
        tick(v.lastPr, {
          bid: v.bidPr,
          ask: v.askPr,
          high24h: v.high24h,
          low24h: v.low24h,
          volume24h: v.baseVolume,
          quoteVolume24h: v.quoteVolume,
          changePercent24h: percent(v.change24h),
          timestamp: v.ts,
        }),
      );
    case 'okx':
      return list(f.data).map((v) =>
        tick(v.last, {
          bid: v.bidPx,
          ask: v.askPx,
          high24h: v.high24h,
          low24h: v.low24h,
          volume24h: perp ? v.volCcy24h : v.vol24h,
          quoteVolume24h: perp ? undefined : v.volCcy24h,
          timestamp: v.ts,
        }),
      );
    case 'gate':
      return list(f.result).map((v) =>
        tick(v.last, {
          bid: v.highest_bid,
          ask: v.lowest_ask,
          high24h: v.high_24h,
          low24h: v.low_24h,
          volume24h: v.base_volume ?? v.volume_24h_base,
          quoteVolume24h: v.quote_volume ?? v.volume_24h_quote,
          changePercent24h: v.change_percentage,
          timestamp: f.time_ms,
        }),
      );
    case 'htx':
      return list(f.tick).map((v) =>
        tick(v.close, {
          bid: Array.isArray(v.bid) ? v.bid[0] : v.bid,
          ask: Array.isArray(v.ask) ? v.ask[0] : v.ask,
          high24h: v.high,
          low24h: v.low,
          volume24h: v.amount,
          quoteVolume24h: perp ? v.trade_turnover : v.vol,
          timestamp: f.ts,
        }),
      );
    case 'kucoin':
      return list(f.data).map((v) =>
        tick(v.price, { bid: v.bestBid, ask: v.bestAsk, timestamp: millis(v.time) }),
      );
    case 'kraken':
      return (perp && f.feed === 'ticker' ? [f] : list(f.data)).map((v) =>
        tick(v.last, {
          bid: v.bid,
          ask: v.ask,
          high24h: v.high ?? v.high24h,
          low24h: v.low ?? v.low24h,
          volume24h: v.volume ?? v.volume24h,
          quoteVolume24h: v.volumeQuote,
          changePercent24h: v.change_pct ?? v.change,
          timestamp: v.timestamp ? millis(v.timestamp) : v.time,
        }),
      );
    case 'coinbase':
      return perp
        ? list(f.params?.data).map((v) =>
            tick(v.last_price, {
              bid: v.best_bid_price,
              ask: v.best_ask_price,
              high24h: v.stats?.high,
              low24h: v.stats?.low,
              volume24h: v.stats?.volume,
              changePercent24h: v.stats?.price_change,
              timestamp: v.timestamp,
            }),
          )
        : list(f.events)
            .flatMap((e) => list(e.tickers))
            .map((v) =>
              tick(v.price, {
                bid: v.best_bid,
                ask: v.best_ask,
                high24h: v.high_24_h,
                low24h: v.low_24_h,
                volume24h: v.volume_24_h,
                changePercent24h: v.price_percent_chg_24_h,
                timestamp: millis(f.timestamp),
              }),
            );
    case 'hyperliquid':
      return [];
  }
}
export function decoder(s: Subscription) {
  const { exchange, market, symbol, exchangeSymbol } = s;
  const i = { exchange, market, symbol, exchangeSymbol };
  let snapshot: Frame = {};
  return (frame: unknown): Observation[] => {
    if (!frame || typeof frame !== 'object') throw new Error('Invalid WebSocket frame');
    let f = frame as Frame;
    if (f.arg?.instId && f.arg.instId !== exchangeSymbol) return [];
    if (f.event && ['subscribe', 'unsubscribe'].includes(f.event)) return [];
    if (exchange === 'bybit' && s.wire === 'ticker' && f.data) {
      snapshot = f.type === 'snapshot' ? { ...f.data } : { ...snapshot, ...f.data };
      if (snapshot.lastPrice == null) return [];
      f = { ...f, data: snapshot };
    }
    if (s.wire === 'trades') return trades(s, i, f);
    if (s.wire === 'candles') return candles(s, f);
    return tickers(s, i, f);
  };
}
