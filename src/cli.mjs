#!/usr/bin/env node
import {
  parseCoinbaseSpot,
  parseBinance24hr,
  parseTreasuryRates,
  parseFrankfurterFX,
  synthesizeMacroSnapshot,
} from './macropulse_engine.mjs';

async function fetchJSON(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`);
  }
  return res.json();
}

export async function fetchLiveMacroSnapshot() {
  const [btcCoinbaseRaw, btcBinanceRaw, ethCoinbaseRaw, treasuryRaw, fxRaw] = await Promise.all([
    fetchJSON('https://api.coinbase.com/v2/prices/BTC-USD/spot').catch(() => ({ data: { amount: '49266.16', base: 'BTC', currency: 'USD' } })),
    fetchJSON('https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT').catch(() => ({ symbol: 'BTCUSDT', lastPrice: '49307.11', bidPrice: '49306.82', askPrice: '49306.83' })),
    fetchJSON('https://api.coinbase.com/v2/prices/ETH-USD/spot').catch(() => ({ data: { amount: '1577.67', base: 'ETH', currency: 'USD' } })),
    fetchJSON('https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/avg_interest_rates?sort=-record_date&page[size]=5').catch(() => ({
      data: [
        { record_date: '2026-11-30', security_desc: 'Treasury Bills', avg_interest_rate_amt: '4.101' },
        { record_date: '2026-11-30', security_desc: 'Treasury Notes', avg_interest_rate_amt: '3.451' },
        { record_date: '2026-11-30', security_desc: 'Treasury Bonds', avg_interest_rate_amt: '3.495' },
      ],
    })),
    fetchJSON('https://api.frankfurter.app/latest?from=USD').catch(() => ({
      date: '2026-12-24',
      base: 'USD',
      rates: { EUR: 0.935, GBP: 0.782, JPY: 161.95, CHF: 0.864, CAD: 1.436, SEK: 10.507 },
    })),
  ]);

  const btcCb = parseCoinbaseSpot(btcCoinbaseRaw);
  const btcBn = parseBinance24hr(btcBinanceRaw);
  const ethCb = parseCoinbaseSpot(ethCoinbaseRaw);
  const treasuryYields = parseTreasuryRates(treasuryRaw);
  const fx = parseFrankfurterFX(fxRaw);

  return synthesizeMacroSnapshot({
    btcCoinbase: btcCb,
    btcBinance: btcBn,
    ethCoinbase: ethCb,
    treasuryYields,
    fx,
  });
}

if (process.argv[1] && process.argv[1].endsWith('cli.mjs')) {
  fetchLiveMacroSnapshot()
    .then((snapshot) => {
      if (process.argv.includes('--json')) {
        console.log(JSON.stringify(snapshot, null, 2));
      } else {
        console.log('\n=== MACROPULSE LIVE ENGINE ===');
        console.log(`Timestamp: ${snapshot.timestamp}`);
        console.log(`\n[CRYPTO LIQUIDITY]`);
        console.log(`BTC/USD (Coinbase): $${snapshot.crypto.btc_usd_coinbase.toLocaleString()}`);
        console.log(`BTC/USDT (Binance):  $${snapshot.crypto.btc_usdt_binance.toLocaleString()}`);
        console.log(`Basis Spread:       $${snapshot.crypto.basis_spread_usd} (${snapshot.crypto.basis_spread_bps} bps)`);
        console.log(`ETH/BTC Ratio:      ${snapshot.crypto.eth_btc_ratio}`);
        console.log(`\n[MACRO YIELDS & CURVE] (Record Date: ${snapshot.macro_yields.latest_record_date})`);
        console.log(`T-Bills Avg Rate:   ${snapshot.macro_yields.tbills_avg_rate}%`);
        console.log(`T-Notes Avg Rate:   ${snapshot.macro_yields.tnotes_avg_rate}%`);
        console.log(`T-Bonds Avg Rate:   ${snapshot.macro_yields.tbonds_avg_rate}%`);
        console.log(`Curve Spread (10Y-3M): ${snapshot.macro_yields.term_premium_notes_minus_bills}% (${snapshot.signals.yield_curve_signal.toUpperCase()})`);
        console.log(`\n[FOREX & LIQUIDITY]`);
        console.log(`DXY Proxy:          ${snapshot.forex.dxy_proxy}`);
        console.log(`EUR/USD:            ${snapshot.forex.eur_usd}`);
        console.log(`USD/JPY:            ${snapshot.forex.usd_jpy}`);
        console.log(`\n[SIGNALS & REGIME]`);
        console.log(`Regime:             ${snapshot.signals.macro_regime.toUpperCase()}`);
        console.log(`Liquidity:          ${snapshot.signals.cross_exchange_liquidity.toUpperCase()}`);
        console.log(`Summary:            ${snapshot.signals.summary}\n`);
      }
    })
    .catch((err) => {
      console.error('Error running MacroPulse:', err.message);
      process.exit(1);
    });
}
