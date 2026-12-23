# Public market data kit 0.1.0

## Goal

Expose keyless spot and linear perpetual market data through a Node 20+ ESM library and CLI across Gate, KuCoin, Coinbase, Hyperliquid, Kraken, HTX, Binance, Bybit, OKX and Bitget.

## Decisions

Use each venue's Siebly SDK for public requests and socket lifecycle. Keep wire formats and contract-size conversions in venue adapters. Normalize timestamps to Unix milliseconds and quantities to finite numbers. Omit unavailable optional fields. Resolve venue instrument identifiers before requesting market data when metadata is required. Allow client injection for offline use.

## Acceptance criteria

- Round-trip canonical symbols including Kraken aliases and venue-specific perpetual identifiers.
- Return ascending, bounded candles, 24-hour tickers, base-denominated open interest and mark/index/funding observations.
- Deliver normalized ticker, trade and candle updates with unsubscribe, reconnect notifications and explicit shutdown.
- Ship declarations, CLI help and examples, an MIT license and reproducible tarball and Git installs.

## Test plan

Exercise the public API, raw venue payloads, socket lifecycle, CLI termination and invalid inputs with offline fixtures. Run typecheck, build, offline tests, package installation checks and git diff --check. Provide a separate opt-in public REST smoke suite for reviewers.

## Implementation decisions

Page bounded REST windows in groups of up to 100 intervals and deduplicate by opening time. Use Coinbase Global for migrated linear instruments and aggregate two-hour REST bars for four-hour requests. Each stream subscription owns its SDK connection. Use public trades for bars on feeds without suitable native intervals or reliable volume. These bars restart after reconnect and the README describes their coverage.
