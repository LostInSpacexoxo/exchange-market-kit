import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import assert from 'node:assert/strict';
import { createMarketStream, exchanges } from '../dist/index.js';
import { sdkSocket } from '../dist/ws/topics.js';

const t = 1710000000000,
  sec = t / 1000,
  iso = new Date(t).toISOString();
const bar = { open: 10, high: 11, low: 9, close: 10, volume: 2 };
const shortBar = { t, o: 10, h: 11, l: 9, c: 10, v: 2 };
const tuple = [t, 10, 11, 9, 10, 2, 20, 20];
const clients = {
  gate: { getFuturesContract: async () => ({ quanto_multiplier: 0.01 }) },
  kucoinPerp: { getSymbol: async () => ({ data: { multiplier: 0.01 } }) },
  okx: { getInstruments: async () => [{ ctVal: 0.01 }] },
  htxPerp: { getLinearSwapContractInfo: async () => ({ data: [{ contract_size: 0.01 }] }) },
  hyperliquid: {
    getPerpAssetContexts: async () => [{ universe: [{ name: 'BTC' }] }, [{}]],
    getSpotAssetContexts: async () => [
      {
        tokens: [
          { index: 2, name: 'PURR' },
          { index: 0, name: 'USDC' },
        ],
        universe: [{ name: '@7', tokens: [2, 0] }],
      },
      [],
    ],
  },
};
function fixture(exchange, market, channel, s) {
  const perp = market === 'perp';
  const frames = {
    binance: {
      ticker: { e: '24hrTicker', c: 10, E: t },
      trades: { e: perp ? 'aggTrade' : 'trade', s, p: 10, q: 2, T: t, t: 1 },
      candles: { k: shortBar },
    },
    bybit: {
      ticker: { type: 'snapshot', data: { lastPrice: '10' }, ts: t },
      trades: { data: [{ s, p: 10, v: 2, T: t, i: '1', S: 'Buy' }] },
      candles: { data: [{ ...bar, start: t, turnover: '20' }] },
    },
    gate: {
      ticker: { result: { last: 10 }, time_ms: t },
      trades: { result: [{ price: 10, size: 200, amount: 2, id: 1, create_time_ms: t }] },
      candles: { result: { ...shortBar, t: sec, v: perp ? 200 : 20, a: 2, sum: 20 } },
    },
    bitget: {
      ticker: { data: [{ lastPr: 10, ts: t }] },
      trades: { data: [{ price: 10, size: 2, ts: t, tradeId: 1 }] },
      candles: { data: [tuple] },
    },
    okx: {
      ticker: { arg: { instId: s }, data: [{ last: 10, ts: t }] },
      trades: { data: [{ px: 10, sz: perp ? 200 : 2, ts: t, tradeId: 1 }] },
      candles: { data: [[t, 10, 11, 9, 10, perp ? 200 : 2, perp ? 2 : 20, 20]] },
    },
    htx: {
      ticker: { tick: { close: 10, open: 10, bid: [9, 1], ask: [11, 1] }, ts: t },
      trades: { tick: { data: [{ price: 10, amount: perp ? 200 : 2, ts: t, id: 1 }] } },
      candles: { tick: { ...bar, id: sec, amount: 2, vol: 20 } },
    },
    hyperliquid: {
      trades: { channel: 'trades', data: [{ coin: s, px: 10, sz: 2, time: t, tid: 1, side: 'B' }] },
      candles: { channel: 'candle', data: shortBar },
    },
    kraken: {
      ticker: perp ? { feed: 'ticker', last: 10, time: t } : { data: [{ last: 10 }] },
      trades: perp
        ? { feed: 'trade', price: 10, qty: 2, time: t, uid: '1' }
        : { data: [{ price: 10, qty: 2, timestamp: iso, trade_id: 1 }] },
      candles: { data: [{ ...bar, interval_begin: iso }] },
    },
    kucoin: {
      ticker: { data: { price: 10, time: t } },
      trades: {
        data: { price: 10, size: perp ? 200 : 2, time: String(t) + '000000', tradeId: '1' },
      },
      candles: { data: { candles: [sec, 10, 10, 11, 9, 2, 20] } },
    },
    coinbase: {
      ticker: perp
        ? { params: { data: { last_price: 10, timestamp: t } } }
        : { timestamp: iso, events: [{ tickers: [{ price: 10 }] }] },
      trades: perp
        ? {
            params: {
              data: [{ price: 10, amount: 2, timestamp: t, trade_id: 1, direction: 'buy' }],
            },
          }
        : {
            events: [{ trades: [{ price: 10, size: 2, time: iso, trade_id: '1', side: 'SELL' }] }],
          },
      candles: { params: { data: { ...bar, tick: t } } },
    },
  };
  if (
    (exchange === 'hyperliquid' && channel === 'ticker') ||
    (exchange === 'kucoin' && perp) ||
    (channel === 'candles' &&
      ((exchange === 'kraken' && perp) || (exchange === 'coinbase' && !perp)))
  )
    channel = 'trades';
  return frames[exchange][channel];
}
class Socket extends EventEmitter {
  subscribe(topic, key) {
    this.subscribed = [topic, key];
  }
  unsubscribe(topic, key) {
    assert.deepEqual([topic, key], this.subscribed);
    this.unsubscribed = true;
  }
  closeAll() {
    this.closed = true;
  }
}
function setup(exchange, market, factory) {
  const symbol =
    exchange === 'hyperliquid'
      ? market === 'spot'
        ? 'PURR/USDC'
        : 'BTC/USDC:USDC'
      : ['kraken', 'coinbase'].includes(exchange)
        ? market === 'spot'
          ? 'BTC/USD'
          : 'BTC-PERP'
        : 'BTC/USDT';
  return createMarketStream({ exchange, symbol, market, clients, adapterFactory: factory });
}
for (const exchange of exchanges) {
  test(exchange + ' SDK construction and idle teardown', () => sdkSocket(exchange).closeAll(true));
  for (const market of ['spot', 'perp'])
    for (const channel of ['ticker', 'trades', 'candles']) {
      test(
        exchange +
          ' ' +
          market +
          ' ' +
          channel +
          ' subscription, update, reconnect and unsubscribe',
        async () => {
          const socket = new Socket(),
            data = [],
            status = [],
            errors = [];
          let sub,
            opens = 0,
            reconnects = 0;
          const stream = setup(exchange, market, (s) => {
            sub = s;
            opens++;
            return socket;
          });
          stream
            .on('data', (v) => data.push(v))
            .on('error', (e) => errors.push(e))
            .on('status', (v) => status.push(v))
            .on('reconnect', () => reconnects++);
          await Promise.all([stream.subscribe(channel), stream.subscribe(channel)]);
          assert.equal(opens, 1);
          const event = ['kraken', 'htx', 'hyperliquid', 'binance'].includes(exchange)
            ? 'message'
            : 'update';
          socket.emit('open');
          socket.emit(event, fixture(exchange, market, channel, sub.exchangeSymbol));
          assert.deepEqual(errors, []);
          assert.equal(data.length, 1);
          const update = data[0];
          assert.equal(update.channel, channel);
          assert.equal(update.market, market);
          if (channel === 'ticker') assert.equal(update.data.last, 10);
          if (channel === 'candles') {
            assert.equal(update.data.openTime, t);
            assert.equal(update.data.closeTime, t + 59999);
            assert.equal(update.data.close, 10);
            assert.equal(update.data.volume, 2);
          }
          if (channel === 'trades') {
            assert.equal(update.data.price, 10);
            assert.equal(update.data.size, 2);
            assert.equal(update.data.timestamp, t);
          }
          socket.emit(
            ['binance', 'htx', 'kraken', 'hyperliquid'].includes(exchange)
              ? 'reconnecting'
              : 'reconnect',
          );
          socket.emit('reconnected');
          assert.deepEqual(status, ['open', 'reconnecting', 'reconnected']);
          assert.equal(reconnects, 1);
          stream.unsubscribe(channel);
          assert.ok(socket.unsubscribed);
          assert.ok(socket.closed);
          socket.emit(event, fixture(exchange, market, channel, sub.exchangeSymbol));
          assert.equal(data.length, 1);
          stream.close();
          stream.close();
          await assert.rejects(stream.subscribe(channel), /closed/);
        },
      );
    }
}
test('Bybit partial ticker updates and reconnect snapshot reset', async () => {
  const socket = new Socket(),
    ticks = [];
  const stream = setup('bybit', 'perp', () => socket).on('data', (v) => ticks.push(v.data));
  await stream.subscribe('ticker');
  socket.emit('update', { type: 'snapshot', data: { lastPrice: '10', bid1Price: '9' } });
  socket.emit('update', { type: 'delta', data: { ask1Price: '11' } });
  assert.deepEqual([ticks[1].bid, ticks[1].last, ticks[1].ask], [9, 10, 11]);
  socket.emit('reconnect');
  socket.emit('update', { type: 'delta', data: { ask1Price: '12' } });
  assert.equal(ticks.length, 2);
  stream.close();
});
test('unsubscribe during setup, failed subscriptions, malformed frames', async () => {
  const socket = new Socket();
  let attempts = 0;
  const stream = setup('binance', 'spot', () => {
    attempts++;
    return socket;
  });
  const pending = stream.subscribe('trades');
  stream.unsubscribe('trades');
  await pending;
  assert.equal(attempts, 0);
  socket.subscribe = () => Promise.reject(new Error('unavailable'));
  await assert.rejects(stream.subscribe('trades'), /unavailable/);
  assert.ok(socket.closed);
  socket.subscribe = () => {};
  await stream.subscribe('trades');
  let error;
  stream.on('error', (e) => {
    error = e;
  });
  socket.emit('message', { e: 'trade', s: 'BTCUSDT', p: 'not numeric', q: 1, T: t });
  assert.match(error.message, /finite/);
  await assert.rejects(stream.subscribe('invalid'), /channel/);
  await assert.rejects(stream.subscribe('candles', '0m'), /interval/);
  stream.close();
});
test('close releases pending subscribe and removes listeners', async () => {
  const socket = new Socket();
  socket.subscribe = () => new Promise(() => {});
  const stream = setup('gate', 'spot', () => socket);
  const started = stream.subscribe('ticker');
  await new Promise(setImmediate);
  stream.close();
  await started;
  assert.ok(socket.closed);
  assert.equal(socket.eventNames().length, 0);
});
test('trade-derived candles handle duplicates and out-of-order batches', async () => {
  const socket = new Socket(),
    bars = [];
  const stream = setup('kraken', 'perp', () => socket).on('data', (v) => bars.push(v.data));
  await stream.subscribe('candles');
  for (const [offset, price, id] of [
    [5, 10, 1],
    [9, 12, 2],
    [9, 12, 2],
    [2, 9, 3],
    [60000, 11, 4],
  ])
    socket.emit('message', { feed: 'trade', price, qty: 2, time: t + offset, uid: id });
  assert.equal(bars.length, 4);
  assert.deepEqual(
    [bars[2].open, bars[2].high, bars[2].low, bars[2].close, bars[2].volume],
    [9, 12, 9, 12, 6],
  );
  assert.equal(bars[3].volume, 2);
  stream.close();
});
test('public candle subscription topics use SDK-specific syntax and transport keys', async () => {
  const examples = [
    ['gate', 'spot', { topic: 'spot.candlesticks', payload: ['4h', 'BTC_USDT'] }, 'spotV4'],
    ['kucoin', 'spot', '/market/candles:BTC-USDT_4hour', 'spotPublicV1'],
    ['coinbase', 'perp', 'trades.BTC_USDC-PERPETUAL.100ms', 'advTradeGlobalMarketData'],
    [
      'kraken',
      'spot',
      { topic: 'ohlc', payload: { symbol: ['BTC/USD'], interval: 240 } },
      'spotPublicV2',
    ],
    ['hyperliquid', 'spot', { type: 'candle', coin: '@7', interval: '4h' }, undefined],
    ['htx', 'perp', 'market.BTC-USDT.kline.4hour', 'linearSwapPublic'],
    ['binance', 'spot', 'btcusdt@kline_4h', 'main'],
    ['bybit', 'perp', { topic: 'kline.240.BTCUSDT', category: 'linear' }, 'v5LinearPublic'],
    ['okx', 'perp', { channel: 'candle4H', instId: 'BTC-USDT-SWAP' }, undefined],
    [
      'bitget',
      'perp',
      { topic: 'candle4H', payload: { instType: 'USDT-FUTURES', instId: 'BTCUSDT' } },
      'v2Public',
    ],
  ];
  for (const [exchange, market, topic, key] of examples) {
    const socket = new Socket(),
      stream = setup(exchange, market, () => socket);
    await stream.subscribe('candles', '4h');
    assert.deepEqual(socket.subscribed, [topic, key]);
    stream.close();
  }
});
