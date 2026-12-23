import assert from 'node:assert/strict';
import { MainClient, USDMClient } from 'binance';
import { exchanges, createMarketData } from '../dist/index.js';

// Opt-in public REST requests only. Keep failures isolated so one blocked
// endpoint cannot hide failures on the other venues or the other market.
// Preserve HTTP status on Binance errors so a venue error code cannot mask a regional block.
const { fetchCandles, fetchTicker, fetchOpenInterest, fetchMarkIndexPrice } = createMarketData({
  binanceSpot: new MainClient({ parseExceptions: false }),
  binancePerp: new USDMClient({ parseExceptions: false }),
});
let failures = 0;
for (const exchange of exchanges) {
  const spot =
    { kraken: 'BTC/USD', coinbase: 'BTC/USD', hyperliquid: 'PURR/USDC' }[exchange] ?? 'BTC/USDT';
  const perp =
    { kraken: 'BTC/USD:USD', coinbase: 'BTC/USDC:USDC', hyperliquid: 'BTC/USDC:USDC' }[exchange] ??
    'BTC/USDT:USDT';
  const checks = [
    ...[spot, perp].flatMap((symbol) => [
      [symbol + ' ticker', async () => assert.ok((await fetchTicker(exchange, symbol)).last > 0)],
      [
        symbol + ' candles',
        async () => {
          const bars = await fetchCandles(exchange, symbol, { interval: '1h', limit: 12 });
          assert.ok(bars.length > 0 && bars.length <= 12);
          assert.ok(
            bars.every(
              (v, n) =>
                v.high >= v.low &&
                v.close > 0 &&
                v.volume >= 0 &&
                (!n || v.openTime > bars[n - 1].openTime),
            ),
          );
        },
      ],
    ]),
    [
      'open interest',
      async () => assert.ok((await fetchOpenInterest(exchange, perp)).openInterestBase >= 0),
    ],
    ['mark', async () => assert.ok((await fetchMarkIndexPrice(exchange, perp)).markPrice > 0)],
  ];
  for (const [name, check] of checks) {
    try {
      await check();
      console.log(exchange, name, 'passed');
    } catch (error) {
      const http = Number(
        error?.response?.status ?? error?.statusCode ?? error?.status ?? error?.code,
      );
      if (['binance', 'bybit'].includes(exchange) && [403, 451].includes(http))
        console.log(exchange, name, 'regional HTTP', http);
      else {
        failures++;
        console.error(
          exchange,
          name,
          error?.message ?? error?.msg ?? 'request failed, status ' + http,
        );
      }
    }
  }
}
process.exitCode = failures ? 1 : 0;
