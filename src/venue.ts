import type { ClientPool } from './clients.js';
import type {
  Candle,
  Instrument,
  Interval,
  MarkIndexPrice,
  OpenInterest,
  Ticker,
} from './types.js';
export interface Window {
  interval: Interval;
  limit: number;
  start: number;
  end: number;
}
export interface Venue {
  candles(i: Instrument, w: Window, client: ClientPool): Promise<Candle[]>;
  ticker(i: Instrument, client: ClientPool): Promise<Ticker>;
  oi(i: Instrument, client: ClientPool): Promise<OpenInterest>;
  mark(i: Instrument, client: ClientPool): Promise<MarkIndexPrice>;
}
