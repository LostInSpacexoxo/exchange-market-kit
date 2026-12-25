# exchange-market-kit

Public spot and linear perpetual market data for Node.js 20+. The ESM library and CLI use the Siebly TypeScript SDKs for their typed REST and WebSocket models, built-in WebSocket reconnects and consistent exchange wrappers. All commands work without exchange credentials.

## Install

Install from npm (Node.js 20+):

```sh
npm install exchange-market-kit
npx exchange-market-kit --help
```

Or install globally:

```sh
npm install -g exchange-market-kit
exchange-market-kit --help
```

Or install from GitHub:

```sh
npm install git+https://github.com/LostInSpacexoxo/exchange-market-kit.git
npx exchange-market-kit --help
```

Or build from a local clone:

```sh
git clone https://github.com/LostInSpacexoxo/exchange-market-kit.git
cd exchange-market-kit
npm ci --ignore-scripts --no-audit --no-fund
npm run build
node dist/cli.js --help
```

## CLI

```sh
exchange-market-kit candles gate BTC/USDT --interval 5m --limit 12 --json
exchange-market-kit ticker binance BTC/USDT --market spot --json
exchange-market-kit oi okx BTC/USDT:USDT --json
exchange-market-kit mark coinbase BTC-PERP --json
exchange-market-kit stream kraken BTC/USD --channel trades --count 5 --duration-ms 30000 --json
```

For a source checkout, replace `exchange-market-kit` with `node dist/cli.js`. Stream JSON is one update per line. The first count limit, duration limit or interrupt ends the stream.

Example output for `exchange-market-kit ticker gate BTC/USDT --json`:

```json
{"exchange":"gate","symbol":"BTC/USDT","market":"spot","exchangeSymbol":"BTC_USDT","last":47323.5,"timestamp":1798017828715,"bid":47323.4,"ask":47323.5,"high24h":49570.3,"low24h":44956.1,"volume24h":21728.072805,"quoteVolume24h":1015562860.540615,"changePercent24h":3.67}
```

## Symbols and SDKs

Use `BASE/QUOTE` for spot and `BASE/QUOTE:QUOTE` for linear perpetuals. An explicit `market: 'perp'` also accepts a plain pair. `BTC-PERP` parses as `BTC/USD:USD`. Use the venue's settlement currency for stablecoin pairs. Kraken aliases `XBT` and `XDG` normalize to `BTC` and `DOGE`.

