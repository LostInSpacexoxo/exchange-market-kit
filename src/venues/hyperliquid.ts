import type { ClientPool } from '../clients.js';
import { candle, ticker, num, interest, mark } from '../normalize.js';
import type { Instrument } from '../types.js';
import type { Venue } from '../venue.js';

export async function spotContext(i: Instrument, client: ClientPool) {
  const [meta, contexts] = await client('hyperliquid').getSpotAssetContexts();
  const names = new Map(meta.tokens.map((t) => [t.index, t.name]));
  const pair = meta.universe.find(
    (p) => p.tokens.map((id) => names.get(id)?.toUpperCase()).join('/') === i.exchangeSymbol,
  );
  if (!pair) throw new Error('Unknown Hyperliquid spot pair: ' + i.symbol);
  return { coin: pair.name, ctx: contexts.find((c) => c.coin === pair.name) };
}
export async function perpContext(coin: string, client: ClientPool) {
  const [meta, contexts] = await client('hyperliquid').getPerpAssetContexts();
  const index = meta.universe.findIndex((p) => p.name.toUpperCase() === coin);
  const ctx = contexts[index];
  if (!ctx) throw new Error('Unknown Hyperliquid perpetual: ' + coin);
  return { coin: meta.universe[index].name, ctx };
}
export const hyperliquid: Venue = {
  async candles(i, w, client) {
    const { coin } =
      i.market === 'spot'
        ? await spotContext(i, client)
        : await perpContext(i.exchangeSymbol, client);
    const rows = await client('hyperliquid').getCandles({
      coin,
      interval: w.interval,
      startTime: w.start,
      endTime: w.end,
    });
    return rows.map((v) => candle(w.interval, v.t, v.o, v.h, v.l, v.c, v.v));
  },
  async ticker(i, client) {
    const { coin, ctx } =
      i.market === 'spot'
        ? await spotContext(i, client)
        : await perpContext(i.exchangeSymbol, client);
    if (!ctx) throw new Error('Missing asset context for ' + coin);
    const trades = await client('hyperliquid').getRecentTrades({ coin });
    const v = trades.reduce<(typeof trades)[number] | undefined>(
      (latest, t) => (!latest || t.time > latest.time ? t : latest),
      undefined,
    );
    if (!v) throw new Error('No recent trades for ' + coin);
    return ticker({ ...i, exchangeSymbol: coin }, v.px, {
      volume24h: ctx.dayBaseVlm,
      quoteVolume24h: ctx.dayNtlVlm,
      changePercent24h:
        num(ctx.prevDayPx) > 0 ? (num(v.px) / num(ctx.prevDayPx) - 1) * 100 : undefined,
      timestamp: v.time,
    });
  },
  async oi(i, client) {
    const { coin, ctx: v } = await perpContext(i.exchangeSymbol, client);
    return interest({ ...i, exchangeSymbol: coin }, v.openInterest);
  },
  async mark(i, client) {
    const { coin, ctx: v } = await perpContext(i.exchangeSymbol, client);
    return mark({ ...i, exchangeSymbol: coin }, v.markPx, v.oraclePx, v.funding);
  },
};
