import zlib from 'zlib';
import { createClient } from '@supabase/supabase-js';
import { supabase as publicSupabase } from './supabase.js';

const SEC_HEADERS = {
  'User-Agent': 'FinanceBoard/1.0 (contact@financeboard.app)',
  'Accept': 'application/json, application/xml, text/xml, */*'
};

// SEC 전체 펀드/ETF 티커 인덱스 캐시 (TTL: 24시간) + 동시 호출 중복 방지
let secMfIndexCache = { map: null, timestamp: 0 };
let secMfIndexPromise = null;
const SEC_MF_TTL = 24 * 60 * 60 * 1000;

async function fetchWithSecRetry(url, timeoutMs = 10000) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers: SEC_HEADERS,
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (res.ok) return res;
      if (attempt === 0 && (res.status === 429 || res.status === 503 || res.status >= 500)) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      return res;
    } catch (e) {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      throw e;
    }
  }
  return null;
}

const standardHeaders = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'application/json, text/plain, */*',
  'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7'
};

// 인메모리 ETF 구성종목 캐시 (TTL: 6시간)
const etfHoldingsCache = new Map();
const HOLDINGS_CACHE_TTL = 6 * 60 * 60 * 1000;
// DB 캐시 TTL (7일: 매주 일요일 새벽 CRON 배치 주기)
const DB_CACHE_TTL = 7 * 24 * 60 * 60 * 1000;

// 야후 파이낸스 Crumb 캐시 (TTL: 30분)
let yahooCrumbCache = { cookie: '', crumb: '', timestamp: 0 };
const CRUMB_TTL = 30 * 60 * 1000;

export const SECTOR_COLOR_MAP = {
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

let serverSupabaseClient = null;

/**
 * RLS가 활성화된 etf_holdings_cache 테이블에 서버 라우트/CRON이 안전하게 읽고 쓸 수 있도록
 * SUPABASE_SERVICE_ROLE_KEY가 있으면 서비스 롤 클라이언트를 반환하고, 없으면 기본 클라이언트로 폴백합니다.
 */
export function getServerSupabase() {
  if (serverSupabaseClient) return serverSupabaseClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && serviceKey) {
    serverSupabaseClient = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });
    return serverSupabaseClient;
  }
  return publicSupabase;
}

export function normalizeHoldingKey(rawCode, rawName) {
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

export function normalizeCompanyName(rawName) {
  return String(rawName || '')
    .toUpperCase()
    .replace(/\b(INC\.?|CORP\.?|CORPORATION|CO\.?|COMPANY|LTD\.?|LIMITED|PLC|N\.?V\.?|S\.?A\.?|HOLDINGS?|GROUP|CLASS [A-C]|CL [A-C]|COM|ORD|SHS)\b/g, ' ')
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
    const res1 = await fetch('https://fc.yahoo.com', {
      headers: standardHeaders,
      redirect: 'manual',
      signal: AbortSignal.timeout(4000)
    });
    const setCookies = typeof res1.headers.getSetCookie === 'function'
      ? res1.headers.getSetCookie()
      : [res1.headers.get('set-cookie')].filter(Boolean);
    const cookie = setCookies.map(c => c.split(';')[0]).join('; ');
    if (!cookie) return { cookie: '', crumb: '' };

    const res2 = await fetch('https://query2.finance.yahoo.com/v1/test/getcrumb', {
      headers: { ...standardHeaders, Cookie: cookie },
      signal: AbortSignal.timeout(4000)
    });
    if (!res2.ok) return { cookie: '', crumb: '' };
    const crumb = (await res2.text()).trim();
    if (!crumb || crumb.includes('<html')) return { cookie: '', crumb: '' };

    yahooCrumbCache = { cookie, crumb, timestamp: Date.now() };
    return yahooCrumbCache;
  } catch {
    return { cookie: '', crumb: '' };
  }
}

function resolveDomesticProxyTicker(baseIndexName, etfName) {
  const combined = `${baseIndexName || ''} ${etfName || ''}`;
  // 레버리지/인버스/선물/커버드콜/액티브/TRS 등 파생·액티브형은 단순 지수 복제로 대체하지 않음
  if (/레버리지|인버스|곱버스|선물|커버드콜|액티브|타겟|프리미엄|trs|2x|3x|inverse|leverage|covered|active/i.test(combined)) {
    return null;
  }
  if (/s&p\s*500/i.test(combined)) return 'SPY';
  if (/nasdaq[\s-]*100|나스닥\s*100/i.test(combined)) return 'QQQ';
  if (/dow\s*jones.*dividend\s*100|미국배당다우존스/i.test(combined)) return 'SCHD';
  return null;
}

