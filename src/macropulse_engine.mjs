/**
 * MacroPulse Core Normalizer & Analytics Engine
 * Ingests live data from Coinbase, Binance, US Treasury Fiscal Data, and ECB/Frankfurter FX.
 * Normalizes multi-asset telemetry and computes cross-asset macro indicators:
 * - Cross-exchange spread & basis (Coinbase vs Binance BTC)
 * - Yield curve inversion metrics (10Y vs 3M/T-Bill spread)
 * - Dollar Index proxy (DXY-proxy from major FX weights)
 * - Macro Liquidity & Volatility indicators
 */

export function parseCoinbaseSpot(json) {
  if (!json?.data?.amount || !json?.data?.base || !json?.data?.currency) {
    throw new Error('Invalid Coinbase response payload');
  }
  const price = parseFloat(json.data.amount);
  if (isNaN(price) || price <= 0) {
    throw new Error(`Invalid Coinbase price amount: ${json.data.amount}`);
  }
  return {
    pair: `${json.data.base}-${json.data.currency}`,
    price,
  };
}

export function parseBinance24hr(json) {
  if (!json?.symbol || json?.lastPrice === undefined) {
    throw new Error('Invalid Binance 24hr ticker payload');
  }
  const price = parseFloat(json.lastPrice);
  const bid = parseFloat(json.bidPrice || '0');
  const ask = parseFloat(json.askPrice || '0');
  const volume = parseFloat(json.volume || '0');
  if (isNaN(price) || price <= 0) {
    throw new Error(`Invalid Binance price: ${json.lastPrice}`);
  }
  return {
    pair: json.symbol,
    price,
    bid,
    ask,
    volume,
  };
}

export function parseTreasuryRates(json) {
  if (!Array.isArray(json?.data)) {
    throw new Error('Invalid Treasury rates payload: missing data array');
  }
  return json.data.map((item) => {
    const rate = parseFloat(item.avg_interest_rate_amt);
    return {
      date: item.record_date,
      securityType: item.security_desc,
      rate: isNaN(rate) ? 0 : rate,
    };
  });
}

export function parseFrankfurterFX(json) {
  if (!json?.rates || typeof json.rates !== 'object') {
    throw new Error('Invalid Frankfurter FX payload');
  }
  return {
    base: json.base || 'USD',
    date: json.date || '',
    rates: json.rates,
  };
}

/**
 * Calculates a DXY proxy index based on major trade weights:
 * EUR (57.6%), JPY (13.6%), GBP (11.9%), CAD (9.1%), SEK (4.2%), CHF (3.6%)
 * Frankfurter rates are USD to Foreign: EUR rate means 1 USD = X EUR (so 1 EUR = 1/X USD).
 */
export function calculateDXYProxy(fxRatesFromUSD) {
  const eurRate = fxRatesFromUSD['EUR'];
  const jpyRate = fxRatesFromUSD['JPY'];
  const gbpRate = fxRatesFromUSD['GBP'];
  const cadRate = fxRatesFromUSD['CAD'];
  const sekRate = fxRatesFromUSD['SEK'];
  const chfRate = fxRatesFromUSD['CHF'];

  if (!eurRate || !jpyRate || !gbpRate || !cadRate || !sekRate || !chfRate) {
    return 100.0; // fallback standard
  }

  // USDX formula uses geometric weighting:
  // 50.14348112 * (EURUSD^-0.576) * (USDJPY^0.136) * (GBPUSD^-0.119) * (USDCAD^0.091) * (USDSEK^0.042) * (USDCHF^0.036)
  // EURUSD = 1 / fxRates['EUR'], GBPUSD = 1 / fxRates['GBP']
  // Therefore (EURUSD^-0.576) = (fxRates['EUR']^0.576)
  const dxy = 50.14348112 *
    Math.pow(eurRate, 0.576) *
    Math.pow(jpyRate, 0.136) *
    Math.pow(gbpRate, 0.119) *
    Math.pow(cadRate, 0.091) *
    Math.pow(sekRate, 0.042) *
    Math.pow(chfRate, 0.036);

  return Math.round(dxy * 100) / 100;
}

