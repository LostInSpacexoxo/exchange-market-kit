import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { runCli } from '../dist/command.js';
import { createMarketData, exchanges } from '../dist/index.js';

const sample = {
  symbol: 'BTCUSDT',
  lastPrice: '101.5',
  highPrice: '105',
  lowPrice: '98',
  volume: '12',
  quoteVolume: '1218',
  priceChangePercent: '1.5',
  closeTime: 1710000000000,
};
const api = createMarketData({
  binanceSpot: {
    get24hrChangeStatistics: async ({ symbol }) => {
      assert.equal(symbol, 'BTCUSDT');
      return sample;
    },
    getKlines: async ({ startTime, interval, limit }) => {
      assert.equal(interval, '5m');
      assert.equal(limit, 2);
      return [[startTime, 100, 105, 98, 101.5, 12, startTime + 299999, 1218]];
    },
  },
  binancePerp: {
    getMarkPrice: async () => ({ markPrice: '102', indexPrice: '101.9', time: 1710000000000 }),
    getOpenInterest: async () => ({ openInterest: '2', time: 1710000000000 }),
  },
});
for (const [cmd, opts, key, expected] of [
  ['ticker', [], 'last', 101.5],
  ['candles', ['--interval', '5m', '--limit', '2'], 'close', 101.5],
  ['oi', [], 'openInterestBase', 2],
  ['mark', [], 'markPrice', 102],
]) {
  test('CLI ' + cmd + ' JSON', async () => {
    const lines = [];
    await runCli([cmd, 'binance', 'BTC/USDT', '--json', ...opts], {
      ...api,
      write: (s) => lines.push(s),
    });
    assert.equal(lines.length, 1);
    const parsed = JSON.parse(lines[0]);
    assert.equal((cmd === 'candles' ? parsed[0] : parsed)[key], expected);
  });
}
for (const mode of ['count', 'duration', 'signal', 'error']) {
  test('CLI stream ' + mode + ' cleans timers and signal listeners', async () => {
    const lines = [],
      source = new EventEmitter();
    let closed = 0;
    source.close = () => closed++;
    source.subscribe = async (ch, interval) => {
      assert.equal(ch, 'trades');
      assert.equal(interval, '1m');
      if (mode === 'count')
        for (let i = 0; i < 5; i++) source.emit('data', { channel: 'trades', data: { price: i } });
      if (mode === 'signal') process.emit('SIGTERM');
      if (mode === 'error') throw new Error('test stream failure');
      if (mode === 'duration') await new Promise(() => {});
    };
    const before = ['SIGINT', 'SIGTERM'].map((e) => process.listenerCount(e));
    const args = [
      'stream',
      'binance',
      'BTC/USDT',
      '--json',
      '--channel',
      'trades',
      ...(mode === 'duration' ? ['--duration-ms', '5'] : ['--count', '2']),
    ];
    const pending = runCli(args, { write: (s) => lines.push(s), createMarketStream: () => source });
    if (mode === 'error') await assert.rejects(pending, /test stream failure/);
    else await pending;
    assert.equal(closed, 1);
    assert.deepEqual(
      ['SIGINT', 'SIGTERM'].map((e) => process.listenerCount(e)),
      before,
    );
    assert.equal(lines.length, mode === 'count' ? 2 : 0);
  });
}
test('binary help and nonzero error exit', () => {
  const help = spawnSync(process.execPath, ['dist/cli.js', '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  for (const exchange of exchanges) assert.ok(help.stdout.includes(exchange));
  const invalid = spawnSync(process.execPath, ['dist/cli.js', 'ticker', 'invalid', 'BTC/USDT'], {
    encoding: 'utf8',
  });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Unknown exchange/);
});
test('reject invalid flags before connecting', async () => {
  for (const args of [
    ['ticker', 'gate'],
    ['oi', 'gate', 'BTC/USDT', '--market', 'spot'],
    ['mark', 'gate', 'BTC/USDT', 'extra'],
    ['stream', 'gate', 'BTC/USDT'],
    ['stream', 'gate', 'BTC/USDT', '--channel', 'other'],
    ['ticker', 'gate', 'BTC/USDT', '--market', 'other'],
    ['candles', 'gate', 'BTC/USDT', '--limit', '1.2'],
    ['candles', 'gate', 'BTC/USDT', '--interval', '10s'],
    ['ticker', 'gate', 'BTC/USDT', '--unknown'],
    ['stream', 'gate', 'BTC/USDT', '--channel', 'ticker', '--count', '0'],
  ])
    await assert.rejects(runCli(args));
});
