import { NextResponse } from 'next/server';

const standardHeaders = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'application/json, text/plain, */*'
};

// 시세 인메모리 캐시 (TTL: 30분)
const historyMemoryCache = new Map();
const HISTORY_CACHE_TTL = 30 * 60 * 1000;

// 야후 파이낸스 일봉 시세 호출 (최대 10년, query1 -> query2 미러 자동 폴백)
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
      const res = await fetch(url, { headers: standardHeaders, signal: AbortSignal.timeout(5000), next: { revalidate: 3600 } });
      if (!res.ok) continue;
      const json = await res.json();
      const result = json?.chart?.result?.[0];
      if (!result) continue;

      const timestamps = result.timestamp || [];
      // 배당 재투자 및 액면분할이 반영된 수정종가(adjclose) 우선 사용, 미제공 시 일반 종가(close) 폴백
      const adjCloses = result.indicators?.adjclose?.[0]?.adjclose || [];
      const rawCloses = result.indicators?.quote?.[0]?.close || [];
      const historyMap = new Map();

      for (let i = 0; i < timestamps.length; i++) {
        const ts = timestamps[i];
        const close = adjCloses[i] ?? rawCloses[i];
        if (!ts || close == null || isNaN(close) || close <= 0) continue;
        const d = new Date(ts * 1000);
        const dateStr = d.toISOString().split('T')[0];
        historyMap.set(dateStr, Number(close.toFixed(2)));
      }

      if (historyMap.size > 0) {
        historyMemoryCache.set(cacheKey, { data: historyMap, timestamp: Date.now() });
        return historyMap;
      }
    } catch (err) {
      console.warn(`[fetchYahooHistory] ${host} 실패 (${symbol}):`, err.message);
    }
  }
  return null;
}

// 네이버 국내 종목 일봉 시세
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
    console.warn(`[fetchNaverDomesticHistory] 실패 (${code}):`, err.message);
    return null;
  }
}

// 피어슨 상관계수 계산 함수
function calculateCorrelation(arrA, arrB) {
  const n = Math.min(arrA.length, arrB.length);
  if (n < 5) return 0;

  let sumA = 0, sumB = 0;
  for (let i = 0; i < n; i++) {
    sumA += arrA[i];
    sumB += arrB[i];
  }
  const meanA = sumA / n;
  const meanB = sumB / n;

  let num = 0, denA = 0, denB = 0;
  for (let i = 0; i < n; i++) {
    const diffA = arrA[i] - meanA;
    const diffB = arrB[i] - meanB;
    num += diffA * diffB;
    denA += diffA * diffA;
    denB += diffB * diffB;
  }

  const den = Math.sqrt(denA * denB);
  if (den === 0) return 0;
  return Number((num / den).toFixed(2));
}

// 직전 거래일 유효 시세(Forward-Fill) 조회 헬퍼 함수
function getPriceOnOrBefore(historyMap, targetDate, fallback = 100) {
  if (!historyMap || historyMap.size === 0) return fallback;
  if (historyMap.has(targetDate)) {
    const val = historyMap.get(targetDate);
    if (val > 0) return val;
  }

  // targetDate 이전 중 가장 최근 거래일 탐색
  const dates = Array.from(historyMap.keys()).sort();
  let latestBefore = null;
  for (let i = 0; i < dates.length; i++) {
    const d = dates[i];
    if (d <= targetDate) {
      const p = historyMap.get(d);
      if (p > 0) latestBefore = p;
    } else {
      break;
    }
  }
  if (latestBefore != null) return latestBefore;

  // targetDate 이전 데이터가 없으면 최초 거래일 시세 반환
  for (let i = 0; i < dates.length; i++) {
    const p = historyMap.get(dates[i]);
    if (p > 0) return p;
  }

  return fallback;
}

