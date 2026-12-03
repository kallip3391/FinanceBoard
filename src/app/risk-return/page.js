"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  Compass,
  Search,
  RefreshCw,
  X,
  Plus,
  Check,
  AlertCircle,
  Sliders,
  BarChart2
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

const PERIOD_OPTIONS = [
  { id: "1y", label: "1년" },
  { id: "3y", label: "3년" },
  { id: "5y", label: "5년" },
  { id: "10y", label: "10년" },
  { id: "max", label: "전체" }
];

const TARGET_DOT_COLORS = [
  "bg-sky-600",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-rose-500"
];

const PAIR_COLOR_PALETTE = [
  "#0284c7",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#ec4899",
  "#06b6d4"
];

const isDomesticItem = (item) =>
  item.currency === "KRW" ||
  item.market === "KOSPI" ||
  item.market === "KOSDAQ" ||
  /^\d[0-9A-Z]{5}/i.test(item.code || item.symbol || "");

const normalizeStockItem = (item) => {
  const isDom = isDomesticItem(item);
  const symbol = isDom
    ? item.symbol || `${item.code}.${item.market === "KOSDAQ" ? "KQ" : "KS"}`
    : item.symbol || item.code;
  return {
    symbol,
    code: item.code || symbol,
    name: item.name || symbol,
    market: item.market || (isDom ? "KOSPI" : "US"),
    currency: isDom ? "KRW" : "USD"
  };
};

