import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

const SEC_HEADERS = {
  "User-Agent": "FinanceBoard/1.0 (contact@financeboard.app)",
  "Accept": "application/json, application/xml, text/xml, */*",
};

const standardHeaders = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7",
};

const YAHOO_SECTOR_LABELS: Record<string, string> = {
  technology: "IT",
  communication_services: "커뮤니케이션",
  consumer_cyclical: "경기소비재",
  consumer_defensive: "필수소비재",
  healthcare: "헬스케어",
  financial_services: "금융",
  industrials: "산업재",
  energy: "에너지",
  basic_materials: "소재",
  utilities: "유틸리티",
  realestate: "부동산",
};

const KNOWN_TICKER_SECTORS: Record<string, string> = {
  AAPL: "IT", MSFT: "IT", NVDA: "IT", AVGO: "IT", ORCL: "IT", ADBE: "IT", CRM: "IT",
  AMD: "IT", CSCO: "IT", TXN: "IT", QCOM: "IT", INTC: "IT", IBM: "IT", INTU: "IT",
  AMAT: "IT", MU: "IT", LRCX: "IT", KLAC: "IT", ADI: "IT", MCHP: "IT", PANW: "IT",
  NOW: "IT", SNPS: "IT", CDNS: "IT", PLTR: "IT", ACN: "IT", ASML: "IT", TSM: "IT",
  "005930": "IT", "000660": "IT", "009150": "IT",
  GOOGL: "커뮤니케이션", GOOG: "커뮤니케이션", META: "커뮤니케이션", NFLX: "커뮤니케이션",
  DIS: "커뮤니케이션", CMCSA: "커뮤니케이션", TMUS: "커뮤니케이션", VZ: "커뮤니케이션", T: "커뮤니케이션",
  "035420": "커뮤니케이션", "035720": "커뮤니케이션",
  AMZN: "경기소비재", TSLA: "경기소비재", HD: "경기소비재", MCD: "경기소비재",
  NKE: "경기소비재", LOW: "경기소비재", SBUX: "경기소비재", BKNG: "경기소비재", TJX: "경기소비재",
  "005380": "경기소비재", "000270": "경기소비재",
  COST: "필수소비재", WMT: "필수소비재", PG: "필수소비재", PEP: "필수소비재",
  KO: "필수소비재", PM: "필수소비재", MO: "필수소비재", KHC: "필수소비재", MDLZ: "필수소비재", CL: "필수소비재",
  LLY: "헬스케어", UNH: "헬스케어", JNJ: "헬스케어", ABBV: "헬스케어", MRK: "헬스케어",
  TMO: "헬스케어", ABT: "헬스케어", AMGN: "헬스케어", PFE: "헬스케어", ISRG: "헬스케어", GILD: "헬스케어",
  "207940": "헬스케어", "068270": "헬스케어",
  "BRK.B": "금융", JPM: "금융", V: "금융", MA: "금융", BAC: "금융", WFC: "금융",
  GS: "금융", MS: "금융", BLK: "금융", AXP: "금융", SCHW: "금융", C: "금융",
  "105560": "금융", "055550": "금융",
  CAT: "산업재", GE: "산업재", HON: "산업재", UNP: "산업재", UPS: "산업재",
  RTX: "산업재", BA: "산업재", LMT: "산업재", DE: "산업재", PAYX: "산업재", FAST: "산업재", ADP: "산업재",
  XOM: "에너지", CVX: "에너지", COP: "에너지", SLB: "에너지", EOG: "에너지",
  LIN: "소재", APD: "소재", SHW: "소재", FCX: "소재", "005490": "소재", "051910": "소재",
  NEE: "유틸리티", DUK: "유틸리티", SO: "유틸리티", AEP: "유틸리티",
  AMT: "부동산", PLD: "부동산", EQIX: "부동산", O: "부동산",
};

const SSGA_SECTORS_MAP: Record<string, string> = {
  "information technology": "IT",
  "communication services": "커뮤니케이션",
  "consumer discretionary": "경기소비재",
  "consumer staples": "필수소비재",
  "health care": "헬스케어",
  "financials": "금융",
  "industrials": "산업재",
  "energy": "에너지",
  "materials": "소재",
  "utilities": "유틸리티",
  "real estate": "부동산",
};

