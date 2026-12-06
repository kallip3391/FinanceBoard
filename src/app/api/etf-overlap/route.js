import { NextResponse } from 'next/server';

const standardHeaders = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'application/json, text/plain, */*',
  'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7'
};

// 인메모리 ETF 구성종목 캐시 (TTL: 6시간)
const etfHoldingsCache = new Map();
const HOLDINGS_CACHE_TTL = 6 * 60 * 60 * 1000;

// 야후 파이낸스 Crumb 캐시 (TTL: 30분)
let yahooCrumbCache = { cookie: '', crumb: '', timestamp: 0 };
const CRUMB_TTL = 30 * 60 * 1000;

const ETF_PALETTE = ['#8b5cf6', '#10b981', '#f59e0b'];

const SECTOR_COLOR_MAP = {
  'IT': '#0284c7',
  '커뮤니케이션': '#8b5cf6',
  '경기소비재': '#f59e0b',
  '필수소비재': '#10b981',
  '헬스케어': '#f43f5e',
  '금융': '#0ea5e9',
  '산업재': '#6366f1',
  '에너지': '#ea580c',
  '소재': '#14b8a6',
  '유틸리티': '#84cc16',
  '부동산': '#ec4899',
  '기타': '#64748b'
};

const YAHOO_SECTOR_LABELS = {
  technology: 'IT',
  communication_services: '커뮤니케이션',
  consumer_cyclical: '경기소비재',
  consumer_defensive: '필수소비재',
  healthcare: '헬스케어',
  financial_services: '금융',
  industrials: '산업재',
  energy: '에너지',
  basic_materials: '소재',
  utilities: '유틸리티',
  realestate: '부동산'
};

// 주요 글로벌/국내 대표 종목 섹터 매핑 (빠른 오프라인 매핑)
const KNOWN_TICKER_SECTORS = {
  AAPL: 'IT', MSFT: 'IT', NVDA: 'IT', AVGO: 'IT', ORCL: 'IT', ADBE: 'IT', CRM: 'IT',
  AMD: 'IT', CSCO: 'IT', TXN: 'IT', QCOM: 'IT', INTC: 'IT', IBM: 'IT', INTU: 'IT',
  AMAT: 'IT', MU: 'IT', LRCX: 'IT', KLAC: 'IT', ADI: 'IT', MCHP: 'IT', PANW: 'IT',
  NOW: 'IT', SNPS: 'IT', CDNS: 'IT', PLTR: 'IT', ACN: 'IT', ASML: 'IT', TSM: 'IT',
  '005930': 'IT', '000660': 'IT', '009150': 'IT',
  GOOGL: '커뮤니케이션', GOOG: '커뮤니케이션', META: '커뮤니케이션', NFLX: '커뮤니케이션',
  DIS: '커뮤니케이션', CMCSA: '커뮤니케이션', TMUS: '커뮤니케이션', VZ: '커뮤니케이션', T: '커뮤니케이션',
  '035420': '커뮤니케이션', '035720': '커뮤니케이션',
  AMZN: '경기소비재', TSLA: '경기소비재', HD: '경기소비재', MCD: '경기소비재',
  NKE: '경기소비재', LOW: '경기소비재', SBUX: '경기소비재', BKNG: '경기소비재', TJX: '경기소비재',
  '005380': '경기소비재', '000270': '경기소비재',
  COST: '필수소비재', WMT: '필수소비재', PG: '필수소비재', PEP: '필수소비재',
  KO: '필수소비재', PM: '필수소비재', MO: '필수소비재', KHC: '필수소비재', MDLZ: '필수소비재', CL: '필수소비재',
  LLY: '헬스케어', UNH: '헬스케어', JNJ: '헬스케어', ABBV: '헬스케어', MRK: '헬스케어',
  TMO: '헬스케어', ABT: '헬스케어', AMGN: '헬스케어', PFE: '헬스케어', ISRG: '헬스케어', GILD: '헬스케어',
  '207940': '헬스케어', '068270': '헬스케어',
  'BRK.B': '금융', JPM: '금융', V: '금융', MA: '금융', BAC: '금융', WFC: '금융',
  GS: '금융', MS: '금융', BLK: '금융', AXP: '금융', SCHW: '금융', C: '금융',
  '105560': '금융', '055550': '금융',
  CAT: '산업재', GE: '산업재', HON: '산업재', UNP: '산업재', UPS: '산업재',
  RTX: '산업재', BA: '산업재', LMT: '산업재', DE: '산업재', PAYX: '산업재', FAST: '산업재', ADP: '산업재',
  XOM: '에너지', CVX: '에너지', COP: '에너지', SLB: '에너지', EOG: '에너지',
  LIN: '소재', APD: '소재', SHW: '소재', FCX: '소재', '005490': '소재', '051910': '소재',
  NEE: '유틸리티', DUK: '유틸리티', SO: '유틸리티', AEP: '유틸리티',
  AMT: '부동산', PLD: '부동산', EQIX: '부동산', O: '부동산'
};

