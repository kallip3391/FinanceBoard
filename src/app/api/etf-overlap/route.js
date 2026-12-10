import { NextResponse } from 'next/server';
import {
  SECTOR_COLOR_MAP,
  normalizeCompanyName,
  getEtfHoldingsWithDbCache
} from '@/lib/etfHoldingsService';

const ETF_PALETTE = ['#8b5cf6', '#10b981', '#f59e0b'];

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

    // 1. 각 ETF 구성종목 병렬 조회 (인메모리 -> Supabase DB -> 실시간 수집 후 DB 적재)
    const etfResults = await Promise.all(
      rawEtfs.map(async (item, idx) => {
        const data = await getEtfHoldingsWithDbCache(item);
        return {
          ...data,
          color: item.color || ETF_PALETTE[idx % ETF_PALETTE.length]
        };
      })
    );

    const emptyEtf = etfResults.find(e => !e.holdings || e.holdings.length === 0);
    if (emptyEtf) {
      const label = emptyEtf.name || emptyEtf.code;
      const code = String(emptyEtf.code || '').replace(/\.(KS|KQ)$/i, '').trim();
      const stockTitle = code && label !== code ? `${label}(${code})` : label;
      const isActiveEtf = /액티브|active/i.test(label);
      const isNonEquity = Boolean(
        emptyEtf.isBondOrNonEquity ||
        /bond|treasury|government|fixed income|credit|high yield|municipal|commodity|gold|silver|채권|국채|금현물|원자재/i.test(
          label
        )
      );
      return NextResponse.json(
        {
          error: isActiveEtf
            ? `'${stockTitle}'은(는) 액티브 ETF로, ETF 구성종목 비교를 지원하지 않습니다.`
            : emptyEtf.isIndividualStock
            ? `'${stockTitle}'은(는) 개별 종목으로, ETF 구성종목 비교를 지원하지 않습니다.`
            : isNonEquity
            ? `'${stockTitle}'은(는) 채권·원자재 등 비주식형 ETF로, 주식 구성종목 비교를 지원하지 않습니다.`
            : `'${stockTitle}' ETF의 구성종목 데이터를 불러올 수 없습니다. (비주식형 ETF이거나 보유종목 데이터가 제공되지 않습니다.)`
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
        p12Count: `${p12.count}종목`,
        p13Count: `${p13.count}종목`,
        p23Count: `${p23.count}종목`,
        center: `${centerPct}%`,
        centerCount: `${allCommonCount}종목`,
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
