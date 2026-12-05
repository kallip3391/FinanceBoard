import { NextResponse } from 'next/server';

const standardHeaders = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'application/json, text/plain, */*'
};

const historyMemoryCache = new Map();
const HISTORY_CACHE_TTL = 30 * 60 * 1000;

async function fetchYahooHistory(symbol, range = '5y') {
  const cacheKey = `yahoo_${symbol}_${range}`;
  const cached = historyMemoryCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp < HISTORY_CACHE_TTL)) {
    return cached.data;
  }

  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
  for (const host of hosts) {
    try {
      const query =
        range === 'max'
          ? `period1=0&period2=${Math.floor(Date.now() / 1000)}&interval=1d`
          : `range=${range}&interval=1d`;
      const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?${query}`;
      const res = await fetch(url, {
        headers: standardHeaders,
        signal: AbortSignal.timeout(5000),
        next: { revalidate: 3600 }
      });
      if (!res.ok) continue;
      const json = await res.json();
      const result = json?.chart?.result?.[0];
      if (!result) continue;

      const timestamps = result.timestamp || [];
      const adjCloses = result.indicators?.adjclose?.[0]?.adjclose || [];
      const rawCloses = result.indicators?.quote?.[0]?.close || [];
      const historyMap = new Map();

      for (let i = 0; i < timestamps.length; i++) {
        const ts = timestamps[i];
        const close = adjCloses[i] ?? rawCloses[i];
        if (!ts || close == null || isNaN(close) || close <= 0) continue;
        const dateStr = new Date(ts * 1000).toISOString().split('T')[0];
        historyMap.set(dateStr, Number(close.toFixed(4)));
      }

      if (historyMap.size > 0) {
        historyMemoryCache.set(cacheKey, { data: historyMap, timestamp: Date.now() });
        return historyMap;
      }
    } catch (err) {
      console.warn(`[risk-return][fetchYahooHistory] ${host} 실패 (${symbol}):`, err.message);
    }
  }
  return null;
}

async function fetchNaverDomesticHistory(code, count = 2800) {
  const cleanCode = code.replace(/\.(KS|KQ)$/i, '').trim();
  const cacheKey = `naver_${cleanCode}_${count}`;
  const cached = historyMemoryCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp < HISTORY_CACHE_TTL)) {
    return cached.data;
  }

  try {
    const url = `https://fchart.stock.naver.com/sise.nhn?symbol=${cleanCode}&timeframe=day&count=${count}&requestType=0`;
    const res = await fetch(url, { headers: standardHeaders, signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const xml = await res.text();
    const items = xml.match(/<item data="([^"]+)"/g) || [];
    const historyMap = new Map();

    items.forEach((tag) => {
      const raw = tag.replace('<item data="', '').replace('"', '');
      const parts = raw.split('|');
      const dStr = parts[0];
      const date = `${dStr.slice(0, 4)}-${dStr.slice(4, 6)}-${dStr.slice(6, 8)}`;
      const close = Number(parts[4]);
      if (close > 0) {
        historyMap.set(date, close);
      }
    });

    if (historyMap.size > 0) {
      historyMemoryCache.set(cacheKey, { data: historyMap, timestamp: Date.now() });
    }
    return historyMap;
  } catch (err) {
    console.warn(`[risk-return][fetchNaverDomesticHistory] 실패 (${code}):`, err.message);
    return null;
  }
}

async function fetchStockHistoryMap(stock, range, period) {
  const sym = stock.symbol;
  const isDomestic = /^\d[0-9A-Z]{5}/i.test(sym) || sym.endsWith('.KS') || sym.endsWith('.KQ');
  if (!isDomestic) {
    return fetchYahooHistory(sym, range);
  }

  const clean = sym.replace(/\.(KS|KQ)$/i, '');
  const market = (stock.market || '').toUpperCase();
  const primarySuffix = sym.endsWith('.KQ') || market === 'KOSDAQ' ? 'KQ' : 'KS';
  const fallbackSuffix = primarySuffix === 'KS' ? 'KQ' : 'KS';

  let hist = await fetchYahooHistory(`${clean}.${primarySuffix}`, range);
  if (!hist || hist.size < 50) {
    const altHist = await fetchYahooHistory(`${clean}.${fallbackSuffix}`, range);
    if (altHist && altHist.size >= 50) hist = altHist;
  }
  if (!hist || hist.size < 50) {
    const naverCount = period === 'max' ? 5000 : period === '10y' ? 2800 : 1500;
    const naverHist = await fetchNaverDomesticHistory(sym, naverCount);
    if (naverHist && naverHist.size > (hist?.size || 0)) {
      hist = naverHist;
    }
  }
  return hist;
}

function buildSortedLookup(historyMap) {
  const entries = Array.from(historyMap.entries()).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return {
    dates: entries.map((e) => e[0]),
    values: entries.map((e) => e[1]),
    map: historyMap
  };
}

function getPriceOnOrBefore(lookup, targetDate, fallback = null) {
  if (!lookup || lookup.dates.length === 0) return fallback;
  if (lookup.map.has(targetDate)) {
    const v = lookup.map.get(targetDate);
    if (v > 0) return v;
  }
  const { dates, values } = lookup;
  let lo = 0;
  let hi = dates.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (dates[mid] <= targetDate) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (ans >= 0 && values[ans] > 0) return values[ans];
  return values[0] > 0 ? values[0] : fallback;
}

function isUsdStock(stock) {
  const sym = stock.symbol || '';
  if (stock.currency === 'KRW') return false;
  if (/^\d[0-9A-Z]{5}/i.test(sym) || sym.endsWith('.KS') || sym.endsWith('.KQ')) return false;
  return true;
}

function computeSeriesMetrics(values) {
  if (!values || values.length < 2) {
    return { cagr: 0, volatility: 0, sharpe: 0, mdd: 0, totalReturn: 0 };
  }
  const startVal = values[0];
  const endVal = values[values.length - 1];
  const dailyReturns = [];
  let peak = values[0];
  let maxDrawdown = 0;

  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v > peak) peak = v;
    const dd = peak > 0 ? ((v - peak) / peak) * 100 : 0;
    if (dd < maxDrawdown) maxDrawdown = dd;
    if (i > 0 && values[i - 1] > 0) {
      dailyReturns.push((v - values[i - 1]) / values[i - 1]);
    }
  }

  const n = dailyReturns.length;
  const meanDaily = dailyReturns.reduce((a, b) => a + b, 0) / (n || 1);
  let variance = 0;
  for (let i = 0; i < n; i++) {
    variance += Math.pow(dailyReturns[i] - meanDaily, 2);
  }
  const dailyStd = Math.sqrt(variance / ((n - 1) || 1));
  const annualStd = dailyStd * Math.sqrt(252);
  const years = n / 252;
  const cagrDec = years > 0 && startVal > 0 && endVal > 0 ? Math.pow(endVal / startVal, 1 / years) - 1 : 0;
  const riskFreeRate = 0.035;
  const sharpe = annualStd > 0 ? (cagrDec - riskFreeRate) / annualStd : 0;
  const totalReturn = startVal > 0 ? ((endVal - startVal) / startVal) * 100 : 0;

  return {
    cagr: Number((cagrDec * 100).toFixed(2)),
    volatility: Number((annualStd * 100).toFixed(2)),
    sharpe: Number(sharpe.toFixed(2)),
    mdd: Number(maxDrawdown.toFixed(2)),
    totalReturn: Number(totalReturn.toFixed(2))
  };
}