function normalizeHoldingKey(rawCode, rawName) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (code) {
    const cleaned = code
      .replace(/\.(O|N|K|A|KS|KQ|US)$/i, '')
      .replace(/_/g, '.')
      .replace(/-/g, '.');
    if (cleaned) return cleaned;
  }
  return String(rawName || '')
    .trim()
    .toUpperCase()
    .replace(/\s+(INC\.?|CORP\.?|CORPORATION|CO\.?|LTD\.?|PLC|CLASS [A-C])$/i, '')
    .replace(/[^A-Z0-9가-힣]/g, '');
}

function inferSector(key, name, fallbackSector = '기타') {
  if (KNOWN_TICKER_SECTORS[key]) return KNOWN_TICKER_SECTORS[key];
  const n = String(name || '').toLowerCase();
  if (/semiconductor|software|tech|apple|microsoft|nvidia|microchip|broadcom|cisco|adobe|oracle|반도체|전자|하이닉스/.test(n)) return 'IT';
  if (/alphabet|google|meta|netflix|telecom|media|통신|네이버|카카오/.test(n)) return '커뮤니케이션';
  if (/amazon|tesla|retail|auto|consumer|현대차|기아/.test(n)) return '경기소비재';
  if (/pepsi|coca|procter|walmart|costco|kraft|food|beverage/.test(n)) return '필수소비재';
  if (/pharma|bio|health|amgen|pfizer|merck|lilly|abbvie|바이오|제약/.test(n)) return '헬스케어';
  if (/bank|financial|jpmorgan|goldman|visa|mastercard|금융|지주|은행|보험/.test(n)) return '금융';
  if (/industrial|aerospace|defense|fastenal|paychex|caterpillar|중공업|항공/.test(n)) return '산업재';
  if (/energy|exxon|chevron|oil|gas|에너지/.test(n)) return '에너지';
  if (/utility|electric|power|전력|가스/.test(n)) return '유틸리티';
  if (/reit|real estate|property/.test(n)) return '부동산';
  return fallbackSector;
}

async function getYahooCrumb() {
  if (yahooCrumbCache.crumb && Date.now() - yahooCrumbCache.timestamp < CRUMB_TTL) {
    return yahooCrumbCache;
  }
  try {
    const cRes = await fetch('https://fc.yahoo.com', {
      headers: standardHeaders,
      signal: AbortSignal.timeout(4000)
    });
    const setCookie = cRes.headers.get('set-cookie') || '';
    const cookie = setCookie.split(';')[0] || '';
    const crRes = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', {
      headers: { ...standardHeaders, Cookie: cookie },
      signal: AbortSignal.timeout(4000)
    });
    const crumb = (await crRes.text()).trim();
    if (crumb && !crumb.includes('<')) {
      yahooCrumbCache = { cookie, crumb, timestamp: Date.now() };
      return yahooCrumbCache;
    }
  } catch (e) {
    console.warn('[etf-overlap] Yahoo crumb failed:', e.message);
  }
  return { cookie: '', crumb: '', timestamp: 0 };
}