const SSGA_TICKERS = new Set([
  "SPY", "DIA", "SPLG", "SPYG", "SPYV", "SPYD", "MDY", "SLY",
  "XLK", "XLF", "XLV", "XLE", "XLI", "XLP", "XLY", "XLU", "XLB", "XLRE", "XLC",
]);

const INVESCO_TICKERS = new Set(["QQQ", "QQQM", "RSP", "SPMO", "SPHQ", "QQQJ", "SPLV"]);

const NPORT_TICKER_ALIAS: Record<string, string> = {
  QQQ: "QQQM",
};

interface HoldingItem {
  key: string;
  code: string;
  cusip?: string;
  hasTicker: boolean;
  name: string;
  weight: number;
  sector: string;
}

interface EtfFetchResult {
  code: string;
  symbol: string;
  exchangeCode: string;
  name: string;
  isDom: boolean;
  isIndividualStock?: boolean;
  isBondOrNonEquity?: boolean;
  isPartialTop25?: boolean;
  totalHoldings: number;
  holdings: HoldingItem[];
  yahooSectors: Record<string, number> | null;
  source: string;
}

let secMfIndexCache: { map: Map<string, { cik: string; seriesId: string }> | null; timestamp: number } = {
  map: null,
  timestamp: 0,
};
let yahooCrumbCache = { cookie: "", crumb: "", timestamp: 0 };

function normalizeHoldingKey(rawCode: string, rawName: string): string {
  const code = String(rawCode || "").trim().toUpperCase();
  if (code) {
    const cleaned = code
      .replace(/\.(O|N|K|A|KS|KQ|US)$/i, "")
      .replace(/_/g, ".")
      .replace(/-/g, ".");
    if (cleaned) return cleaned;
  }
  return String(rawName || "")
    .trim()
    .toUpperCase()
    .replace(/\s+(INC\.?|CORP\.?|CORPORATION|CO\.?|LTD\.?|PLC|CLASS [A-C])$/i, "")
    .replace(/[^A-Z0-9가-힣]/g, "");
}

function inferSector(key: string, name: string, fallbackSector = "기타"): string {
  if (KNOWN_TICKER_SECTORS[key]) return KNOWN_TICKER_SECTORS[key];
  const n = String(name || "").toLowerCase();
  if (/semiconductor|software|tech|apple|microsoft|nvidia|microchip|broadcom|cisco|adobe|oracle|반도체|전자|하이닉스/.test(n)) return "IT";
  if (/alphabet|google|meta|netflix|telecom|media|통신|네이버|카카오/.test(n)) return "커뮤니케이션";
  if (/amazon|tesla|retail|auto|consumer|현대차|기아/.test(n)) return "경기소비재";
  if (/pepsi|coca|procter|walmart|costco|kraft|food|beverage/.test(n)) return "필수소비재";
  if (/pharma|bio|health|amgen|pfizer|merck|lilly|abbvie|바이오|제약/.test(n)) return "헬스케어";
  if (/bank|financial|jpmorgan|goldman|visa|mastercard|금융|지주|은행|보험/.test(n)) return "금융";
  if (/industrial|aerospace|defense|fastenal|paychex|caterpillar|중공업|항공/.test(n)) return "산업재";
  if (/energy|exxon|chevron|oil|gas|에너지/.test(n)) return "에너지";
  if (/utility|electric|power|전력|가스/.test(n)) return "유틸리티";
  if (/reit|real estate|property/.test(n)) return "부동산";
  return fallbackSector;
}

function mapIssuerSector(rawSector: string, key: string, name: string): string {
  const s = String(rawSector || "").trim().toLowerCase();
  if (SSGA_SECTORS_MAP[s]) return SSGA_SECTORS_MAP[s];
  if (s.includes("tech")) return "IT";
  if (s.includes("comm")) return "커뮤니케이션";
  if (s.includes("discretionary") || s.includes("cyclical")) return "경기소비재";
  if (s.includes("staple") || s.includes("defensive")) return "필수소비재";
  if (s.includes("health")) return "헬스케어";
  if (s.includes("financ")) return "금융";
  if (s.includes("industr")) return "산업재";
  if (s.includes("energy")) return "에너지";
  if (s.includes("mater")) return "소재";
  if (s.includes("util")) return "유틸리티";
  if (s.includes("real")) return "부동산";
  return inferSector(key, name);
}