async function fetchWiseReportDomesticHoldings(cleanCode) {
  try {
    const res = await fetch(`https://navercomp.wisereport.co.kr/v2/ETF/index.aspx?cmp_cd=${encodeURIComponent(cleanCode)}`, {
      headers: {
        ...standardHeaders,
        Referer: `https://finance.naver.com/item/coinfo.naver?code=${cleanCode}`
      },
      signal: AbortSignal.timeout(7000)
    });
    if (!res.ok) return null;
    const html = await res.text();

    let summaryData = null;
    const summaryMatch = html.match(/var summary_data\s*=\s*(\{[\s\S]*?\});/);
    if (summaryMatch) {
      try {
        summaryData = JSON.parse(summaryMatch[1]);
      } catch {
        summaryData = null;
      }
    }

    let cuData = null;
    const cuMatch = html.match(/var CU_data\s*=\s*(\{[\s\S]*?\});/);
    if (cuMatch) {
      try {
        cuData = JSON.parse(cuMatch[1]);
      } catch {
        cuData = null;
      }
    }

    return { summaryData, cuData };
  } catch {
    return null;
  }
}

async function fetchDomesticEtfHoldings(etfInput, bypassMemoryCache = false) {
  const cleanCode = String(etfInput.code || etfInput.symbol || '').replace(/\.(KS|KQ)$/i, '').trim();
  const cacheKey = `DOM_${cleanCode}`;
  if (!bypassMemoryCache) {
    const cached = etfHoldingsCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < HOLDINGS_CACHE_TTL) {
      return cached.data;
    }
  }

  const intPromise = fetch(`https://m.stock.naver.com/api/stock/${cleanCode}/integration`, {
    headers: standardHeaders,
    signal: AbortSignal.timeout(5000)
  }).then(r => (r.ok ? r.json() : null)).catch(() => null);

  const holdingsMap = new Map();
  let totalCount = 0;
  let page = 1;
  const pageSize = 50;

  while (page <= 10) {
    const res = await fetch(
      `https://m.stock.naver.com/api/stock/${cleanCode}/etfPortfolio?page=${page}&pageSize=${pageSize}`,
      { headers: standardHeaders, signal: AbortSignal.timeout(5000) }
    ).catch(() => null);
    if (!res || !res.ok) break;
    const data = await res.json().catch(() => null);
    if (!data) break;

    if (page === 1 && typeof data.totalCount === 'number') {
      totalCount = data.totalCount;
    }
    const items = Array.isArray(data.items) ? data.items : [];
    if (items.length === 0) break;

    for (const item of items) {
      const name = String(item.stockName || '').trim();
      const rawCode = String(item.stockCode || '').trim();
      const weight = Number(item.weight);
      if (!name || !Number.isFinite(weight) || weight <= 0) continue;

      const key = normalizeHoldingKey(rawCode, name);
      if (!key) continue;

      const existing = holdingsMap.get(key);
      if (existing) {
        existing.weight = Number((existing.weight + weight).toFixed(4));
      } else {
        holdingsMap.set(key, {
          key,
          code: rawCode || key,
          hasTicker: Boolean(rawCode),
          name,
          weight: Number(weight.toFixed(4)),
          sector: inferSector(key, name)
        });
      }
    }

    if (items.length < pageSize || (totalCount > 0 && page * pageSize >= totalCount)) {
      break;
    }
    page += 1;
  }

  const intJson = await intPromise;
  let source = 'NAVER_ETF';
  let resolvedName = etfInput.name || intJson?.stockName || cleanCode;
  let isBondOrNonEquity = false;

  // 네이버 모바일 etfPortfolio API가 404인 경우 WiseReport CU_data 폴백
  if (holdingsMap.size === 0) {
    const wr = await fetchWiseReportDomesticHoldings(cleanCode);
    if (wr?.summaryData?.CMP_KOR && (!etfInput.name || etfInput.name === cleanCode)) {
      resolvedName = wr.summaryData.CMP_KOR;
    }
    const etfTypeStr = `${wr?.summaryData?.ETF_TYP_SVC_NM || ''} ${resolvedName}`;
    if (/채권|국채|금리|통안|회사채|머니마켓|CD금리|KOFR|원자재|금현물|은선물|원유/i.test(etfTypeStr)) {
      isBondOrNonEquity = true;
    }

    const gridData = Array.isArray(wr?.cuData?.grid_data) ? wr.cuData.grid_data : [];
    for (const item of gridData) {
      const name = String(item.STK_NM_KOR || '').trim();
      const weight = Number(item.ETF_WEIGHT);
      if (!name || !Number.isFinite(weight) || weight <= 0) continue;
      if (/^(원화현금|현금|외화예금|원화예수금|예수금|미수금|미지급금|설정현금액)$/i.test(name)) continue;

      const key = normalizeHoldingKey('', name);
      if (!key) continue;

      const existing = holdingsMap.get(key);
      if (existing) {
        existing.weight = Number((existing.weight + weight).toFixed(4));
      } else {
        holdingsMap.set(key, {
          key,
          code: key,
          hasTicker: false,
          name,
          weight: Number(weight.toFixed(4)),
          sector: inferSector(key, name)
        });
      }
    }

    if (holdingsMap.size > 0) {
      totalCount = holdingsMap.size;
      source = 'WISEREPORT_CU';
    } else if (!isBondOrNonEquity) {
      // 국내 상장 해외지수 추종 ETF(S&P500, 나스닥100 등)는 WiseReport 비중이 null이므로 추종 지수 ETF로 보완
      const proxyTicker = resolveDomesticProxyTicker(wr?.summaryData?.BASE_IDX_NM_KOR, resolvedName);
      if (proxyTicker) {
        const proxyData = await fetchOverseasEtfHoldings({ symbol: proxyTicker, code: proxyTicker }, bypassMemoryCache);
        if (proxyData?.holdings?.length > 0 && !proxyData.isPartialTop25) {
          for (const h of proxyData.holdings) {
            holdingsMap.set(h.key, { ...h });
          }
          totalCount = proxyData.totalHoldings || proxyData.holdings.length;
          source = `WISEREPORT_PROXY_${proxyTicker}`;
        }
      }
    }
  }

  const holdings = Array.from(holdingsMap.values()).sort((a, b) => b.weight - a.weight);
  const exchangeCode =
    etfInput.market === 'KOSDAQ' || etfInput.market === 'KQ' || String(etfInput.symbol || '').endsWith('.KQ')
      ? 'KQ'
      : 'KS';

  const result = {
    code: cleanCode,
    symbol: etfInput.symbol || `${cleanCode}.${exchangeCode}`,
    exchangeCode,
    name: resolvedName,
    isDom: true,
    isBondOrNonEquity,
    totalHoldings: totalCount || holdings.length,
    holdings,
    yahooSectors: null,
    source
  };

  if (holdings.length > 0) {
    etfHoldingsCache.set(cacheKey, { data: result, timestamp: Date.now() });
  }
  return result;
}