async function fetchDomesticEtfHoldings(etfInput) {
  const cleanCode = String(etfInput.code || etfInput.symbol || '')
    .replace(/\.(KS|KQ)$/i, '')
    .trim();
  const cacheKey = `DOM_${cleanCode}`;
  const cached = etfHoldingsCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < HOLDINGS_CACHE_TTL) {
    return cached.data;
  }

  // 1. 네이버 통합 정보 (종목명 확인) + 구성종목 전체 페이징 병렬/순차 조회
  const intPromise = fetch(`https://m.stock.naver.com/api/stock/${cleanCode}/integration`, {
    headers: { ...standardHeaders, Referer: 'https://m.stock.naver.com/' },
    signal: AbortSignal.timeout(4000)
  }).then(r => (r.ok ? r.json() : null)).catch(() => null);

  const holdingsMap = new Map();
  let totalCount = 0;
  let cursor = '';
  let page = 0;
  const MAX_PAGES = 60; // 최대 600종목

  while (page < MAX_PAGES) {
    const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    const res = await fetch(`https://m.stock.naver.com/api/etf/${cleanCode}/constituent${qs}`, {
      headers: { ...standardHeaders, Referer: 'https://m.stock.naver.com/' },
      signal: AbortSignal.timeout(3500)
    });
    if (!res.ok) break;
    const json = await res.json();
    if (!totalCount && json.totalCount) totalCount = Number(json.totalCount) || 0;

    const list = Array.isArray(json.result) ? json.result : [];
    for (const row of list) {
      const weight = Number(row.constituentWeight);
      if (!Number.isFinite(weight) || weight <= 0) continue;
      const key = normalizeHoldingKey(row.reutersCode, row.itemName);
      if (!key) continue;

      const existing = holdingsMap.get(key);
      if (existing) {
        existing.weight += weight;
      } else {
        holdingsMap.set(key, {
          key,
          code: key,
          name: row.itemName || key,
          weight,
          sector: inferSector(key, row.itemName)
        });
      }
    }

    if (!json.hasNext || !json.nextCursor || list.length === 0) break;
    cursor = json.nextCursor;
    page += 1;
  }

  const intJson = await intPromise;
  const holdings = Array.from(holdingsMap.values()).sort((a, b) => b.weight - a.weight);

  const result = {
    code: cleanCode,
    symbol: etfInput.symbol || `${cleanCode}.KS`,
    name: etfInput.name || intJson?.stockName || cleanCode,
    isDom: true,
    totalHoldings: totalCount || holdings.length,
    holdings,
    yahooSectors: null
  };

  if (holdings.length > 0) {
    etfHoldingsCache.set(cacheKey, { data: result, timestamp: Date.now() });
  }
  return result;
}