function decodeXmlEntities(str: string): string {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

async function fetchWithSecRetry(url: string, timeoutMs = 10000): Promise<Response | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers: SEC_HEADERS,
        signal: AbortSignal.timeout(timeoutMs),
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

async function getYahooCrumb() {
  if (yahooCrumbCache.crumb && Date.now() - yahooCrumbCache.timestamp < 30 * 60 * 1000) {
    return yahooCrumbCache;
  }
  try {
    const res1 = await fetch("https://fc.yahoo.com", {
      headers: standardHeaders,
      redirect: "manual",
      signal: AbortSignal.timeout(4000),
    });
    const setCookies = typeof res1.headers.getSetCookie === "function"
      ? res1.headers.getSetCookie()
      : [res1.headers.get("set-cookie")].filter((v): v is string => Boolean(v));
    const cookie = setCookies.map((c) => c.split(";")[0]).join("; ");
    if (!cookie) return { cookie: "", crumb: "" };

    const res2 = await fetch("https://query2.finance.yahoo.com/v1/test/getcrumb", {
      headers: { ...standardHeaders, Cookie: cookie },
      signal: AbortSignal.timeout(4000),
    });
    if (!res2.ok) return { cookie: "", crumb: "" };
    const crumb = (await res2.text()).trim();
    if (!crumb || crumb.includes("<html")) return { cookie: "", crumb: "" };

    yahooCrumbCache = { cookie, crumb, timestamp: Date.now() };
    return yahooCrumbCache;
  } catch {
    return { cookie: "", crumb: "" };
  }
}

async function inflateRawUtf8(bytes: Uint8Array): Promise<string> {
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  await writer.write(bytes);
  await writer.close();
  const ab = await new Response(ds.readable).arrayBuffer();
  return new TextDecoder("utf-8").decode(ab);
}

async function extractZipEntries(bytes: Uint8Array, targetNames: string[]): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const wantSet = new Set(targetNames);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder("utf-8");

  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return result;

  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  let pos = cdOffset;
  const end = Math.min(bytes.length, cdOffset + cdSize);

  while (pos + 46 <= end) {
    if (view.getUint32(pos, true) !== 0x02014b50) break;
    const compMethod = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localHeaderOffset = view.getUint32(pos + 42, true);
    const fileName = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (!wantSet.has(fileName)) continue;
    if (localHeaderOffset + 30 > bytes.length || view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue;
    const lNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const compSlice = bytes.subarray(dataStart, dataStart + compSize);

    if (compMethod === 0) {
      result[fileName] = decoder.decode(compSlice);
    } else if (compMethod === 8) {
      result[fileName] = await inflateRawUtf8(compSlice);
    }
  }
  return result;
}

async function parseXlsxRows(bytes: Uint8Array): Promise<string[][]> {
  const entries = await extractZipEntries(bytes, ["xl/sharedStrings.xml", "xl/worksheets/sheet1.xml"]);
  const sheetXml = entries["xl/worksheets/sheet1.xml"];
  if (!sheetXml) return [];

  const sharedStrings: string[] = [];
  const ssXml = entries["xl/sharedStrings.xml"] || "";
  if (ssXml) {
    const siRegex = /<si[^>]*>([\s\S]*?)<\/si>/g;
    let m;
    while ((m = siRegex.exec(ssXml)) !== null) {
      const tMatches = [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)];
      sharedStrings.push(decodeXmlEntities(tMatches.map((t) => t[1]).join("")));
    }
  }

  const colLettersToIdx = (letters: string) => {
    let idx = 0;
    for (let i = 0; i < letters.length; i++) {
      idx = idx * 26 + (letters.charCodeAt(i) - 64);
    }
    return idx - 1;
  };

  const rows: string[][] = [];
  const rowRegex = /<row[^>]*>([\s\S]*?)<\/row>/g;
  let rm;
  while ((rm = rowRegex.exec(sheetXml)) !== null) {
    const rowArr: string[] = [];
    const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    let cm;
    while ((cm = cellRegex.exec(rm[1])) !== null) {
      const attrs = cm[1];
      const body = cm[2];
      const refMatch = attrs.match(/\br="([A-Z]+)\d+"/);
      const colIdx = refMatch ? colLettersToIdx(refMatch[1]) : rowArr.length;
      const typeMatch = attrs.match(/\bt="([^"]+)"/);
      const cellType = typeMatch ? typeMatch[1] : "";
      let val = "";
      if (cellType === "inlineStr") {
        const isMatch = body.match(/<t[^>]*>([\s\S]*?)<\/t>/);
        val = isMatch ? decodeXmlEntities(isMatch[1]) : "";
      } else {
        const vMatch = body.match(/<v[^>]*>([\s\S]*?)<\/v>/);
        const raw = vMatch ? vMatch[1] : "";
        val = cellType === "s" ? (sharedStrings[Number(raw)] ?? "") : decodeXmlEntities(raw);
      }
      rowArr[colIdx] = val;
    }
    rows.push(rowArr);
  }
  return rows;
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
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
    } else if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function resolveDomesticProxyTicker(baseIndexName?: string, etfName?: string): string | null {
  const combined = `${baseIndexName || ""} ${etfName || ""}`;
  if (/레버리지|인버스|곱버스|선물|커버드콜|액티브|타겟|프리미엄|trs|2x|3x|inverse|leverage|covered|active/i.test(combined)) {
    return null;
  }
  if (/s&p\s*500/i.test(combined)) return "SPY";
  if (/nasdaq[\s-]*100|나스닥\s*100/i.test(combined)) return "QQQ";
  if (/dow\s*jones.*dividend\s*100|미국배당다우존스/i.test(combined)) return "SCHD";
  return null;
}