| Exchange | Spot example | Linear perpetual example | Siebly SDK |
| --- | --- | --- | --- |
| gate | BTC_USDT | BTC_USDT | [gateio-api on npm](https://www.npmjs.com/package/gateio-api) · [GitHub](https://github.com/sieblyio/gateio-api) |
| kucoin | BTC-USDT | XBTUSDTM | [kucoin-api on npm](https://www.npmjs.com/package/kucoin-api) · [GitHub](https://github.com/sieblyio/kucoin-api) |
| coinbase | BTC-USD | BTC_USDC-PERPETUAL | [coinbase-api on npm](https://www.npmjs.com/package/coinbase-api) · [GitHub](https://github.com/sieblyio/coinbase-api) |
| hyperliquid | PURR/USDC | BTC | [@siebly/hyperliquid-api on npm](https://www.npmjs.com/package/@siebly/hyperliquid-api) · [GitHub](https://github.com/sieblyio/hyperliquid-api) |
| kraken | BTC/USD | PF_XBTUSD | [@siebly/kraken-api on npm](https://www.npmjs.com/package/@siebly/kraken-api) · [GitHub](https://github.com/sieblyio/kraken-api) |
| htx | btcusdt | BTC-USDT | [@siebly/htx-api on npm](https://www.npmjs.com/package/@siebly/htx-api) · [GitHub](https://github.com/sieblyio/htx-api) |
| binance | BTCUSDT | BTCUSDT | [binance on npm](https://www.npmjs.com/package/binance) · [GitHub](https://github.com/sieblyio/binance) |
| bybit | BTCUSDT | BTCUSDT | [bybit-api on npm](https://www.npmjs.com/package/bybit-api) · [GitHub](https://github.com/sieblyio/bybit-api) |
| okx | BTC-USDT | BTC-USDT-SWAP | [okx-api on npm](https://www.npmjs.com/package/okx-api) · [GitHub](https://github.com/sieblyio/okx-api) |
| bitget | BTCUSDT | BTCUSDT | [bitget-api on npm](https://www.npmjs.com/package/bitget-api) · [GitHub](https://github.com/sieblyio/bitget-api) |

`parseCanonicalSymbol(input, defaultMarket?)` and `fromExchangeSymbol(exchange, id, market?)` return `{base, quote, market}`. Pass the market when the ID is shared by spot and perpetuals. `toExchangeSymbol(exchange, input, defaultMarket?)` returns the venue ID. Symbol inputs can also be parsed objects. Hyperliquid requests resolve spot token indexes and case-sensitive coin names from public metadata.

Coinbase routes spot requests through Advanced Trade and perpetuals through `CBAdvancedTradeGlobalClient`. The reverse parser also accepts legacy names such as `BTC-PERP-INTX`. [Coinbase International API migration](https://docs.deribit.com/articles/intx-api-migration)

## REST API

```js
import { fetchCandles, fetchTicker, fetchOpenInterest, fetchMarkIndexPrice } from 'exchange-market-kit';

const bars = await fetchCandles('kucoin', 'BTC/USDT', { interval: '1h', limit: 24 });
const ticker = await fetchTicker('kraken', 'BTC/USD');
const oi = await fetchOpenInterest('bybit', 'BTC/USDT:USDT');
const mark = await fetchMarkIndexPrice('coinbase', 'BTC-PERP');
```

Prices, volumes and rates are finite JavaScript numbers. Timestamps are Unix milliseconds. A missing venue timestamp uses the observation time. Optional fields are omitted from JSON when unavailable.

| Function | Result |
| --- | --- |
| `fetchCandles(exchange, symbol, {market?, interval, limit?, startTime?, endTime?})` | `Candle[]` with open/close times, OHLC prices, base `volume` and optional `quoteVolume`. |
| `fetchTicker(exchange, symbol, {market?}?)` | Exchange, market, canonical symbol, exchange symbol, last and timestamp. Optional bid, ask, 24-hour high, low, base volume, quote volume and percentage change. |
| `fetchOpenInterest(exchange, symbol)` | Exchange, symbols, `openInterestBase`, timestamp and optional contract count or USD value. |
| `fetchMarkIndexPrice(exchange, symbol)` | Exchange, symbols, `markPrice`, timestamp and optional `indexPrice`, `fundingRate` and `nextFundingTime`. Funding is a fraction per venue funding period. |

Candle intervals are `1m`, `5m`, `15m`, `1h`, `4h` and `1d`. Bounds apply to opening times, inclusively. Results contain up to `limit` bars (default 100), ordered oldest first. With both bounds, the latest matching bars are returned. With one bound, the window spans up to the requested number of intervals. `closeTime` is the last millisecond of the interval. The current bar can change. Coinbase four-hour bars combine two-hour bars on UTC boundaries. Historical availability follows each public endpoint, including the latest 720 Kraken spot bars and 2,000 HTX spot bars.

## WebSocket API

```js
import { createMarketStream } from 'exchange-market-kit';

const stream = createMarketStream({ exchange: 'okx', symbol: 'BTC/USDT:USDT' });
stream.on('data', update => console.log(update.channel, update.data));
stream.on('error', error => console.error(error.message));
stream.on('status', (status, channel) => console.log(channel, status));
try {
  await stream.subscribe('candles', '5m');
  await stream.subscribe('trades');
  await new Promise(resolve => setTimeout(resolve, 10000));
  stream.unsubscribe('candles', '5m');
} finally {
  stream.close();
}
```

Each active channel and candle interval owns an SDK subscription. Repeated subscriptions to the same channel and interval share it. `on` and `off` accept `data`, `error`, `status` and `reconnect`. Status values are `open`, `reconnecting`, `reconnected` and `close`. The SDK handles heartbeats and restores subscriptions.

Every data event has `exchange`, `market`, `symbol`, `exchangeSymbol`, `channel` and `data`. Candle events include `interval`. Trades carry `price`, base `size`, `timestamp` and optional trade ID and taker side. Tickers carry the latest price and available venue statistics.

KuCoin perpetual and Hyperliquid tickers use the latest trade. KuCoin and Kraken perpetual candles aggregate observed trades. Coinbase uses observed trades for spot intervals other than five minutes and for four-hour perpetuals. Those bars can be partial after subscription or reconnect. Use REST candles to retrieve history.

## Offline clients and verification

`createMarketData(clients)` accepts partial SDK clients keyed by venue and client class, such as `binanceSpot`, `coinbasePerp` or `okx`. It returns the four fetch functions. Stream options accept the same `clients` for metadata and an `adapterFactory(subscription)` for the socket. The adapter implements `on`, `off`, `subscribe`, `unsubscribe` and `closeAll`.

```sh
npm run typecheck
npm run build
npm test
npm run verify:package
```

The unit suite uses local fixtures and blocks network connections. Package verification installs the tarball and a local Git clone into temporary consumer projects, then checks the installed binary and ESM import. `npm run test:live` separately exercises public REST endpoints on all ten venues and reports regional HTTP 403/451 responses on Binance and Bybit.

## License

MIT. See [LICENSE](LICENSE).
