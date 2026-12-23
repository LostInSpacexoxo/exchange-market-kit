import { EventEmitter } from 'node:events';
import { clientPool, type ClientOverrides } from './clients.js';
import { ticker, candle } from './normalize.js';
import { checkInterval } from './rest.js';
import { instrument } from './symbols.js';
import {
  minutes,
  type Interval,
  type Exchange,
  type Market,
  type SymbolInput,
  type Instrument,
  type Ticker,
  type Candle,
} from './types.js';
import { decoder, type Trade, type Observation } from './ws/decode.js';
import {
  sdkSocket,
  subscription,
  type Channel,
  type SocketAdapter,
  type Subscription,
} from './ws/topics.js';

export type MarketEvent = Instrument &
  (
    | { channel: 'ticker'; data: Ticker }
    | { channel: 'trades'; data: Trade }
    | { channel: 'candles'; interval: Interval; data: Candle }
  );
export interface MarketStreamOptions {
  exchange: Exchange;
  symbol: SymbolInput;
  market?: Market;
  clients?: ClientOverrides;
  adapterFactory?: (subscription: Readonly<Subscription>) => SocketAdapter;
}
type Status = 'open' | 'reconnecting' | 'reconnected' | 'close';
type Events = {
  data: [MarketEvent];
  status: [Status, Channel];
  reconnect: [Channel];
  error: [Error];
};
export interface MarketStream {
  on<K extends keyof Events>(event: K, handler: (...args: Events[K]) => void): this;
  off<K extends keyof Events>(event: K, handler: (...args: Events[K]) => void): this;
  subscribe(channel: Channel, interval?: Interval): Promise<void>;
  unsubscribe(channel: Channel, interval?: Interval): void;
  close(): void;
}

function projector(s: Subscription) {
  const { exchange, symbol, market, exchangeSymbol, interval } = s;
  const i = { exchange, symbol, market, exchangeSymbol };
  let bar: Candle | undefined,
    earliest = 0,
    latest = 0;
  const ids = new Set<string>();
  return (v: Observation): MarketEvent | undefined => {
    if ('openTime' in v) return { ...i, channel: 'candles', interval, data: v };
    if ('last' in v) return { ...i, channel: 'ticker', data: v };
    if (v.id !== undefined) {
      if (ids.has(v.id)) return;
      ids.add(v.id);
      if (ids.size > 4096) ids.delete(ids.values().next().value!);
    }
    if (s.channel === 'trades') return { ...i, channel: 'trades', data: v };
    if (s.channel === 'ticker')
      return { ...i, channel: 'ticker', data: ticker(i, v.price, { timestamp: v.timestamp }) };
    const width = minutes[interval] * 60000,
      start = Math.floor(v.timestamp / width) * width;
    if (bar && start < bar.openTime) return;
    if (!bar || start !== bar.openTime) {
      earliest = latest = v.timestamp;
      bar = candle(interval, start, v.price, v.price, v.price, v.price, v.size, v.size * v.price);
    } else {
      bar.high = Math.max(bar.high, v.price);
      bar.low = Math.min(bar.low, v.price);
      if (v.timestamp < earliest) {
        bar.open = v.price;
        earliest = v.timestamp;
      }
      if (v.timestamp >= latest) {
        bar.close = v.price;
        latest = v.timestamp;
      }
      bar.volume += v.size;
      bar.quoteVolume = (bar.quoteVolume ?? 0) + v.size * v.price;
    }
    return { ...i, channel: 'candles', interval, data: { ...bar } };
  };
}
async function settle(result: unknown) {
  await Promise.all(Array.isArray(result) ? result : [result]);
}
function subscriptionKey(channel: Channel, interval: Interval) {
  if (!['ticker', 'trades', 'candles'].includes(channel))
    throw new Error('Unknown stream channel: ' + channel);
  checkInterval(interval);
  return channel === 'candles' ? channel + '/' + interval : channel;
}
export function createMarketStream(options: MarketStreamOptions): MarketStream {
  const i = instrument(options.exchange, options.symbol, options.market);
  const clients = clientPool(options.clients),
    events = new EventEmitter();
  const active = new Map<string, { ready: Promise<void>; stop: (unsubscribe: boolean) => void }>();
  let closed = false;
  function report(error: unknown) {
    if (events.listenerCount('error'))
      events.emit(
        'error',
        error instanceof Error
          ? error
          : new Error(typeof error === 'string' ? error : 'Market stream error', { cause: error }),
      );
  }
  return {
    on(event, fn) {
      events.on(event, fn);
      return this;
    },
    off(event, fn) {
      events.off(event, fn);
      return this;
    },
    async subscribe(channel, interval = '1m') {
      if (closed) throw new Error('Market stream is closed');
      const key = subscriptionKey(channel, interval),
        existing = active.get(key);
      if (existing) return existing.ready;
      let stopped = false,
        detach: ((unsubscribe: boolean) => void) | undefined;
      let cancel!: () => void;
      const cancelled = new Promise<void>((resolve) => {
        cancel = resolve;
      });
      const start = async () => {
        const s = await subscription(i, channel, interval, clients);
        if (stopped) return;
        const socket = options.adapterFactory?.(s) ?? sdkSocket(s.exchange);
        let decode = decoder(s),
          project = projector(s);
        const listeners = new Map<string, (frame: unknown) => void>();
        detach = (unsubscribe) => {
          try {
            for (const [event, listener] of listeners) socket.off(event, listener);
            if (unsubscribe) void settle(socket.unsubscribe(s.topic, s.key)).catch(report);
          } finally {
            socket.closeAll(true);
          }
        };
        function listen(event: string, listener: (frame: unknown) => void) {
          listeners.set(event, listener);
          socket.on(event, listener);
        }
        listen(s.event, (frame) => {
          if (stopped) return;
          try {
            for (const observation of decode(frame)) {
              if (stopped) break;
              const update = project(observation);
              if (update) events.emit('data', update);
            }
          } catch (error) {
            report(error);
          }
        });
        const reconnecting = () => {
          if (stopped) return;
          decode = decoder(s);
          project = projector(s);
          events.emit('reconnect', channel);
          events.emit('status', 'reconnecting', channel);
        };
        listen('reconnect', reconnecting);
        listen('reconnecting', reconnecting);
        for (const event of ['open', 'reconnected', 'close'] as const) {
          listen(event, () => {
            if (!stopped) events.emit('status', event, channel);
          });
        }
        listen('exception', report);
        await settle(socket.subscribe(s.topic, s.key));
      };
      const entry = {
        ready: Promise.race([start(), cancelled]),
        stop(unsubscribe: boolean) {
          stopped = true;
          cancel();
          try {
            detach?.(unsubscribe);
          } finally {
            events.emit('status', 'close', channel);
          }
        },
      };
      active.set(key, entry);
      try {
        await entry.ready;
      } catch (error) {
        if (active.get(key) === entry) {
          active.delete(key);
          entry.stop(false);
        }
        throw error;
      }
    },
    unsubscribe(channel, interval = '1m') {
      const key = subscriptionKey(channel, interval),
        entry = active.get(key);
      if (entry) {
        active.delete(key);
        entry.stop(true);
      }
    },
    close() {
      if (closed) return;
      closed = true;
      try {
        for (const entry of active.values()) {
          try {
            entry.stop(false);
          } catch (error) {
            report(error);
          }
        }
      } finally {
        active.clear();
        events.removeAllListeners();
      }
    },
  };
}