export function synthesizeMacroSnapshot(params) {
  const btcCb = params.btcCoinbase.price;
  const btcBn = params.btcBinance.price;
  const basisDiff = btcCb - btcBn;
  const basisBps = Math.round((basisDiff / btcCb) * 10000);
  const ethCb = params.ethCoinbase.price;
  const ethBtc = Math.round((ethCb / btcCb) * 100000) / 100000;

  // Extract yields
  const bills = params.treasuryYields.find(y => y.securityType && y.securityType.includes('Bills'))?.rate || 0;
  const notes = params.treasuryYields.find(y => y.securityType && y.securityType.includes('Notes'))?.rate || 0;
  const bonds = params.treasuryYields.find(y => y.securityType && y.securityType.includes('Bonds'))?.rate || 0;
  const tips = params.treasuryYields.find(y => y.securityType && y.securityType.includes('TIPS'))?.rate || 0;
  const frn = params.treasuryYields.find(y => y.securityType && y.securityType.includes('Floating Rate'))?.rate || 0;
  const date = params.treasuryYields[0]?.date || '';

  const termNotesMinusBills = Math.round((notes - bills) * 1000) / 1000;
  const termBondsMinusBills = Math.round((bonds - bills) * 1000) / 1000;
  const curveInverted = termNotesMinusBills < 0;

  // FX & DXY
  const dxy = calculateDXYProxy(params.fx.rates);
  const eurUsd = params.fx.rates['EUR'] ? Math.round((1 / params.fx.rates['EUR']) * 10000) / 10000 : 0;
  const gbpUsd = params.fx.rates['GBP'] ? Math.round((1 / params.fx.rates['GBP']) * 10000) / 10000 : 0;
  const usdJpy = params.fx.rates['JPY'] || 0;
  const usdChf = params.fx.rates['CHF'] || 0;

  // Signal heuristic
  let yieldCurveSignal = 'normal';
  if (termNotesMinusBills < -0.1) yieldCurveSignal = 'inverted';
  else if (Math.abs(termNotesMinusBills) <= 0.1) yieldCurveSignal = 'flat';

  let crossExchangeLiquidity = 'tight';
  if (Math.abs(basisBps) > 50) crossExchangeLiquidity = 'dislocated';
  else if (Math.abs(basisBps) > 20) crossExchangeLiquidity = 'normal';

  let macroRegime = 'neutral';
  if (curveInverted && dxy > 103) {
    macroRegime = 'risk_off';
  } else if (!curveInverted && dxy < 101 && ethBtc > 0.04) {
    macroRegime = 'risk_on';
  }

  const summary = `MacroPulse Snapshot: BTC $${btcCb.toFixed(2)} (spread ${basisBps} bps vs Binance). 10Y/T-Bill curve ${curveInverted ? 'INVERTED' : 'NORMAL'} (${termNotesMinusBills}%). DXY proxy: ${dxy}. Regime: ${macroRegime}.`;

  return {
    timestamp: new Date().toISOString(),
    crypto: {
      btc_usd_coinbase: btcCb,
      btc_usdt_binance: btcBn,
      basis_spread_usd: Math.round(basisDiff * 100) / 100,
      basis_spread_bps: basisBps,
      eth_usd_coinbase: ethCb,
      eth_btc_ratio: ethBtc,
    },
    macro_yields: {
      latest_record_date: date,
      tbills_avg_rate: bills,
      tnotes_avg_rate: notes,
      tbonds_avg_rate: bonds,
      tips_avg_rate: tips,
      frn_avg_rate: frn,
      term_premium_notes_minus_bills: termNotesMinusBills,
      term_premium_bonds_minus_bills: termBondsMinusBills,
      curve_inverted: curveInverted,
    },
    forex: {
      base: params.fx.base,
      date: params.fx.date,
      eur_usd: eurUsd,
      gbp_usd: gbpUsd,
      usd_jpy: usdJpy,
      usd_chf: usdChf,
      dxy_proxy: dxy,
    },
    signals: {
      macro_regime: macroRegime,
      cross_exchange_liquidity: crossExchangeLiquidity,
      yield_curve_signal: yieldCurveSignal,
      summary,
    },
  };
}