const formatDisplayName = (name = "") => {
  const m = name.match(/^[^\s(]+\s*\((.+)\)$/);
  return m ? m[1] : name;
};

/**
 * 종목 검색 입력 + 드롭다운 공용 컴포넌트 (기준종목 / 조회대상종목 공용)
 */
function StockSearchField({
  placeholder,
  disabled = false,
  onSelect,
  onEmptySearchAlert,
  ariaLabel
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [isSearching, setIsSearching] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
        setSelectedIdx(0);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  useEffect(() => {
    if (isOpen && listRef.current) {
      const el = listRef.current.children[selectedIdx];
      if (el) el.scrollIntoView({ block: "nearest" });
    }
  }, [selectedIdx, isOpen]);

  const executeSearch = async (rawQuery) => {
    const trimmed = (rawQuery || "").trim();
    if (!trimmed) {
      setResults([]);
      setIsOpen(false);
      return [];
    }
    setIsSearching(true);
    try {
      const res = await fetch(`/api/stock-search?q=${encodeURIComponent(trimmed)}`);
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list) && list.length > 0) {
          const sliced = list.slice(0, 8);
          setResults(sliced);
          setSelectedIdx(0);
          setIsOpen(true);
          return sliced;
        }
      }
      setResults([]);
      setIsOpen(false);
      return [];
    } catch {
      setResults([]);
      setIsOpen(false);
      return [];
    } finally {
      setIsSearching(false);
    }
  };

  const handleSelectItem = (item) => {
    onSelect(normalizeStockItem(item));
    setQuery("");
    setResults([]);
    setSelectedIdx(0);
    setIsOpen(false);
  };

  const handleInputChange = (e) => {
    const clean = e.target.value
      .replace(/[^a-zA-Z0-9가-힣ㄱ-ㅎㅏ-ㅣ\s]/g, "")
      .replace(/[a-z]/g, (ch) => ch.toUpperCase());
    setQuery(clean);
    if (isOpen) {
      setIsOpen(false);
      setResults([]);
      setSelectedIdx(0);
    }
  };

  const handleKeyDown = async (e) => {
    if (disabled) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isOpen && results.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIdx((prev) => Math.min(results.length - 1, prev + 1));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIdx((prev) => Math.max(0, prev - 1));
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setIsOpen(false);
        return;
      }
      if (e.key === "Enter" && !e.nativeEvent?.isComposing) {
        e.preventDefault();
        handleSelectItem(results[selectedIdx] || results[0]);
        return;
      }
    } else if (e.key === "Enter" && !e.nativeEvent?.isComposing) {
      e.preventDefault();
      const trimmed = query.trim();
      if (!trimmed) return;
      const list = await executeSearch(trimmed);
      if (list.length === 0) {
        onEmptySearchAlert?.(trimmed);
      }
    }
  };

  const handleButtonSearch = async () => {
    if (disabled) return;
    const trimmed = query.trim();
    if (!trimmed) return;
    if (isOpen && results.length > 0) {
      handleSelectItem(results[selectedIdx] || results[0]);
      return;
    }
    const list = await executeSearch(trimmed);
    if (list.length === 0) {
      onEmptySearchAlert?.(trimmed);
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          type="text"
          disabled={disabled}
          aria-label={ariaLabel}
          value={query}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck="false"
          className={`w-full h-9 pl-3 pr-9 text-xs bg-slate-50 border border-slate-200 rounded-xl font-semibold transition-all uppercase placeholder:normal-case placeholder:font-normal placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 ${
            disabled ? "opacity-55 cursor-not-allowed bg-slate-100" : ""
          }`}
        />
        {isSearching ? (
          <RefreshCw size={14} className="absolute right-3 text-slate-400 animate-spin" />
        ) : (
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleButtonSearch}
            className="absolute right-2.5 p-1 text-slate-400 hover:text-sky-600 transition-colors cursor-pointer disabled:cursor-not-allowed"
            aria-label="종목 검색"
          >
            <Search size={14} />
          </button>
        )}
      </div>

      {isOpen && results.length > 0 && (
        <div
          ref={listRef}
          className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-50 divide-y divide-slate-100 max-h-[216px] overflow-y-auto text-xs"
        >
          {results.map((item, idx) => {
            const isSelected = idx === selectedIdx;
            const isDom = isDomesticItem(item);
            return (
              <button
                key={`${item.code || item.symbol}-${idx}`}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleSelectItem(item)}
                className={`w-full px-3 py-2 text-left flex items-center justify-between transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-sky-50/90 text-sky-950 font-bold border-l-3 border-sky-600 pl-2.5"
                    : "hover:bg-slate-50 text-slate-800"
                }`}
              >
                <div className="min-w-0 pr-2 flex-1">
                  <div className="truncate text-xs font-bold leading-tight">{item.name}</div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span
                      className={`text-[10px] font-bold px-1.5 rounded shrink-0 ${
                        isDom
                          ? "bg-blue-50 text-blue-600 border border-blue-200/60"
                          : "bg-amber-50 text-amber-700 border border-amber-200/60"
                      }`}
                    >
                      {isDom ? "국내" : "해외"}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400 truncate">
                      {item.code || item.symbol}
                      {item.market ? ` · ${item.market}` : ""}
                    </span>
                  </div>
                </div>
                {isSelected && (
                  <span className="text-[10px] px-2 py-0.5 rounded-md bg-sky-600 text-white font-bold shrink-0">
                    선택
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * 점 배열을 부드러운 Catmull-Rom 큐빅 베지어 SVG path로 변환
 */
function buildSmoothSvgPath(points) {
  if (!points || points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${points[1].x.toFixed(1)} ${points[1].y.toFixed(1)}`;
  }

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? i : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

/**
 * 우측 상단 4사분면 리스크 · 리턴 산점도 SVG 컴포넌트
 */
function RiskReturnScatterChart({
  data,
  xMode,
  selectedIdx,
  onSelectIdx,
  hiddenTargetIndices = new Set(),
  hiddenPairKeys = []
}) {
  const [hoveredDot, setHoveredDot] = useState(null);

  const visibleIndexedRows = useMemo(() => {
    if (!data?.mixRows) return [];
    return data.mixRows
      .map((row, origIdx) => ({ row, origIdx }))
      .filter(
        ({ row }) =>
          !(row.pairIndices || []).some((i) => hiddenTargetIndices.has(i)) &&
          !hiddenPairKeys.includes(row.pairKey || "1-2")
      );
  }, [data, hiddenTargetIndices, hiddenPairKeys]);

  const chartGeometry = useMemo(() => {
    if (!data) return null;

    const getXVal = (item) => (xMode === "vol" ? item.volatility : Math.abs(item.mdd));
    const mixX = data.mixRows.map(getXVal);
    const mixY = data.mixRows.map((r) => r.cagr);

    const rawMinX = Math.min(...mixX);
    const rawMaxX = Math.max(...mixX);
    const rawMinY = Math.min(...mixY);
    const rawMaxY = Math.max(...mixY);

    // 조합 비중 결과 기준: MIN 내림 - 1%, MAX 올림 + 1%
    const xMin = Math.max(0, Math.floor(rawMinX) - 1);
    const xMax = Math.max(xMin + 2, Math.ceil(rawMaxX) + 1);
    const yMin = Math.floor(rawMinY) - 1;
    const yMax = Math.max(yMin + 2, Math.ceil(rawMaxY) + 1);

    const W = 960;
    const H = 475;
    const padL = 54;
    const padR = 20;
    const padT = 14;
    const padB = 36;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const px = (x) => padL + ((x - xMin) / Math.max(1, xMax - xMin)) * plotW;
    const py = (y) => padT + plotH - ((y - yMin) / Math.max(1, yMax - yMin)) * plotH;

    const buildTicks = (minVal, maxVal, targetCount) => {
      const span = maxVal - minVal;
      const step = Math.max(1, Math.round(span / targetCount));
      const ticks = [];
      for (let v = minVal; v < maxVal - step * 0.35; v += step) {
        ticks.push(Math.round(v));
      }
      if (ticks[ticks.length - 1] !== maxVal) {
        ticks.push(Math.round(maxVal));
      }
      return ticks;
    };

    const xTicks = buildTicks(xMin, xMax, 6);
    const yTicks = buildTicks(yMin, yMax, 5);

    return { W, H, padL, padR, padT, padB, plotW, plotH, xMin, xMax, yMin, yMax, px, py, xTicks, yTicks, getXVal };
  }, [data, xMode]);

  if (!data || !chartGeometry) return null;

  const { W, H, padL, padT, plotW, plotH, px, py, xTicks, yTicks, getXVal } = chartGeometry;
  // 4사분면 절대 고정 기준선 (수익률 10% · 변동성 15% / MDD 20%)
  const originXVal = xMode === "vol" ? 15 : 20;
  const originYVal = 10;
  const baseX = Math.min(padL + plotW, Math.max(padL, px(originXVal)));
  const baseY = Math.min(padT + plotH, Math.max(padT, py(originYVal)));

  const allPairKeys = [];
  const allPairKeySet = new Set();
  data.mixRows.forEach((row) => {
    const key = row.pairKey || "1-2";
    if (!allPairKeySet.has(key)) {
      allPairKeySet.add(key);
      allPairKeys.push(key);
    }
  });
  const pairColorByKey = Object.fromEntries(
    allPairKeys.map((key, idx) => [
      key,
      PAIR_COLOR_PALETTE[idx % PAIR_COLOR_PALETTE.length]
    ])
  );
  const isMultiPair = allPairKeys.length > 1;

  const pairGroups = [];
  const pairMap = new Map();
  visibleIndexedRows.forEach(({ row }) => {
    const key = row.pairKey || "1-2";
    if (!pairMap.has(key)) {
      const group = {
        pairKey: key,
        pairLabel: row.pairLabel || key,
        color: pairColorByKey[key] || "#0284c7",
        points: []
      };
      pairMap.set(key, group);
      pairGroups.push(group);
    }
    pairMap.get(key).points.push({ x: px(getXVal(row)), y: py(row.cagr) });
  });
  const pairCurves = pairGroups.map((g) => ({
    ...g,
    path: buildSmoothSvgPath(g.points)
  }));

  const seenSingleAssets = new Set();
  const singleAssetPillOrigIndices = new Set();
  if (isMultiPair) {
    visibleIndexedRows.forEach(({ row, origIdx }) => {
      const idx100 = row.weights?.findIndex((w) => w === 100) ?? -1;
      if (idx100 >= 0 && !seenSingleAssets.has(idx100)) {
        seenSingleAssets.add(idx100);
        singleAssetPillOrigIndices.add(origIdx);
      }
    });
  }

  const isSelectedVisible = visibleIndexedRows.some((item) => item.origIdx === selectedIdx);
  const activeRow = isSelectedVisible ? data.mixRows[selectedIdx] : null;
  const activeX = activeRow ? px(getXVal(activeRow)) : null;
  const activeY = activeRow ? py(activeRow.cagr) : null;

  return (
    <div className="relative w-full flex-1 min-h-0 flex items-center justify-center">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full max-h-full block select-none" preserveAspectRatio="xMidYMid meet" role="img" aria-label="리스크 리턴 산점도">
        <defs>
          <clipPath id="rrPlotClip">
            <rect x={padL} y={padT} width={plotW} height={plotH} rx="12" ry="12" />
          </clipPath>
          <linearGradient id="rrCurveGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#0ea5e9" />
            <stop offset="50%" stopColor="#0284c7" />
            <stop offset="100%" stopColor="#10b981" />
          </linearGradient>
          <filter id="rrDotShadow" x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#0f172a" floodOpacity="0.16" />
          </filter>
          <filter id="rrCurveGlow" x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#0284c7" floodOpacity="0.22" />
          </filter>
        </defs>

        {/* 플롯 배경 카드 & 4사분면 은은한 틴트 */}
        <g clipPath="url(#rrPlotClip)">
          <rect x={padL} y={padT} width={plotW} height={plotH} fill="#f8fafc" />
          <rect x={padL} y={padT} width={Math.max(0, baseX - padL)} height={Math.max(0, baseY - padT)} fill="#10b981" fillOpacity="0.065" />
          <rect x={baseX} y={padT} width={Math.max(0, padL + plotW - baseX)} height={Math.max(0, baseY - padT)} fill="#0ea5e9" fillOpacity="0.055" />
          <rect x={padL} y={baseY} width={Math.max(0, baseX - padL)} height={Math.max(0, padT + plotH - baseY)} fill="#94a3b8" fillOpacity="0.06" />
          <rect x={baseX} y={baseY} width={Math.max(0, padL + plotW - baseX)} height={Math.max(0, padT + plotH - baseY)} fill="#f43f5e" fillOpacity="0.06" />

          {/* 격자선 */}
          {yTicks.map((val) => {
            const yy = py(val);
            return (
              <line
                key={`grid-y-${val}`}
                x1={padL}
                y1={yy}
                x2={padL + plotW}
                y2={yy}
                stroke="#e2e8f0"
                strokeWidth="1"
                strokeDasharray="3 4"
              />
            );
          })}
          {xTicks.map((val) => {
            const xx = px(val);
            return (
              <line
                key={`grid-x-${val}`}
                x1={xx}
                y1={padT}
                x2={xx}
                y2={padT + plotH}
                stroke="#e2e8f0"
                strokeWidth="1"
                strokeDasharray="3 4"
              />
            );
          })}

          {/* 4사분면 절대 고정 기준선 */}
          <line x1={baseX} y1={padT} x2={baseX} y2={padT + plotH} stroke="#9333ea" strokeWidth="1.2" strokeDasharray="5 4" opacity="0.45" />
          <line x1={padL} y1={baseY} x2={padL + plotW} y2={baseY} stroke="#9333ea" strokeWidth="1.2" strokeDasharray="5 4" opacity="0.45" />

          {/* 선택된 점의 축 가이드 보조선 */}
          {activeX != null && activeY != null && (
            <g opacity="0.55">
              <line x1={activeX} y1={activeY} x2={activeX} y2={padT + plotH} stroke="#0284c7" strokeWidth="1.2" strokeDasharray="3 3" />
              <line x1={padL} y1={activeY} x2={activeX} y2={activeY} stroke="#0284c7" strokeWidth="1.2" strokeDasharray="3 3" />
            </g>
          )}
        </g>

        {/* 플롯 외곽 라운드 보더 */}
        <rect x={padL} y={padT} width={plotW} height={plotH} rx="12" ry="12" fill="none" stroke="#e2e8f0" strokeWidth="1.2" />

        {/* 사분면 필 배지 라벨 */}
        <g opacity="0.92">
          <rect x={padL + 10} y={padT + 10} width="88" height="20" rx="6" fill="#ffffff" fillOpacity="0.82" stroke="#d1fae5" />
          <text x={padL + 54} y={padT + 24} textAnchor="middle" fontSize="11" fontWeight="800" fill="#059669">고수익 · 저위험</text>

          <rect x={padL + plotW - 98} y={padT + 10} width="88" height="20" rx="6" fill="#ffffff" fillOpacity="0.82" stroke="#bae6fd" />
          <text x={padL + plotW - 54} y={padT + 24} textAnchor="middle" fontSize="11" fontWeight="800" fill="#0284c7">고수익 · 고위험</text>

          <rect x={padL + 10} y={padT + plotH - 30} width="88" height="20" rx="6" fill="#ffffff" fillOpacity="0.82" stroke="#e2e8f0" />
          <text x={padL + 54} y={padT + plotH - 16} textAnchor="middle" fontSize="11" fontWeight="800" fill="#64748b">저수익 · 저위험</text>

          <rect x={padL + plotW - 98} y={padT + plotH - 30} width="88" height="20" rx="6" fill="#ffffff" fillOpacity="0.82" stroke="#fecdd3" />
          <text x={padL + plotW - 54} y={padT + plotH - 16} textAnchor="middle" fontSize="11" fontWeight="800" fill="#e11d48">저수익 · 고위험</text>
        </g>

        {/* 축 눈금 */}
        {yTicks.map((val) => {
          const yy = py(val);
          return (
            <text key={`y-${val}`} x={padL - 8} y={yy + 4} textAnchor="end" fontSize="11.5" fontWeight="600" fill="#64748b">
              {val}%
            </text>
          );
        })}
        {xTicks.map((val) => {
          const xx = px(val);
          return (
            <text key={`x-${val}`} x={xx} y={padT + plotH + 18} textAnchor="middle" fontSize="11.5" fontWeight="600" fill="#64748b">
              {val}%
            </text>
          );
        })}

        {/* 축 제목 */}
        <text x={padL + plotW / 2} y={H - 6} textAnchor="middle" fontSize="12" fontWeight="700" fill="#475569">
          {xMode === "vol" ? "연환산 변동성 (σ %) →" : "최대낙폭 크기 (|MDD| %) →"}
        </text>
        <text
          x={12}
          y={padT + plotH / 2}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="12"
          fontWeight="700"
          fill="#475569"
          style={{ writingMode: "vertical-rl", textOrientation: "upright", letterSpacing: "0.5px" }}
        >
          연환산 수익률
        </text>

        {/* 페어별 100:0 ~ 0:100 Smooth Bezier 곡선 */}
        {!isMultiPair && visibleIndexedRows.length > 1 && (
          <path
            d={pairCurves[0]?.path || ""}
            fill="none"
            stroke="url(#rrCurveGrad)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#rrCurveGlow)"
            opacity="0.9"
          />
        )}
        {isMultiPair &&
          pairCurves.map((curve) => (
            <path
              key={`curve-${curve.pairKey}`}
              d={curve.path}
              fill="none"
              stroke={curve.color}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.78"
            />
          ))}

        {/* 10% 단위 혼합 조합 점 */}
        {visibleIndexedRows.map(({ row, origIdx }, visiblePos) => {
          const cx = px(getXVal(row));
          const cy = py(row.cagr);
          const isActive = origIdx === selectedIdx;
          const isEnd = isMultiPair
            ? singleAssetPillOrigIndices.has(origIdx)
            : visiblePos === 0 || visiblePos === visibleIndexedRows.length - 1;
          const idx100 = row.weights?.findIndex((w) => w === 100) ?? -1;
          const labelText = isMultiPair && !isActive && isEnd && idx100 >= 0
            ? `${idx100 + 1}번 100%`
            : row.label || `${row.w1}:${row.w2}`;
          const pillW = labelText.length * 6.8 + 12;
          const pairColor = pairColorByKey[row.pairKey || "1-2"] || "#0ea5e9";
          const dotColor = isActive
            ? "#0284c7"
            : row.isMaxSharpe
              ? "#10b981"
              : isMultiPair
                ? pairColor
                : "#0ea5e9";
          return (
            <g
              key={`${row.pairKey || "1-2"}-${row.w1}-${row.w2}`}
              className="cursor-pointer"
              onClick={() => onSelectIdx(origIdx)}
              onMouseEnter={() =>
                setHoveredDot({
                  x: cx,
                  y: cy,
                  title: `혼합 ${row.label || `${row.w1}:${row.w2}`}${row.isMaxSharpe ? " (최대 샤프)" : row.isMinVol ? " (최소 변동성)" : ""}`,
                  cagr: row.cagr,
                  vol: row.volatility,
                  mdd: row.mdd,
                  sharpe: row.sharpe
                })
              }
              onMouseLeave={() => setHoveredDot(null)}
            >
              {isActive && (
                <>
                  <circle cx={cx} cy={cy} r="16" fill="#0284c7" fillOpacity="0.12" />
                  <circle cx={cx} cy={cy} r="11.5" fill="#0284c7" fillOpacity="0.22" />
                </>
              )}
              <circle
                cx={cx}
                cy={cy}
                r={isActive ? 7.5 : isEnd ? 5.8 : isMultiPair ? 4.2 : 5}
                fill={dotColor}
                fillOpacity={1}
                stroke="#ffffff"
                strokeWidth={isActive ? 2.5 : isMultiPair ? 1.6 : 2}
                filter="url(#rrDotShadow)"
              />
              {(isActive || isEnd) && (
                <g filter={isActive ? "url(#rrDotShadow)" : undefined}>
                  <rect
                    x={cx - pillW / 2}
                    y={cy - 30}
                    width={pillW}
                    height="17"
                    rx="6"
                    fill={isActive ? "#0284c7" : "#ffffff"}
                    fillOpacity={isActive ? "0.96" : "0.9"}
                    stroke={isActive ? "#0284c7" : "#cbd5e1"}
                    strokeWidth="1"
                  />
                  <text
                    x={cx}
                    y={cy - 18.5}
                    textAnchor="middle"
                    fontSize="10.5"
                    fontWeight="800"
                    fill={isActive ? "#ffffff" : "#475569"}
                  >
                    {labelText}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>

      {/* 호버 플로팅 툴팁 */}
      {hoveredDot && (
        <div
          className="pointer-events-none absolute z-20 bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl shadow-lg px-3 py-2 text-xs tabular-nums"
          style={{
            left: `${Math.min(72, Math.max(6, (hoveredDot.x / W) * 100))}%`,
            top: `${Math.max(4, (hoveredDot.y / H) * 100 - 16)}%`,
            transform: "translate(-50%, -100%)"
          }}
        >
          <div className="font-extrabold text-slate-900 mb-1">{hoveredDot.title}</div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
            <span>수익률 <strong className={hoveredDot.cagr >= 0 ? "text-rose-600" : "text-blue-600"}>{hoveredDot.cagr > 0 ? `+${hoveredDot.cagr}%` : `${hoveredDot.cagr}%`}</strong></span>
            <span>변동성 <strong className="text-slate-900">{hoveredDot.vol}%</strong></span>
            <span>샤프 <strong className="text-sky-600">{hoveredDot.sharpe}</strong></span>
            <span>MDD <strong className="text-blue-600">{hoveredDot.mdd}%</strong></span>
          </div>
        </div>
      )}
    </div>
  );
}

export default function RiskReturnPage() {
  const { user } = useAuth();

  const [period, setPeriod] = useState("5y");
  const [targetStocks, setTargetStocks] = useState([]);
  const [hiddenTargetSymbols, setHiddenTargetSymbols] = useState([]);
  const [hiddenPairKeys, setHiddenPairKeys] = useState([]);
  const [analyzedTargetSymbols, setAnalyzedTargetSymbols] = useState([]);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [resultData, setResultData] = useState(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [xMode, setXMode] = useState("vol");

  const toggleTargetChartVisibility = (symbol) => {
    const isCurrentlyHidden = hiddenTargetSymbols.includes(symbol);
    const nextHiddenSymbols = isCurrentlyHidden
      ? hiddenTargetSymbols.filter((s) => s !== symbol)
      : [...hiddenTargetSymbols, symbol];

    setHiddenTargetSymbols(nextHiddenSymbols);

    // 좌측에서 종목을 다시 체크할 때 해당 종목이 포함된(그리고 상대 종목도 체크된) 우측 조합들도 함께 체크
    if (isCurrentlyHidden && resultData?.mixRows) {
      const targetIdx = analyzedTargetSymbols.indexOf(symbol);
      if (targetIdx >= 0) {
        const nextHiddenIdxSet = new Set();
        analyzedTargetSymbols.forEach((sym, i) => {
          if (nextHiddenSymbols.includes(sym)) nextHiddenIdxSet.add(i);
        });

        const pairKeysToCheck = new Set();
        resultData.mixRows.forEach((r) => {
          const indices = r.pairIndices || [];
          if (
            indices.includes(targetIdx) &&
            !indices.some((i) => nextHiddenIdxSet.has(i))
          ) {
            pairKeysToCheck.add(r.pairKey || "1-2");
          }
        });

        if (pairKeysToCheck.size > 0) {
          setHiddenPairKeys((prev) => prev.filter((k) => !pairKeysToCheck.has(k)));
        }
      }
    }
  };

  const togglePairChartVisibility = (pairKey) => {
    setHiddenPairKeys((prev) =>
      prev.includes(pairKey) ? prev.filter((k) => k !== pairKey) : [...prev, pairKey]
    );
  };

  const handleAddTargetStock = (stock) => {
    if (targetStocks.length >= 4) return;
    if (targetStocks.some((s) => s.symbol === stock.symbol)) {
      setErrorMsg("이미 조회대상종목에 추가된 종목입니다.");
      return;
    }
    setErrorMsg("");
    setHiddenTargetSymbols((prev) => prev.filter((s) => s !== stock.symbol));
    setTargetStocks((prev) => [...prev, stock]);
  };

  const handleRemoveTargetStock = (idx) => {
    const removed = targetStocks[idx];
    setTargetStocks((prev) => prev.filter((_, i) => i !== idx));
    if (removed?.symbol) {
      setHiddenTargetSymbols((prev) => prev.filter((s) => s !== removed.symbol));
    }
  };

  const handleRunAnalysis = useCallback(async () => {
    if (targetStocks.length === 0) {
      setErrorMsg("조회대상종목을 1개 이상 선택해 주세요 (최대 4개).");
      return;
    }

    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/risk-return", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          period,
          targetStocks
        })
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "분석 데이터를 불러오지 못했습니다.");
        return;
      }
      setResultData(json);
      setAnalyzedTargetSymbols(targetStocks.map((s) => s.symbol));
      setHiddenPairKeys([]);
      setSelectedIdx(json.defaultSelectedIdx ?? 0);
    } catch {
      setErrorMsg("네트워크 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setLoading(false);
    }
  }, [period, targetStocks]);

  const hiddenTargetIndices = useMemo(() => {
    const set = new Set();
    analyzedTargetSymbols.forEach((sym, idx) => {
      if (hiddenTargetSymbols.includes(sym)) set.add(idx);
    });
    return set;
  }, [analyzedTargetSymbols, hiddenTargetSymbols]);

  const pairLegendItems = useMemo(() => {
    if (!resultData?.mixRows) return [];
    const seen = [];
    const map = new Set();
    const isRowStockEnabled = (row) =>
      !(row.pairIndices || []).some((i) => hiddenTargetIndices.has(i));

    resultData.mixRows.forEach((r) => {
      const key = r.pairKey || "1-2";
      const colorIdx = map.size;
      if (!map.has(key)) {
        map.add(key);
        seen.push({
          pairKey: key,
          pairLabel: r.pairLabel || key,
          pairIndices: r.pairIndices || [],
          color: PAIR_COLOR_PALETTE[colorIdx % PAIR_COLOR_PALETTE.length],
          stockDisabled: !isRowStockEnabled(r)
        });
      }
    });
    return seen;
  }, [resultData, hiddenTargetIndices]);

  const selectedMix = resultData?.mixRows?.[selectedIdx] || null;

  return (
    <div className="w-full max-w-[1680px] mx-auto px-4 py-4 md:p-0 space-y-6 animate-fade-in text-slate-800">
      {/* 최상단 헤더 */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 animate-page-slide">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shadow-md shadow-sky-500/20 shrink-0">
            <Compass size={22} className="stroke-[2.5]" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
              리스크 · 리턴 프로파일
            </h1>
            <p className="text-xs md:text-sm font-medium text-slate-500 mt-0.5">
              조회대상종목(최대 4종목 · 10% 단위 조합)의 위험·수익 효율 비교
            </p>
          </div>
        </div>

        {!user && (
          <div className="bg-amber-50 border border-amber-200 text-amber-800 px-4 py-2 rounded-lg text-sm">
            로그인 후 확인할 수 있습니다.
          </div>
        )}
      </div>

      {user && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* ── 좌측 컬럼: 상단 입력 + 하단 선택조합 (백테스트와 동일한 너비 및 935px 높이) ── */}
          <div className="lg:col-span-4 xl:col-span-3 flex flex-col gap-5 lg:h-[935px] lg:min-h-[935px] lg:max-h-[935px]">
            {/* 좌측 상단: 프로파일 설정 & 실행하기 */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3.5 shrink-0">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h2 className="text-sm font-black text-slate-900 tracking-tight flex items-center gap-1.5">
                  <Sliders size={16} className="text-sky-600" />
                  프로파일 설정
                </h2>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-500 border border-slate-200/80">
                  최대 4종목 혼합
                </span>
              </div>

              {/* 분석 기간 */}
              <div className="space-y-1.5">
                <span className="text-xs font-bold text-slate-500 block">분석 기간</span>
                <div className="grid grid-cols-5 gap-1 bg-slate-50 border border-slate-200 rounded-xl p-1">
                  {PERIOD_OPTIONS.map((opt) => {
                    const active = period === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPeriod(opt.id)}
                        className={`py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          active
                            ? "bg-sky-600 text-white shadow-xs"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 조회대상종목 (최대 4개) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">조회대상종목 (최대 4개)</span>
                  <span className="text-[11px] font-bold text-sky-600">{targetStocks.length} / 4</span>
                </div>

                <StockSearchField
                  placeholder={
                    targetStocks.length >= 4
                      ? "최대 4종목 선택 완료"
                      : "+ 혼합할 종목 검색 후 Enter..."
                  }
                  disabled={targetStocks.length >= 4}
                  ariaLabel="조회대상종목 검색"
                  onSelect={handleAddTargetStock}
                  onEmptySearchAlert={(q) => setErrorMsg(`"${q}" 검색 결과가 없습니다.`)}
                />

                {/* 4개 슬롯 표시 */}
                <div className="space-y-1.5">
                  {[0, 1, 2, 3].map((slotIdx) => {
                    const item = targetStocks[slotIdx];
                    if (!item) {
                      return (
                        <div
                          key={`empty-slot-${slotIdx}`}
                          className="h-[36px] rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex items-center justify-center gap-1.5 text-xs text-slate-400"
                        >
                          <Plus size={13} />
                          <span>대상종목 {slotIdx + 1} (미지정)</span>
                        </div>
                      );
                    }
                    const isVisible = !hiddenTargetSymbols.includes(item.symbol);
                    return (
                      <div
                        key={item.symbol}
                        className={`flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 transition-opacity ${
                          isVisible ? "opacity-100" : "opacity-55"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => toggleTargetChartVisibility(item.symbol)}
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors cursor-pointer ${
                              isVisible
                                ? "bg-sky-600 border-sky-600 text-white"
                                : "bg-white border-slate-300 text-transparent"
                            }`}
                            title="차트 표시/숨김"
                            aria-label={`${formatDisplayName(item.name)} 차트 표시 토글`}
                          >
                            <Check size={11} strokeWidth={3} />
                          </button>
                          <span
                            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                              TARGET_DOT_COLORS[slotIdx] || "bg-sky-600"
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-slate-800 truncate">
                              {slotIdx + 1}. {formatDisplayName(item.name)}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 truncate">
                              {item.code} · {item.market}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveTargetStock(slotIdx)}
                          className="p-1 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                          aria-label={`대상종목 ${slotIdx + 1} 삭제`}
                        >
                          <X size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* 백테스트 실행하기 버튼 */}
              <button
                type="button"
                disabled={loading}
                onClick={handleRunAnalysis}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-black text-sm shadow-md shadow-sky-500/20 active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <RefreshCw size={16} className="animate-spin" />
                    <span>프로파일 분석 중...</span>
                  </>
                ) : (
                  <span>🚀 백테스트 실행하기</span>
                )}
              </button>
            </div>

            {/* 좌측 하단: 선택 조합 요약 카드 */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 flex-1 min-h-0 flex flex-col justify-between">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                <h2 className="text-sm font-black text-slate-900 truncate pr-2">
                  {selectedMix
                    ? `선택 조합 (${selectedMix.label || `${selectedMix.w1}:${selectedMix.w2}`})`
                    : "선택 조합"}
                </h2>
                {selectedMix && (
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-lg border ${
                      selectedMix.isMaxSharpe
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : selectedMix.isMinVol
                          ? "bg-sky-50 text-sky-700 border-sky-200"
                          : "bg-slate-50 text-slate-600 border-slate-200"
                    }`}
                  >
                    {selectedMix.isMaxSharpe
                      ? "최대 샤프"
                      : selectedMix.isMinVol
                        ? "최소 변동성"
                        : "10% 단위 조합"}
                  </span>
                )}
              </div>

              {!selectedMix ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  조회대상종목을 선택한 뒤<br />
                  <strong className="text-slate-600">실행하기</strong>를 눌러주세요.
                </div>
              ) : (
                <>
                  <div className="text-[11px] font-medium text-slate-500 truncate">
                    {resultData.mixAssetNames?.length
                      ? resultData.mixAssetNames
                          .map((name, idx) => `${formatDisplayName(name)} ${selectedMix.weights?.[idx] ?? 0}%`)
                          .join(" · ")
                      : resultData.mixLabels.b
                        ? `${formatDisplayName(resultData.mixLabels.a)} ${selectedMix.w1}% · ${formatDisplayName(resultData.mixLabels.b)} ${selectedMix.w2}%`
                        : `${formatDisplayName(resultData.mixLabels.a)} 100% (단독)`}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 tabular-nums">
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-[11px] font-bold text-slate-500">연평균 수익률</div>
                      <div
                        className={`text-lg font-black mt-0.5 ${
                          selectedMix.cagr >= 0 ? "text-rose-600" : "text-blue-600"
                        }`}
                      >
                        {selectedMix.cagr > 0 ? `+${selectedMix.cagr}%` : `${selectedMix.cagr}%`}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-[11px] font-bold text-slate-500">연환산 변동성</div>
                      <div className="text-lg font-black text-slate-900 mt-0.5">
                        {selectedMix.volatility}%
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-[11px] font-bold text-slate-500">샤프 지수</div>
                      <div className="text-lg font-black text-sky-600 mt-0.5">
                        {selectedMix.sharpe}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-[11px] font-bold text-slate-500">최대낙폭 (MDD)</div>
                      <div className="text-lg font-black text-blue-600 mt-0.5">
                        {selectedMix.mdd}%
                      </div>
                    </div>
                  </div>
                  <div className="pt-2.5 border-t border-slate-100 text-xs text-slate-400 tabular-nums">
                    분석 기간: {resultData.startDate} ~ {resultData.endDate} ({resultData.tradingDays}거래일)
                  </div>
                </>
              )}
            </div>
          </div>

          {/* ── 우측 컬럼: 상단 산점도 + 하단 비중별 성과비교 (백테스트와 동일한 너비 및 935px 높이) ── */}
          <div className="lg:col-span-8 xl:col-span-9 flex flex-col gap-5 lg:h-[935px] lg:min-h-[935px] lg:max-h-[935px]">
            {/* 우측 상단: 리스크 · 리턴 산점도 */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex-1 min-h-0 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-black text-slate-900">리스크 · 리턴 산점도</h2>
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-500">
                    {resultData
                      ? `${resultData.startDate} ~ ${resultData.endDate} · 월간 리밸런싱`
                      : "월간 리밸런싱 기준"}
                  </span>
                </div>

                <div className="flex items-center gap-1 bg-slate-100 border border-slate-200/80 rounded-xl p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setXMode("vol")}
                    className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                      xMode === "vol" ? "bg-sky-600 text-white shadow-xs" : "text-slate-500"
                    }`}
                  >
                    변동성(σ)
                  </button>
                  <button
                    type="button"
                    onClick={() => setXMode("mdd")}
                    className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                      xMode === "mdd" ? "bg-sky-600 text-white shadow-xs" : "text-slate-500"
                    }`}
                  >
                    MDD(%)
                  </button>
                </div>
              </div>

              {!resultData ? (
                <div className="flex-1 min-h-[340px] rounded-xl bg-slate-50/70 border border-dashed border-slate-200 flex flex-col items-center justify-center text-center px-4">
                  <BarChart2 size={36} className="text-slate-300 mb-2" />
                  <p className="text-sm font-bold text-slate-500">
                    리스크 · 리턴 산점도 분석 대기 중
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    좌측에서 조회대상종목(최대 4개)을 선택하고 실행하기를 눌러주세요.
                  </p>
                </div>
              ) : (
                <>
                  <RiskReturnScatterChart
                    data={resultData}
                    xMode={xMode}
                    selectedIdx={selectedIdx}
                    onSelectIdx={setSelectedIdx}
                    hiddenTargetIndices={hiddenTargetIndices}
                    hiddenPairKeys={hiddenPairKeys}
                  />
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-slate-100 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1 font-semibold text-purple-700">
                      기준선: 수익률 10% · {xMode === "vol" ? "변동성 15%" : "|MDD| 20%"}
                    </span>
                    {pairLegendItems.length > 1 ? (
                      <div className="inline-flex flex-wrap items-center gap-1.5">
                        {pairLegendItems.map((p) => {
                          const checked = !p.stockDisabled && !hiddenPairKeys.includes(p.pairKey);
                          return (
                            <button
                              key={p.pairKey}
                              type="button"
                              disabled={p.stockDisabled}
                              onClick={() => togglePairChartVisibility(p.pairKey)}
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-xs font-bold transition-all ${
                                p.stockDisabled
                                  ? "bg-slate-50 border-slate-200/70 text-slate-400 opacity-45 cursor-not-allowed"
                                  : checked
                                    ? "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                                    : "bg-white border-slate-200/70 text-slate-400 opacity-65 hover:opacity-90 cursor-pointer"
                              }`}
                              title={
                                p.stockDisabled
                                  ? "포함된 종목이 체크 해제되어 비활성화됨"
                                  : "선택 조합 차트 표시/숨김"
                              }
                              aria-label={`${p.pairKey} 조합 차트 표시 토글`}
                            >
                              <span
                                className="w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 transition-colors"
                                style={{
                                  backgroundColor: checked ? p.color : "#ffffff",
                                  borderColor: checked ? p.color : "#cbd5e1"
                                }}
                              >
                                {checked && <Check size={10} strokeWidth={3} className="text-white" />}
                              </span>
                              <span>{p.pairKey}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <span className="w-2.5 h-2.5 rounded-full bg-sky-600 inline-block" />
                        혼합 비율 (100:0 ~ 0:100)
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                      최대 샤프 지점
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* 우측 하단: 비중별 성과 비교 */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 lg:h-[275px] lg:min-h-[275px] lg:max-h-[275px] shrink-0 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-black text-slate-900">
                  비중별 성과 비교 (10% 단위)
                </h2>
                <span className="text-xs text-slate-400 font-medium truncate max-w-[560px]">
                  {resultData
                    ? resultData.mixAssetNames?.length >= 2
                      ? `${resultData.mixAssetNames.map(formatDisplayName).join(" : ")} (행 클릭 시 산점도 연동)`
                      : `${formatDisplayName(resultData.mixLabels.a)} 단독 성과`
                    : "실행 후 10% 단위 조합 성과가 표시됩니다"}
                </span>
              </div>

              {!resultData ? (
                <div className="flex-1 min-h-0 py-10 text-center text-xs text-slate-400 bg-slate-50/70 rounded-xl border border-dashed border-slate-200 flex items-center justify-center">
                  분석 결과가 없습니다.
                </div>
              ) : (
                <div className="flex-1 min-h-0 overflow-auto">
                  <table className="w-full text-xs tabular-nums">
                    <thead className="text-slate-500 border-b border-slate-200 bg-slate-50/95 sticky top-0 z-10">
                      <tr>
                        <th className="py-2.5 px-3 text-left font-bold">비중</th>
                        <th className="py-2.5 px-3 text-right font-bold">연평균 수익률</th>
                        <th className="py-2.5 px-3 text-right font-bold">연환산 변동성</th>
                        <th className="py-2.5 px-3 text-right font-bold">샤프 지수</th>
                        <th className="py-2.5 px-3 text-right font-bold">최대낙폭 (MDD)</th>
                        <th className="py-2.5 px-3 text-right font-bold">비고</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {resultData.mixRows.map((row, idx) => {
                        const active = idx === selectedIdx;
                        const rowLabel = row.label || `${row.w1}:${row.w2}`;
                        return (
                          <tr
                            key={`${row.pairKey || "1-2"}-${row.w1}-${row.w2}`}
                            onClick={() => setSelectedIdx(idx)}
                            className={`cursor-pointer transition-colors ${
                              active
                                ? "bg-sky-50/80 font-extrabold text-sky-950"
                                : "hover:bg-slate-50 text-slate-700"
                            }`}
                          >
                            <td className="py-2.5 px-3 text-left font-mono">
                              {rowLabel}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-bold ${
                                row.cagr >= 0 ? "text-rose-600" : "text-blue-600"
                              }`}
                            >
                              {row.cagr > 0 ? `+${row.cagr}%` : `${row.cagr}%`}
                            </td>
                            <td className="py-2.5 px-3 text-right">{row.volatility}%</td>
                            <td className="py-2.5 px-3 text-right font-bold text-sky-600">
                              {row.sharpe}
                            </td>
                            <td className="py-2.5 px-3 text-right text-blue-600">{row.mdd}%</td>
                            <td className="py-2.5 px-3 text-right">
                              {row.isMaxSharpe ? (
                                <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                                  최대 샤프
                                </span>
                              ) : row.isMinVol ? (
                                <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200 text-[11px] font-bold">
                                  최소 변동성
                                </span>
                              ) : (
                                <span className="text-slate-300">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