const SSGA_SECTORS_MAP = {
  'information technology': 'IT',
  'communication services': '커뮤니케이션',
  'consumer discretionary': '경기소비재',
  'consumer staples': '필수소비재',
  'health care': '헬스케어',
  'financials': '금융',
  'industrials': '산업재',
  'energy': '에너지',
  'materials': '소재',
  'utilities': '유틸리티',
  'real estate': '부동산'
};

function mapIssuerSector(rawSector, key, name) {
  const s = String(rawSector || '').trim().toLowerCase();
  if (SSGA_SECTORS_MAP[s]) return SSGA_SECTORS_MAP[s];
  if (s.includes('tech')) return 'IT';
  if (s.includes('comm')) return '커뮤니케이션';
  if (s.includes('discretionary') || s.includes('cyclical')) return '경기소비재';
  if (s.includes('staple') || s.includes('defensive')) return '필수소비재';
  if (s.includes('health')) return '헬스케어';
  if (s.includes('financ')) return '금융';
  if (s.includes('industr')) return '산업재';
  if (s.includes('energy')) return '에너지';
  if (s.includes('mater')) return '소재';
  if (s.includes('util')) return '유틸리티';
  if (s.includes('real')) return '부동산';
  return inferSector(key, name);
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

// 순수 Node.js 내장 zlib 기반 XLSX(ZIP) 엔트리 추출기
function extractZipEntries(buf, targetNames) {
  const result = {};
  const wantSet = new Set(targetNames);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return result;
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  let pos = cdOffset;
  const end = Math.min(buf.length, cdOffset + cdSize);

  while (pos + 46 <= end) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break;
    const compMethod = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localHeaderOffset = buf.readUInt32LE(pos + 42);
    const fileName = buf.toString('utf8', pos + 46, pos + 46 + nameLen);
    pos += 46 + nameLen + extraLen + commentLen;

    if (!wantSet.has(fileName)) continue;
    if (localHeaderOffset + 30 > buf.length || buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;
    const lNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const lExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const compSlice = buf.subarray(dataStart, dataStart + compSize);
    if (compMethod === 0) {
      result[fileName] = compSlice.toString('utf8');
    } else if (compMethod === 8) {
      result[fileName] = zlib.inflateRawSync(compSlice).toString('utf8');
    }
  }
  return result;
}

function parseXlsxRows(buf) {
  const entries = extractZipEntries(buf, ['xl/sharedStrings.xml', 'xl/worksheets/sheet1.xml']);
  const sheetXml = entries['xl/worksheets/sheet1.xml'];
  if (!sheetXml) return [];

  const sharedStrings = [];
  const ssXml = entries['xl/sharedStrings.xml'] || '';
  if (ssXml) {
    const siRegex = /<si[^>]*>([\s\S]*?)<\/si>/g;
    let m;
    while ((m = siRegex.exec(ssXml)) !== null) {
      const tMatches = [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)];
      sharedStrings.push(decodeXmlEntities(tMatches.map(t => t[1]).join('')));
    }
  }

  const colLettersToIdx = (letters) => {
    let idx = 0;
    for (let i = 0; i < letters.length; i++) {
      idx = idx * 26 + (letters.charCodeAt(i) - 64);
    }
    return idx - 1;
  };

  const rows = [];
  const rowRegex = /<row[^>]*>([\s\S]*?)<\/row>/g;
  let rm;
  while ((rm = rowRegex.exec(sheetXml)) !== null) {
    const rowArr = [];
    const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    let cm;
    while ((cm = cellRegex.exec(rm[1])) !== null) {
      const attrs = cm[1];
      const body = cm[2];
      const refMatch = attrs.match(/\br="([A-Z]+)\d+"/);
      const colIdx = refMatch ? colLettersToIdx(refMatch[1]) : rowArr.length;
      const typeMatch = attrs.match(/\bt="([^"]+)"/);
      const cellType = typeMatch ? typeMatch[1] : '';
      let val = '';
      if (cellType === 'inlineStr') {
        const isMatch = body.match(/<t[^>]*>([\s\S]*?)<\/t>/);
        val = isMatch ? decodeXmlEntities(isMatch[1]) : '';
      } else {
        const vMatch = body.match(/<v[^>]*>([\s\S]*?)<\/v>/);
        const raw = vMatch ? vMatch[1] : '';
        if (cellType === 's') {
          val = sharedStrings[Number(raw)] ?? '';
        } else {
          val = decodeXmlEntities(raw);
        }
      }
      rowArr[colIdx] = val;
    }
    rows.push(rowArr);
  }
  return rows;
}