export async function POST(request) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: '잘못된 JSON 요청 형식입니다.' }, { status: 400 });
    }
    let {
      portfolio = [],
      initialAmount = 10000000,
      monthlyContribution = 500000,
      period = '5y',
      rebalancing = 'quarterly'
    } = body || {};

    initialAmount = Number(initialAmount);
    monthlyContribution = Number(monthlyContribution);
    if (!Number.isFinite(initialAmount) || initialAmount <= 0) {
      return NextResponse.json({ error: '초기 투자금은 0보다 커야 합니다.' }, { status: 400 });
    }
    if (!Number.isFinite(monthlyContribution) || monthlyContribution < 0) {
      return NextResponse.json({ error: '월 적립금은 0 이상이어야 합니다.' }, { status: 400 });
    }

    if (!Array.isArray(portfolio) || portfolio.length === 0) {
      return NextResponse.json({ error: '포트폴리오 종목을 1개 이상 설정해 주세요.' }, { status: 400 });
    }

    // 1. 야후 range 결정 (Day 0 직전 거래일 보정을 위해 1y/3y/5y는 여유분 포함 조회 후 기간 컷오프 적용)
    const range = period === '1y' ? '2y' : period === '3y' ? '4y' : period === '10y' ? '10y' : period === 'max' ? 'max' : '6y';

    // 2. 환율(KRW=X), 벤치마크(SPY, QQQ), 포트폴리오 종목들 일별 시세 병렬 수집
    const symbolMarketMap = new Map();
    portfolio.forEach(p => {
      if (p.symbol) symbolMarketMap.set(p.symbol, p.market);
    });
    const allSymbols = Array.from(new Set([...portfolio.map(p => p.symbol), 'SPY', 'QQQ', 'KRW=X']));
    const historyMaps = new Map();

    await Promise.all(
      allSymbols.map(async (sym) => {
        const isDomestic = /^\d[0-9A-Z]{5}/i.test(sym) || sym.endsWith('.KS') || sym.endsWith('.KQ');
        let hist = null;

        if (isDomestic) {
          // 국내 종목: 배당 재투자(adjclose) 반영을 위해 Yahoo(.KS/.KQ) 우선 조회 -> 미제공/부족 시 네이버 폴백
          const clean = sym.replace(/\.(KS|KQ)$/i, '');
          const market = (symbolMarketMap.get(sym) || '').toUpperCase();
          const primarySuffix = sym.endsWith('.KQ') || market === 'KOSDAQ' ? 'KQ' : 'KS';
          const fallbackSuffix = primarySuffix === 'KS' ? 'KQ' : 'KS';

          hist = await fetchYahooHistory(`${clean}.${primarySuffix}`, range);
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
        } else {
          // 해외 종목 / 환율 / 지수: 야후 파이낸스 (adjclose 수정종가 기준)
          hist = await fetchYahooHistory(sym, range);
        }

        if (hist && hist.size > 0) {
          historyMaps.set(sym, hist);
        }
      })
    );

    // 환율 데이터 확인 (없을 경우 1,350원 고정 폴백)
    const fxMap = historyMaps.get('KRW=X') || new Map();
    const spyMap = historyMaps.get('SPY') || new Map();
    const qqqMap = historyMaps.get('QQQ') || new Map();

    // 3. 종목별 최초 데이터 시작일 및 거래일 수 분석
    const stockInceptionList = [];
    for (const item of portfolio) {
      const hist = historyMaps.get(item.symbol);
      if (!hist || hist.size === 0) {
        return NextResponse.json({ error: `'${item.name || item.symbol}' 종목의 시세 데이터를 불러올 수 없습니다.` }, { status: 400 });
      }
      const sortedDates = Array.from(hist.keys()).sort();
      const firstDate = sortedDates[0];
      const tradingDays = hist.size;

      stockInceptionList.push({
        symbol: item.symbol,
        name: item.name || item.symbol,
        code: item.code || item.symbol,
        firstDate,
        tradingDays
      });
    }

    // 4. 선택 기간(1y/3y/5y/10y/max) 기준 시작일 계산 및 공통 거래일 리스트 추출 헬퍼 함수
    const getPeriodStartDate = (p) => {
      if (p === 'max') return '2000-01-01';
      const years = p === '1y' ? 1 : p === '3y' ? 3 : p === '5y' ? 5 : p === '10y' ? 10 : 5;
      let maxDateStr = '';
      for (const hist of historyMaps.values()) {
        for (const d of hist.keys()) {
          if (d > maxDateStr) maxDateStr = d;
        }
      }
      const base = maxDateStr ? new Date(`${maxDateStr}T00:00:00Z`) : new Date();
      base.setUTCFullYear(base.getUTCFullYear() - years);
      return base.toISOString().split('T')[0];
    };
    const periodStartDate = getPeriodStartDate(period);

    const getCommonDatesInfo = (portList) => {
      let lDate = periodStartDate;
      let lSym = '';
      let lItem = null;
      portList.forEach(p => {
        const hist = historyMaps.get(p.symbol);
        if (hist) {
          const fDate = Array.from(hist.keys()).sort()[0];
          if (fDate > lDate) {
            lDate = fDate;
            lSym = p.name || p.symbol;
            lItem = p;
          }
        }
      });
      if (spyMap.size > 0) {
        const spyFirst = Array.from(spyMap.keys()).sort()[0];
        if (spyFirst > lDate) lDate = spyFirst;
      }
      if (qqqMap.size > 0) {
        const qqqFirst = Array.from(qqqMap.keys()).sort()[0];
        if (qqqFirst > lDate) lDate = qqqFirst;
      }

      const dSet = new Set();
      portList.forEach(p => {
        const hist = historyMaps.get(p.symbol);
        if (hist) {
          for (const d of hist.keys()) {
            if (d >= lDate) dSet.add(d);
          }
        }
      });
      if (spyMap.size > 0) {
        for (const d of spyMap.keys()) {
          if (d >= lDate) dSet.add(d);
        }
      }
      const limitingCode = lItem ? (lItem.code || lItem.symbol || '') : '';
      const limitingIsDomestic = lItem
        ? (lItem.currency === 'KRW' || /^\d[0-9A-Z]{5}/i.test(limitingCode) || lItem.market === 'KOSPI' || lItem.market === 'KOSDAQ')
        : false;
      return {
        candidateDates: Array.from(dSet).sort(),
        latestInceptionDate: lDate,
        limitingSymbol: lSym,
        limitingCode,
        limitingIsDomestic
      };
    };

    let { candidateDates, latestInceptionDate, limitingSymbol, limitingCode, limitingIsDomestic } = getCommonDatesInfo(portfolio);
    let excludedStocks = [];

    // 상장 기간이 20영업일 미만인 종목 확인
    const shortDaysStocks = stockInceptionList.filter(s => s.tradingDays < 20);

    if (shortDaysStocks.length > 0 || candidateDates.length < 20) {
      // 제외 대상 종목 (자체 거래일 20일 미만 종목 또는 공통 시작일을 촉발한 최근 상장 종목)
      excludedStocks = shortDaysStocks.length > 0
        ? shortDaysStocks
        : stockInceptionList.filter(s => s.firstDate === latestInceptionDate);

      // 문제 종목을 제외한 나머지 유효 종목들
      const remainingPortfolio = portfolio.filter(p => !excludedStocks.some(t => t.symbol === p.symbol));
      const formatTargetLines = (targets) => targets.map((s, idx) => `  ${idx + 1}. ${s.name} : ${s.firstDate}`).join('\n');

      if (remainingPortfolio.length === 0) {
        return NextResponse.json({
          error: `백테스트를 위한 거래일 부족한 종목이 있습니다.\n(최소 20영업일 이상)\n조회 가능한 종목만 적용하겠습니다.\n\n[상장 기간 부족 종목 ( ${excludedStocks.length}개)]\n${formatTargetLines(excludedStocks)}\n\n상장 기간이 부족한 종목을 제외해 주세요.`,
          excludedStocks,
          shortTitle: "거래일이 부족한 종목이 있습니다."
        }, { status: 400 });
      }

      // 나머지 종목들로 비중을 100%로 재조정(normalize)하여 백테스트 계속 진행!
      const validTotalWeight = remainingPortfolio.reduce((sum, p) => sum + (Number(p.weight) || 0), 0);
      portfolio = remainingPortfolio.map(p => ({
        ...p,
        weight: validTotalWeight > 0 ? (p.weight / validTotalWeight) * 100 : (100 / remainingPortfolio.length)
      }));

      // 재조정된 포트폴리오로 공통 시작일 및 거래일 재계산
      const recomputed = getCommonDatesInfo(portfolio);
      candidateDates = recomputed.candidateDates;
      latestInceptionDate = recomputed.latestInceptionDate;
      limitingSymbol = recomputed.limitingSymbol;
      limitingCode = recomputed.limitingCode;
      limitingIsDomestic = recomputed.limitingIsDomestic;

      if (candidateDates.length < 20) {
        return NextResponse.json({
          error: `백테스트를 위한 거래일 부족한 종목이 있습니다.\n(최소 20영업일 이상)\n조회 가능한 종목만 적용하겠습니다.\n\n[상장 기간 부족 종목 ( ${excludedStocks.length}개)]\n${formatTargetLines(excludedStocks)}\n\n상장 기간이 부족한 종목을 제외해 주세요.`,
          excludedStocks,
          shortTitle: "거래일이 부족한 종목이 있습니다."
        }, { status: 400 });
      }
    }

    // 5. 시뮬레이션 변수 초기화
    let currentInvested = initialAmount;

    // 종목별 보유 주식수 초기화
    const shares = {};
    portfolio.forEach(p => { shares[p.symbol] = 0; });
    let spyShares = 0;
    let qqqShares = 0;

    // 환율 고정 시뮬레이션용 (환율 기여도 계산용)
    const fixedFxShares = {};
    portfolio.forEach(p => { fixedFxShares[p.symbol] = 0; });

    // 시작일(Day 0) 매수
    const startDate = candidateDates[0];

    // 활성 시세 Forward-Fill 추적 객체 (휴일 등으로 시세 누락 시 직전 유효 시세 자동 유지)
    const activePrices = {
      fx: getPriceOnOrBefore(fxMap, startDate, 1350),
      spy: getPriceOnOrBefore(spyMap, startDate, 380),
      qqq: getPriceOnOrBefore(qqqMap, startDate, 300)
    };

    portfolio.forEach(p => {
      const hist = historyMaps.get(p.symbol);
      activePrices[p.symbol] = getPriceOnOrBefore(hist, startDate, 10000);
    });

    const initialFx = activePrices.fx;
    let lastFx = initialFx;
    const fixedFxBase = initialFx;

    const isUsdAsset = (p) => p.currency === 'USD' || (p.currency !== 'KRW' && !p.symbol.endsWith('.KS') && !p.symbol.endsWith('.KQ'));

    portfolio.forEach(p => {
      const price = activePrices[p.symbol];
      const allocWon = initialAmount * (p.weight / 100);

      if (isUsdAsset(p)) {
        // 해외: 원화 -> 달러 환전 매수
        const dollarAmount = allocWon / initialFx;
        shares[p.symbol] = dollarAmount / price;
        fixedFxShares[p.symbol] = dollarAmount / price;
      } else {
        // 국내: 원화 그대로 매수
        shares[p.symbol] = allocWon / price;
        fixedFxShares[p.symbol] = allocWon / price;
      }
    });

    const initialSpyPrice = activePrices.spy;
    spyShares = (initialAmount / initialFx) / initialSpyPrice;

    const initialQqqPrice = activePrices.qqq;
    qqqShares = (initialAmount / initialFx) / initialQqqPrice;

    // 6. 일별 시뮬레이션 루프
    const chartSeries = [];
    let peakValue = initialAmount;
    let maxDrawdown = 0;

    let peakSpy = initialAmount;
    let maxSpyDrawdown = 0;

    let peakQqq = initialAmount;
    let maxQqqDrawdown = 0;

    let lastMonth = startDate.slice(0, 7);
    let lastQuarter = Math.floor(parseInt(startDate.slice(5, 7), 10) / 3.1);
    let lastYear = startDate.slice(0, 4);

    const portfolioDailyReturns = [];
    const spyDailyReturns = [];
    const qqqDailyReturns = [];
    let prevPortVal = initialAmount;
    let prevSpyVal = initialAmount;
    let prevQqqVal = initialAmount;
    let twrPort = 1;
    let twrSpy = 1;
    let twrQqq = 1;

    // 연도별 순수 시간가중수익률(TWR) 추적용
    const yearStats = {};

    candidateDates.forEach((date, dayIdx) => {
      const currentYear = date.slice(0, 4);
      if (!yearStats[currentYear]) {
        yearStats[currentYear] = {
          startTwrPort: twrPort,
          endTwrPort: twrPort,
          startTwrSpy: twrSpy,
          endTwrSpy: twrSpy,
          startTwrQqq: twrQqq,
          endTwrQqq: twrQqq
        };
      }
      let cashFlowToday = 0;

      // 시세 및 환율 Forward-Fill 갱신 (오늘 시장이 열렸으면 새 가격, 휴일이면 직전 유효 종가 유지)
      if (fxMap.has(date) && fxMap.get(date) > 0) {
        activePrices.fx = fxMap.get(date);
        lastFx = activePrices.fx;
      }
      if (spyMap.has(date) && spyMap.get(date) > 0) {
        activePrices.spy = spyMap.get(date);
      }
      if (qqqMap.has(date) && qqqMap.get(date) > 0) {
        activePrices.qqq = qqqMap.get(date);
      }
      portfolio.forEach(p => {
        const hist = historyMaps.get(p.symbol);
        if (hist && hist.has(date) && hist.get(date) > 0) {
          activePrices[p.symbol] = hist.get(date);
        }
      });

      const curMonth = date.slice(0, 7);
      const curQuarter = Math.floor(parseInt(date.slice(5, 7), 10) / 3.1);

      // A. 월 적립식 매수 (월이 바뀌는 첫 거래일)
      if (curMonth !== lastMonth && monthlyContribution > 0) {
        currentInvested += monthlyContribution;
        cashFlowToday = monthlyContribution;

        portfolio.forEach(p => {
          const price = activePrices[p.symbol];
          const allocWon = monthlyContribution * (p.weight / 100);

          if (isUsdAsset(p)) {
            const dollarAmount = allocWon / lastFx;
            shares[p.symbol] += dollarAmount / price;
            fixedFxShares[p.symbol] += (allocWon / fixedFxBase) / price;
          } else {
            shares[p.symbol] += allocWon / price;
            fixedFxShares[p.symbol] += allocWon / price;
          }
        });

        const spyPrice = activePrices.spy;
        spyShares += (monthlyContribution / lastFx) / spyPrice;

        const qqqPrice = activePrices.qqq;
        qqqShares += (monthlyContribution / lastFx) / qqqPrice;
      }

      // B. 리밸런싱 실행 (월별 / 분기별 / 연간)
      const isRebalanceDay = (rebalancing === 'quarterly' && curQuarter !== lastQuarter) ||
                             (rebalancing === 'monthly' && curMonth !== lastMonth) ||
                             (rebalancing === 'annually' && currentYear !== lastYear);

      if (isRebalanceDay && rebalancing !== 'none' && chartSeries.length > 0) {
        let totalCurrentWon = 0;
        portfolio.forEach(p => {
          const price = activePrices[p.symbol];
          const isUsd = isUsdAsset(p);
          const wonVal = isUsd ? (shares[p.symbol] * price * lastFx) : (shares[p.symbol] * price);
          totalCurrentWon += wonVal;
        });

        // 비중대로 재배분
        portfolio.forEach(p => {
          const price = activePrices[p.symbol];
          const targetWon = totalCurrentWon * (p.weight / 100);
          const isUsd = isUsdAsset(p);

          if (isUsd) {
            shares[p.symbol] = (targetWon / lastFx) / price;
          } else {
            shares[p.symbol] = targetWon / price;
          }
        });
      }

      lastMonth = curMonth;
      lastQuarter = curQuarter;
      lastYear = currentYear;

      // C. 당일 총 자산 가치 계산
      let totalPortfolioWon = 0;
      let totalFixedFxWon = 0;
      let domesticTotalWon = 0;
      let foreignTotalWon = 0;
      let foreignTotalUsd = 0;

      portfolio.forEach(p => {
        const price = activePrices[p.symbol];
        const isUsd = isUsdAsset(p);

        if (isUsd) {
          const usdVal = shares[p.symbol] * price;
          const wonVal = usdVal * lastFx;
          foreignTotalUsd += usdVal;
          foreignTotalWon += wonVal;
          totalPortfolioWon += wonVal;

          totalFixedFxWon += fixedFxShares[p.symbol] * price * fixedFxBase;
        } else {
          const wonVal = shares[p.symbol] * price;
          domesticTotalWon += wonVal;
          totalPortfolioWon += wonVal;

          totalFixedFxWon += fixedFxShares[p.symbol] * price;
        }
      });

      // 벤치마크 가치 (원화 환산)
      const curSpyPrice = activePrices.spy;
      const curSpyWon = spyShares * curSpyPrice * lastFx;

      const curQqqPrice = activePrices.qqq;
      const curQqqWon = qqqShares * curQqqPrice * lastFx;

      // MDD 계산
      if (totalPortfolioWon > peakValue) peakValue = totalPortfolioWon;
      const portDD = peakValue > 0 ? ((totalPortfolioWon - peakValue) / peakValue) * 100 : 0;
      if (portDD < maxDrawdown) maxDrawdown = portDD;

      if (curSpyWon > peakSpy) peakSpy = curSpyWon;
      const spyDD = peakSpy > 0 ? ((curSpyWon - peakSpy) / peakSpy) * 100 : 0;
      if (spyDD < maxSpyDrawdown) maxSpyDrawdown = spyDD;

      if (curQqqWon > peakQqq) peakQqq = curQqqWon;
      const qqqDD = peakQqq > 0 ? ((curQqqWon - peakQqq) / peakQqq) * 100 : 0;
      if (qqqDD < maxQqqDrawdown) maxQqqDrawdown = qqqDD;

      // 일별 수익률 기록 (당일 적립금 유입분 제외 → 순수 투자 수익률)
      if (dayIdx > 0 && prevPortVal > 0) {
        const portDailyRet = (totalPortfolioWon - cashFlowToday - prevPortVal) / prevPortVal;
        const spyDailyRet = prevSpyVal > 0 ? (curSpyWon - cashFlowToday - prevSpyVal) / prevSpyVal : 0;
        const qqqDailyRet = prevQqqVal > 0 ? (curQqqWon - cashFlowToday - prevQqqVal) / prevQqqVal : 0;
        portfolioDailyReturns.push(portDailyRet);
        spyDailyReturns.push(spyDailyRet);
        qqqDailyReturns.push(qqqDailyRet);
        twrPort *= (1 + portDailyRet);
        twrSpy *= (1 + spyDailyRet);
        twrQqq *= (1 + qqqDailyRet);
      }
      prevPortVal = totalPortfolioWon;
      prevSpyVal = curSpyWon;
      prevQqqVal = curQqqWon;

      // 연도별 끝 TWR 기록
      yearStats[currentYear].endTwrPort = twrPort;
      yearStats[currentYear].endTwrSpy = twrSpy;
      yearStats[currentYear].endTwrQqq = twrQqq;

      chartSeries.push({
        date: date.slice(2), // YY-MM-DD
        fullDate: date,
        portfolio: Math.round(totalPortfolioWon),
        fixedFxPort: Math.round(totalFixedFxWon),
        spy: Math.round(curSpyWon),
        qqq: Math.round(curQqqWon),
        invested: Math.round(currentInvested),
        drawdown: Number(portDD.toFixed(2)),
        domesticWon: Math.round(domesticTotalWon),
        foreignWon: Math.round(foreignTotalWon),
        foreignUsd: Math.round(foreignTotalUsd),
        fxRate: Number(lastFx.toFixed(1))
      });
    });

    const finalDay = chartSeries[chartSeries.length - 1];
    const finalPortWon = finalDay.portfolio;
    const finalInvested = finalDay.invested;
    const netProfit = finalPortWon - finalInvested;
    const totalReturnRate = finalInvested > 0 ? (netProfit / finalInvested) * 100 : 0;

    // 환율 효과 계산
    const fixedFxReturnRate = finalInvested > 0 ? ((finalDay.fixedFxPort - finalInvested) / finalInvested) * 100 : 0;
    const fxImpactPct = Number((totalReturnRate - fixedFxReturnRate).toFixed(1));
    const fxProfitWon = Math.round(finalPortWon - finalDay.fixedFxPort);
    const fxProfitUsd = finalDay.fxRate > 0 ? Number((fxProfitWon / finalDay.fxRate).toFixed(2)) : 0;

    // 벤치마크 최종 수익률
    const spyTotalReturn = finalInvested > 0 ? ((finalDay.spy - finalInvested) / finalInvested) * 100 : 0;
    const qqqTotalReturn = finalInvested > 0 ? ((finalDay.qqq - finalInvested) / finalInvested) * 100 : 0;

    // 샤프 지수 계산 (연환산)
    const N = portfolioDailyReturns.length;
    let dailyVariance = 0;
    const meanDaily = portfolioDailyReturns.reduce((a, b) => a + b, 0) / (N || 1);
    portfolioDailyReturns.forEach(r => {
      dailyVariance += Math.pow(r - meanDaily, 2);
    });
    const dailyStd = Math.sqrt(dailyVariance / ((N - 1) || 1));
    const annualStd = dailyStd * Math.sqrt(252);
    const yearsElapsed = N / 252;
    const cagr = yearsElapsed > 0 ? Math.pow(finalPortWon / initialAmount, 1 / yearsElapsed) - 1 : 0;
    const riskFreeRate = 0.035; // 무위험 금리 3.5%
    const sharpeRatio = annualStd > 0 ? Number(((cagr - riskFreeRate) / annualStd).toFixed(2)) : 1.2;

    // 상관계수 계산
    const rSpy = calculateCorrelation(portfolioDailyReturns, spyDailyReturns);
    const rQqq = calculateCorrelation(portfolioDailyReturns, qqqDailyReturns);

    // 종목 간 상관관계 히트맵 매트릭스 계산 (SPY, QQQ가 포트폴리오에 이미 있으면 중복 방지)
    const matrixSymbols = [...portfolio.map(p => p.symbol)];
    const matrixNames = [...portfolio.map(p => p.name || p.symbol)];

    if (!matrixSymbols.some(s => s === 'SPY' || s.startsWith('SPY.'))) {
      matrixSymbols.push('SPY');
      matrixNames.push('S&P 500');
    }
    if (!matrixSymbols.some(s => s === 'QQQ' || s.startsWith('QQQ.'))) {
      matrixSymbols.push('QQQ');
      matrixNames.push('나스닥 100');
    }

    const correlationMatrix = [];

    // 각 종목의 일별 수익률 추출 (Forward-Fill 반영된 시세 기준)
    const symbolReturnsMap = new Map();
    matrixSymbols.forEach(sym => {
      const hist = sym === 'SPY' ? spyMap : sym === 'QQQ' ? qqqMap : historyMaps.get(sym);
      const returns = [];
      let prevP = getPriceOnOrBefore(hist, candidateDates[0], 100);
      for (let i = 1; i < candidateDates.length; i++) {
        const curP = getPriceOnOrBefore(hist, candidateDates[i], prevP);
        returns.push(prevP > 0 ? (curP - prevP) / prevP : 0);
        prevP = curP;
      }
      symbolReturnsMap.set(sym, returns);
    });

    for (let i = 0; i < matrixSymbols.length; i++) {
      const row = [];
      const symA = matrixSymbols[i];
      const retA = symbolReturnsMap.get(symA) || [];

      for (let j = 0; j < matrixSymbols.length; j++) {
        if (i === j) {
          row.push(1.0);
        } else {
          const symB = matrixSymbols[j];
          const retB = symbolReturnsMap.get(symB) || [];
          row.push(calculateCorrelation(retA, retB));
        }
      }
      correlationMatrix.push({
        symbol: matrixSymbols[i],
        name: matrixNames[i],
        values: row
      });
    }

    // 연도별 3개 막대 수익률 비교 (시간가중수익률 기준)
    const annualReturns = Object.keys(yearStats).map(yr => {
      const s = yearStats[yr];
      const portRet = s.startTwrPort > 0 ? ((s.endTwrPort / s.startTwrPort) - 1) * 100 : 0;
      const spyRet = s.startTwrSpy > 0 ? ((s.endTwrSpy / s.startTwrSpy) - 1) * 100 : 0;
      const qqqRet = s.startTwrQqq > 0 ? ((s.endTwrQqq / s.startTwrQqq) - 1) * 100 : 0;

      return {
        year: yr,
        portfolio: Number(portRet.toFixed(1)),
        spy: Number(spyRet.toFixed(1)),
        qqq: Number(qqqRet.toFixed(1))
      };
    });

    // 화면 차트 렌더링 최적화: 포인트가 너무 많으면(10년치 ~2500일) SVG 곡선 계산과 툴팁 호버 시 굼뜸 현상 발생
    // 재무 지표는 100% 전수 계산되었으며, 프론트엔드 차트용 시리즈만 첫날/마지막날/월말 보존 스마트 다운샘플링 (~600포인트)
    let optimizedChartSeries = chartSeries;
    if (chartSeries.length > 700) {
      const step = Math.ceil(chartSeries.length / 600);
      const sampled = [];
      for (let i = 0; i < chartSeries.length; i++) {
        const isFirst = i === 0;
        const isLast = i === chartSeries.length - 1;
        const isStep = i % step === 0;
        const curDate = chartSeries[i].fullDate;
        const nextDate = i < chartSeries.length - 1 ? chartSeries[i + 1].fullDate : '';
        const isMonthEnd = curDate.slice(0, 7) !== nextDate.slice(0, 7);

        if (isFirst || isLast || isStep || isMonthEnd) {
          sampled.push(chartSeries[i]);
        }
      }
      optimizedChartSeries = sampled;
    }

    return NextResponse.json({
      summary: {
        finalValue: finalPortWon,
        investedCapital: finalInvested,
        netProfit,
        totalReturnRate: Number(totalReturnRate.toFixed(1)),
        domesticWon: finalDay.domesticWon,
        foreignWon: finalDay.foreignWon,
        foreignUsd: finalDay.foreignUsd,
        fxImpactPct,
        fxProfitWon,
        fxProfitUsd,
        maxDrawdown: Number(maxDrawdown.toFixed(1)),
        spyDrawdown: Number(maxSpyDrawdown.toFixed(1)),
        qqqDrawdown: Number(maxQqqDrawdown.toFixed(1)),
        sharpeRatio,
        rSpy,
        rQqq,
        spyTotalReturn: Number(spyTotalReturn.toFixed(1)),
        qqqTotalReturn: Number(qqqTotalReturn.toFixed(1)),
        commonStartDate: candidateDates[0] || latestInceptionDate,
        limitingSymbol,
        limitingCode,
        limitingIsDomestic,
        daysCount: candidateDates.length
      },
      chartSeries: optimizedChartSeries,
      correlationMatrix: {
        labels: matrixNames,
        symbols: matrixSymbols,
        matrix: correlationMatrix
      },
      annualReturns,
      excludedStocks
    });
  } catch (error) {
    console.error('[API/backtest] 에러:', error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