/**
 * 다중 자산(1~4종목) 월간 리밸런싱 혼합 시뮬레이션
 */
function simulateMultiAssetMix(priceMatrix, dates, weightsPct) {
  const m = priceMatrix.length;
  const n = dates.length;
  if (n < 2 || m === 0) return [1];

  const weights = weightsPct.map((w) => w / 100);
  const shares = new Float64Array(m);
  const series = new Float64Array(n);

  let val = 100;
  for (let k = 0; k < m; k++) {
    shares[k] = weights[k] > 0 ? (val * weights[k]) / priceMatrix[k][0] : 0;
  }
  series[0] = val;
  let lastMonth = dates[0].slice(0, 7);

  for (let i = 1; i < n; i++) {
    val = 0;
    for (let k = 0; k < m; k++) {
      val += shares[k] * priceMatrix[k][i];
    }
    series[i] = val;

    const curMonth = dates[i].slice(0, 7);
    if (curMonth !== lastMonth) {
      lastMonth = curMonth;
      for (let k = 0; k < m; k++) {
        shares[k] = weights[k] > 0 ? (val * weights[k]) / priceMatrix[k][i] : 0;
      }
    }
  }
  return series;
}

/**
 * 종목 수(1~4개)에 따른 페어별 10% 단위 비중 조합 생성 (100:0 ~ 0:100)
 * - 1종목: [[100]]
 * - 2종목: (1,2) 11개
 * - 3종목: (1,2), (1,3), (2,3) 순서 각 11개 (총 33개)
 * - 4종목: (1,2), (1,3), (1,4), (2,3), (2,4), (3,4) 순서 각 11개 (총 66개)
 */