const SSGA_TICKERS = new Set([
  'SPY', 'DIA', 'SPLG', 'SPYG', 'SPYV', 'SPYD', 'MDY', 'SLY',
  'XLK', 'XLF', 'XLV', 'XLE', 'XLI', 'XLP', 'XLY', 'XLU', 'XLB', 'XLRE', 'XLC'
]);

async function fetchSsgaHoldings(symbol) {
  if (!SSGA_TICKERS.has(symbol)) return null;
  try {
    const url = `https://www.ssga.com/library-content/products/fund-data/etfs/us/holdings-daily-us-en-${symbol.toLowerCase()}.xlsx`;
    const res = await fetch(url, { headers: standardHeaders, signal: AbortSignal.timeout(7000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const rows = parseXlsxRows(buf);
    if (rows.length < 6) return null;

    const headerIdx = rows.findIndex(r =>
      r.some(c => String(c || '').trim() === 'Ticker') &&
      r.some(c => String(c || '').trim() === 'Weight')
    );
    if (headerIdx < 0) return null;

    const headers = rows[headerIdx].map(c => String(c || '').trim());
    const nameCol = headers.indexOf('Name');
    const tickerCol = headers.indexOf('Ticker');
    const weightCol = headers.indexOf('Weight');
    const sectorCol = headers.indexOf('Sector');
    if (tickerCol < 0 || weightCol < 0) return null;

    const holdings = [];
    for (let i = headerIdx + 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r) continue;
      const rawTicker = String(r[tickerCol] || '').trim();
      const name = String(r[nameCol] || rawTicker).trim();
      const weight = Number(String(r[weightCol] || '').replace(/%/g, '').trim());
      if (!rawTicker || rawTicker === '-' || /CASH|USD/i.test(rawTicker) || !Number.isFinite(weight) || weight <= 0) {
        continue;
      }
      const key = normalizeHoldingKey(rawTicker, name);
      if (!key) continue;
      holdings.push({
        key,
        code: key,
        hasTicker: true,
        name: name || key,
        weight: Number(weight.toFixed(4)),
        sector: mapIssuerSector(sectorCol >= 0 ? r[sectorCol] : '', key, name)
      });
    }
    return holdings.length > 0 ? { holdings, totalHoldings: holdings.length } : null;
  } catch {
    return null;
  }
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

const INVESCO_TICKERS = new Set(['QQQ', 'QQQM', 'RSP', 'SPMO', 'SPHQ', 'QQQJ', 'SPLV']);

async function fetchInvescoHoldings(symbol) {
  if (!INVESCO_TICKERS.has(symbol)) return null;
  try {
    const url = `https://www.invesco.com/us/financial-products/etfs/holdings/main/holdings/0?audienceType=Investor&action=download&ticker=${encodeURIComponent(symbol)}`;
    const res = await fetch(url, { headers: standardHeaders, signal: AbortSignal.timeout(7000) });
    if (!res.ok) return null;
    const text = await res.text();
    const lines = text.split(/\r?\n/).filter(l => l.trim());
    if (lines.length < 3) return null;

    const headers = parseCsvLine(lines[0]).map(h => h.toLowerCase());
    const tickerCol = headers.findIndex(h => h.includes('holding ticker'));
    const nameCol = headers.findIndex(h => h === 'name' || h.includes('company name'));
    const weightCol = headers.findIndex(h => h.includes('weight'));
    const sectorCol = headers.findIndex(h => h.includes('sector'));
    if (tickerCol < 0 || weightCol < 0) return null;

    const holdings = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      const rawTicker = String(cols[tickerCol] || '').trim();
      const name = String(cols[nameCol] || rawTicker).trim();
      const weight = Number(String(cols[weightCol] || '').replace(/%/g, '').trim());
      if (!rawTicker || rawTicker === '-' || /CASH/i.test(rawTicker) || !Number.isFinite(weight) || weight <= 0) {
        continue;
      }
      const key = normalizeHoldingKey(rawTicker, name);
      if (!key) continue;
      holdings.push({
        key,
        code: key,
        hasTicker: true,
        name: name || key,
        weight: Number(weight.toFixed(4)),
        sector: mapIssuerSector(sectorCol >= 0 ? cols[sectorCol] : '', key, name)
      });
    }
    return holdings.length > 0 ? { holdings, totalHoldings: holdings.length } : null;
  } catch {
    return null;
  }
}

async function getSecMfIndex() {
  if (secMfIndexCache.map && Date.now() - secMfIndexCache.timestamp < SEC_MF_TTL) {
    return secMfIndexCache.map;
  }
  if (secMfIndexPromise) return secMfIndexPromise;
  secMfIndexPromise = (async () => {
    try {
      const res = await fetchWithSecRetry('https://www.sec.gov/files/company_tickers_mf.json', 12000);
      if (!res || !res.ok) return null;
      const json = await res.json();
      const map = new Map();
      if (Array.isArray(json?.data)) {
        const fields = json.fields || ['cik', 'seriesId', 'classId', 'symbol'];
        const cikIdx = fields.indexOf('cik');
        const seriesIdx = fields.indexOf('seriesId');
        const symIdx = fields.indexOf('symbol');
        for (const row of json.data) {
          const sym = String(row[symIdx] || '').trim().toUpperCase();
          if (sym && !map.has(sym)) {
            map.set(sym, {
              cik: String(row[cikIdx] || '').trim(),
              seriesId: String(row[seriesIdx] || '').trim()
            });
          }
        }
      }
      if (map.size > 0) {
        secMfIndexCache = { map, timestamp: Date.now() };
        return map;
      }
    } catch (e) {
      console.warn('[etf-overlap] SEC MF index load failed:', e.message);
    } finally {
      secMfIndexPromise = null;
    }
    return null;
  })();
  return secMfIndexPromise;
}

const NPORT_TICKER_ALIAS = {
  QQQ: 'QQQM'
};

async function fetchSecNportHoldings(symbol) {
  try {
    const mfIndex = await getSecMfIndex();
    const lookupSym = NPORT_TICKER_ALIAS[symbol] || symbol;
    const meta = mfIndex?.get(lookupSym);
    if (!meta?.cik || !meta?.seriesId) return null;

    const atomUrl = `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${encodeURIComponent(meta.seriesId)}&type=NPORT-P&dateb=&owner=include&count=10&output=atom`;
    const atomRes = await fetchWithSecRetry(atomUrl, 10000);
    if (!atomRes || !atomRes.ok) return null;
    const atomXml = await atomRes.text();
    const accMatch = atomXml.match(/<accession-number>([^<]+)<\/accession-number>/);
    if (!accMatch) return null;

    const accNo = accMatch[1].trim();
    const accNoNoDashes = accNo.replace(/-/g, '');
    const cikNum = Number(meta.cik);

    let xmlText = '';
    const primaryUrl = `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accNoNoDashes}/primary_doc.xml`;
    const xmlRes = await fetchWithSecRetry(primaryUrl, 12000);
    if (xmlRes && xmlRes.ok) {
      xmlText = await xmlRes.text();
    } else {
      const idxRes = await fetchWithSecRetry(`https://www.sec.gov/Archives/edgar/data/${cikNum}/${accNoNoDashes}/index.json`, 8000);
      if (idxRes && idxRes.ok) {
        const idxJson = await idxRes.json();
        const items = idxJson?.directory?.item || [];
        const xmlFile = items.find(f => /\.xml$/i.test(f.name) && !/^R\d+\.xml$/i.test(f.name));
        if (xmlFile) {
          const altRes = await fetchWithSecRetry(`https://www.sec.gov/Archives/edgar/data/${cikNum}/${accNoNoDashes}/${xmlFile.name}`, 12000);
          if (altRes && altRes.ok) xmlText = await altRes.text();
        }
      }
    }
    if (!xmlText || !xmlText.includes('<invstOrSec>')) return null;

    const holdingsMap = new Map();
    const itemRegex = /<invstOrSec>([\s\S]*?)<\/invstOrSec>/g;
    let m;
    while ((m = itemRegex.exec(xmlText)) !== null) {
      const block = m[1];
      const assetCatMatch = block.match(/<assetCat>([^<]+)<\/assetCat>/);
      const assetCat = assetCatMatch ? assetCatMatch[1].trim().toUpperCase() : '';
      if (assetCat && !['EC', 'EP', 'EQUITY'].includes(assetCat)) continue;

      const nameMatch = block.match(/<name>([^<]+)<\/name>/);
      const name = nameMatch ? decodeXmlEntities(nameMatch[1]).trim() : '';
      const pctMatch = block.match(/<pctVal>([^<]+)<\/pctVal>/);
      const weight = pctMatch ? Number(pctMatch[1]) : 0;
      if (!name || !Number.isFinite(weight) || weight <= 0) continue;

      const tickerMatch =
        block.match(/<ticker[^>]*value="([^"]+)"/) ||
        block.match(/<ticker>([^<]+)<\/ticker>/) ||
        block.match(/otherDesc="TICKER"[^>]*value="([^"]+)"/i);
      const rawTicker = tickerMatch ? decodeXmlEntities(tickerMatch[1]).trim() : '';
      const cusipMatch = block.match(/<cusip>([^<]+)<\/cusip>/);
      const rawCusip = cusipMatch ? cusipMatch[1].trim().toUpperCase() : '';
      const hasTicker = Boolean(rawTicker && rawTicker !== 'N/A');
      const key = normalizeHoldingKey(hasTicker ? rawTicker : '', name);
      if (!key) continue;

      const existing = holdingsMap.get(key);
      if (existing) {
        existing.weight = Number((existing.weight + weight).toFixed(4));
      } else {
        holdingsMap.set(key, {
          key,
          code: key,
          cusip: rawCusip && rawCusip !== '000000000' ? rawCusip : '',
          hasTicker,
          name,
          weight: Number(weight.toFixed(4)),
          sector: inferSector(key, name)
        });
      }
    }

    const holdings = Array.from(holdingsMap.values());
    return holdings.length > 0 ? { holdings, totalHoldings: holdings.length } : null;
  } catch (e) {
    console.warn(`[etf-overlap] SEC N-PORT failed for ${symbol}:`, e.message);
    return null;
  }
}

