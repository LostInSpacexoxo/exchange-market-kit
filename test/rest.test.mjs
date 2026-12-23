import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createMarketData,
  exchanges,
  fromExchangeSymbol,
  parseCanonicalSymbol,
  toExchangeSymbol,
} from '../dist/index.js';

const t = 1710000000000,
  sec = t / 1000;
const tuple = [t, '10', '12', '9', '11', '2', '22'];
const obj = { open: '10', high: '12', low: '9', close: '11', volume: '2' };
const gateContract = {
  quanto_multiplier: '.01',
  position_size: '200',
  mark_price: '12',
  index_price: '10',
  funding_rate: '.001',
};
const kucoinContract = {
  lastTradePrice: 11,
  openInterest: '200',
  multiplier: '.01',
  markPrice: 12,
  indexPrice: 10,
  fundingFeeRate: '.001',
};
const krakenTicker = {
  last: 11,
  openInterest: 2,
  markPrice: 12,
  indexPrice: 10,
  fundingRate: 0.01,
};
const ctx = {
  markPx: '12',
  oraclePx: '10',
  prevDayPx: '10',
  openInterest: '2',
  funding: '.001',
  dayBaseVlm: '2',
  dayNtlVlm: '22',
};
const bybitTicker = {
  lastPrice: '11',
  openInterest: '2',
  markPrice: '12',
  indexPrice: '10',
  fundingRate: '.001',
};
const htxTick = { ...obj, amount: '2', bid: [10, 1], ask: [12, 1] };
const globalTicker = {
  last_price: 11,
  mark_price: 12,
  index_price: 10,
  current_funding: 0.001,
  open_interest: 2,
  stats: { volume: 2 },
  timestamp: t,
};
const responds = (data) => async () => data;
const clients = {
  gate: {
    getSpotCandles: responds([[sec, 22, 11, 12, 9, 10, 2, true]]),
    getSpotTicker: responds([{ last: '11', base_volume: '2' }]),
    getFuturesCandles: responds([{ t: sec, o: 10, h: 12, l: 9, c: 11, v: 200, sum: 22 }]),
    getFuturesContract: responds(gateContract),
    getFuturesTickers: responds([{ last: '11', volume_24h_base: '2' }]),
  },
  kucoinSpot: {
    getKlines: responds({ data: [[sec, 10, 11, 12, 9, 2, 22]] }),
    get24hrStats: responds({ data: { last: 11, vol: 2 } }),
  },
  kucoinPerp: {
    getKlines: responds({ data: [[t, 10, 12, 9, 11, 200, 22]] }),
    getSymbol: responds({ data: kucoinContract }),
  },
  coinbaseSpot: {
    getPublicProductCandles: responds({ candles: [{ ...obj, start: sec }] }),
    getPublicProduct: responds({ price: 11, volume_24h: 2 }),
  },
  coinbasePerp: {
    getTicker: async (p) => {
      assert.equal(p.instrument_name, 'BTC_USDC-PERPETUAL');
      return globalTicker;
    },
    getTradingviewChartData: responds({
      ticks: [t],
      open: [10],
      high: [12],
      low: [9],
      close: [11],
      volume: [2],
      cost: [22],
    }),
  },
  hyperliquid: {
    getSpotAssetContexts: responds([
      {
        universe: [{ name: '@7', tokens: [2, 0] }],
        tokens: [
          { name: 'PURR', index: 2 },
          { name: 'USDC', index: 0 },
        ],
      },
      [{ coin: '@7', ...ctx }],
    ]),
    getPerpAssetContexts: responds([{ universe: [{ name: 'ETH' }, { name: 'BTC' }] }, [{}, ctx]]),
    getCandles: async ({ coin }) => {
      assert.ok(['@7', 'BTC'].includes(coin));
      return [{ t, o: 10, h: 12, l: 9, c: 11, v: 2 }];
    },
    getRecentTrades: responds([{ px: 11, time: t }]),
  },
  krakenSpot: {
    getCandles: responds({ result: { XXBTZUSD: [[sec, 10, 12, 9, 11, 11, 2, 1]], last: sec } }),
    getTicker: responds({
      result: { XXBTZUSD: { c: [11], a: [12], b: [10], v: [0, 2], h: [0, 12], l: [0, 9] } },
    }),
  },
  krakenPerp: {
    getCandles: responds({ candles: [{ ...obj, time: t }] }),
    getTicker: responds({ serverTime: new Date(t).toISOString(), ticker: krakenTicker }),
  },
  htxSpot: {
    getKlines: responds({ data: [{ ...obj, id: sec, amount: 2, vol: 22 }] }),
    getTicker: responds({ tick: htxTick, ts: t }),
  },
  htxPerp: {
    getLinearSwapKlines: responds({ data: [{ ...obj, id: sec, amount: 2, trade_turnover: 22 }] }),
    getLinearSwapTicker: responds({ tick: htxTick, ts: t }),
    getLinearSwapOpenInterest: responds({ data: [{ amount: 2, volume: 200, value: 22 }], ts: t }),
    getLinearSwapMarkKlines: responds({ data: [{ close: 12 }], ts: t }),
    getLinearSwapIndexPrice: responds({ data: [{ index_price: 10 }] }),
    getLinearSwapFundingRate: responds({ data: { funding_rate: '.001' } }),
  },
  binanceSpot: {
    getKlines: responds([[...tuple.slice(0, 6), t + 59999, 22]]),
    get24hrChangeStatistics: responds({ lastPrice: 11, volume: 2 }),
  },
  binancePerp: {
    getKlines: responds([[...tuple.slice(0, 6), t + 59999, 22]]),
    get24hrChangeStatistics: responds({ lastPrice: 11 }),
    getOpenInterest: responds({ openInterest: '2' }),
    getMarkPrice: responds({ markPrice: '12', indexPrice: '10', lastFundingRate: '.001' }),
  },
  bybit: {
    getKline: responds({ result: { list: [tuple] } }),
    getTickers: responds({ result: { list: [bybitTicker] }, time: t }),
  },
  okx: {
    getHistoricCandles: async ({ instId }) => [
      [...tuple.slice(0, 5), ...(instId.endsWith('SWAP') ? [200, 2, 22] : [2, 22, 22])],
    ],
    getTicker: responds([{ last: 11, open24h: 10 }]),
    getOpenInterest: responds([{ oi: '200', oiCcy: '2', oiUsd: '22' }]),
    getMarkPrice: responds([{ markPx: 12 }]),
    getIndexTickers: responds([{ idxPx: 10 }]),
    getFundingRate: responds([{ fundingRate: '.001' }]),
  },
  bitget: {
    getSpotCandles: responds({ data: [[...tuple, 22]] }),
    getFuturesCandles: responds({ data: [tuple] }),
    getSpotTicker: responds({ data: [{ lastPr: '11' }] }),
    getFuturesTicker: responds({ data: [{ lastPr: '11' }] }),
    getFuturesOpenInterest: responds({ data: { openInterestList: [{ size: '2' }], ts: t } }),
    getFuturesSymbolPrice: responds({ data: [{ markPrice: 12, indexPrice: 10 }] }),
    getFuturesCurrentFundingRate: responds({ data: [{ fundingRate: '.001' }] }),
  },
};
const data = createMarketData(clients);
const ids = {
  gate: ['BTC_USDT', 'BTC_USDT'],
  kucoin: ['BTC-USDT', 'XBTUSDTM'],
  coinbase: ['BTC-USD', 'BTC_USDC-PERPETUAL'],
  hyperliquid: ['PURR/USDC', 'BTC'],
  kraken: ['BTC/USD', 'PF_XBTUSD'],
  htx: ['btcusdt', 'BTC-USDT'],
  binance: ['BTCUSDT', 'BTCUSDT'],
  bybit: ['BTCUSDT', 'BTCUSDT'],
  okx: ['BTC-USDT', 'BTC-USDT-SWAP'],
  bitget: ['BTCUSDT', 'BTCUSDT'],
};
for (const exchange of exchanges) {
  const spot =
    { coinbase: 'BTC/USD', kraken: 'BTC/USD', hyperliquid: 'PURR/USDC' }[exchange] ?? 'BTC/USDT';
  const perp =
    { kraken: 'BTC/USD:USD', coinbase: 'BTC/USDC:USDC', hyperliquid: 'BTC/USDC:USDC' }[exchange] ??
    'BTC/USDT:USDT';
  for (const [market, symbol, n] of [
    ['spot', spot, 0],
    ['perp', perp, 1],
  ]) {
    test(exchange + ' ' + market + ' symbols, candles and ticker', async () => {
      assert.equal(toExchangeSymbol(exchange, symbol), ids[exchange][n]);
      assert.deepEqual(
        fromExchangeSymbol(exchange, ids[exchange][n], market),
        parseCanonicalSymbol(symbol),
      );
      const bars = await data.fetchCandles(exchange, symbol, {
        interval: '1m',
        startTime: t,
        endTime: t + 59999,
        limit: 1,
      });
      assert.equal(bars.length, 1);
      const { quoteVolume, ...bar } = bars[0];
      assert.deepEqual(bar, {
        openTime: t,
        closeTime: t + 59999,
        open: 10,
        high: 12,
        low: 9,
        close: 11,
        volume: 2,
      });
      if (quoteVolume !== undefined) assert.equal(quoteVolume, 22);
      const tick = await data.fetchTicker(exchange, symbol);
      assert.equal(tick.last, 11);
      assert.equal(tick.market, market);
      assert.equal(tick.symbol, symbol);
      assert.ok(Number.isFinite(tick.timestamp));
    });
  }
  test(exchange + ' open interest and mark', async () => {
    assert.equal((await data.fetchOpenInterest(exchange, perp)).openInterestBase, 2);
    const v = await data.fetchMarkIndexPrice(exchange, perp);
    assert.deepEqual([v.markPrice, v.indexPrice, v.fundingRate], [12, 10, 0.001]);
  });
}
test('aliases, legacy IDs and invalid inputs', async () => {
  assert.equal(toExchangeSymbol('coinbase', 'BTC-PERP'), 'BTC_USDC-PERPETUAL');
  assert.deepEqual(fromExchangeSymbol('kraken', 'XXDGZUSD'), parseCanonicalSymbol('DOGE/USD'));
  assert.deepEqual(
    fromExchangeSymbol('coinbase', 'BTC-PERP-INTX'),
    parseCanonicalSymbol('BTC-PERP'),
  );
  for (const s of ['', 'BTC/BTC', 'BTC/USDT:USD', 'BTC//USD'])
    assert.throws(() => parseCanonicalSymbol(s));
  assert.throws(() => toExchangeSymbol('invalid', 'BTC/USD'));
  await assert.rejects(data.fetchTicker('gate', 'BTC/USDT:USDT', { market: 'spot' }));
  for (const opts of [
    { interval: '1s' },
    { limit: 0 },
    { limit: 1.5 },
    { startTime: 99, endTime: 10 },
    { startTime: NaN },
  ])
    await assert.rejects(data.fetchCandles('gate', 'BTC/USDT', { interval: '1m', ...opts }));
  await assert.rejects(
    createMarketData({
      binanceSpot: { get24hrChangeStatistics: responds({ lastPrice: 'invalid' }) },
    }).fetchTicker('binance', 'BTC/USDT'),
    /finite/i,
  );
});
test('sort, trim and deduplicate by candle opening time', async () => {
  const api = createMarketData({
    bybit: {
      getKline: responds({
        result: { list: [t + 60000, t, t, t - 60000].map((time) => [time, ...tuple.slice(1)]) },
      }),
    },
  });
  assert.deepEqual(
    (
      await api.fetchCandles('bybit', 'BTC/USDT', {
        startTime: t,
        endTime: t + 60000,
        interval: '1m',
        limit: 2,
      })
    ).map((r) => r.openTime),
    [t, t + 60000],
  );
});
test('aggregate Coinbase two-hour bars on UTC four-hour boundaries', async () => {
  const start = Math.floor(t / 14400000) * 14400000;
  const api = createMarketData({
    coinbaseSpot: {
      getPublicProductCandles: async (p) => {
        assert.equal(p.granularity, 'TWO_HOUR');
        return {
          candles: [
            { ...obj, start: (start + 7200000) / 1000, high: 13, close: 12 },
            { ...obj, start: start / 1000 },
          ],
        };
      },
    },
  });
  const [bar] = await api.fetchCandles('coinbase', 'BTC/USD', {
    startTime: start,
    endTime: start + 14399999,
    interval: '4h',
    limit: 1,
  });
  assert.deepEqual(bar, {
    openTime: start,
    closeTime: start + 14399999,
    open: 10,
    high: 13,
    low: 9,
    close: 12,
    volume: 4,
  });
});
test('page explicit windows across empty intervals and deduplicate boundaries', async () => {
  const requests = [];
  const data = createMarketData({
    binanceSpot: {
      getKlines: async (p) => {
        requests.push(p);
        return [t, t + 60000, t + 101 * 60000]
          .filter((time) => time >= p.startTime && time <= p.endTime)
          .map((time) => [time, 10, 12, 9, 11, 2, time + 59999, 22]);
      },
    },
  });
  const bars = await data.fetchCandles('binance', 'BTC/USDT', {
    interval: '1m',
    startTime: t,
    endTime: t + 105 * 60000,
    limit: 2,
  });
  assert.deepEqual(
    bars.map((v) => v.openTime),
    [t + 60000, t + 101 * 60000],
  );
  assert.equal(requests.length, 2);
  assert.equal(requests[0].startTime, requests[1].endTime + 1);
});
test('linear endpoints reject inverse USD contracts before requesting data', async () => {
  for (const e of ['okx', 'kucoin'])
    await assert.rejects(data.fetchOpenInterest(e, 'BTC/USD:USD'), /inverse/);
});
test('Hyperliquid preserves the venue spelling of case-sensitive coins', async () => {
  const api = createMarketData({
    hyperliquid: {
      getPerpAssetContexts: responds([{ universe: [{ name: 'kPEPE' }] }, [ctx]]),
      getRecentTrades: async ({ coin }) => {
        assert.equal(coin, 'kPEPE');
        return [{ px: 11, time: t }];
      },
    },
  });
  assert.equal((await api.fetchTicker('hyperliquid', 'KPEPE/USDC:USDC')).exchangeSymbol, 'kPEPE');
});
test('OKX uses its recent candle endpoint for the current trading bar', async () => {
  const api = createMarketData({
    okx: {
      getCandles: async (p) => {
        assert.equal(p.bar, '1m');
        assert.equal(p.instId, 'BTC-USDT-SWAP');
        const start = Math.floor((Number(p.after) - 1) / 60000) * 60000;
        return [[start, 10, 12, 9, 11, 200, 2, 22, '0']];
      },
    },
  });
  const bars = await api.fetchCandles('okx', 'BTC/USDT:USDT', { interval: '1m', limit: 1 });
  assert.equal(bars.length, 1);
  assert.equal(bars[0].volume, 2);
});
test('Coinbase Global SDK serializes a keyless migrated instrument request', async () => {
  const { CBAdvancedTradeGlobalClient } = await import('coinbase-api');
  const coinbasePerp = new CBAdvancedTradeGlobalClient({
    customFetchFn: async (url, request) => {
      assert.equal(new URL(url).pathname, '/api/v2');
      assert.equal(request.method, 'POST');
      assert.equal(new Headers(request.headers).has('authorization'), false);
      const rpc = JSON.parse(request.body);
      assert.equal(rpc.method, 'public/ticker');
      assert.deepEqual(rpc.params, { instrument_name: 'BTC_USDC-PERPETUAL' });
      return Response.json({ jsonrpc: '2.0', id: rpc.id, result: globalTicker });
    },
  });
  const api = createMarketData({ coinbasePerp });
  assert.equal((await api.fetchMarkIndexPrice('coinbase', 'BTC-PERP')).markPrice, 12);
});
