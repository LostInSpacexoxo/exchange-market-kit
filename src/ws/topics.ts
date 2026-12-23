import { WebsocketClient as Gate } from 'gateio-api';
import { WebsocketClient as Kucoin } from 'kucoin-api';
import { WebsocketClient as Coinbase } from 'coinbase-api';
import { WebsocketClient as Hyperliquid } from '@siebly/hyperliquid-api';
import { WebsocketClient as Kraken } from '@siebly/kraken-api';
import { WebsocketClient as Htx } from '@siebly/htx-api';
import { WebsocketClient as Binance } from 'binance';
import { WebsocketClient as Bybit } from 'bybit-api';
import { WebsocketClient as Okx } from 'okx-api';
import { WebsocketClientV2 as Bitget } from 'bitget-api';
import { minutes, type Interval, type Instrument, type Exchange } from '../types.js';
import type { ClientPool } from '../clients.js';
import { num, first } from '../normalize.js';
import { contractParams } from '../venues/gate.js';
import { periods } from '../venues/htx.js';
import { perpContext, spotContext } from '../venues/hyperliquid.js';
import { productType } from '../venues/bitget.js';

export type Channel = 'ticker' | 'trades' | 'candles';
type WireTopic = string | object;
export interface SocketAdapter {
  on(event: string, handler: (frame: unknown) => void): unknown;
  off(event: string, handler: (frame: unknown) => void): unknown;
  subscribe(topic: WireTopic, key?: string): unknown;
  unsubscribe(topic: WireTopic, key?: string): unknown;
  closeAll(force?: boolean): void;
}
const constructors = {
  gate: Gate,
  kucoin: Kucoin,
  coinbase: Coinbase,
  hyperliquid: Hyperliquid,
  kraken: Kraken,
  htx: Htx,
  binance: Binance,
  bybit: Bybit,
  okx: Okx,
  bitget: Bitget,
};
const silent = { trace() {}, info() {}, warn() {}, error() {}, debug() {}, silly() {} };
export function sdkSocket(exchange: Exchange): SocketAdapter {
  // The key and topic shapes are selected together in subscription() below.
  const socket = (
    exchange === 'bybit'
      ? new Bybit({ market: 'v5' }, silent)
      : new constructors[exchange]({}, silent)
  ) as SocketAdapter;
  if (exchange !== 'kucoin') return socket;
  // Classic KuCoin discovers its socket URL asynchronously. Closing while that
  // request is in flight can precede the SDK creating the socket or retry timer.
  const shutdown = () => queueMicrotask(() => socket.closeAll(true));
  return {
    on: socket.on.bind(socket),
    off: socket.off.bind(socket),
    subscribe: socket.subscribe.bind(socket),
    unsubscribe: socket.unsubscribe.bind(socket),
    closeAll() {
      for (const event of ['open', 'reconnected', 'reconnect', 'exception'])
        socket.on(event, shutdown);
      socket.closeAll(true);
    },
  };
}
export interface Subscription extends Instrument {
  channel: Channel;
  interval: Interval;
  wire: Channel;
  topic: WireTopic;
  key?: string;
  event: 'message' | 'update';
  multiplier: number;
}
export async function subscription(
  i: Instrument,
  channel: Channel,
  interval: Interval,
  client: ClientPool,
): Promise<Subscription> {
  const perp = i.market === 'perp';
  let wire = channel,
    s = i.exchangeSymbol,
    multiplier = 1;
  let topic: WireTopic,
    key: string | undefined,
    event: 'message' | 'update' = 'update';
  const resolution = interval === '1d' ? '1D' : String(minutes[interval]);
  const bar = { '1m': '1m', '5m': '5m', '15m': '15m', '1h': '1H', '4h': '4H', '1d': '1Dutc' }[
    interval
  ];
  switch (i.exchange) {
    case 'binance':
      topic =
        s.toLowerCase() +
        '@' +
        { ticker: 'ticker', trades: perp ? 'aggTrade' : 'trade', candles: 'kline_' + interval }[
          wire
        ];
      key = perp ? 'usdmMarket' : 'main';
      event = 'message';
      break;
    case 'bybit':
      topic = {
        topic:
          {
            ticker: 'tickers',
            trades: 'publicTrade',
            candles: 'kline.' + (interval === '1d' ? 'D' : resolution),
          }[wire] +
          '.' +
          s,
        category: perp ? 'linear' : 'spot',
      };
      key = perp ? 'v5LinearPublic' : 'v5SpotPublic';
      break;
    case 'okx':
      topic = {
        channel: wire === 'candles' ? 'candle' + bar : wire === 'ticker' ? 'tickers' : 'trades',
        instId: s,
      };
      if (perp && wire === 'trades')
        multiplier = num(
          first(await client('okx').getInstruments({ instType: 'SWAP', instId: s })).ctVal,
        );
      break;
    case 'bitget':
      topic = {
        topic: wire === 'candles' ? 'candle' + bar : wire === 'trades' ? 'trade' : 'ticker',
        payload: { instType: perp ? productType(s) : 'SPOT', instId: s },
      };
      key = 'v2Public';
      break;
    case 'gate':
      topic = {
        topic:
          (perp ? 'futures.' : 'spot.') +
          { ticker: 'tickers', trades: 'trades', candles: 'candlesticks' }[wire],
        payload: wire === 'candles' ? [interval, s] : [s],
      };
      key = perp ? 'perpFuturesUSDTV4' : 'spotV4';
      if (perp && wire !== 'ticker')
        multiplier = num(
          (await client('gate').getFuturesContract(contractParams(s))).quanto_multiplier,
        );
      break;
    case 'htx':
      topic =
        'market.' +
        s +
        '.' +
        {
          ticker: perp ? 'detail' : 'ticker',
          trades: 'trade.detail',
          candles: 'kline.' + periods[interval],
        }[wire];
      key = perp ? 'linearSwapPublic' : 'spotPublic';
      event = 'message';
      if (perp && wire === 'trades')
        multiplier = num(
          first((await client('htxPerp').getLinearSwapContractInfo({ contract_code: s })).data)
            .contract_size,
        );
      break;
    case 'kraken': {
      if (perp && channel === 'candles') wire = 'trades';
      const name = wire === 'trades' ? 'trade' : wire === 'candles' ? 'ohlc' : 'ticker';
      topic = {
        topic: name,
        payload: perp
          ? { product_ids: [s] }
          : { symbol: [s], ...(wire === 'candles' ? { interval: minutes[interval] } : {}) },
      };
      key = perp ? 'derivativesPublicV1' : 'spotPublicV2';
      event = 'message';
      break;
    }
    case 'hyperliquid':
      s = (perp ? await perpContext(s, client) : await spotContext(i, client)).coin;
      if (wire === 'ticker') wire = 'trades';
      topic =
        wire === 'candles' ? { type: 'candle', coin: s, interval } : { type: 'trades', coin: s };
      event = 'message';
      break;
    case 'kucoin':
      if (perp) {
        // Classic futures klines have no reliable traded volume; use executions.
        wire = 'trades';
        topic = '/contractMarket/execution:' + s;
        key = 'futuresPublicV1';
        multiplier = num((await client('kucoinPerp').getSymbol({ symbol: s })).data.multiplier);
      } else {
        topic =
          wire === 'candles'
            ? '/market/candles:' + s + '_' + periods[interval].replace('60min', '1hour')
            : (wire === 'ticker' ? '/market/ticker:' : '/market/match:') + s;
        key = 'spotPublicV1';
      }
      break;
    case 'coinbase':
      if (channel === 'candles' && (perp ? interval === '4h' : interval !== '5m')) wire = 'trades';
      if (perp) {
        topic =
          wire === 'candles' ? 'chart.trades.' + s + '.' + resolution : wire + '.' + s + '.100ms';
        key = 'advTradeGlobalMarketData';
      } else {
        topic = {
          topic: wire === 'trades' ? 'market_trades' : wire,
          payload: { product_ids: [s] },
        };
        key = 'advTradeMarketData';
      }
      break;
  }
  return { ...i, exchangeSymbol: s, channel, interval, wire, topic, key, event, multiplier };
}
