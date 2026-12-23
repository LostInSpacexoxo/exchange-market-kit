export const exchanges = [
  'gate',
  'kucoin',
  'coinbase',
  'hyperliquid',
  'kraken',
  'htx',
  'binance',
  'bybit',
  'okx',
  'bitget',
] as const;
export type Exchange = (typeof exchanges)[number];
export type Market = 'spot' | 'perp';
export interface CanonicalSymbol {
  base: string;
  quote: string;
  market: Market;
}
export type SymbolInput = string | CanonicalSymbol;
export const minutes = { '1m': 1, '5m': 5, '15m': 15, '1h': 60, '4h': 240, '1d': 1440 } as const;
export type Interval = keyof typeof minutes;
export interface CandleOptions {
  interval: Interval;
  market?: Market;
  limit?: number;
  startTime?: number;
  endTime?: number;
}
export interface Candle {
  openTime: number;
  closeTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  quoteVolume?: number;
}
export interface Instrument {
  exchange: Exchange;
  market: Market;
  symbol: string;
  exchangeSymbol: string;
}
export interface Ticker extends Instrument {
  last: number;
  bid?: number;
  ask?: number;
  high24h?: number;
  low24h?: number;
  volume24h?: number;
  quoteVolume24h?: number;
  changePercent24h?: number;
  timestamp: number;
}
export interface OpenInterest extends Omit<Instrument, 'market'> {
  openInterestBase: number;
  openInterestContracts?: number;
  openInterestUsd?: number;
  timestamp: number;
}
export interface MarkIndexPrice extends Omit<Instrument, 'market'> {
  markPrice: number;
  indexPrice?: number;
  fundingRate?: number;
  nextFundingTime?: number;
  timestamp: number;
}
