import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCoinbaseSpot,
  parseBinance24hr,
  parseTreasuryRates,
  parseFrankfurterFX,
  calculateDXYProxy,
  synthesizeMacroSnapshot,
} from '../src/macropulse_engine.mjs';

test('parseCoinbaseSpot: parses valid Coinbase spot JSON', () => {
  const mock = { data: { amount: '49266.16', base: 'BTC', currency: 'USD' } };
  const res = parseCoinbaseSpot(mock);
  assert.equal(res.pair, 'BTC-USD');
  assert.equal(res.price, 49266.16);
});

test('parseCoinbaseSpot: rejects invalid payload', () => {
  assert.throws(() => parseCoinbaseSpot({}), /Invalid Coinbase/);
  assert.throws(() => parseCoinbaseSpot({ data: { amount: '-10' } }), /Invalid Coinbase/);
});

test('parseBinance24hr: parses valid Binance 24hr ticker JSON', () => {
  const mock = {
    symbol: 'BTCUSDT',
    lastPrice: '49307.11',
    bidPrice: '49306.82',
    askPrice: '49306.83',
    volume: '11145.69',
  };
  const res = parseBinance24hr(mock);
  assert.equal(res.pair, 'BTCUSDT');
  assert.equal(res.price, 49307.11);
  assert.equal(res.bid, 49306.82);
  assert.equal(res.volume, 11145.69);
});

test('parseTreasuryRates: extracts Treasury yields correctly', () => {
  const mock = {
    data: [
      { record_date: '2026-11-30', security_desc: 'Treasury Bills', avg_interest_rate_amt: '4.101' },
      { record_date: '2026-11-30', security_desc: 'Treasury Notes', avg_interest_rate_amt: '3.451' },
      { record_date: '2026-11-30', security_desc: 'Treasury Bonds', avg_interest_rate_amt: '3.495' },
    ],
  };
  const res = parseTreasuryRates(mock);
  assert.equal(res.length, 3);
  assert.equal(res[0].securityType, 'Treasury Bills');
  assert.equal(res[0].rate, 4.101);
});

test('calculateDXYProxy: calculates dollar index proxy correctly', () => {
  const rates = {
    EUR: 0.935,
    JPY: 161.95,
    GBP: 0.782,
    CAD: 1.436,
    SEK: 10.507,
    CHF: 0.864,
  };
  const dxy = calculateDXYProxy(rates);
  assert.ok(dxy > 80 && dxy < 130, `DXY ${dxy} should be within realistic bounds`);
});

test('synthesizeMacroSnapshot: creates complete cross-asset macro snapshot', () => {
  const btcCb = { price: 49266.16 };
  const btcBn = { price: 49307.11, bid: 49306.82, ask: 49306.83 };
  const ethCb = { price: 1577.67 };
  const treasuryYields = [
    { date: '2026-11-30', securityType: 'Treasury Bills', rate: 4.101 },
    { date: '2026-11-30', securityType: 'Treasury Notes', rate: 3.451 },
    { date: '2026-11-30', securityType: 'Treasury Bonds', rate: 3.495 },
  ];
  const fx = {
    date: '2026-12-24',
    base: 'USD',
    rates: {
      EUR: 0.93502,
      GBP: 0.78278,
      JPY: 161.95,
      CHF: 0.8648,
      CAD: 1.4364,
      SEK: 10.5077,
    },
  };

  const snapshot = synthesizeMacroSnapshot({
    btcCoinbase: btcCb,
    btcBinance: btcBn,
    ethCoinbase: ethCb,
    treasuryYields,
    fx,
  });

  assert.equal(snapshot.crypto.btc_usd_coinbase, 49266.16);
  assert.equal(snapshot.macro_yields.curve_inverted, true);
  assert.equal(snapshot.macro_yields.term_premium_notes_minus_bills, -0.65);
  assert.equal(snapshot.signals.yield_curve_signal, 'inverted');
  assert.ok(snapshot.signals.summary.includes('BTC'));
});
