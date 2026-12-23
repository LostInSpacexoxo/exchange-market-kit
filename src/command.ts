import { inspect, parseArgs } from 'node:util';
import { exchanges, type Interval, type Market } from './types.js';
import { checkExchange } from './symbols.js';
import {
  fetchCandles,
  fetchTicker,
  fetchOpenInterest,
  fetchMarkIndexPrice,
  checkInterval,
} from './rest.js';
import { createMarketStream, type MarketStreamOptions, type MarketEvent } from './stream.js';
import type { Channel } from './ws/topics.js';
const help = `exchange-market-kit <command> <exchange> <symbol> [options]

candles  [--market spot|perp] [--interval 1m|5m|15m|1h|4h|1d] [--limit <n>] [--json]
ticker   [--market spot|perp] [--json]
oi       [--json]
mark     [--json]
stream   --channel ticker|trades|candles [--market spot|perp] [--interval <interval>]
         [--count <n>] [--duration-ms <n>] [--json]

Exchanges: ${exchanges.join(', ')}
Symbols: BTC/USDT, BTC/USDT:USDT, BTC-PERP
Times are Unix milliseconds. Stream JSON output is one event per line.`;
const defaults = {
  fetchCandles,
  fetchTicker,
  fetchOpenInterest,
  fetchMarkIndexPrice,
  createMarketStream,
  write: (line: string) => console.log(line),
};
const optionsByCommand: Record<string, string[]> = {
  candles: ['market', 'interval', 'limit'],
  ticker: ['market'],
  oi: [],
  mark: [],
  stream: ['market', 'interval', 'channel', 'count', 'duration-ms'],
};
function positive(value: string | undefined, flag: string) {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(n) || n < 1)
    throw new Error('--' + flag + ' requires a positive integer');
  return n;
}
async function runStream(
  create: typeof createMarketStream,
  options: MarketStreamOptions,
  channel: Channel,
  interval: Interval,
  count: number | undefined,
  duration: number | undefined,
  write: (v: MarketEvent) => void,
) {
  if (duration !== undefined && duration > 2147483647)
    throw new Error('--duration-ms exceeds timer range');
  const stream = create(options);
  let timer: NodeJS.Timeout | undefined, stop!: () => void;
  try {
    await new Promise<void>((resolve, reject) => {
      let done = false,
        received = 0;
      stop = () => {
        done = true;
        resolve();
      };
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
      stream.on('error', reject);
      stream.on('data', (v) => {
        if (done) return;
        write(v);
        if (++received === count) stop();
      });
      if (duration !== undefined) timer = setTimeout(stop, duration);
      void stream.subscribe(channel, interval).catch(reject);
    });
  } finally {
    clearTimeout(timer);
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
    stream.close();
  }
}
export async function runCli(args: string[], deps = defaults) {
  if (!args.length || args.includes('--help') || args.includes('-h')) {
    deps.write(help);
    return;
  }
  const {
    values: v,
    positionals: [cmd, exchange, symbol, ...extra],
  } = parseArgs({
    args,
    allowPositionals: true,
    strict: true,
    options: {
      json: { type: 'boolean' },
      market: { type: 'string' },
      interval: { type: 'string' },
      limit: { type: 'string' },
      channel: { type: 'string' },
      count: { type: 'string' },
      'duration-ms': { type: 'string' },
    },
  });
  if (!Object.hasOwn(optionsByCommand, cmd)) throw new Error('Unknown command. Use --help.');
  if (!exchange || !symbol || extra.length)
    throw new Error('Expected <exchange> <symbol>. Use --help.');
  for (const key of Object.keys(v))
    if (key !== 'json' && !optionsByCommand[cmd].includes(key))
      throw new Error('--' + key + ' is invalid for ' + cmd);
  checkExchange(exchange);
  if (v.market !== undefined && v.market !== 'spot' && v.market !== 'perp')
    throw new Error('Invalid --market');
  const market: Market | undefined = v.market;
  const interval = v.interval ?? '1m';
  checkInterval(interval);
  const write = (value: unknown) =>
    deps.write(v.json ? JSON.stringify(value) : inspect(value, { depth: null, colors: false }));
  switch (cmd) {
    case 'candles':
      return write(
        await deps.fetchCandles(exchange, symbol, {
          market,
          interval,
          limit: positive(v.limit, 'limit'),
        }),
      );
    case 'ticker':
      return write(await deps.fetchTicker(exchange, symbol, { market }));
    case 'oi':
      return write(await deps.fetchOpenInterest(exchange, symbol));
    case 'mark':
      return write(await deps.fetchMarkIndexPrice(exchange, symbol));
    case 'stream': {
      if (v.channel !== 'ticker' && v.channel !== 'trades' && v.channel !== 'candles')
        throw new Error('--channel must be ticker, trades or candles');
      return runStream(
        deps.createMarketStream,
        { exchange, symbol, market },
        v.channel,
        interval,
        positive(v.count, 'count'),
        positive(v['duration-ms'], 'duration-ms'),
        write,
      );
    }
  }
}
