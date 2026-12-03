"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  Compass,
  Search,
  RefreshCw,
  Trash2,
  Plus,
  Check,
  X,
  AlertCircle,
  Sliders,
  BarChart2
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useAnimatedModal, useAnimatedDataModal } from "@/hooks/useAnimatedModal";

const PERIOD_OPTIONS = [
  { id: "1y", label: "1년" },
  { id: "3y", label: "3년" },
  { id: "5y", label: "5년" },
  { id: "10y", label: "10년" },
  { id: "max", label: "전체" }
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
    const padB = 48;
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
            <text key={`x-${val}`} x={xx} y={padT + plotH + 14} textAnchor="middle" fontSize="11.5" fontWeight="600" fill="#64748b">
              {val}%
            </text>
          );
        })}

        {/* 축 제목 */}
        <text x={padL + plotW / 2} y={H - 3} textAnchor="middle" fontSize="12" fontWeight="700" fill="#475569">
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
          style={{ writingMode: "vertical-rl", textOrientation: "upright", letterSpacing: "0.2px" }}
        >
          연환산<tspan fontSize="5"> </tspan>수익률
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
  const [analyzedTargetCodes, setAnalyzedTargetCodes] = useState([]);
  const [analyzedTargetDoms, setAnalyzedTargetDoms] = useState([]);
  const [analyzedTargetLabels, setAnalyzedTargetLabels] = useState([]);

  const [isMounted, setIsMounted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resultData, setResultData] = useState(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [xMode, setXMode] = useState("vol");
  const [removingStockKey, setRemovingStockKey] = useState(null);
  const [shiftCounts, setShiftCounts] = useState({});
  const removeTimerRef = useRef(null);
  const [runBtnTooltipPos, setRunBtnTooltipPos] = useState(null);
  const {
    data: activeRunTooltip,
    isOpen: isRunTooltipOpen,
    isClosing: isRunTooltipClosing
  } = useAnimatedDataModal(targetStocks.length < 2 ? runBtnTooltipPos : null, 150);
  const [hoveredStockTooltip, setHoveredStockTooltip] = useState(null);
  const {
    data: activeStockTooltip,
    isOpen: isStockTooltipOpen,
    isClosing: isStockTooltipClosing
  } = useAnimatedDataModal(hoveredStockTooltip, 150);

  const [alertModal, setAlertModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    type: "error"
  });
  const { mounted: alertMounted, isClosing: alertClosing } = useAnimatedModal(alertModal.isOpen);
  const alertOpenedAtRef = useRef(0);

  const showAlert = useCallback((title, message, type = "error") => {
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    alertOpenedAtRef.current = Date.now();
    setAlertModal({ isOpen: true, title, message, type });
  }, []);

  const closeAlert = useCallback(() => {
    setAlertModal((prev) => ({ ...prev, isOpen: false }));
  }, []);

  useEffect(() => {
    setIsMounted(true);
    return () => {
      if (removeTimerRef.current) clearTimeout(removeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!alertModal.isOpen) return;
    const handleModalKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeAlert();
        return;
      }
      if ((e.key === "Enter" || e.key === " ") && Date.now() - alertOpenedAtRef.current > 250) {
        e.preventDefault();
        e.stopPropagation();
        closeAlert();
      }
    };
    window.addEventListener("keydown", handleModalKeyDown, true);
    return () => window.removeEventListener("keydown", handleModalKeyDown, true);
  }, [alertModal.isOpen, closeAlert]);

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
      showAlert("종목 추가 안내", "이미 조회대상종목에 추가된 종목입니다.", "warning");
      return;
    }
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

  const handleAnimatedRemoveStock = (idx, itemKey) => {
    if (removingStockKey !== null) return;
    setHoveredStockTooltip(null);
    setRemovingStockKey(itemKey);
    const movedKeys = targetStocks
      .slice(idx + 1)
      .map((s, offset) => s.symbol || s.code || String(idx + 1 + offset));
    removeTimerRef.current = setTimeout(() => {
      setRemovingStockKey(null);
      if (movedKeys.length > 0) {
        setShiftCounts((prev) => {
          const next = { ...prev };
          movedKeys.forEach((k, offset) => {
            next[k] = {
              gen: (prev[k]?.gen || 0) + 1,
              order: offset
            };
          });
          return next;
        });
      }
      handleRemoveTargetStock(idx);
    }, 180);
  };

  const handleRunAnalysis = useCallback(async () => {
    if (targetStocks.length < 2) {
      showAlert("분석 안내", "조회대상종목을 2개 이상 선택해 주세요 (최대 4개).", "warning");
      return;
    }

    setLoading(true);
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
        showAlert("분석 오류", json.error || "분석 데이터를 불러오지 못했습니다.", "error");
        return;
      }
      setResultData(json);
      setAnalyzedTargetSymbols(targetStocks.map((s) => s.symbol));
      setAnalyzedTargetCodes(targetStocks.map((s) => s.code || s.symbol));
      setAnalyzedTargetDoms(targetStocks.map((s) => isDomesticItem(s)));
      setAnalyzedTargetLabels(
        targetStocks.map((s) => {
          const isDom =
            s.currency === "KRW" ||
            /^\d[0-9A-Z]{5}/i.test(s.code) ||
            s.market === "KOSPI" ||
            s.market === "KOSDAQ";
          return isDom ? formatDisplayName(s.name || s.code || s.symbol) : (s.code || s.symbol);
        })
      );
      setHiddenPairKeys([]);
      setSelectedIdx(json.defaultSelectedIdx ?? 0);
    } catch {
      showAlert("네트워크 오류", "네트워크 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.", "error");
    } finally {
      setLoading(false);
    }
  }, [period, targetStocks, showAlert]);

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
        const [i = 0, j = 1] = r.pairIndices || [];
        seen.push({
          pairKey: key,
          pairLabel: r.pairLabel || key,
          pairIndices: r.pairIndices || [],
          leftCode: analyzedTargetCodes[i] || String(i + 1),
          rightCode: analyzedTargetCodes[j] || String(j + 1),
          leftIsDom: Boolean(analyzedTargetDoms[i]),
          rightIsDom: Boolean(analyzedTargetDoms[j]),
          color: PAIR_COLOR_PALETTE[colorIdx % PAIR_COLOR_PALETTE.length],
          stockDisabled: !isRowStockEnabled(r)
        });
      }
    });
    return seen;
  }, [resultData, hiddenTargetIndices, analyzedTargetCodes, analyzedTargetDoms]);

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
          {/* ── 좌측 컬럼: 상단 입력 + 중단 조합선택 (640px) + 하단 선택조합 (275px) = 935px ── */}
          <div className="lg:col-span-4 xl:col-span-3 flex flex-col gap-5 lg:h-[935px] lg:min-h-[935px] lg:max-h-[935px]">
            <div className="flex-1 min-h-0 flex flex-col gap-3.5">
              {/* 좌측 상단: 프로파일 설정 & 실행하기 */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 shrink-0 flex flex-col gap-2.5 animate-card-entrance">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <h2 className="text-sm font-black text-slate-900 tracking-tight flex items-center gap-1.5">
                  <Sliders size={15} className="text-sky-600" />
                  프로파일 설정
                </h2>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-500 border border-slate-200/80">
                  최대 4종목
                </span>
              </div>

              {/* 종목 검색 + 4개 슬롯 */}
              <div className="min-w-0 flex flex-col gap-2">
                <StockSearchField
                  placeholder={
                    targetStocks.length >= 4
                      ? "최대 4종목 선택 완료"
                      : "+ 종목명 / 티커 / 종목코드 입력 후 Enter..."
                  }
                  disabled={targetStocks.length >= 4}
                  ariaLabel="조회대상종목 검색"
                  onSelect={handleAddTargetStock}
                  onEmptySearchAlert={(q) =>
                    showAlert(
                      "검색 결과 없음",
                      `"${q}" 검색 결과가 없습니다.\n티커 또는 종목명을 다시 확인해주세요.`,
                      "error"
                    )
                  }
                />

                {targetStocks.length === 0 ? (
                  <div className="h-[162px] rounded-xl border border-dashed border-slate-200 bg-slate-50/70 flex flex-col items-center justify-center text-center p-4 space-y-2 animate-summary-pop">
                    <div className="w-10 h-10 rounded-full bg-sky-50 text-sky-500 flex items-center justify-center shadow-2xs">
                      <Plus size={20} />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-700">추가된 종목이 없습니다</p>
                      <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                        상단 검색창에서 종목을 검색하여 추가하세요.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="h-[162px] w-full min-w-0 grid grid-cols-1 grid-rows-4 gap-1.5">
                    {[0, 1, 2, 3].map((slotIdx) => {
                      const item = targetStocks[slotIdx];
                      if (!item) {
                        return (
                          <div
                            key={`empty-slot-${slotIdx}`}
                            className="h-9 w-full min-w-0 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex items-center justify-center gap-1.5 text-xs text-slate-400 animate-fade-in"
                          >
                            <Plus size={13} />
                            <span>대상종목 {slotIdx + 1}</span>
                          </div>
                        );
                      }
                      const isVisible = !hiddenTargetSymbols.includes(item.symbol);
                      const isDom =
                        item.currency === "KRW" ||
                        /^\d[0-9A-Z]{5}/i.test(item.code) ||
                        item.market === "KOSPI" ||
                        item.market === "KOSDAQ";
                      const itemKey = item.symbol || item.code || String(slotIdx);
                      const isRemoving = removingStockKey === itemKey;
                      const shiftInfo = shiftCounts[itemKey];
                      return (
                        <div
                          key={`${itemKey}-${shiftInfo?.gen || 0}`}
                          style={shiftInfo ? { animationDelay: `${Math.min(shiftInfo.order, 5) * 55}ms` } : undefined}
                          className={`h-9 w-full min-w-0 overflow-hidden flex items-center justify-between gap-2 px-2.5 rounded-xl bg-slate-50 border border-slate-200 transition-all duration-180 ease-out ${
                            isRemoving
                              ? "opacity-0 translate-y-2 scale-[0.98] pointer-events-none"
                              : isVisible
                                ? "opacity-100 animate-summary-pop"
                                : "opacity-55 animate-summary-pop"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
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
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0 leading-none ${
                                isDom
                                  ? "bg-blue-50 text-blue-600 border-blue-200/70"
                                  : "bg-amber-50 text-amber-700 border-amber-200/70"
                              }`}
                            >
                              {isDom ? "국내" : "해외"}
                            </span>
                            <span
                              onMouseEnter={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                setHoveredStockTooltip({
                                  name: formatDisplayName(item.name || item.code),
                                  code: item.code || item.symbol,
                                  isDomestic: isDom,
                                  top: rect.top,
                                  left: rect.left
                                });
                              }}
                              onMouseLeave={() => setHoveredStockTooltip(null)}
                              className="text-xs font-extrabold text-slate-800 hover:text-sky-600 transition-colors cursor-default truncate flex-1 min-w-0"
                            >
                              {formatDisplayName(item.name)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span
                              className={`text-[11px] font-mono font-bold ${
                                isDom ? "text-blue-600" : "text-amber-600"
                              }`}
                            >
                              {item.code || item.symbol}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAnimatedRemoveStock(slotIdx, itemKey)}
                              disabled={removingStockKey !== null}
                              className="p-1 text-slate-300 hover:text-rose-500 transition-colors cursor-pointer disabled:opacity-50"
                              aria-label={`대상종목 ${slotIdx + 1} 삭제`}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 분석 기간 */}
              <div className="pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 mb-1.5">
                  <span>분석 기간</span>
                </div>
                <div className="grid grid-cols-5 gap-1 p-0.5 bg-slate-100 rounded-xl">
                  {PERIOD_OPTIONS.map((opt) => {
                    const active = period === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPeriod(opt.id)}
                        className={`py-1 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                          active
                            ? "bg-sky-600 text-white font-black shadow-xs"
                            : "text-slate-500 hover:text-slate-900"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 프로파일 실행하기 버튼 */}
              <div
                className="w-full"
                onMouseEnter={(e) => {
                  if (targetStocks.length < 2) {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setRunBtnTooltipPos({
                      top: rect.top,
                      left: rect.left + rect.width / 2
                    });
                  }
                }}
                onMouseLeave={() => setRunBtnTooltipPos(null)}
              >
                <button
                  type="button"
                  disabled={loading || targetStocks.length < 2}
                  onClick={handleRunAnalysis}
                  className={`w-full py-2.5 rounded-xl font-black text-sm transition-all flex items-center justify-center gap-2 ${
                    targetStocks.length < 2
                      ? "bg-slate-200 text-slate-400 cursor-pointer shadow-none"
                      : "bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white shadow-md shadow-sky-500/20 active:scale-[0.99] cursor-pointer disabled:opacity-60"
                  }`}
                >
                  {loading ? (
                    <>
                      <RefreshCw size={15} className="animate-spin" />
                      <span>프로파일 분석 중...</span>
                    </>
                  ) : (
                    <span>🚀 프로파일 실행하기</span>
                  )}
                </button>
              </div>
            </div>

            {/* 좌측 중단: 선택 조합 체크박스 카드 */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex-1 min-h-0 flex flex-col gap-2.5 animate-card-entrance stagger-1">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 shrink-0">
                <h2 className="text-sm font-black text-slate-900 tracking-tight flex items-center gap-1.5">
                  <Sliders size={15} className="text-sky-600" />
                  선택 조합
                </h2>
                {pairLegendItems.length > 1 && (
                  <span className="text-[11px] font-bold text-slate-400">
                    {pairLegendItems.filter((p) => !p.stockDisabled && !hiddenPairKeys.includes(p.pairKey)).length} / {pairLegendItems.length}
                  </span>
                )}
              </div>

              {pairLegendItems.length > 1 ? (
                <div className="flex-1 min-h-0 grid grid-cols-2 grid-rows-3 gap-2">
                  {pairLegendItems.map((p) => {
                    const checked = !p.stockDisabled && !hiddenPairKeys.includes(p.pairKey);
                    return (
                      <button
                        key={`side-pair-${p.pairKey}`}
                        type="button"
                        disabled={p.stockDisabled}
                        onClick={() => togglePairChartVisibility(p.pairKey)}
                        className={`h-full min-w-0 flex items-center gap-1.5 px-2.5 rounded-xl border text-xs font-bold transition-all ${
                          p.stockDisabled
                            ? "bg-slate-50 border-slate-200/70 text-slate-400 opacity-45 cursor-not-allowed"
                            : checked
                              ? "bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100 cursor-pointer"
                              : "bg-white border-slate-200/70 text-slate-400 opacity-65 hover:opacity-95 cursor-pointer"
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors"
                          style={{
                            backgroundColor: checked ? p.color : "#ffffff",
                            borderColor: checked ? p.color : "#cbd5e1"
                          }}
                        >
                          {checked && <Check size={11} strokeWidth={3} className="text-white" />}
                        </span>
                        <span className="flex-1 min-w-0 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-0.5 font-mono text-[11px]">
                          <span className={`truncate text-center ${p.leftIsDom ? "text-blue-600" : "text-amber-600"}`}>
                            {p.leftCode}
                          </span>
                          <span className="text-slate-400">:</span>
                          <span className={`truncate text-center ${p.rightIsDom ? "text-blue-600" : "text-amber-600"}`}>
                            {p.rightCode}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex-1 min-h-0 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 flex flex-col items-center justify-center text-center p-4 space-y-1.5">
                  <p className="text-xs font-bold text-slate-700">표시할 조합이 없습니다</p>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    2개 이상의 종목을 추가해 실행하면<br />
                    조합별 차트 표시를 선택할 수 있습니다.
                  </p>
                </div>
              )}
            </div>
            </div>

            {/* 좌측 하단: 선택 조합 요약 카드 (우측 비중별 성과비교와 동일한 295px 높이) */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 lg:h-[295px] lg:min-h-[295px] lg:max-h-[295px] shrink-0 flex flex-col justify-between gap-2.5 animate-card-entrance stagger-2">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 shrink-0">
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
                <div className="flex-1 min-h-0 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 flex flex-col items-center justify-center text-center p-4 space-y-1.5">
                  <p className="text-xs font-bold text-slate-700">선택된 조합이 없습니다</p>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    조회대상종목을 선택한 뒤<br />
                    <strong className="text-slate-600">프로파일 실행하기</strong>를 눌러주세요.
                  </p>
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
                  <div className="grid grid-cols-2 gap-2 tabular-nums">
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-[11px] font-bold text-slate-500 text-left">연평균 수익률</div>
                      <div
                        className={`text-base font-black mt-0.5 text-right ${
                          selectedMix.cagr >= 0 ? "text-rose-600" : "text-blue-600"
                        }`}
                      >
                        {selectedMix.cagr > 0 ? `+${selectedMix.cagr}%` : `${selectedMix.cagr}%`}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-[11px] font-bold text-slate-500 text-left">연환산 변동성</div>
                      <div className="text-base font-black text-slate-900 mt-0.5 text-right">
                        {selectedMix.volatility}%
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-[11px] font-bold text-slate-500 text-left">샤프 지수</div>
                      <div className="text-base font-black text-sky-600 mt-0.5 text-right">
                        {selectedMix.sharpe}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-[11px] font-bold text-slate-500 text-left">최대낙폭 (MDD)</div>
                      <div className="text-base font-black text-blue-600 mt-0.5 text-right">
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

          {/* ── 우측 컬럼: 조회 전 전체 안내 카드 / 조회 후 상단 산점도 + 하단 비중별 성과비교 (935px 높이) ── */}
          <div className={`lg:col-span-8 xl:col-span-9 flex flex-col ${!resultData ? "" : "gap-5"} lg:h-[935px] lg:min-h-[935px] lg:max-h-[935px]`}>
            {!resultData ? (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-8 md:p-12 shadow-xs text-center flex flex-col items-center justify-center flex-1 w-full min-h-[580px] lg:min-h-[935px] lg:h-[935px] animate-card-entrance stagger-1">
                {loading ? (
                  <div className="flex flex-col items-center justify-center py-16 animate-fade-in">
                    <div className="w-16 h-16 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center mb-4 shadow-sm animate-pulse">
                      <RefreshCw size={32} className="animate-spin text-sky-600" />
                    </div>
                    <h3 className="text-lg md:text-xl font-black text-slate-900 tracking-tight mb-2">
                      리스크 · 리턴 프로파일 분석 중...
                    </h3>
                    <p className="text-xs md:text-sm text-slate-500 max-w-md leading-relaxed">
                      과거 주가 시세와 환율 시계열 데이터를 바탕으로 조합별 위험·수익 지표를 계산하고 있습니다.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="w-16 h-16 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center mb-4 shadow-2xs">
                      <BarChart2 size={32} className="stroke-[2.2]" />
                    </div>
                    <h3 className="text-lg md:text-xl font-black text-slate-900 tracking-tight mb-2">
                      종목을 추가하고 리스크 · 리턴 프로파일을 실행해보세요
                    </h3>
                    <p className="text-xs md:text-sm text-slate-500 max-w-md leading-relaxed mb-8">
                      실제 일별 주가 시세와 원/달러 환율 시계열 데이터를 바탕으로 종목 조합(10% 단위)의 연평균 수익률, 변동성, MDD 효율을 한눈에 비교합니다.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full max-w-2xl text-left">
                      <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/70 space-y-1.5 opacity-0 animate-feed-lift stagger-1 hover:-translate-y-0.5 hover:border-sky-200/80 transition-all">
                        <div className="w-6 h-6 rounded-full bg-sky-100 text-sky-700 text-xs font-black flex items-center justify-center">
                          1
                        </div>
                        <h4 className="text-xs font-bold text-slate-800">종목 추가</h4>
                        <p className="text-[11px] text-slate-500 leading-normal">
                          좌측 검색창에서 비교할 종목을 최대 4개까지 검색하여 추가하세요.
                        </p>
                      </div>
                      <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/70 space-y-1.5 opacity-0 animate-feed-lift stagger-2 hover:-translate-y-0.5 hover:border-sky-200/80 transition-all">
                        <div className="w-6 h-6 rounded-full bg-sky-100 text-sky-700 text-xs font-black flex items-center justify-center">
                          2
                        </div>
                        <h4 className="text-xs font-bold text-slate-800">기간 설정</h4>
                        <p className="text-[11px] text-slate-500 leading-normal">
                          1년부터 전체 기간까지 원하는 분석 기간을 선택하세요.
                        </p>
                      </div>
                      <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/70 space-y-1.5 opacity-0 animate-feed-lift stagger-3 hover:-translate-y-0.5 hover:border-sky-200/80 transition-all">
                        <div className="w-6 h-6 rounded-full bg-sky-100 text-sky-700 text-xs font-black flex items-center justify-center">
                          3
                        </div>
                        <h4 className="text-xs font-bold text-slate-800">프로파일 실행</h4>
                        <p className="text-[11px] text-slate-500 leading-normal">
                          &apos;🚀 프로파일 실행하기&apos;를 누르면 조합별 산점도와 성과가 출력됩니다.
                        </p>
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <>
                {/* 우측 상단: 리스크 · 리턴 산점도 */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs px-4 pt-4 pb-2.5 flex-1 min-h-0 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-black text-slate-900">리스크 · 리턴 산점도</h2>
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-500">
                        {`${resultData.startDate} ~ ${resultData.endDate} · 월간 리밸런싱`}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-xs font-semibold text-purple-700">
                        기준선: 수익률 10% · {xMode === "vol" ? "변동성 15%" : "|MDD| 20%"}
                      </span>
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
                  </div>

                  <RiskReturnScatterChart
                    data={resultData}
                    xMode={xMode}
                    selectedIdx={selectedIdx}
                    onSelectIdx={setSelectedIdx}
                    hiddenTargetIndices={hiddenTargetIndices}
                    hiddenPairKeys={hiddenPairKeys}
                  />
                </div>

                {/* 우측 하단: 비중별 성과 비교 */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 lg:h-[295px] lg:min-h-[295px] lg:max-h-[295px] shrink-0 flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-black text-slate-900">
                      비중별 성과 비교 (10% 단위)
                    </h2>
                    <span className="text-xs text-slate-400 font-medium truncate max-w-[560px]">
                      {resultData.mixAssetNames?.length >= 2
                        ? `${resultData.mixAssetNames.map(formatDisplayName).join(" : ")} (행 클릭 시 산점도 연동)`
                        : `${formatDisplayName(resultData.mixLabels.a)} 단독 성과`}
                    </span>
                  </div>

                  <div className="flex-1 min-h-0 overflow-auto">
                  <table className="w-full table-fixed text-xs tabular-nums">
                    <thead className="text-slate-500 border-b border-slate-200 bg-slate-50/95 sticky top-0 z-10">
                      <tr>
                        <th className="py-2.5 px-3 text-center font-bold w-[42%]">종목(비중)</th>
                        <th className="py-2.5 px-2 text-center font-bold w-[15%]">연평균 수익률</th>
                        <th className="py-2.5 px-2 text-center font-bold w-[15%]">연환산 변동성</th>
                        <th className="py-2.5 px-2 text-center font-bold w-[15%]">최대낙폭 (MDD)</th>
                        <th className="py-2.5 px-2 text-center font-bold w-[13%]">비고</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {resultData.mixRows.map((row, idx) => {
                        const active = idx === selectedIdx;
                        const indices = row.pairIndices || [];
                        const isPair = indices.length >= 2;
                        const leftLabel = isPair
                          ? analyzedTargetLabels[indices[0]] || formatDisplayName(resultData.mixAssetNames?.[indices[0]] || "")
                          : analyzedTargetLabels[0] || formatDisplayName(resultData.mixLabels?.a || "");
                        const rightLabel = isPair
                          ? analyzedTargetLabels[indices[1]] || formatDisplayName(resultData.mixAssetNames?.[indices[1]] || "")
                          : "";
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
                            <td className="py-2.5 px-3">
                              {isPair ? (
                                <div className="w-full grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_82px] items-center gap-1.5">
                                  <span className="truncate text-center">{leftLabel}</span>
                                  <span className="text-slate-400">:</span>
                                  <span className="truncate text-center">{rightLabel}</span>
                                  <span className="font-mono text-center text-slate-500">
                                    ({row.w1} : {row.w2})
                                  </span>
                                </div>
                              ) : (
                                <div className="text-center truncate">
                                  {leftLabel} <span className="font-mono text-slate-500">(100)</span>
                                </div>
                              )}
                            </td>
                            <td
                              className={`py-2.5 px-2 text-center font-bold ${
                                row.cagr >= 0 ? "text-rose-600" : "text-blue-600"
                              }`}
                            >
                              {row.cagr > 0 ? `+${row.cagr}%` : `${row.cagr}%`}
                            </td>
                            <td className="py-2.5 px-2 text-center">{row.volatility}%</td>
                            <td className="py-2.5 px-2 text-center text-blue-600">{row.mdd}%</td>
                            <td className="py-2.5 px-2 text-center">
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
              </div>
              </>
            )}
          </div>
        </div>
      )}

      {isMounted && isStockTooltipOpen && activeStockTooltip && createPortal(
        <div
          className="fixed z-[9999] pointer-events-none -translate-y-full pb-2 transition-[top,left] duration-150 ease-out"
          style={{ top: activeStockTooltip.top - 6, left: activeStockTooltip.left }}
        >
          <div
            className={`relative bg-slate-900/95 text-white text-xs px-3 py-1.5 rounded-xl shadow-2xl backdrop-blur-md border border-slate-700/70 flex items-center gap-2 whitespace-nowrap ${
              isStockTooltipClosing ? "animate-tooltip-out" : "animate-tooltip-in"
            }`}
          >
            <span
              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                activeStockTooltip.isDomestic
                  ? "bg-blue-500/20 text-blue-300 border border-blue-400/30"
                  : "bg-amber-500/20 text-amber-300 border border-amber-400/30"
              }`}
            >
              {activeStockTooltip.isDomestic ? "국내" : "해외"}
            </span>
            <span className="font-bold text-white tracking-tight">
              {activeStockTooltip.name}
            </span>
            {activeStockTooltip.code && (
              <span
                className={`font-mono text-[10px] font-bold border-l border-slate-700/80 pl-2 ${
                  activeStockTooltip.isDomestic ? "text-blue-300" : "text-amber-300"
                }`}
              >
                {activeStockTooltip.code.toUpperCase()}
              </span>
            )}
            <div className="absolute top-full left-5 -mt-[1px] w-0 h-0 border-x-4 border-x-transparent border-t-[5px] border-t-slate-900/95" />
          </div>
        </div>,
        document.body
      )}

      {isMounted && isRunTooltipOpen && activeRunTooltip && createPortal(
        <div
          className="fixed z-[9999] pointer-events-none -translate-x-1/2 -translate-y-full pb-2 transition-[top,left] duration-150 ease-out"
          style={{ top: activeRunTooltip.top - 4, left: activeRunTooltip.left }}
        >
          <div
            className={`relative bg-slate-900/95 text-white text-xs px-3 py-1.5 rounded-xl shadow-2xl backdrop-blur-md border border-slate-700/70 flex items-center gap-1.5 whitespace-nowrap font-bold ${
              isRunTooltipClosing ? "animate-tooltip-out" : "animate-tooltip-in"
            }`}
          >
            <AlertCircle size={13} className="text-amber-400 shrink-0" />
            <span>2개 이상 종목을 추가하세요</span>
            <div className="absolute top-full left-1/2 -translate-x-1/2 -mt-[1px] w-0 h-0 border-x-4 border-x-transparent border-t-[5px] border-t-slate-900/95" />
          </div>
        </div>,
        document.body
      )}

      {isMounted && alertMounted && createPortal(
        <div className={`fixed inset-0 z-[99999] flex items-center justify-center p-4 ${alertClosing ? "pointer-events-none" : ""}`}>
          <div
            className={`absolute inset-0 bg-slate-900/60 backdrop-blur-sm ${alertClosing ? "animate-fade-out" : "animate-fade-in"}`}
            onClick={closeAlert}
          />
          <div className={`relative bg-white w-full max-w-sm rounded-3xl shadow-2xl p-7 text-center border border-slate-100 ${alertClosing ? "animate-modal-out" : "animate-slide-up"}`}>
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-5 ${
                alertModal.type === "success"
                  ? "bg-emerald-50 text-emerald-500"
                  : alertModal.type === "warning"
                    ? "bg-amber-50 text-amber-500"
                    : "bg-rose-50 text-rose-500"
              }`}
            >
              {alertModal.type === "success" ? (
                <Check size={28} strokeWidth={2.5} />
              ) : alertModal.type === "warning" ? (
                <AlertCircle size={28} strokeWidth={2.5} />
              ) : (
                <X size={28} strokeWidth={2.5} />
              )}
            </div>
            <h3 className="text-lg font-black text-slate-800 mb-3">{alertModal.title}</h3>
            <div className="text-slate-600 text-xs md:text-sm mb-6 leading-relaxed whitespace-pre-wrap font-medium text-center">
              {alertModal.message}
            </div>
            <button
              type="button"
              onClick={closeAlert}
              className={`w-full py-3.5 rounded-xl font-bold transition-all shadow-md cursor-pointer ${
                alertModal.type === "success"
                  ? "bg-emerald-500 text-white hover:bg-emerald-600 shadow-emerald-200"
                  : "bg-sky-600 text-white hover:bg-sky-700 shadow-sky-200"
              }`}
            >
              확인
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