async function fetchOverseasEtfHoldings(etfInput) {
  const symbol = String(etfInput.symbol || etfInput.code || '').trim().toUpperCase();
  const cacheKey = `OVR_${symbol}`;
  const cached = etfHoldingsCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < HOLDINGS_CACHE_TTL) {
    return cached.data;
  }

  const slug = symbol.toLowerCase().replace(/\./g, '-');

  // 1. StockAnalysis (상위 25개 + 전체 종목 수) & Yahoo Crumb quoteSummary (상위 10개 + 11개 섹터 비중) 병렬 호출
  const saPromise = fetch(`https://stockanalysis.com/etf/${encodeURIComponent(slug)}/holdings/`, {
    headers: standardHeaders,
    signal: AbortSignal.timeout(5000)
  }).then(async (res) => {
    if (!res.ok) return null;
    const html = await res.text();
    const parsed = [];
    const regex = /<td[^>]*>\s*(?:<!--[^>]*-->)*\s*<a href="\/stocks\/([^/]+)\/">([^<]+)<\/a>[\s\S]*?<td[^>]*>([^<]+)<\/td>[\s\S]*?<td[^>]*>([\d.]+)%/g;
    let m;
    while ((m = regex.exec(html)) !== null) {
      const rawSym = m[2].trim();
      const name = m[3].trim();
      const weight = Number(m[4]);
      if (!Number.isFinite(weight) || weight <= 0) continue;
      const key = normalizeHoldingKey(rawSym, name);
      parsed.push({
        key,
        code: key,
        name,
        weight,
        sector: inferSector(key, name)
      });
    }
    let totalHoldings = parsed.length;
    const countMatch = html.match(/Holdings<\/div>\s*<div[^>]*>([\d,]+)<\/div>/i) ||
      html.match(/Total Holdings[^0-9]*([\d,]+)/i);
    if (countMatch) {
      const n = Number(countMatch[1].replace(/,/g, ''));
      if (Number.isFinite(n) && n > totalHoldings) totalHoldings = n;
    }
    return { holdings: parsed, totalHoldings };
  }).catch(() => null);

  const yahooPromise = (async () => {
    const { cookie, crumb } = await getYahooCrumb();
    if (!crumb) return null;
    const url = `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=topHoldings,fundProfile,price&crumb=${encodeURIComponent(crumb)}`;
    const res = await fetch(url, {
      headers: { ...standardHeaders, Cookie: cookie },
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.quoteSummary?.result?.[0] || null;
  })().catch(() => null);

  const [saData, yhData] = await Promise.all([saPromise, yahooPromise]);

  const holdingsMap = new Map();
  if (saData?.holdings?.length) {
    for (const h of saData.holdings) {
      holdingsMap.set(h.key, h);
    }
  }

  const yhHoldings = yhData?.topHoldings?.holdings || [];
  for (const h of yhHoldings) {
    const rawPct = Number(h.holdingPercent?.raw);
    if (!Number.isFinite(rawPct) || rawPct <= 0) continue;
    const weight = Number((rawPct * 100).toFixed(2));
    const key = normalizeHoldingKey(h.symbol, h.holdingName);
    if (!key) continue;
    if (!holdingsMap.has(key)) {
      holdingsMap.set(key, {
        key,
        code: key,
        name: h.holdingName || key,
        weight,
        sector: inferSector(key, h.holdingName)
      });
    }
  }

  let yahooSectors = null;
  const sw = yhData?.topHoldings?.sectorWeightings || [];
  if (sw.length > 0) {
    yahooSectors = {};
    for (const entry of sw) {
      for (const [k, v] of Object.entries(entry)) {
        const label = YAHOO_SECTOR_LABELS[k];
        const pct = Number(v?.raw) * 100;
        if (label && Number.isFinite(pct) && pct > 0) {
          yahooSectors[label] = (yahooSectors[label] || 0) + pct;
        }
      }
    }
  }

  const holdings = Array.from(holdingsMap.values()).sort((a, b) => b.weight - a.weight);
  const resolvedName = etfInput.name || yhData?.price?.longName || yhData?.price?.shortName || symbol;
  const quoteType = String(yhData?.price?.quoteType || '').toUpperCase();
  const isIndividualStock = Boolean(quoteType && quoteType !== 'ETF');
  const bondPos = Number(yhData?.topHoldings?.bondPosition?.raw);
  const categoryName = String(yhData?.fundProfile?.categoryName || '');
  const isBondOrNonEquity = Boolean(
    (Number.isFinite(bondPos) && bondPos > 0.5) ||
    /bond|treasury|government|fixed income|credit|high yield|municipal|commodity|gold|silver|채권|국채|금현물|원자재/i.test(
      `${categoryName} ${resolvedName}`
    )
  );

  const result = {
    code: symbol,
    symbol,
    name: resolvedName,
    isDom: false,
    isIndividualStock,
    isBondOrNonEquity,
    totalHoldings: saData?.totalHoldings || holdings.length,
    holdings,
    yahooSectors
  };

  if (holdings.length > 0 || yahooSectors) {
    etfHoldingsCache.set(cacheKey, { data: result, timestamp: Date.now() });
  }
  return result;
}

export async function POST(request) {
  try {
    const body = await request.json();
    const rawEtfs = Array.isArray(body?.etfs) ? body.etfs.slice(0, 3) : [];

    if (rawEtfs.length < 2) {
      return NextResponse.json(
        { error: '최소 2개 이상의 ETF를 선택해 주세요.' },
        { status: 400 }
      );
    }

    // 1. 각 ETF 구성종목 병렬 조회
    const etfResults = await Promise.all(
      rawEtfs.map(async (item, idx) => {
        const isDom = Boolean(
          item.isDom ||
          item.currency === 'KRW' ||
          /^\d[0-9A-Z]{5}$/i.test(String(item.code || '')) ||
          String(item.symbol || '').endsWith('.KS') ||
          String(item.symbol || '').endsWith('.KQ')
        );
        const data = isDom
          ? await fetchDomesticEtfHoldings(item)
          : await fetchOverseasEtfHoldings(item);
        return {
          ...data,
          color: item.color || ETF_PALETTE[idx % ETF_PALETTE.length]
        };
      })
    );

    const emptyEtf = etfResults.find(e => !e.holdings || e.holdings.length === 0);
    if (emptyEtf) {
      const label = emptyEtf.name || emptyEtf.code;
      const isNonEquity = Boolean(
        emptyEtf.isBondOrNonEquity ||
        /bond|treasury|government|fixed income|credit|high yield|municipal|commodity|gold|silver|채권|국채|금현물|원자재/i.test(
          label
        )
      );
      return NextResponse.json(
        {
          error: emptyEtf.isIndividualStock
            ? `'${label}'은(는) 개별 종목으로, ETF 구성종목 비교를 지원하지 않습니다.`
            : isNonEquity
            ? `'${label}'은(는) 채권·원자재 등 비주식형 ETF로, 주식 구성종목 비교를 지원하지 않습니다.`
            : `'${label}' ETF의 구성종목 데이터를 불러올 수 없습니다. (비주식형 ETF이거나 보유종목 데이터가 제공되지 않습니다.)`
        },
        { status: 400 }
      );
    }

    const n = etfResults.length;

    // 2. 전체 종목 유니버스 합집합 맵 구성
    const universeMap = new Map();
    etfResults.forEach((etf, idx) => {
      for (const h of etf.holdings) {
        let entry = universeMap.get(h.key);
        if (!entry) {
          entry = {
            key: h.key,
            code: h.code,
            name: h.name,
            sector: h.sector || '기타',
            weights: Array(n).fill(0)
          };
          universeMap.set(h.key, entry);
        }
        entry.weights[idx] += h.weight;
        if (entry.sector === '기타' && h.sector && h.sector !== '기타') {
          entry.sector = h.sector;
        }
      }
    });

    const universe = Array.from(universeMap.values());

    // 3. 쌍별(Pairwise) 중복 계산
    const pairOverlap = (i, j) => {
      let wSum = 0;
      let count = 0;
      for (const u of universe) {
        if (u.weights[i] > 0 && u.weights[j] > 0) {
          wSum += Math.min(u.weights[i], u.weights[j]);
          count += 1;
        }
      }
      return {
        pct: Number(wSum.toFixed(1)),
        count
      };
    };

    // 4. ETF별 중복 vs 고유 비중 (각 종목에 대해 타 ETF와 겹치는 최대 비중 합산)
    const getEtfLabel = (etf) => (etf.isDom ? (etf.name || etf.code) : etf.code);
    const uniqueSplit = etfResults.map((etf, i) => {
      let ovSum = 0;
      for (const u of universe) {
        const wi = u.weights[i];
        if (wi <= 0) continue;
        let maxOther = 0;
        for (let j = 0; j < n; j++) {
          if (i !== j && u.weights[j] > maxOther) maxOther = u.weights[j];
        }
        if (maxOther > 0) {
          ovSum += Math.min(wi, maxOther);
        }
      }
      const overlapPct = Number(Math.min(100, ovSum).toFixed(1));
      const uniquePct = Number(Math.max(0, 100 - overlapPct).toFixed(1));
      return {
        code: etf.code,
        label: getEtfLabel(etf),
        overlapPct,
        uniquePct,
        color: etf.color
      };
    });

    // 5. 교집합 및 중복 종목 테이블 계산
    let allCommonCount = 0;
    let allCommonWeight = 0;
    let twoOnlyCount = 0;
    const soloCounts = Array(n).fill(0);
    const overlappingRows = [];

    for (const u of universe) {
      const holders = u.weights.filter(w => w > 0).length;
      if (holders === n) {
        allCommonCount += 1;
        allCommonWeight += Math.min(...u.weights);
      } else if (holders >= 2) {
        twoOnlyCount += 1;
      } else if (holders === 1) {
        const idx = u.weights.findIndex(w => w > 0);
        if (idx >= 0) soloCounts[idx] += 1;
      }

      if (holders >= 2) {
        // 2종목 이상 겹치는 경우: 모두 보유 시 min, 일부(2종목)만 보유 시 겹치는 쌍의 min
        let ov = 0;
        if (holders === n) {
          ov = Math.min(...u.weights);
        } else {
          const nonZero = u.weights.filter(w => w > 0);
          ov = Math.min(...nonZero);
        }
        overlappingRows.push({
          name: u.name,
          code: u.code,
          w: u.weights.map(v => Number(v.toFixed(2))),
          ov: Number(ov.toFixed(2)),
          sector: u.sector
        });
      }
    }

    overlappingRows.sort((a, b) => b.ov - a.ov);
    const top10Rows = overlappingRows.slice(0, 10);
    const top10OverlapSum = Number(
      top10Rows.reduce((acc, r) => acc + r.ov, 0).toFixed(1)
    );

    // 6. 주요 중복 섹터 분포 (상위 6개)
    const sectorMap = new Map();
    for (const r of overlappingRows) {
      const sec = r.sector || '기타';
      sectorMap.set(sec, (sectorMap.get(sec) || 0) + r.ov);
    }
    const sectors = Array.from(sectorMap.entries())
      .map(([name, pct]) => ({
        name,
        pct: Number(pct.toFixed(1)),
        color: SECTOR_COLOR_MAP[name] || '#64748b'
      }))
      .filter(s => s.pct > 0)
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 6);

    // 7. 벤 다이어그램 및 요약 KPI 조합
    const hasDom = etfResults.some(e => e.isDom);
    const hasOvr = etfResults.some(e => !e.isDom);
    const scopeLabel = hasDom && hasOvr
      ? '국내 · 해외 통합 티커매칭'
      : n === 3
        ? '3종목 쌍별 + 교집합 분석'
        : '전체 구성종목 가중 비교';

    let venn = null;
    let venn3 = null;
    let dist = [];
    let overallOverlapPct = 0;
    let displayOverlapCount = overlappingRows.length;

    if (n === 2) {
      const p12 = pairOverlap(0, 1);
      overallOverlapPct = p12.pct;
      displayOverlapCount = p12.count;
      const e1 = etfResults[0];
      const e2 = etfResults[1];
      const e1OnlyCount = Math.max(0, e1.totalHoldings - p12.count);
      const e2OnlyCount = Math.max(0, e2.totalHoldings - p12.count);
      const leftOnlyPct = Number(Math.max(0, 100 - p12.pct).toFixed(1));
      const rightOnlyPct = Number(Math.max(0, 100 - p12.pct).toFixed(1));

      venn = {
        leftOnly: `${leftOnlyPct}%`,
        overlap: `${p12.pct}%`,
        rightOnly: `${rightOnlyPct}%`,
        leftCount: `${e1OnlyCount}종목`,
        overlapCount: `${p12.count}종목`,
        rightCount: `${e2OnlyCount}종목`
      };
      dist = [
        { label: `${getEtfLabel(e1)} 단독`, val: `${e1OnlyCount}종목`, color: e1.color },
        { label: '양쪽 공통 중복', val: `${p12.count}종목`, color: '#0f766e' },
        { label: `${getEtfLabel(e2)} 단독`, val: `${e2OnlyCount}종목`, color: e2.color }
      ];
    } else {
      const p12 = pairOverlap(0, 1);
      const p13 = pairOverlap(0, 2);
      const p23 = pairOverlap(1, 2);
      const centerPct = Number(allCommonWeight.toFixed(1));
      overallOverlapPct = centerPct;
      displayOverlapCount = allCommonCount > 0 ? allCommonCount : twoOnlyCount;

      venn3 = {
        p12: `${p12.pct}%`,
        p13: `${p13.pct}%`,
        p23: `${p23.pct}%`,
        center: `${centerPct}%`,
        solo: etfResults.map((_, idx) => ({
          pct: `${uniqueSplit[idx]?.uniquePct ?? 0}%`,
          count: `${soloCounts[idx] ?? 0}종목`
        }))
      };

      const totalSolo = soloCounts.reduce((a, b) => a + b, 0);
      dist = [
        { label: '3종목 모두 공통', val: `${allCommonCount}종목`, color: allCommonCount === 0 ? '#94a3b8' : '#0f766e' },
        { label: '2종목 일부 중복', val: `${twoOnlyCount}종목`, color: '#0284c7' },
        { label: '1종목 단독 고유', val: `${totalSolo}종목`, color: '#475569' }
      ];
    }

    let diversificationLevel = '분산 양호';
    let levelHex = '#059669';
    if (n === 3 && allCommonCount === 0 && twoOnlyCount > 0) {
      diversificationLevel = '부분 중복';
      levelHex = '#0284c7';
    } else if (overallOverlapPct >= 40) {
      diversificationLevel = '중복 높음';
      levelHex = '#d97706';
    } else if (overallOverlapPct >= 15) {
      diversificationLevel = '보통';
      levelHex = '#0284c7';
    } else if (overlappingRows.length === 0) {
      diversificationLevel = '완전 분산';
      levelHex = '#059669';
    }

    const maxStockRow = top10Rows[0];
    const maxSectorRow = sectors[0];
    const extraCount = Math.max(0, overlappingRows.length - top10Rows.length);
    const extraSum = Number(
      overlappingRows.slice(10).reduce((acc, r) => acc + r.ov, 0).toFixed(1)
    );

    const extraBadge = overlappingRows.length === 0
      ? '공통으로 중복되는 구성종목이 없습니다'
      : extraCount > 0
        ? `전체 ${overlappingRows.length}개 중 상위 10개 표시 (+${extraCount}종목 합계 ${extraSum}%)`
        : `전체 중복 ${overlappingRows.length}개 표시`;

    return NextResponse.json({
      etfs: etfResults.map(e => ({
        code: e.code,
        label: getEtfLabel(e),
        symbol: e.symbol,
        name: e.name,
        isDom: e.isDom,
        totalHoldings: e.totalHoldings,
        fetchedCount: e.holdings.length,
        color: e.color
      })),
      summary: {
        badge: etfResults.map(getEtfLabel).join(' · '),
        scope: scopeLabel,
        overlap: `${overallOverlapPct}%`,
        count: `${displayOverlapCount}종목`,
        top10: `${top10OverlapSum}%`,
        level: diversificationLevel,
        levelHex,
        maxStock: maxStockRow ? `${maxStockRow.code} (${maxStockRow.ov.toFixed(2)}%)` : '-',
        maxSector: maxSectorRow ? `${maxSectorRow.name} (${maxSectorRow.pct}%)` : '-',
        extraBadge
      },
      venn,
      venn3,
      dist,
      uniqueSplit,
      sectors,
      rows: top10Rows
    });
  } catch (error) {
    console.error('[API/etf-overlap] 에러:', error);
    return NextResponse.json(
      { error: error.message || 'ETF 중복 분석 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
