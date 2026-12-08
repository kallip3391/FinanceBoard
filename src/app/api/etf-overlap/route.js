import { NextResponse } from 'next/server';
import zlib from 'zlib';

const SEC_HEADERS = {
  'User-Agent': 'FinanceBoard/1.0 (contact@financeboard.app)',
  'Accept': 'application/json, application/xml, text/xml, */*'
};

// SEC 전체 펀드/ETF 티커 인덱스 캐시 (TTL: 24시간)
let secMfIndexCache = { map: null, timestamp: 0 };
const SEC_MF_TTL = 24 * 60 * 60 * 1000;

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

function normalizeCompanyName(rawName) {
  return String(rawName || '')
    .toUpperCase()
    .replace(/\b(INC\.?|CORP\.?|CORPORATION|CO\.?|COMPANY|LTD\.?|LIMITED|PLC|N\.?V\.?|S\.?A\.?|HOLDINGS?|GROUP|CLASS [A-C]|CL [A-C]|COM|ORD|SHS)\b/g, ' ')
    .replace(/[^A-Z0-9가-힣]/g, '');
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
  // End of Central Directory (0x06054b50) 탐색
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
  try {
    const res = await fetch('https://www.sec.gov/files/company_tickers_mf.json', {
      headers: SEC_HEADERS,
      signal: AbortSignal.timeout(7000)
    });
    if (!res.ok) return null;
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
  }
  return null;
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

    // seriesId 기준으로 해당 ETF의 최신 NPORT-P 공시 직접 조회 (count는 SEC 규격상 10 단위 필수)
    const atomUrl = `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${encodeURIComponent(meta.seriesId)}&type=NPORT-P&dateb=&owner=include&count=10&output=atom`;
    const atomRes = await fetch(atomUrl, { headers: SEC_HEADERS, signal: AbortSignal.timeout(7000) });
    if (!atomRes.ok) return null;
    const atomXml = await atomRes.text();
    const accMatch = atomXml.match(/<accession-number>([^<]+)<\/accession-number>/);
    if (!accMatch) return null;

    const accNo = accMatch[1].trim();
    const accNoNoDashes = accNo.replace(/-/g, '');
    const cikNum = Number(meta.cik);

    let xmlText = '';
    const primaryUrl = `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accNoNoDashes}/primary_doc.xml`;
    const xmlRes = await fetch(primaryUrl, { headers: SEC_HEADERS, signal: AbortSignal.timeout(9000) });
    if (xmlRes.ok) {
      xmlText = await xmlRes.text();
    } else {
      const idxRes = await fetch(`https://www.sec.gov/Archives/edgar/data/${cikNum}/${accNoNoDashes}/index.json`, {
        headers: SEC_HEADERS,
        signal: AbortSignal.timeout(6000)
      });
      if (idxRes.ok) {
        const idxJson = await idxRes.json();
        const items = idxJson?.directory?.item || [];
        const xmlFile = items.find(f => /\.xml$/i.test(f.name) && !/^R\d+\.xml$/i.test(f.name));
        if (xmlFile) {
          const altRes = await fetch(`https://www.sec.gov/Archives/edgar/data/${cikNum}/${accNoNoDashes}/${xmlFile.name}`, {
            headers: SEC_HEADERS,
            signal: AbortSignal.timeout(9000)
          });
          if (altRes.ok) xmlText = await altRes.text();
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
      // 현금성(STIV), 파생상품 등 비주식 항목 제외 (단, assetCat이 없거나 EC/EP인 경우 포함)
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

async function fetchOverseasEtfHoldings(etfInput) {
  const symbol = String(etfInput.symbol || etfInput.code || '').trim().toUpperCase();
  const cacheKey = `OVR_V2_${symbol}`;
  const cached = etfHoldingsCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < HOLDINGS_CACHE_TTL) {
    return cached.data;
  }

  const slug = symbol.toLowerCase().replace(/\./g, '-');

  // 1. 전 종목 소스 (SSGA / Invesco / SEC N-PORT) + Yahoo Finance 메타/섹터 병렬 호출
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
    if (saData?.totalHoldings) {
      fullData && (fullData.totalHoldings = saData.totalHoldings);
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
    isPartialTop25,
    totalHoldings: fullData?.totalHoldings || holdings.length,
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

    // 2. 전체 종목 유니버스 합집합 맵 구성 (티커 우선 매칭 -> CUSIP 매칭 -> 회사명 교차 매칭)
    const nameToKeyMap = new Map();
    const cusipToKeyMap = new Map();
    etfResults.forEach((etf) => {
      for (const h of etf.holdings) {
        if (h.hasTicker !== false) {
          const normName = normalizeCompanyName(h.name);
          if (normName && !nameToKeyMap.has(normName)) {
            nameToKeyMap.set(normName, h.key);
          }
          if (h.cusip && !cusipToKeyMap.has(h.cusip)) {
            cusipToKeyMap.set(h.cusip, h.key);
          }
        }
      }
    });

    const universeMap = new Map();
    etfResults.forEach((etf, idx) => {
      for (const h of etf.holdings) {
        let resolvedKey = h.key;
        if (h.hasTicker === false) {
          const normName = normalizeCompanyName(h.name);
          if (h.cusip && cusipToKeyMap.has(h.cusip)) {
            resolvedKey = cusipToKeyMap.get(h.cusip);
          } else if (normName && nameToKeyMap.has(normName)) {
            resolvedKey = nameToKeyMap.get(normName);
          } else if (h.cusip) {
            // 티커가 없는 경우 CUSIP 기반 키로 동일 종목 통합
            if (!cusipToKeyMap.has(h.cusip)) {
              cusipToKeyMap.set(h.cusip, resolvedKey);
            } else {
              resolvedKey = cusipToKeyMap.get(h.cusip);
            }
          }
        }
        let entry = universeMap.get(resolvedKey);
        if (!entry) {
          entry = {
            key: resolvedKey,
            code: resolvedKey,
            name: h.name,
            sector: h.sector || '기타',
            weights: Array(n).fill(0)
          };
          universeMap.set(resolvedKey, entry);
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
          holders,
          w: u.weights.map(v => Number(v.toFixed(2))),
          ov: Number(ov.toFixed(2)),
          sector: u.sector
        });
      }
    }

    overlappingRows.sort((a, b) => (b.holders - a.holders) || (b.ov - a.ov));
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
    const hasPartialTop25 = etfResults.some(e => e.isPartialTop25);
    const baseScope = hasDom && hasOvr
      ? '국내 · 해외 통합 티커매칭'
      : n === 3
        ? '3종목 쌍별 + 교집합 분석'
        : '전체 구성종목 가중 비교';
    const scopeLabel = hasPartialTop25 ? `${baseScope} (일부 상위 25종목)` : baseScope;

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
