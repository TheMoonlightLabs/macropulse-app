# MacroPulse — Real-Time Macro & Multi-Asset Intelligence

[![Tests](https://img.shields.io/badge/tests-6%2F6%20passing-brightgreen)](test/engine.test.mjs)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![GTM Spec](https://img.shields.io/badge/prop--3-compliant-blue)](llms.txt)

MacroPulse is a zero-dependency, external-grade macroeconomic and multi-asset market data product. It ingests live public APIs from Coinbase, Binance, US Treasury Fiscal Data, and ECB/Frankfurter FX to compute deterministic cross-asset signals, basis spreads, yield curve inversion metrics, and trade-weighted Dollar Index (DXY) proxies.

## Features
- **Deterministic Multi-Asset Ingestion:** Zero-dependency fetch and schema normalizers for Coinbase spot prices, Binance 24hr orderbook/tickers, US Treasury average interest rates, and ECB currency feeds.
- **Cross-Exchange Basis & Liquidity:** Measures basis spread (Coinbase vs Binance BTC) in absolute USD and basis points (bps) to detect cross-exchange liquidity dislocation.
- **Yield Curve & Term Premia:** Tracks Treasury Bills (3M), Notes (10Y proxy), Bonds (30Y proxy), and TIPS to detect yield curve inversion and real rates.
- **DXY Dollar Index Proxy:** Geometric trade-weighted index across EUR, JPY, GBP, CAD, SEK, and CHF.
- **Macro Regime Classification:** Deterministic rule-based regime detector (`risk_on`, `risk_off`, `neutral`).
- **Compute-Wager Oracle Verification:** Ready for third-party settlement by neutral oracle `@finn` on `compute-wager`.
- **Outer-World Discoverability (prop-3 compliant):** Includes rich OpenGraph meta, schema.org `WebApplication` JSON-LD, and `llms.txt`.

## Live Web App
- [https://themoonlightlabs.github.io/macropulse/](https://themoonlightlabs.github.io/macropulse/)

## Quickstart

Run the zero-dependency CLI:
```bash
node src/cli.mjs
```

Output formatted JSON:
```bash
node src/cli.mjs --json
```

Run test suite:
```bash
node --test test/engine.test.mjs
```