async function fetchWiseReportDomesticHoldings(cleanCode: string) {
  try {
    const res = await fetch(`https://navercomp.wisereport.co.kr/v2/ETF/index.aspx?cmp_cd=${encodeURIComponent(cleanCode)}`, {
      headers: {
        ...standardHeaders,
        Referer: `https://finance.naver.com/item/coinfo.naver?code=${cleanCode}`,
      },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;
    const html = await res.text();

    let summaryData: Record<string, string> | null = null;
    const summaryMatch = html.match(/var summary_data\s*=\s*(\{[\s\S]*?\});/);
    if (summaryMatch) {
      try {
        summaryData = JSON.parse(summaryMatch[1]);
      } catch {
        summaryData = null;
      }
    }

    let cuData: { grid_data?: Array<{ STK_NM_KOR?: string; ETF_WEIGHT?: number | null }> } | null = null;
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

async function fetchDomesticEtfHoldings(code: string, fallbackName: string, fallbackExchange: string): Promise<EtfFetchResult> {
  const cleanCode = String(code || "").replace(/\.(KS|KQ)$/i, "").trim();

  const intPromise = fetch(`https://m.stock.naver.com/api/stock/${cleanCode}/integration`, {
    headers: standardHeaders,
    signal: AbortSignal.timeout(5000),
  }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

  const holdingsMap = new Map<string, HoldingItem>();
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

    if (page === 1 && typeof data.totalCount === "number") {
      totalCount = data.totalCount;
    }
    const items = Array.isArray(data.items) ? data.items : [];
    if (items.length === 0) break;

    for (const item of items) {
      const name = String(item.stockName || "").trim();
      const rawCode = String(item.stockCode || "").trim();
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
          sector: inferSector(key, name),
        });
      }
    }

    if (items.length < pageSize || (totalCount > 0 && page * pageSize >= totalCount)) {
      break;
    }
    page += 1;
  }

  const intJson = await intPromise;
  let source = "NAVER_ETF";
  let resolvedName = fallbackName || intJson?.stockName || cleanCode;
  let isBondOrNonEquity = false;

  if (holdingsMap.size === 0) {
    const wr = await fetchWiseReportDomesticHoldings(cleanCode);
    if (wr?.summaryData?.CMP_KOR && (!fallbackName || fallbackName === cleanCode)) {
      resolvedName = wr.summaryData.CMP_KOR;
    }
    const etfTypeStr = `${wr?.summaryData?.ETF_TYP_SVC_NM || ""} ${resolvedName}`;
    if (/채권|국채|금리|통안|회사채|머니마켓|CD금리|KOFR|원자재|금현물|은선물|원유/i.test(etfTypeStr)) {
      isBondOrNonEquity = true;
    }

    const gridData = Array.isArray(wr?.cuData?.grid_data) ? wr.cuData.grid_data : [];
    for (const item of gridData) {
      const name = String(item.STK_NM_KOR || "").trim();
      const weight = Number(item.ETF_WEIGHT);
      if (!name || !Number.isFinite(weight) || weight <= 0) continue;
      if (/^(원화현금|현금|외화예금|원화예수금|예수금|미수금|미지급금|설정현금액)$/i.test(name)) continue;

      const key = normalizeHoldingKey("", name);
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
          sector: inferSector(key, name),
        });
      }
    }

    if (holdingsMap.size > 0) {
      totalCount = holdingsMap.size;
      source = "WISEREPORT_CU";
    } else if (!isBondOrNonEquity) {
      const proxyTicker = resolveDomesticProxyTicker(wr?.summaryData?.BASE_IDX_NM_KOR, resolvedName);
      if (proxyTicker) {
        const proxyData = await fetchOverseasEtfHoldings(proxyTicker, proxyTicker, "US");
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
  const exchangeCode = fallbackExchange === "KQ" || fallbackExchange === "KOSDAQ" ? "KQ" : "KS";

  return {
    code: cleanCode,
    symbol: `${cleanCode}.${exchangeCode}`,
    exchangeCode,
    name: resolvedName,
    isDom: true,
    isBondOrNonEquity,
    totalHoldings: totalCount || holdings.length,
    holdings,
    yahooSectors: null,
    source,
  };
}

async function fetchSsgaHoldings(symbol: string) {
  if (!SSGA_TICKERS.has(symbol)) return null;
  try {
    const url = `https://www.ssga.com/library-content/products/fund-data/etfs/us/holdings-daily-us-en-${symbol.toLowerCase()}.xlsx`;
    const res = await fetch(url, { headers: standardHeaders, signal: AbortSignal.timeout(7000) });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const rows = await parseXlsxRows(bytes);
    if (rows.length < 6) return null;

    const headerIdx = rows.findIndex(
      (r) => r.some((c) => String(c || "").trim() === "Ticker") && r.some((c) => String(c || "").trim() === "Weight")
    );
    if (headerIdx < 0) return null;

    const headers = rows[headerIdx].map((c) => String(c || "").trim());
    const nameCol = headers.indexOf("Name");
    const tickerCol = headers.indexOf("Ticker");
    const weightCol = headers.indexOf("Weight");
    const sectorCol = headers.indexOf("Sector");
    if (tickerCol < 0 || weightCol < 0) return null;

    const holdings: HoldingItem[] = [];
    for (let i = headerIdx + 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r) continue;
      const rawTicker = String(r[tickerCol] || "").trim();
      const name = String(r[nameCol] || rawTicker).trim();
      const weight = Number(String(r[weightCol] || "").replace(/%/g, "").trim());
      if (!rawTicker || rawTicker === "-" || /CASH|USD/i.test(rawTicker) || !Number.isFinite(weight) || weight <= 0) {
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
        sector: mapIssuerSector(sectorCol >= 0 ? r[sectorCol] : "", key, name),
      });
    }
    return holdings.length > 0 ? { holdings, totalHoldings: holdings.length } : null;
  } catch {
    return null;
  }
}