async function fetchOverseasEtfHoldings(etfInput, bypassMemoryCache = false) {
  const symbol = String(etfInput.symbol || etfInput.code || '').trim().toUpperCase();
  const cacheKey = `OVR_V2_${symbol}`;
  if (!bypassMemoryCache) {
    const cached = etfHoldingsCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < HOLDINGS_CACHE_TTL) {
      return cached.data;
    }
  }

  const slug = symbol.toLowerCase().replace(/\./g, '-');

  const fullHoldingsPromise = (async () => {
    const ssga = await fetchSsgaHoldings(symbol);
    if (ssga?.holdings?.length) return { ...ssga, source: 'SSGA' };
    const invesco = await fetchInvescoHoldings(symbol);
    if (invesco?.holdings?.length) return { ...invesco, source: 'INVESCO' };
    const sec = await fetchSecNportHoldings(symbol);
    if (sec?.holdings?.length) return { ...sec, source: 'SEC_NPORT' };
    return null;
  })();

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

  const [fullData, yhData] = await Promise.all([fullHoldingsPromise, yahooPromise]);

  const holdingsMap = new Map();
  let isPartialTop25 = false;

  if (fullData?.holdings?.length) {
    for (const h of fullData.holdings) {
      holdingsMap.set(h.key, h);
    }
  } else {
    // 폴백: StockAnalysis (상위 25개) + Yahoo (상위 10개)
    isPartialTop25 = true;
    const saData = await fetch(`https://stockanalysis.com/etf/${encodeURIComponent(slug)}/holdings/`, {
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
          hasTicker: true,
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
      const hasTicker = Boolean(h.symbol);
      const key = normalizeHoldingKey(h.symbol, h.holdingName);
      if (!key) continue;
      if (!holdingsMap.has(key)) {
        holdingsMap.set(key, {
          key,
          code: key,
          hasTicker,
          name: h.holdingName || key,
          weight,
          sector: inferSector(key, h.holdingName)
        });
      }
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
  const exchangeCode = String(
    etfInput.market || etfInput.exchange_code || yhData?.price?.exchange || 'US'
  ).trim().toUpperCase();

  const result = {
    code: symbol,
    symbol,
    exchangeCode,
    name: resolvedName,
    isDom: false,
    isIndividualStock,
    isBondOrNonEquity,
    isPartialTop25,
    totalHoldings: fullData?.totalHoldings || holdings.length,
    holdings,
    yahooSectors,
    source: fullData?.source || (holdings.length > 0 ? 'TOP25_FALLBACK' : 'UNKNOWN')
  };

  if (holdings.length > 0) {
    etfHoldingsCache.set(cacheKey, { data: result, timestamp: Date.now() });
  }
  return result;
}

export function isDomesticEtfInput(item) {
  return Boolean(
    item.isDom ||
    item.currency === 'KRW' ||
    /^\d[0-9A-Z]{5}$/i.test(String(item.code || '')) ||
    String(item.symbol || '').endsWith('.KS') ||
    String(item.symbol || '').endsWith('.KQ')
  );
}

export function isEligibleForDbCache(data) {
  return Boolean(
    data &&
    !data.isPartialTop25 &&
    !data.isIndividualStock &&
    !data.isBondOrNonEquity &&
    Array.isArray(data.holdings) &&
    data.holdings.length > 0
  );
}

async function upsertEtfHoldingsRow(db, data) {
  if (!db || !isEligibleForDbCache(data)) return false;
  const currency = data.isDom ? 'KRW' : 'USD';
  const exchangeCode = data.exchangeCode || (data.isDom ? 'KS' : 'US');

  const payload = {
    code: data.code,
    exchange_code: exchangeCode,
    name: data.name || data.code,
    currency,
    total_holdings: data.totalHoldings || data.holdings.length,
    holdings: data.holdings,
    yahoo_sectors: data.yahooSectors || null,
    source: data.source || (data.isDom ? 'NAVER_ETF' : 'SEC_NPORT'),
    updated_at: new Date().toISOString()
  };

  const { error } = await db
    .from('etf_holdings_cache')
    .upsert(payload, { onConflict: 'code' });

  if (error) {
    console.warn(`[etf_holdings_cache] upsert failed for ${data.code}:`, error.message);
    return false;
  }
  return true;
}

/**
 * 1) 인메모리 캐시 (6시간) -> 2) Supabase DB 캐시 (7일) -> 3) 실시간 외부 수집 후 DB 자동 적재(Upsert)
 */
export async function getEtfHoldingsWithDbCache(etfInput) {
  const isDom = isDomesticEtfInput(etfInput);
  const lookupCode = isDom
    ? String(etfInput.code || etfInput.symbol || '').replace(/\.(KS|KQ)$/i, '').trim()
    : String(etfInput.symbol || etfInput.code || '').trim().toUpperCase();
  const memKey = isDom ? `DOM_${lookupCode}` : `OVR_V2_${lookupCode}`;

  const memCached = etfHoldingsCache.get(memKey);
  if (memCached && Date.now() - memCached.timestamp < HOLDINGS_CACHE_TTL) {
    return memCached.data;
  }

  const db = getServerSupabase();
  if (db && lookupCode) {
    try {
      const { data: row, error } = await db
        .from('etf_holdings_cache')
        .select('code, exchange_code, name, currency, total_holdings, holdings, yahoo_sectors, source, updated_at')
        .eq('code', lookupCode)
        .maybeSingle();

      if (!error && row && Array.isArray(row.holdings) && row.holdings.length > 0) {
        const updatedMs = row.updated_at ? new Date(row.updated_at).getTime() : 0;
        if (updatedMs > 0 && Date.now() - updatedMs < DB_CACHE_TTL) {
          const rowIsDom = row.currency === 'KRW';
          const mapped = {
            code: row.code,
            symbol: rowIsDom ? `${row.code}.${row.exchange_code === 'KQ' ? 'KQ' : 'KS'}` : row.code,
            exchangeCode: row.exchange_code,
            name: etfInput.name || row.name || row.code,
            isDom: rowIsDom,
            isIndividualStock: false,
            isBondOrNonEquity: false,
            isPartialTop25: false,
            totalHoldings: row.total_holdings || row.holdings.length,
            holdings: row.holdings,
            yahooSectors: row.yahoo_sectors || null,
            source: row.source || 'DB_CACHE'
          };
          etfHoldingsCache.set(memKey, { data: mapped, timestamp: Date.now() });
          return mapped;
        }
      }
    } catch (e) {
      console.warn(`[etf_holdings_cache] read failed for ${lookupCode}:`, e.message);
    }
  }

  const liveData = isDom
    ? await fetchDomesticEtfHoldings(etfInput)
    : await fetchOverseasEtfHoldings(etfInput);

  if (db && isEligibleForDbCache(liveData)) {
    await upsertEtfHoldingsRow(db, liveData);
  }

  return liveData;
}

/**
 * 주간 CRON 배치: etf_holdings_cache에 저장된 모든 ETF를 순회하며 최신 구성종목으로 UPSERT합니다.
 * 실시간 수집 실패 또는 부분(TOP 25) Fallback 시에는 기존 DB 데이터를 삭제하지 않고 유지합니다.
 */
export async function refreshAllCachedEtfHoldings() {
  const db = getServerSupabase();
  if (!db) {
    throw new Error('Supabase client is not configured');
  }

  const { data: rows, error } = await db
    .from('etf_holdings_cache')
    .select('code, exchange_code, name, currency, source')
    .order('code', { ascending: true });

  if (error) {
    throw new Error(`Failed to load etf_holdings_cache: ${error.message}`);
  }

  const list = Array.isArray(rows) ? rows : [];
  const results = [];
  let updatedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const isDom = row.currency === 'KRW';
    const input = {
      code: row.code,
      symbol: row.code,
      name: row.name,
      market: row.exchange_code,
      currency: row.currency,
      isDom
    };

    try {
      const freshData = isDom
        ? await fetchDomesticEtfHoldings(input, true)
        : await fetchOverseasEtfHoldings(input, true);

      if (!isEligibleForDbCache(freshData)) {
        skippedCount += 1;
        results.push({
          code: row.code,
          status: 'skipped',
          reason: freshData?.isPartialTop25
            ? 'partial_top25_only'
            : freshData?.isIndividualStock
              ? 'individual_stock'
              : freshData?.isBondOrNonEquity
                ? 'non_equity'
                : 'empty_holdings'
        });
      } else {
        const saved = await upsertEtfHoldingsRow(db, freshData);
        if (saved) {
          updatedCount += 1;
          results.push({
            code: row.code,
            status: 'updated',
            totalHoldings: freshData.totalHoldings,
            source: freshData.source
          });
        } else {
          failedCount += 1;
          results.push({ code: row.code, status: 'failed', reason: 'db_upsert_error' });
        }
      }
    } catch (e) {
      failedCount += 1;
      results.push({ code: row.code, status: 'failed', reason: e.message });
    }

    // SEC/외부 서버 부하 방지용 딜레이
    if (!isDom && i < list.length - 1) {
      await new Promise((r) => setTimeout(r, 350));
    }
  }

  return {
    total: list.length,
    updatedCount,
    skippedCount,
    failedCount,
    results
  };
}