function generatePairwiseCombinations(assetCount, step = 10) {
  if (assetCount <= 1) {
    return [
      {
        weights: [100],
        pairKey: '1',
        pairLabel: '1',
        pairIndices: [0],
        w1: 100,
        w2: 0,
        label: '100'
      }
    ];
  }

  const pairOrder =
    assetCount === 3
      ? [
          [0, 1],
          [1, 2],
          [2, 0]
        ]
      : assetCount === 4
        ? [
            [0, 1],
            [1, 2],
            [2, 3],
            [3, 0],
            [2, 0],
            [3, 1]
          ]
        : (() => {
            const list = [];
            for (let i = 0; i < assetCount; i++) {
              for (let j = i + 1; j < assetCount; j++) {
                list.push([i, j]);
              }
            }
            return list;
          })();

  const results = [];
  for (const [i, j] of pairOrder) {
    const pairKey = `${i + 1}-${j + 1}`;
    const pairLabel = `${i + 1}·${j + 1}`;
    for (let w = 100; w >= 0; w -= step) {
      const w2 = 100 - w;
      const weights = new Array(assetCount).fill(0);
      weights[i] = w;
      weights[j] = w2;
      results.push({
        weights,
        pairKey,
        pairLabel,
        pairIndices: [i, j],
        w1: w,
        w2,
        label: assetCount === 2 ? `${w}:${w2}` : `[${pairLabel}] ${w}:${w2}`
      });
    }
  }
  return results;
}

function getPeriodCutoffDate(latestDate, period) {
  const [y, m, d] = latestDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (period === '1y') dt.setUTCFullYear(dt.getUTCFullYear() - 1);
  else if (period === '3y') dt.setUTCFullYear(dt.getUTCFullYear() - 3);
  else if (period === '5y') dt.setUTCFullYear(dt.getUTCFullYear() - 5);
  else if (period === '10y') dt.setUTCFullYear(dt.getUTCFullYear() - 10);
  else return '1900-01-01';
  return dt.toISOString().split('T')[0];
}