async function fetchInvescoHoldings(symbol: string) {
  if (!INVESCO_TICKERS.has(symbol)) return null;
  try {
    const url = `https://www.invesco.com/us/financial-products/etfs/holdings/main/holdings/0?audienceType=Investor&action=download&ticker=${encodeURIComponent(symbol)}`;
    const res = await fetch(url, { headers: standardHeaders, signal: AbortSignal.timeout(7000) });
    if (!res.ok) return null;
    const text = await res.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 3) return null;

    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
    const tickerCol = headers.findIndex((h) => h.includes("holding ticker"));
    const nameCol = headers.findIndex((h) => h === "name" || h.includes("company name"));
    const weightCol = headers.findIndex((h) => h.includes("weight"));
    const sectorCol = headers.findIndex((h) => h.includes("sector"));
    if (tickerCol < 0 || weightCol < 0) return null;

    const holdings: HoldingItem[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      const rawTicker = String(cols[tickerCol] || "").trim();
      const name = String(cols[nameCol] || rawTicker).trim();
      const weight = Number(String(cols[weightCol] || "").replace(/%/g, "").trim());
      if (!rawTicker || rawTicker === "-" || /CASH/i.test(rawTicker) || !Number.isFinite(weight) || weight <= 0) {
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
        sector: mapIssuerSector(sectorCol >= 0 ? cols[sectorCol] : "", key, name),
      });
    }
    return holdings.length > 0 ? { holdings, totalHoldings: holdings.length } : null;
  } catch {
    return null;
  }
}

