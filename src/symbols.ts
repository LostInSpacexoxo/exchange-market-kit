import {
  exchanges,
  type Exchange,
  type Market,
  type SymbolInput,
  type CanonicalSymbol,
  type Instrument,
} from './types.js';

export function checkExchange(value: string): asserts value is Exchange {
  if (!exchanges.includes(value as Exchange)) throw new Error('Unknown exchange: ' + value);
}
function checkMarket(value: string): asserts value is Market {
  if (value !== 'spot' && value !== 'perp') throw new Error('Invalid market: ' + value);
}
function asset(value: string) {
  if (typeof value !== 'string' || !/^[a-z0-9]+$/i.test(value)) throw new Error('Invalid asset');
  const code = value.toUpperCase();
  return code === 'XBT' ? 'BTC' : code === 'XDG' ? 'DOGE' : code;
}
export function parseCanonicalSymbol(input: SymbolInput, market: Market = 'spot'): CanonicalSymbol {
  checkMarket(market);
  if (typeof input === 'string') {
    const raw = input.trim().toUpperCase();
    const short = /^([A-Z0-9]+)-PERP$/.exec(raw);
    const pair = /^([A-Z0-9]+)\/([A-Z0-9]+)(?::([A-Z0-9]+))?$/.exec(raw);
    if (short) input = { base: short[1], quote: 'USD', market: 'perp' };
    else if (pair && (!pair[3] || pair[3] === pair[2]))
      input = { base: pair[1], quote: pair[2], market: pair[3] ? 'perp' : market };
    else throw new Error('Invalid canonical symbol or settlement currency');
  }
  if (!input || typeof input !== 'object') throw new Error('Invalid canonical symbol');
  checkMarket(input.market);
  const base = asset(input.base),
    quote = asset(input.quote);
  if (base === quote) throw new Error('Base and quote must differ');
  return { base, quote, market: input.market };
}

export function toExchangeSymbol(
  exchange: Exchange,
  input: SymbolInput,
  defaultMarket?: Market,
): string {
  checkExchange(exchange);
  const { base, quote, market } = parseCanonicalSymbol(input, defaultMarket);
  const perp = market === 'perp';
  const xbt = base === 'BTC' ? 'XBT' : base;
  if (perp && ['hyperliquid', 'coinbase'].includes(exchange) && !['USD', 'USDC'].includes(quote))
    throw new Error(exchange + ' perpetuals require USD or USDC');
  switch (exchange) {
    case 'gate':
      return base + '_' + quote;
    case 'kucoin':
      return perp ? xbt + quote + 'M' : base + '-' + quote;
    case 'coinbase':
      return perp ? base + '_USDC-PERPETUAL' : base + '-' + quote;
    case 'hyperliquid':
      return perp ? base : base + '/' + quote;
    case 'kraken':
      return perp ? 'PF_' + xbt + quote : base + '/' + quote;
    case 'htx':
      return perp ? base + '-' + quote : (base + quote).toLowerCase();
    case 'okx':
      return base + '-' + quote + (perp ? '-SWAP' : '');
    default:
      return base + quote;
  }
}
function splitPair(raw: string, kraken = false): string[] {
  const quote = [
    ...(kraken ? [] : ['FDUSD', 'TUSD', 'BUSD']),
    'USDT',
    'USDC',
    'USDE',
    'USD1',
    'XXBT',
    'ZUSD',
    'ZEUR',
    'ZGBP',
    'ZJPY',
    'XBT',
    'BTC',
    'ETH',
    'USD',
    'EUR',
    'GBP',
    'JPY',
    'BNB',
    'BRL',
    'TRY',
    'AUD',
  ].find((q) => raw.endsWith(q) && raw.length > q.length);
  if (!quote) throw new Error('Unknown quote currency in ' + raw);
  return [raw.slice(0, -quote.length), quote];
}
export function fromExchangeSymbol(
  exchange: Exchange,
  rawSymbol: string,
  market?: Market,
): CanonicalSymbol {
  checkExchange(exchange);
  const raw = rawSymbol.trim().toUpperCase();
  let inferred: Market = 'spot';
  let parts: string[];
  switch (exchange) {
    case 'gate':
      parts = raw.split('_');
      inferred = market ?? 'spot';
      break;
    case 'okx':
      inferred = raw.endsWith('-SWAP') ? 'perp' : 'spot';
      parts = raw.replace(/-SWAP$/, '').split('-');
      break;
    case 'kucoin':
      if (raw.includes('-')) parts = raw.split('-');
      else if (raw.endsWith('M')) {
        inferred = 'perp';
        parts = splitPair(raw.slice(0, -1));
      } else throw new Error('Invalid KuCoin contract');
      break;
    case 'coinbase':
      if (raw.endsWith('_USDC-PERPETUAL')) {
        inferred = 'perp';
        parts = [raw.slice(0, -'_USDC-PERPETUAL'.length), 'USDC'];
      } else if (raw.endsWith('-PERP-INTX')) {
        inferred = 'perp';
        parts = [raw.slice(0, -10), 'USD'];
      } else parts = raw.split('-');
      break;
    case 'kraken':
      inferred = raw.startsWith('PF_') ? 'perp' : 'spot';
      parts = raw.includes('/') ? raw.split('/') : splitPair(raw.replace(/^PF_/, ''), true);
      parts = parts.map((v) => (/^(XXBT|XETH|XXDG|ZUSD|ZEUR|ZGBP|ZJPY)$/.test(v) ? v.slice(1) : v));
      break;
    case 'htx':
      inferred = raw.includes('-') ? 'perp' : 'spot';
      parts = inferred === 'perp' ? raw.split('-') : splitPair(raw);
      break;
    case 'hyperliquid':
      inferred = raw.includes('/') ? 'spot' : 'perp';
      parts = inferred === 'spot' ? raw.split('/') : [raw, 'USDC'];
      break;
    default:
      parts = splitPair(raw);
      inferred = market ?? 'spot';
  }
  if (parts.length !== 2 || (market && market !== inferred))
    throw new Error('Invalid exchange symbol or market');
  return parseCanonicalSymbol({ base: parts[0], quote: parts[1], market: inferred });
}
export function instrument(exchange: Exchange, input: SymbolInput, market?: Market): Instrument {
  const pair = parseCanonicalSymbol(input, market);
  if (market && pair.market !== market) throw new Error('Conflicting market and symbol');
  if (
    pair.market === 'perp' &&
    (exchange === 'okx' || exchange === 'kucoin') &&
    pair.quote === 'USD'
  ) {
    throw new Error(exchange + ' USD contracts are inverse. Specify a linear settlement currency.');
  }
  const symbol = pair.base + '/' + pair.quote + (pair.market === 'perp' ? ':' + pair.quote : '');
  return {
    exchange,
    symbol,
    market: pair.market,
    exchangeSymbol: toExchangeSymbol(exchange, pair),
  };
}