export async function POST(request) {
  try {
    const body = await request.json();
    const {
      period = '5y',
      targetStocks = []
    } = body;

    if (!Array.isArray(targetStocks) || targetStocks.length === 0 || targetStocks.length > 4) {
      return NextResponse.json({ error: '조회대상종목은 1개 이상 최대 4개까지 선택해 주세요.' }, { status: 400 });
    }

    const range =
      period === '1y' ? '2y' :
      period === '3y' ? '4y' :
      period === '5y' ? '6y' :
      period === '10y' ? '10y' : 'max';

    const stockRequests = [...targetStocks];
    const [fxRaw, ...stockMaps] = await Promise.all([
      fetchYahooHistory('KRW=X', range),
      ...stockRequests.map((s) => fetchStockHistoryMap(s, range, period))
    ]);

    for (let i = 0; i < stockRequests.length; i++) {
      if (!stockMaps[i] || stockMaps[i].size < 10) {
        return NextResponse.json(
          { error: `'${stockRequests[i].name || stockRequests[i].symbol}' 종목의 시세 데이터를 불러올 수 없습니다.` },
          { status: 400 }
        );
      }
    }

    const fxLookup = fxRaw && fxRaw.size > 0 ? buildSortedLookup(fxRaw) : null;
    const stockLookups = stockMaps.map(buildSortedLookup);

    // 선택 종목들의 공통 시작일 & 종료일 결정
    let commonStart = '1900-01-01';
    let commonEnd = '9999-12-31';
    stockLookups.forEach((lk) => {
      const first = lk.dates[0];
      const last = lk.dates[lk.dates.length - 1];
      if (first > commonStart) commonStart = first;
      if (last < commonEnd) commonEnd = last;
    });

    const cutoffDate = getPeriodCutoffDate(commonEnd, period);
    const effectiveStart = cutoffDate > commonStart ? cutoffDate : commonStart;

    const dateSet = new Set();
    stockLookups.forEach((lk) => {
      lk.dates.forEach((d) => {
        if (d >= effectiveStart && d <= commonEnd) dateSet.add(d);
      });
    });
    const dates = Array.from(dateSet).sort();

    if (dates.length < 15) {
      return NextResponse.json(
        { error: '선택한 종목들의 공통 거래 기간 데이터가 충분하지 않습니다.' },
        { status: 400 }
      );
    }

    // 원화 환산 가격 시계열 생성
    const stockKrwSeries = stockRequests.map((st, idx) => {
      const lk = stockLookups[idx];
      const usd = isUsdStock(st);
      return dates.map((d) => {
        const rawP = getPriceOnOrBefore(lk, d, 100);
        if (!usd) return rawP;
        const fx = fxLookup ? getPriceOnOrBefore(fxLookup, d, 1350) : 1350;
        return rawP * fx;
      });
    });

    // 혼합 대상 자산 결정 (1~4종목)
    const mixSeriesMatrix = stockKrwSeries;
    const mixAssetNames = targetStocks.map((s) => s.name || s.symbol);
    const mixMode = targetStocks.length >= 2 ? 'multi_targets' : 'single_target';

    const comboDefs = generatePairwiseCombinations(mixSeriesMatrix.length, 10);

    const mixRows = comboDefs.map((combo) => {
      const simSeries = simulateMultiAssetMix(mixSeriesMatrix, dates, combo.weights);
      const metrics = computeSeriesMetrics(simSeries);
      return {
        weights: combo.weights,
        pairKey: combo.pairKey,
        pairLabel: combo.pairLabel,
        pairIndices: combo.pairIndices,
        label: combo.label,
        w1: combo.w1,
        w2: combo.w2,
        ...metrics,
        isMaxSharpe: false,
        isMinVol: false,
        isSingleEndpoint: combo.weights.some((w) => w === 100)
      };
    });

    let maxSharpeIdx = 0;
    let minVolIdx = 0;
    for (let i = 1; i < mixRows.length; i++) {
      if (mixRows[i].sharpe > mixRows[maxSharpeIdx].sharpe) maxSharpeIdx = i;
      if (mixRows[i].volatility < mixRows[minVolIdx].volatility) minVolIdx = i;
    }
    mixRows[maxSharpeIdx].isMaxSharpe = true;
    mixRows[minVolIdx].isMinVol = true;

    return NextResponse.json({
      period,
      startDate: dates[0],
      endDate: dates[dates.length - 1],
      tradingDays: dates.length,
      mixMode,
      mixAssetNames,
      mixLabels: { a: mixAssetNames[0] || '', b: mixAssetNames[1] || '' },
      mixRows,
      defaultSelectedIdx: maxSharpeIdx
    });
  } catch (err) {
    console.error('[risk-return POST] 오류:', err);
    return NextResponse.json(
      { error: '리스크 · 리턴 프로파일 분석 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