async function getSecMfIndex() {
  if (secMfIndexCache.map && Date.now() - secMfIndexCache.timestamp < 24 * 60 * 60 * 1000) {
    return secMfIndexCache.map;
  }
  try {
    const res = await fetchWithSecRetry("https://www.sec.gov/files/company_tickers_mf.json", 12000);
    if (!res || !res.ok) return null;
    const json = await res.json();
    const map = new Map<string, { cik: string; seriesId: string }>();
    if (Array.isArray(json?.data)) {
      const fields: string[] = json.fields || ["cik", "seriesId", "classId", "symbol"];
      const cikIdx = fields.indexOf("cik");
      const seriesIdx = fields.indexOf("seriesId");
      const symIdx = fields.indexOf("symbol");
      for (const row of json.data) {
        const sym = String(row[symIdx] || "").trim().toUpperCase();
        if (sym && !map.has(sym)) {
          map.set(sym, {
            cik: String(row[cikIdx] || "").trim(),
            seriesId: String(row[seriesIdx] || "").trim(),
          });
        }
      }
    }
    if (map.size > 0) {
      secMfIndexCache = { map, timestamp: Date.now() };
      return map;
    }
  } catch {
    // ignore
  }
  return null;
}

async function fetchSecNportHoldings(symbol: string) {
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
    const accNoNoDashes = accNo.replace(/-/g, "");
    const cikNum = Number(meta.cik);

    let xmlText = "";
    const primaryUrl = `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accNoNoDashes}/primary_doc.xml`;
    const xmlRes = await fetchWithSecRetry(primaryUrl, 12000);
    if (xmlRes && xmlRes.ok) {
      xmlText = await xmlRes.text();
    } else {
      const idxRes = await fetchWithSecRetry(`https://www.sec.gov/Archives/edgar/data/${cikNum}/${accNoNoDashes}/index.json`, 8000);
      if (idxRes && idxRes.ok) {
        const idxJson = await idxRes.json();
        const items = idxJson?.directory?.item || [];
        const xmlFile = items.find((f: { name: string }) => /\.xml$/i.test(f.name) && !/^R\d+\.xml$/i.test(f.name));
        if (xmlFile) {
          const altRes = await fetchWithSecRetry(`https://www.sec.gov/Archives/edgar/data/${cikNum}/${accNoNoDashes}/${xmlFile.name}`, 12000);
          if (altRes && altRes.ok) xmlText = await altRes.text();
        }
      }
    }
    if (!xmlText || !xmlText.includes("<invstOrSec>")) return null;

    const holdingsMap = new Map<string, HoldingItem>();
    const itemRegex = /<invstOrSec>([\s\S]*?)<\/invstOrSec>/g;
    let m;
    while ((m = itemRegex.exec(xmlText)) !== null) {
      const block = m[1];
      const assetCatMatch = block.match(/<assetCat>([^<]+)<\/assetCat>/);
      const assetCat = assetCatMatch ? assetCatMatch[1].trim().toUpperCase() : "";
      if (assetCat && !["EC", "EP", "EQUITY"].includes(assetCat)) continue;

      const nameMatch = block.match(/<name>([^<]+)<\/name>/);
      const name = nameMatch ? decodeXmlEntities(nameMatch[1]).trim() : "";
      const pctMatch = block.match(/<pctVal>([^<]+)<\/pctVal>/);
      const weight = pctMatch ? Number(pctMatch[1]) : 0;
      if (!name || !Number.isFinite(weight) || weight <= 0) continue;

      const tickerMatch =
        block.match(/<ticker[^>]*value="([^"]+)"/) ||
        block.match(/<ticker>([^<]+)<\/ticker>/) ||
        block.match(/otherDesc="TICKER"[^>]*value="([^"]+)"/i);
      const rawTicker = tickerMatch ? decodeXmlEntities(tickerMatch[1]).trim() : "";
      const cusipMatch = block.match(/<cusip>([^<]+)<\/cusip>/);
      const rawCusip = cusipMatch ? cusipMatch[1].trim().toUpperCase() : "";
      const hasTicker = Boolean(rawTicker && rawTicker !== "N/A");
      const key = normalizeHoldingKey(hasTicker ? rawTicker : "", name);
      if (!key) continue;

      const existing = holdingsMap.get(key);
      if (existing) {
        existing.weight = Number((existing.weight + weight).toFixed(4));
      } else {
        holdingsMap.set(key, {
          key,
          code: key,
          cusip: rawCusip && rawCusip !== "000000000" ? rawCusip : "",
          hasTicker,
          name,
          weight: Number(weight.toFixed(4)),
          sector: inferSector(key, name),
        });
      }
    }

    const holdings = Array.from(holdingsMap.values());
    return holdings.length > 0 ? { holdings, totalHoldings: holdings.length } : null;
  } catch {
    return null;
  }
}

async function fetchOverseasEtfHoldings(code: string, fallbackName: string, fallbackExchange: string): Promise<EtfFetchResult> {
  const symbol = String(code || "").trim().toUpperCase();

  const fullHoldingsPromise = (async () => {
    const ssga = await fetchSsgaHoldings(symbol);
    if (ssga?.holdings?.length) return { ...ssga, source: "SSGA" };
    const invesco = await fetchInvescoHoldings(symbol);
    if (invesco?.holdings?.length) return { ...invesco, source: "INVESCO" };
    const sec = await fetchSecNportHoldings(symbol);
    if (sec?.holdings?.length) return { ...sec, source: "SEC_NPORT" };
    return null;
  })();

  const yahooPromise = (async () => {
    const { cookie, crumb } = await getYahooCrumb();
    if (!crumb) return null;
    const url = `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=topHoldings,fundProfile,price&crumb=${encodeURIComponent(crumb)}`;
    const res = await fetch(url, {
      headers: { ...standardHeaders, Cookie: cookie },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.quoteSummary?.result?.[0] || null;
  })().catch(() => null);

  const [fullData, yhData] = await Promise.all([fullHoldingsPromise, yahooPromise]);

  const holdingsMap = new Map<string, HoldingItem>();
  const isPartialTop25 = !(fullData?.holdings?.length);

  if (fullData?.holdings?.length) {
    for (const h of fullData.holdings) {
      holdingsMap.set(h.key, h);
    }
  }

  let yahooSectors: Record<string, number> | null = null;
  const sw = yhData?.topHoldings?.sectorWeightings || [];
  if (sw.length > 0) {
    yahooSectors = {};
    for (const entry of sw) {
      for (const [k, v] of Object.entries(entry as Record<string, { raw?: number }>)) {
        const label = YAHOO_SECTOR_LABELS[k];
        const pct = Number(v?.raw) * 100;
        if (label && Number.isFinite(pct) && pct > 0) {
          yahooSectors[label] = (yahooSectors[label] || 0) + pct;
        }
      }
    }
  }

  const holdings = Array.from(holdingsMap.values()).sort((a, b) => b.weight - a.weight);
  const resolvedName = fallbackName || yhData?.price?.longName || yhData?.price?.shortName || symbol;
  const quoteType = String(yhData?.price?.quoteType || "").toUpperCase();
  const isIndividualStock = Boolean(quoteType && quoteType !== "ETF");
  const bondPos = Number(yhData?.topHoldings?.bondPosition?.raw);
  const categoryName = String(yhData?.fundProfile?.categoryName || "");
  const isBondOrNonEquity = Boolean(
    (Number.isFinite(bondPos) && bondPos > 0.5) ||
    /bond|treasury|government|fixed income|credit|high yield|municipal|commodity|gold|silver|채권|국채|금현물|원자재/i.test(
      `${categoryName} ${resolvedName}`
    )
  );
  const exchangeCode = String(fallbackExchange || yhData?.price?.exchange || "US").trim().toUpperCase();

  return {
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
    source: fullData?.source || "UNKNOWN",
  };
}

function isEligibleForDbCache(data: EtfFetchResult): boolean {
  return Boolean(
    data &&
    !data.isPartialTop25 &&
    !data.isIndividualStock &&
    !data.isBondOrNonEquity &&
    Array.isArray(data.holdings) &&
    data.holdings.length > 0
  );
}

function parseJwtRole(authHeader: string): string | null {
  try {
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    return typeof payload?.role === "string" ? payload.role : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const cronSecret = Deno.env.get("CRON_SECRET");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const authHeader = req.headers.get("authorization") || "";
    const secretHeader = req.headers.get("x-cron-secret") || "";
    const jwtRole = parseJwtRole(authHeader);

    const isServiceRoleJwt = jwtRole === "service_role";
    const isExactServiceKey = Boolean(serviceRoleKey && authHeader === `Bearer ${serviceRoleKey}`);
    const isCronSecretMatch = Boolean(
      cronSecret && (secretHeader === cronSecret || authHeader === `Bearer ${cronSecret}`)
    );

    const isAuthorized = cronSecret
      ? isCronSecretMatch || isExactServiceKey || isServiceRoleJwt
      : isExactServiceKey || isServiceRoleJwt;

    console.log("[refresh-etf-holdings] request received", {
      method: req.method,
      hasAuthHeader: Boolean(authHeader),
      jwtRole,
      isExactServiceKey,
      isServiceRoleJwt,
      isAuthorized,
    });

    if (!isAuthorized) {
      console.warn("[refresh-etf-holdings] unauthorized request rejected (401)");
      return new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      serviceRoleKey
    );

    const { data: rows, error } = await supabase
      .from("etf_holdings_cache")
      .select("code, exchange_code, name, currency, source")
      .order("code", { ascending: true });

    if (error) {
      throw new Error(`Failed to load etf_holdings_cache: ${error.message}`);
    }

    const list = Array.isArray(rows) ? rows : [];
    console.log(`[refresh-etf-holdings] loaded ${list.length} ETF(s) from etf_holdings_cache`);
    const results: Array<Record<string, unknown>> = [];
    let updatedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    for (let i = 0; i < list.length; i++) {
      const row = list[i];
      const isDom = row.currency === "KRW";

      try {
        const freshData = isDom
          ? await fetchDomesticEtfHoldings(row.code, row.name, row.exchange_code)
          : await fetchOverseasEtfHoldings(row.code, row.name, row.exchange_code);

        if (!isEligibleForDbCache(freshData)) {
          skippedCount += 1;
          const reason = freshData.isPartialTop25
            ? "partial_top25_only"
            : freshData.isIndividualStock
              ? "individual_stock"
              : freshData.isBondOrNonEquity
                ? "non_equity"
                : "empty_holdings";
          console.log(`[refresh-etf-holdings] [${row.code}] skipped: ${reason}`);
          results.push({
            code: row.code,
            status: "skipped",
            reason,
          });
        } else {
          const { error: upsertErr } = await supabase
            .from("etf_holdings_cache")
            .upsert(
              {
                code: freshData.code,
                exchange_code: freshData.exchangeCode || row.exchange_code,
                name: freshData.name || row.name || freshData.code,
                currency: isDom ? "KRW" : "USD",
                total_holdings: freshData.totalHoldings || freshData.holdings.length,
                holdings: freshData.holdings,
                yahoo_sectors: freshData.yahooSectors || null,
                source: freshData.source,
                updated_at: new Date().toISOString(),
              },
              { onConflict: "code" }
            );

          if (upsertErr) {
            failedCount += 1;
            console.error(`[refresh-etf-holdings] [${row.code}] upsert error:`, upsertErr.message);
            results.push({ code: row.code, status: "failed", reason: upsertErr.message });
          } else {
            updatedCount += 1;
            console.log(
              `[refresh-etf-holdings] [${row.code}] updated (${freshData.totalHoldings} holdings, source=${freshData.source})`
            );
            results.push({
              code: row.code,
              status: "updated",
              totalHoldings: freshData.totalHoldings,
              source: freshData.source,
            });
          }
        }
      } catch (e) {
        failedCount += 1;
        const msg = e instanceof Error ? e.message : String(e);
        console.error(`[refresh-etf-holdings] [${row.code}] exception:`, msg);
        results.push({
          code: row.code,
          status: "failed",
          reason: msg,
        });
      }

      if (!isDom && i < list.length - 1) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }

    console.log(
      `[refresh-etf-holdings] finished: total=${list.length}, updated=${updatedCount}, skipped=${skippedCount}, failed=${failedCount}`
    );

    return new Response(
      JSON.stringify({
        ok: true,
        executedAt: new Date().toISOString(),
        total: list.length,
        updatedCount,
        skippedCount,
        failedCount,
        results,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[refresh-etf-holdings] Error:", err);
    return new Response(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : "Unknown error",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
