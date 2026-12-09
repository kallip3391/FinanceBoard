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
  BarChart2,
  ScatterChart,
  Table2
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useAnimatedModal, useAnimatedDataModal } from "@/hooks/useAnimatedModal";
import MobileRiskReturnDashboard from "@/app/components/mobile/MobileRiskReturnDashboard";

const RECENT_STORAGE_KEY = "fb_risk_return_recent_v1";
const DEFAULT_RECENT_STOCKS = [
  { code: "360750", symbol: "360750.KS", name: "TIGER 미국S&P500", currency: "KRW", market: "KOSPI" },
  { code: "SCHD", symbol: "SCHD", name: "Schwab U.S. Dividend Equity ETF", currency: "USD", market: "US" },
  { code: "SPY", symbol: "SPY", name: "SPDR S&P 500 ETF Trust", currency: "USD", market: "US" },
  { code: "QQQ", symbol: "QQQ", name: "Invesco QQQ Trust", currency: "USD", market: "US" }
];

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

function AnimatedRollingNumber({
  value,
  duration = 450,
  delay = 0,
  decimals = 0,
  showSign = false,
  suffix = "",
  emptyText = "-",
  animateOnMount = true,
  useGrouping = true
}) {
  const spanRef = useRef(null);
  const hasVal = value != null && !Number.isNaN(Number(value));
  const prevValueRef = useRef(animateOnMount ? 0 : (hasVal ? Number(value) : null));
  const isFirstMountRef = useRef(true);

  const format = useCallback(
    (val) => {
      if (val == null || Number.isNaN(Number(val))) return emptyText;
      const num = Number(val);
      let formattedNum = "";
      if (decimals > 0) {
        formattedNum = useGrouping
          ? num.toLocaleString(undefined, {
              minimumFractionDigits: decimals,
              maximumFractionDigits: decimals
            })
          : num.toFixed(decimals);
      } else {
        const rounded = Math.round(num);
        formattedNum = useGrouping ? rounded.toLocaleString() : String(rounded);
      }
      const sign = showSign && num > 0 ? "+" : "";
      return `${sign}${formattedNum}${suffix}`;
    },
    [decimals, showSign, suffix, emptyText, useGrouping]
  );

  useEffect(() => {
    if (value == null || Number.isNaN(Number(value))) {
      if (spanRef.current) spanRef.current.textContent = emptyText;
      prevValueRef.current = null;
      return;
    }

    const endVal = Number(value);

    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      if (!animateOnMount) {
        if (spanRef.current) spanRef.current.textContent = format(endVal);
        prevValueRef.current = endVal;
        return;
      }
      prevValueRef.current = 0;
    }

    const startVal = prevValueRef.current != null ? prevValueRef.current : endVal;
    if (startVal === endVal) {
      if (spanRef.current) spanRef.current.textContent = format(endVal);
      return;
    }

    let startTime = null;
    let animationFrame = null;
    let delayTimer = null;

    const startAnim = () => {
      const step = (timestamp) => {
        if (!startTime) startTime = timestamp;
        const progress = Math.min((timestamp - startTime) / duration, 1);
        const easeProgress = 1 - (1 - progress) * (1 - progress);
        const current = startVal + (endVal - startVal) * easeProgress;
        prevValueRef.current = current;

        if (spanRef.current) {
          spanRef.current.textContent = format(current);
        }

        if (progress < 1) {
          animationFrame = requestAnimationFrame(step);
        } else {
          if (spanRef.current) spanRef.current.textContent = format(endVal);
          prevValueRef.current = endVal;
        }
      };
      animationFrame = requestAnimationFrame(step);
    };

    if (delay > 0) {
      if (spanRef.current) spanRef.current.textContent = format(startVal);
      delayTimer = setTimeout(startAnim, delay);
    } else {
      startAnim();
    }

    return () => {
      if (delayTimer) clearTimeout(delayTimer);
      if (animationFrame) cancelAnimationFrame(animationFrame);
    };
  }, [value, duration, delay, animateOnMount, emptyText, format]);

  const initialNum = hasVal ? (animateOnMount ? 0 : Number(value)) : null;
  return <span ref={spanRef}>{format(initialNum)}</span>;
}

const parseDateToDayIdx = (dateStr) => {
  if (!dateStr || typeof dateStr !== "string") return null;
  const parts = dateStr.split("-");
  if (parts.length !== 3) return null;
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!y || !m || !d) return null;
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
};

const formatDayIdxToDate = (dayIdx) => {
  if (dayIdx == null || Number.isNaN(dayIdx)) return "-";
  const dt = new Date(Math.round(dayIdx) * 86400000);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

function AnimatedRollingDate({ value, duration = 450, delay = 0, emptyText = "-" }) {
  const spanRef = useRef(null);
  const endDayIdx = parseDateToDayIdx(value);
  const prevDayRef = useRef(endDayIdx != null ? endDayIdx - 365 : null);
  const isFirstMountRef = useRef(true);

  useEffect(() => {
    const targetIdx = parseDateToDayIdx(value);
    if (targetIdx == null) {
      if (spanRef.current) spanRef.current.textContent = value || emptyText;
      prevDayRef.current = null;
      return;
    }

    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      prevDayRef.current = targetIdx - 365;
    }

    const startIdx = prevDayRef.current != null ? prevDayRef.current : targetIdx;
    if (startIdx === targetIdx) {
      if (spanRef.current) spanRef.current.textContent = formatDayIdxToDate(targetIdx);
      return;
    }

    let startTime = null;
    let animationFrame = null;
    let delayTimer = null;

    const startAnim = () => {
      const step = (timestamp) => {
        if (!startTime) startTime = timestamp;
        const progress = Math.min((timestamp - startTime) / duration, 1);
        const easeProgress = 1 - (1 - progress) * (1 - progress);
        const current = startIdx + (targetIdx - startIdx) * easeProgress;
        prevDayRef.current = current;

        if (spanRef.current) {
          spanRef.current.textContent = formatDayIdxToDate(current);
        }

        if (progress < 1) {
          animationFrame = requestAnimationFrame(step);
        } else {
          if (spanRef.current) spanRef.current.textContent = value;
          prevDayRef.current = targetIdx;
        }
      };
      animationFrame = requestAnimationFrame(step);
    };

    if (delay > 0) {
      if (spanRef.current) spanRef.current.textContent = formatDayIdxToDate(startIdx);
      delayTimer = setTimeout(startAnim, delay);
    } else {
      startAnim();
    }

    return () => {
      if (delayTimer) clearTimeout(delayTimer);
      if (animationFrame) cancelAnimationFrame(animationFrame);
    };
  }, [value, duration, delay, emptyText]);

  const initialText = endDayIdx != null ? formatDayIdxToDate(endDayIdx - 365) : (value || emptyText);
  return <span ref={spanRef}>{initialText}</span>;
}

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
  ariaLabel,
  mobile = false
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
    document.addEventListener("touchstart", handleOutside);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
    };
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
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleButtonSearch();
        }}
        className="relative flex items-center"
      >
        <input
          ref={inputRef}
          type="text"
          enterKeyHint="search"
          disabled={disabled}
          aria-label={ariaLabel}
          value={query}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          placeholder={mobile ? undefined : placeholder}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck="false"
          className={
            mobile
              ? `mobile-compact-input w-full h-[36px] pl-3.5 pr-9 py-0 text-[13px] leading-normal bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 font-semibold transition-all uppercase ${
                  disabled ? "opacity-55 cursor-not-allowed bg-slate-100" : ""
                }`
              : `w-full h-9 pl-3 pr-9 text-xs bg-slate-50 border border-slate-200 rounded-xl font-semibold transition-all uppercase placeholder:normal-case placeholder:font-normal placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 ${
                  disabled ? "opacity-55 cursor-not-allowed bg-slate-100" : ""
                }`
          }
        />
        {mobile && !query && (
          <span className="pointer-events-none absolute left-3.5 right-9 top-1/2 -translate-y-1/2 text-xs font-normal text-slate-400 truncate select-none">
            {placeholder}
          </span>
        )}
        {isSearching ? (
          <RefreshCw size={mobile ? 16 : 14} className="absolute right-3 text-slate-400 animate-spin" />
        ) : (
          <button
            type="submit"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            className="absolute right-2.5 p-1 text-slate-400 hover:text-sky-600 transition-colors cursor-pointer disabled:cursor-not-allowed"
            aria-label="종목 검색"
          >
            <Search size={mobile ? 16 : 14} />
          </button>
        )}
      </form>

      {isOpen && results.length > 0 && (
        <div
          ref={listRef}
          className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden divide-y divide-slate-100 max-h-[216px] overflow-y-auto text-xs animate-fade-in"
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
                style={mobile ? { animationDelay: `${idx * 40}ms` } : undefined}
                className={`w-full ${mobile ? "px-3.5 py-2.5 opacity-0 animate-feed-lift" : "px-3 py-2"} text-left flex items-center justify-between transition-colors cursor-pointer ${
                  isSelected
                    ? `bg-sky-50/90 text-sky-950 font-bold border-l-3 border-sky-600 ${mobile ? "pl-3" : "pl-2.5"}`
                    : "hover:bg-slate-50 active:bg-sky-50/60 text-slate-800"
                }`}
              >
                <div className="min-w-0 pr-2 flex-1">
                  <div className="truncate text-xs font-bold leading-tight">{item.name}</div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span
                      className={`${mobile ? "text-[9px] py-0.2" : "text-[10px]"} font-bold px-1.5 rounded shrink-0 ${
                        isDom
                          ? "bg-blue-50 text-blue-600 border border-blue-200/60"
                          : "bg-amber-50 text-amber-700 border border-amber-200/60"
                      }`}
                    >
                      {isDom ? "국내" : "해외"}
                    </span>
                    <span
                      className={`text-[10px] font-mono truncate ${
                        isSelected ? "text-sky-600" : "text-slate-400"
                      }`}
                    >
                      {item.code || item.symbol}
                      {item.market ? ` · ${item.market}` : ""}
                    </span>
                  </div>
                </div>
                {mobile ? (
                  <div className="shrink-0 flex items-center ml-2">
                    {isSelected ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-sky-600 text-white font-black shadow-2xs flex items-center gap-1">
                        선택됨 <span className="text-[9px] opacity-80">↵</span>
                      </span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 font-bold">
                        추가
                      </span>
                    )}
                  </div>
                ) : (
                  isSelected && (
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-sky-600 text-white font-bold shrink-0">
                      선택
                    </span>
                  )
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
const estimatePillTextWidth = (str, isCompact) => {
  let w = 0;
  for (const ch of String(str || "")) {
    w += /[\u3131-\uD79D]/.test(ch) ? (isCompact ? 8.8 : 9.8) : (isCompact ? 5.6 : 6.4);
  }
  return w + (isCompact ? 10 : 12);
};

function RiskReturnScatterChart({
  data,
  xMode,
  selectedIdx,
  onSelectIdx,
  hiddenTargetIndices = new Set(),
  hiddenPairKeys = [],
  targetCodes = [],
  compact = false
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

    const W = compact ? 360 : 960;
    const H = compact ? 335 : 475;
    const padL = compact ? 56 : 64;
    const padR = compact ? 14 : 20;
    const padT = compact ? 14 : 14;
    const padB = compact ? 48 : 38;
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
  }, [data, xMode, compact]);

  if (!data || !chartGeometry) return null;

  const { W, H, padL, padT, plotW, plotH, px, py, xTicks, yTicks, getXVal } = chartGeometry;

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
  data.mixRows.forEach((row) => {
    const key = row.pairKey || "1-2";
    const rowVisible =
      !(row.pairIndices || []).some((i) => hiddenTargetIndices.has(i)) &&
      !hiddenPairKeys.includes(key);
    if (!pairMap.has(key)) {
      const group = {
        pairKey: key,
        pairLabel: row.pairLabel || key,
        color: pairColorByKey[key] || "#0284c7",
        isVisible: rowVisible,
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
    // 1순위: a-b 조합의 시작점(a = 100%, w1 === 100) 기준으로 1개만 표시
    visibleIndexedRows.forEach(({ row, origIdx }) => {
      if (row.w1 === 100 && row.pairIndices?.length >= 2) {
        const idx100 = row.pairIndices[0];
        if (!seenSingleAssets.has(idx100)) {
          seenSingleAssets.add(idx100);
          singleAssetPillOrigIndices.add(origIdx);
        }
      }
    });
    // 2순위: 해당 조합이 체크 해제된 경우, 표시 중인 다른 조합의 100% 지점으로 폴백
    visibleIndexedRows.forEach(({ row, origIdx }) => {
      const idx100 = row.weights?.findIndex((w) => w === 100) ?? -1;
      if (idx100 >= 0 && !seenSingleAssets.has(idx100)) {
        seenSingleAssets.add(idx100);
        singleAssetPillOrigIndices.add(origIdx);
      }
    });
  }

  const visibleCurveSamples = [];
  pairCurves.forEach((g) => {
    if (!g.isVisible) return;
    for (let i = 0; i < g.points.length; i += 1) {
      const p1 = g.points[i];
      visibleCurveSamples.push(p1);
      if (i < g.points.length - 1) {
        const p2 = g.points[i + 1];
        for (const t of [0.25, 0.5, 0.75]) {
          visibleCurveSamples.push({
            x: p1.x + (p2.x - p1.x) * t,
            y: p1.y + (p2.y - p1.y) * t
          });
        }
      }
    }
  });

  const placedPillRects = [];

  const getNonOverlappingPillPos = (cx, cy, pillW, pillH = 17) => {
    const gap = 12;
    const dGap = 9;
    const candidates = [
      { x: cx - pillW / 2, y: cy - gap - pillH, bias: 2 }, // 상
      { x: cx - pillW / 2, y: cy + gap, bias: 1.5 }, // 하
      { x: cx - gap - pillW, y: cy - pillH / 2, bias: 1 }, // 좌
      { x: cx + gap, y: cy - pillH / 2, bias: 1 }, // 우
      { x: cx - dGap - pillW, y: cy - dGap - pillH, bias: 0.5 }, // 좌상
      { x: cx + dGap, y: cy - dGap - pillH, bias: 0.5 }, // 우상
      { x: cx - dGap - pillW, y: cy + dGap, bias: 0.3 }, // 좌하
      { x: cx + dGap, y: cy + dGap, bias: 0.3 } // 우하
    ];

    let best = candidates[0];
    let bestScore = -Infinity;

    candidates.forEach((cand) => {
      const rx = cand.x;
      const ry = cand.y;
      const inBounds =
        rx >= padL + 4 &&
        rx + pillW <= padL + plotW - 4 &&
        ry >= padT + 4 &&
        ry + pillH <= padT + plotH - 4;
      if (!inBounds) {
        if (-10000 > bestScore) {
          bestScore = -10000;
          best = cand;
        }
        return;
      }

      // 모서리 4사분면 배지 영역과 겹치면 감점 (데스크톱 전용)
      const inTopBadge = ry < padT + 34 && (rx < padL + 102 || rx + pillW > padL + plotW - 102);
      const inBottomBadge = ry + pillH > padT + plotH - 34 && (rx < padL + 102 || rx + pillW > padL + plotW - 102);
      const badgePenalty = !compact && (inTopBadge || inBottomBadge) ? 24 : 0;

      // 이미 배치된 다른 라벨 배지와 겹치면 큰 감점
      let pillOverlapPenalty = 0;
      for (let k = 0; k < placedPillRects.length; k += 1) {
        const pr = placedPillRects[k];
        const overlapX = rx < pr.x + pr.w + 4 && rx + pillW + 4 > pr.x;
        const overlapY = ry < pr.y + pr.h + 4 && ry + pillH + 4 > pr.y;
        if (overlapX && overlapY) {
          pillOverlapPenalty += 80;
        }
      }

      // 배지 박스에서 가장 가까운 선분 샘플까지의 거리 계산
      const samplePts = [
        { x: rx + pillW / 2, y: ry + pillH / 2 },
        { x: rx + 3, y: ry + 3 },
        { x: rx + pillW - 3, y: ry + 3 },
        { x: rx + 3, y: ry + pillH - 3 },
        { x: rx + pillW - 3, y: ry + pillH - 3 }
      ];

      let minDist = Infinity;
      for (let i = 0; i < visibleCurveSamples.length; i += 1) {
        const sp = visibleCurveSamples[i];
        // 자기 자신 점은 제외
        if (Math.hypot(sp.x - cx, sp.y - cy) < 2) continue;
        for (let j = 0; j < samplePts.length; j += 1) {
          const d = Math.hypot(sp.x - samplePts[j].x, sp.y - samplePts[j].y);
          if (d < minDist) minDist = d;
        }
      }

      const score = (Number.isFinite(minDist) ? Math.min(minDist, 45) : 45) + cand.bias - badgePenalty - pillOverlapPenalty;
      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    });

    const finalPos = {
      x: Math.min(padL + plotW - pillW - 4, Math.max(padL + 4, best.x)),
      y: Math.min(padT + plotH - pillH - 4, Math.max(padT + 4, best.y))
    };
    placedPillRects.push({ x: finalPos.x, y: finalPos.y, w: pillW, h: pillH });
    return finalPos;
  };

  const isSelectedVisible = visibleIndexedRows.some((item) => item.origIdx === selectedIdx);
  const activeRow = isSelectedVisible ? data.mixRows[selectedIdx] : null;
  const activeX = activeRow ? px(getXVal(activeRow)) : null;
  const activeY = activeRow ? py(activeRow.cagr) : null;
  const activeColor = activeRow ? (pairColorByKey[activeRow.pairKey || "1-2"] || "#0284c7") : "#0284c7";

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

        {/* 플롯 배경 카드 */}
        <g clipPath="url(#rrPlotClip)">
          <rect x={padL} y={padT} width={plotW} height={plotH} fill="#f8fafc" />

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

          {/* 선택된 점의 축 가이드 보조선 */}
          {activeX != null && activeY != null && (
            <g opacity="0.55">
              <line x1={activeX} y1={activeY} x2={activeX} y2={padT + plotH} stroke={activeColor} strokeWidth="1.2" strokeDasharray="3 3" />
              <line x1={padL} y1={activeY} x2={activeX} y2={activeY} stroke={activeColor} strokeWidth="1.2" strokeDasharray="3 3" />
            </g>
          )}
        </g>

        {/* 플롯 외곽 라운드 보더 */}
        <rect x={padL} y={padT} width={plotW} height={plotH} rx="12" ry="12" fill="none" stroke="#e2e8f0" strokeWidth="1.2" />

        {/* 사분면 필 배지 라벨 (데스크톱 전용) */}
        {!compact && (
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
        )}

        {/* 축 눈금 */}
        {yTicks.map((val, idx) => {
          const yy = py(val);
          const yOffset = compact
            ? idx === yTicks.length - 1
              ? 8
              : idx === 0
                ? 1
                : 4
            : 4;
          return (
            <text
              key={`y-${xMode}-${val}`}
              x={padL - 8}
              y={yy + yOffset}
              textAnchor="end"
              fontSize="11.5"
              fontWeight="600"
              fill="#64748b"
              className="animate-row-fade"
              style={{ animationDelay: `${idx * 35}ms`, animationFillMode: "both" }}
            >
              {val}%
            </text>
          );
        })}
        {xTicks.map((val, idx) => {
          const xx = px(val);
          return (
            <text
              key={`x-${xMode}-${val}`}
              x={xx}
              y={padT + plotH + (compact ? 15 : 14)}
              textAnchor="middle"
              fontSize="11.5"
              fontWeight="600"
              fill="#64748b"
              className="animate-legend-item"
              style={{ animationDelay: `${idx * 30}ms` }}
            >
              {val}%
            </text>
          );
        })}

        {/* 축 제목 */}
        <text
          key={`x-title-${xMode}`}
          x={padL + plotW / 2}
          y={compact ? H - 14 : H - 6}
          textAnchor="middle"
          fontSize="12"
          fontWeight="700"
          fill="#475569"
          className="animate-header-switch"
          style={{ animationDelay: "50ms" }}
        >
          {xMode === "vol" ? "연환산 변동성 (σ %) →" : "최대낙폭 크기 (MDD %) →"}
        </text>
        <text
          key={`y-title-${xMode}`}
          x={10}
          y={padT + plotH / 2}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="12"
          fontWeight="700"
          fill="#475569"
          className="animate-legend-item"
          style={{ writingMode: "vertical-rl", textOrientation: "upright", letterSpacing: "0.2px", animationDelay: "40ms" }}
        >
          연환산<tspan fontSize="5"> </tspan>수익률
        </text>

        {/* 페어별 100:0 ~ 0:100 Smooth Bezier 곡선 */}
        {!isMultiPair && data.mixRows.length > 1 && (
          <path
            key={`curve-single-${xMode}`}
            d={pairCurves[0]?.path || ""}
            pathLength={1}
            fill="none"
            stroke="url(#rrCurveGrad)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#rrCurveGlow)"
            className="animate-rr-curve-draw"
            style={{
              animationDelay: "40ms",
              opacity: pairCurves[0]?.isVisible ? 0.9 : 0,
              pointerEvents: "none",
              transition: "opacity 280ms cubic-bezier(0.16, 1, 0.3, 1)"
            }}
          />
        )}
        {isMultiPair &&
          pairCurves.map((curve, pairIdx) => (
            <path
              key={`curve-${curve.pairKey}-${xMode}`}
              d={curve.path}
              pathLength={1}
              fill="none"
              stroke={curve.color}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="animate-rr-curve-draw"
              style={{
                animationDelay: `${40 + pairIdx * 55}ms`,
                opacity: curve.isVisible ? 0.78 : 0,
                pointerEvents: "none",
                transition: "opacity 280ms cubic-bezier(0.16, 1, 0.3, 1)"
              }}
            />
          ))}

        {/* 10% 단위 혼합 조합 점 (DOM 순서 고정으로 선택 시 재애니메이션 방지) */}
        {data.mixRows.map((row, origIdx) => {
          const rowPairKey = row.pairKey || "1-2";
          const pairIdx = Math.max(0, allPairKeys.indexOf(rowPairKey));
          const isRowVisible =
            !(row.pairIndices || []).some((i) => hiddenTargetIndices.has(i)) &&
            !hiddenPairKeys.includes(rowPairKey);
          const cx = px(getXVal(row));
          const cy = py(row.cagr);
          const isActive = origIdx === selectedIdx && isRowVisible;
          const isEnd = isMultiPair
            ? singleAssetPillOrigIndices.has(origIdx)
            : origIdx === 0 || origIdx === data.mixRows.length - 1;
          const idx100 = row.weights?.findIndex((w) => w === 100) ?? -1;
          const pairIndicesForLabel = row.pairIndices || [];
          const isPairRowForLabel = pairIndicesForLabel.length >= 2;
          const activeLeftCode = isPairRowForLabel
            ? targetCodes[pairIndicesForLabel[0]] || String(pairIndicesForLabel[0] + 1)
            : targetCodes[0] || "";
          const activeRightCode = isPairRowForLabel
            ? targetCodes[pairIndicesForLabel[1]] || String(pairIndicesForLabel[1] + 1)
            : "";
          const labelText = isActive
            ? (isPairRowForLabel ? `${activeLeftCode}:${activeRightCode} (${row.w1}:${row.w2})` : `${activeLeftCode} (100%)`)
            : isMultiPair && isEnd && idx100 >= 0
              ? `${targetCodes[idx100] || String(idx100 + 1)} (100%)`
              : row.label || `${row.w1}:${row.w2}`;
          const pillH = compact ? 15 : 17;
          const pillW = estimatePillTextWidth(labelText, compact);
          const pairColor = pairColorByKey[rowPairKey] || "#0ea5e9";
          const dotColor = isActive
            ? pairColor
            : row.isMaxSharpe
              ? "#10b981"
              : isMultiPair
                ? pairColor
                : "#0ea5e9";
          return (
            <g
              key={`${rowPairKey}-${row.w1}-${row.w2}`}
              className={isRowVisible ? "cursor-pointer" : "pointer-events-none"}
              style={{
                opacity: isRowVisible ? 1 : 0,
                transform: isRowVisible ? "scale(1)" : "scale(0.5)",
                transformBox: "fill-box",
                transformOrigin: "center",
                pointerEvents: isRowVisible ? "auto" : "none",
                transition: "opacity 280ms cubic-bezier(0.16, 1, 0.3, 1), transform 280ms cubic-bezier(0.16, 1, 0.3, 1)",
                transitionDelay: isRowVisible ? `${(origIdx % 11) * 14}ms` : "0ms"
              }}
              onClick={() => isRowVisible && onSelectIdx(origIdx)}
              onMouseEnter={() => {
                if (!isRowVisible || compact) return;
                const pairIndices = row.pairIndices || [];
                const isPairRow = pairIndices.length >= 2;
                const leftCode = isPairRow
                  ? targetCodes[pairIndices[0]] || String(pairIndices[0] + 1)
                  : targetCodes[0] || "";
                const rightCode = isPairRow
                  ? targetCodes[pairIndices[1]] || String(pairIndices[1] + 1)
                  : "";
                const hoverTitle = isPairRow
                  ? `${leftCode}:${rightCode} (${row.w1}:${row.w2})`
                  : `${leftCode} (100)`;
                setHoveredDot({
                  x: cx,
                  y: cy,
                  title: hoverTitle,
                  color: pairColor,
                  cagr: row.cagr,
                  vol: row.volatility,
                  mdd: row.mdd,
                  sharpe: row.sharpe
                });
              }}
              onMouseLeave={() => setHoveredDot(null)}
            >
              <g
                key={`dot-enter-${rowPairKey}-${row.w1}-${row.w2}-${xMode}`}
                className="animate-rr-dot-enter"
                style={{ animationDelay: `${60 + pairIdx * 55 + (origIdx % 11) * 14}ms` }}
              >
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
                {!isActive && isEnd && (() => {
                  const pillPos = getNonOverlappingPillPos(cx, cy, pillW, pillH);
                  return (
                    <g className="cursor-pointer">
                      <rect
                        x={pillPos.x}
                        y={pillPos.y}
                        width={pillW}
                        height={pillH}
                        rx={compact ? "5" : "6"}
                        fill="#ffffff"
                        fillOpacity="0.94"
                        stroke={pairColor}
                        strokeWidth="1"
                      />
                      <text
                        x={pillPos.x + pillW / 2}
                        y={pillPos.y + (compact ? 10.5 : 11.5)}
                        textAnchor="middle"
                        fontSize={compact ? "9.5" : "10.5"}
                        fontWeight="800"
                        fill={pairColor}
                      >
                        {labelText}
                      </text>
                    </g>
                  );
                })()}
              </g>
            </g>
          );
        })}

        {/* 선택된 점 강조 링 + 라벨 배지 (항상 최상단 표시) */}
        {activeRow && (() => {
          const indices = activeRow.pairIndices || [];
          const isPairRow = indices.length >= 2;
          const leftCode = isPairRow
            ? targetCodes[indices[0]] || String(indices[0] + 1)
            : targetCodes[0] || "";
          const rightCode = isPairRow
            ? targetCodes[indices[1]] || String(indices[1] + 1)
            : "";
          const activeLabel = isPairRow
            ? `${leftCode}:${rightCode} (${activeRow.w1}:${activeRow.w2})`
            : `${leftCode} (100%)`;
          const pillH = compact ? 15 : 17;
          const pillW = estimatePillTextWidth(activeLabel, compact);
          const pillPos = getNonOverlappingPillPos(activeX, activeY, pillW, pillH);
          return (
            <g
              key={`active-overlay-${selectedIdx}-${xMode}`}
              className="animate-rr-dot-enter"
              style={{ pointerEvents: "none", transformBox: "fill-box", transformOrigin: "center" }}
            >
              <circle cx={activeX} cy={activeY} r="16" fill={activeColor} fillOpacity="0.14" />
              <circle cx={activeX} cy={activeY} r="11.5" fill={activeColor} fillOpacity="0.24" />
              <circle
                cx={activeX}
                cy={activeY}
                r={7.5}
                fill={activeColor}
                stroke="#ffffff"
                strokeWidth="2.5"
                filter="url(#rrDotShadow)"
              />
              <g filter="url(#rrDotShadow)" className="animate-tooltip-in">
                <rect
                  x={pillPos.x}
                  y={pillPos.y}
                  width={pillW}
                  height={pillH}
                  rx={compact ? "5" : "6"}
                  fill={activeColor}
                  fillOpacity="0.96"
                  stroke={activeColor}
                  strokeWidth="1"
                />
                <text
                  x={pillPos.x + pillW / 2}
                  y={pillPos.y + (compact ? 10.5 : 11.5)}
                  textAnchor="middle"
                  fontSize={compact ? "9.5" : "10.5"}
                  fontWeight="800"
                  fill="#ffffff"
                >
                  {activeLabel}
                </text>
              </g>
            </g>
          );
        })()}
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
          <div
            className="font-extrabold mb-1.5 pb-1 border-b border-slate-100 font-mono text-[11.5px] whitespace-nowrap"
            style={{ color: hoveredDot.color || "#0f172a" }}
          >
            {hoveredDot.title}
          </div>
          <div className="grid grid-cols-2 gap-x-3.5 gap-y-1 text-[11px] min-w-[205px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-500 text-left">수익률</span>
              <strong className={`text-right font-black ${hoveredDot.cagr >= 0 ? "text-rose-600" : "text-blue-600"}`}>
                {hoveredDot.cagr > 0 ? `+${hoveredDot.cagr}%` : `${hoveredDot.cagr}%`}
              </strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-500 text-left">변동성</span>
              <strong className="text-right font-black text-slate-900">{hoveredDot.vol}%</strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-500 text-left">샤프</span>
              <strong className="text-right font-black text-sky-600">{hoveredDot.sharpe}</strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-500 text-left">MDD</span>
              <strong className="text-right font-black text-blue-600">{hoveredDot.mdd}%</strong>
            </div>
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
  const [recentStocks, setRecentStocks] = useState(DEFAULT_RECENT_STOCKS);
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
  const [summaryPhase, setSummaryPhase] = useState("initial");
  const [summaryAnimAlt, setSummaryAnimAlt] = useState(false);
  const [mixListAnimSeq, setMixListAnimSeq] = useState(0);
  const [chartRunSeq, setChartRunSeq] = useState(0);
  const [pairToggleDelays, setPairToggleDelays] = useState({});
  const hasResultRef = useRef(false);

  const handleSelectMix = useCallback((idx) => {
    setSummaryPhase("update");
    setSummaryAnimAlt((prev) => !prev);
    setSelectedIdx(idx);
  }, []);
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
    try {
      const saved = localStorage.getItem(RECENT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRecentStocks(parsed.slice(0, 4));
        }
      }
    } catch {
      // ignore storage errors
    }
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
    setMixListAnimSeq((prev) => prev + 1);

    const targetIdx = analyzedTargetSymbols.indexOf(symbol);
    if (targetIdx >= 0 && resultData?.mixRows) {
      const nextHiddenIdxSet = new Set();
      analyzedTargetSymbols.forEach((sym, i) => {
        if (nextHiddenSymbols.includes(sym)) nextHiddenIdxSet.add(i);
      });

      const seenPairKeys = [];
      const seenPairSet = new Set();
      const pairIndicesByKey = {};
      resultData.mixRows.forEach((r) => {
        const key = r.pairKey || "1-2";
        if (seenPairSet.has(key)) return;
        seenPairSet.add(key);
        seenPairKeys.push(key);
        pairIndicesByKey[key] = r.pairIndices || [];
      });

      const slotOrderMap = {};
      seenPairKeys.forEach((key, idx) => {
        slotOrderMap[key] = idx;
      });

      const affectedKeys = [];
      const pairKeysToCheck = new Set();

      seenPairKeys.forEach((key) => {
        const indices = pairIndicesByKey[key] || [];
        if (!indices.includes(targetIdx)) return;

        // 상대 종목이 이미 숨김 상태가 아닌 경우에만 체크/체크해제 대상이 됨
        const otherDisabled = indices.some((i) => i !== targetIdx && nextHiddenIdxSet.has(i));
        if (!otherDisabled && (!isCurrentlyHidden ? !hiddenPairKeys.includes(key) : true)) {
          affectedKeys.push(key);
        }

        if (isCurrentlyHidden && !otherDisabled) {
          pairKeysToCheck.add(key);
        }
      });

      affectedKeys.sort((a, b) => (slotOrderMap[a] ?? 0) - (slotOrderMap[b] ?? 0));
      const nextDelays = {};
      affectedKeys.forEach((key, orderIdx) => {
        nextDelays[key] = orderIdx * 80;
      });

      setPairToggleDelays(nextDelays);

      // 좌측에서 종목을 다시 체크할 때 해당 종목이 포함된(그리고 상대 종목도 체크된) 우측 조합들도 함께 체크
      if (isCurrentlyHidden && pairKeysToCheck.size > 0) {
        setHiddenPairKeys((prev) => prev.filter((k) => !pairKeysToCheck.has(k)));
      }
    } else {
      setPairToggleDelays({});
    }
  };

  const togglePairChartVisibility = (pairKey) => {
    setPairToggleDelays({});
    setHiddenPairKeys((prev) =>
      prev.includes(pairKey) ? prev.filter((k) => k !== pairKey) : [...prev, pairKey]
    );
    setMixListAnimSeq((prev) => prev + 1);
  };

  const handleAddTargetStock = (stock, maxCount = 4) => {
    if (targetStocks.length >= maxCount) return;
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
      setSummaryPhase(hasResultRef.current ? "update" : "initial");
      hasResultRef.current = true;
      setSummaryAnimAlt((prev) => !prev);
      setMixListAnimSeq((prev) => prev + 1);
      setChartRunSeq((prev) => prev + 1);
      setPairToggleDelays({});
      setResultData(json);
      setRecentStocks((prev) => {
        const merged = [...targetStocks, ...prev].filter(
          (item, idx, arr) => arr.findIndex((x) => x.symbol === item.symbol) === idx
        ).slice(0, 4);
        try {
          localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(merged));
        } catch {
          // ignore
        }
        return merged;
      });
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

    const assetCount = analyzedTargetCodes.length;
    const orderList =
      assetCount === 3
        ? ["1-2", "2-3", "3-1"]
        : assetCount === 4
          ? ["1-2", "2-3", "3-4", "4-1", "3-1", "4-2"]
          : [];
    const flipDisplayMap = { "1-3": "3-1", "1-4": "4-1", "2-4": "4-2" };

    resultData.mixRows.forEach((r) => {
      const key = r.pairKey || "1-2";
      if (!map.has(key)) {
        map.add(key);
        const [rawI = 0, rawJ = 1] = r.pairIndices || [];
        const canonicalKey = flipDisplayMap[key] || key;
        const shouldFlip = Boolean(flipDisplayMap[key]);
        const i = shouldFlip ? rawJ : rawI;
        const j = shouldFlip ? rawI : rawJ;
        seen.push({
          pairKey: key,
          canonicalKey,
          pairLabel: r.pairLabel || key,
          pairIndices: [i, j],
          leftCode: analyzedTargetCodes[i] || String(i + 1),
          rightCode: analyzedTargetCodes[j] || String(j + 1),
          leftIsDom: Boolean(analyzedTargetDoms[i]),
          rightIsDom: Boolean(analyzedTargetDoms[j]),
          stockDisabled: !isRowStockEnabled(r)
        });
      }
    });

    if (orderList.length > 0) {
      seen.sort((a, b) => {
        const ia = orderList.indexOf(a.canonicalKey);
        const ib = orderList.indexOf(b.canonicalKey);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });
    }

    return seen.map((item, idx) => ({
      ...item,
      color: PAIR_COLOR_PALETTE[idx % PAIR_COLOR_PALETTE.length]
    }));
  }, [resultData, hiddenTargetIndices, analyzedTargetCodes, analyzedTargetDoms]);

  const pairColorMap = useMemo(() => {
    const map = {};
    pairLegendItems.forEach((item) => {
      map[item.pairKey] = item.color;
    });
    return map;
  }, [pairLegendItems]);

  const selectedMix = resultData?.mixRows?.[selectedIdx] || null;

  return (
    <>
      {/* 모바일 화면 (768px 미만) 전용 리스크 · 리턴 프로파일 */}
      <div className="mobile-only-block w-full">
        <MobileRiskReturnDashboard
          user={user}
          period={period}
          setPeriod={setPeriod}
          targetStocks={targetStocks}
          setTargetStocks={setTargetStocks}
          recentStocks={recentStocks}
          hiddenTargetSymbols={hiddenTargetSymbols}
          hiddenPairKeys={hiddenPairKeys}
          hiddenTargetIndices={hiddenTargetIndices}
          analyzedTargetCodes={analyzedTargetCodes}
          analyzedTargetDoms={analyzedTargetDoms}
          analyzedTargetLabels={analyzedTargetLabels}
          pairColorMap={pairColorMap}
          loading={loading}
          resultData={resultData}
          setResultData={setResultData}
          selectedIdx={selectedIdx}
          handleSelectMix={handleSelectMix}
          handleAddTargetStock={handleAddTargetStock}
          handleAnimatedRemoveStock={handleAnimatedRemoveStock}
          toggleTargetChartVisibility={toggleTargetChartVisibility}
          removingStockKey={removingStockKey}
          shiftCounts={shiftCounts}
          handleRunAnalysis={handleRunAnalysis}
          setRunBtnTooltipPos={setRunBtnTooltipPos}
          setHoveredStockTooltip={setHoveredStockTooltip}
          showAlert={showAlert}
          StockSearchFieldComponent={StockSearchField}
          ScatterChartComponent={RiskReturnScatterChart}
          formatDisplayName={formatDisplayName}
        />
      </div>

      {/* 데스크톱 화면 (768px 이상) 전용 */}
      <div className="desktop-only flex-col w-full max-w-[1680px] mx-auto px-4 py-4 md:p-0 space-y-6 animate-fade-in text-slate-800">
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
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border transition-colors ${
                    targetStocks.length === 0
                      ? "bg-slate-50 border-slate-200 text-slate-500"
                      : targetStocks.length < 4
                        ? "bg-sky-50 border-sky-200 text-sky-600"
                        : "bg-emerald-50 border-emerald-200 text-emerald-600"
                  }`}
                >
                  {targetStocks.length >= 1 && targetStocks.length <= 3
                    ? `${targetStocks.length}종목`
                    : "최대 4종목"}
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
                  프로파일 조합
                </h2>
              </div>

              {pairLegendItems.length > 1 ? (
                <div
                  key={`pairs-grid-${analyzedTargetCodes.join("_")}`}
                  className="flex-1 min-h-0 grid grid-cols-2 grid-rows-3 gap-2"
                >
                  {(() => {
                    const slots = Array.from({ length: 6 }, (_, idx) => pairLegendItems[idx] || null);

                    return slots.map((p, slotIdx) => {
                      const animOrder = slotIdx;
                      if (!p) {
                        return (
                          <div
                            key={`empty-pair-slot-${slotIdx}`}
                            style={{
                              animationDelay: `${animOrder * 55}ms`,
                              animationFillMode: "backwards"
                            }}
                            className="h-full min-w-0 rounded-xl border border-dashed border-slate-200/90 bg-slate-50/40 animate-fade-in"
                          />
                        );
                      }
                      const checked = !p.stockDisabled && !hiddenPairKeys.includes(p.pairKey);
                      const pairDelayMs = pairToggleDelays[p.pairKey] || 0;
                      return (
                        <button
                          key={`side-pair-${p.pairKey}`}
                          type="button"
                          disabled={p.stockDisabled}
                          onClick={() => togglePairChartVisibility(p.pairKey)}
                          style={{
                            animationDelay: `${animOrder * 55}ms`,
                            animationFillMode: "backwards",
                            transitionDelay: `${pairDelayMs}ms`
                          }}
                          className={`h-full min-w-0 flex items-center gap-1.5 px-2.5 rounded-xl border text-xs font-bold transition-all duration-200 animate-summary-pop ${
                            p.stockDisabled
                              ? "bg-slate-50 border-slate-200/70 text-slate-400 opacity-45 cursor-not-allowed"
                              : checked
                                ? "bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100 cursor-pointer"
                                : "bg-white border-slate-200/70 text-slate-400 opacity-65 hover:opacity-95 cursor-pointer"
                          }`}
                        >
                          <span
                            className="w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-all duration-200"
                            style={{
                              backgroundColor: checked ? p.color : "#ffffff",
                              borderColor: checked ? p.color : "#cbd5e1",
                              transitionDelay: `${pairDelayMs}ms`
                            }}
                          >
                            <Check
                              size={11}
                              strokeWidth={3}
                              className={`text-white transition-all duration-200 ${
                                checked ? "opacity-100 scale-100" : "opacity-0 scale-50"
                              }`}
                              style={{ transitionDelay: `${pairDelayMs}ms` }}
                            />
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
                    });
                  })()}
                </div>
              ) : (
                <div className="flex-1 min-h-0 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 flex flex-col items-center justify-center text-center p-4 space-y-2 animate-summary-pop">
                  <div className="w-9 h-9 rounded-full bg-sky-50 text-sky-500 flex items-center justify-center shadow-2xs">
                    <Sliders size={17} />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-700">표시할 조합이 없습니다</p>
                    <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                      3종목 이상을 추가해 실행하면<br />
                      종목별 조합을 차트에 선택해 표시할 수 있습니다.
                    </p>
                  </div>
                </div>
              )}
            </div>
            </div>

            {/* 좌측 하단: 선택항목 요약 카드 (우측 비중별 성과비교와 동일한 295px 높이) */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 lg:h-[295px] lg:min-h-[295px] lg:max-h-[295px] shrink-0 flex flex-col gap-2.5 animate-card-entrance stagger-2">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 shrink-0">
                <h2 className="text-sm font-black text-slate-900 truncate flex items-center gap-1.5 shrink-0">
                  <BarChart2 size={15} className="text-sky-600 shrink-0" />
                  <span>선택항목 요약</span>
                </h2>
                {selectedMix && (() => {
                  const indices = selectedMix.pairIndices || [];
                  const isPair = indices.length >= 2;
                  const leftCode = isPair
                    ? analyzedTargetCodes[indices[0]] || String(indices[0] + 1)
                    : analyzedTargetCodes[0] || "";
                  const rightCode = isPair
                    ? analyzedTargetCodes[indices[1]] || String(indices[1] + 1)
                    : "";
                  const leftDom = isPair ? Boolean(analyzedTargetDoms[indices[0]]) : Boolean(analyzedTargetDoms[0]);
                  const rightDom = isPair ? Boolean(analyzedTargetDoms[indices[1]]) : false;
                  const titleText = isPair
                    ? `${leftCode} ${selectedMix.w1}% · ${rightCode} ${selectedMix.w2}%`
                    : `${leftCode} 100%`;

                  const isInitialSummary = summaryPhase === "initial";
                  const headerAnimClass = summaryAnimAlt ? "animate-header-switch-alt" : "animate-header-switch";

                  return (
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border bg-slate-50 border-slate-200 font-mono truncate max-w-[195px] ${headerAnimClass}`}
                      title={titleText}
                    >
                      <span className={leftDom ? "text-blue-600" : "text-amber-600"}>{leftCode}</span>{" "}
                      <span className="text-slate-700">
                        {isInitialSummary ? (
                          <AnimatedRollingNumber value={isPair ? selectedMix.w1 : 100} duration={350} decimals={0} suffix="%" useGrouping={false} />
                        ) : (
                          `${isPair ? selectedMix.w1 : 100}%`
                        )}
                      </span>
                      {isPair && (
                        <>
                          <span className="text-slate-400"> · </span>
                          <span className={rightDom ? "text-blue-600" : "text-amber-600"}>{rightCode}</span>{" "}
                          <span className="text-slate-700">
                            {isInitialSummary ? (
                              <AnimatedRollingNumber value={selectedMix.w2} duration={350} decimals={0} suffix="%" useGrouping={false} />
                            ) : (
                              `${selectedMix.w2}%`
                            )}
                          </span>
                        </>
                      )}
                    </span>
                  );
                })()}
              </div>

              {!selectedMix ? (
                <div className="flex-1 min-h-0 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 flex flex-col items-center justify-center text-center p-4 space-y-1.5">
                  <p className="text-xs font-bold text-slate-700">선택된 조합이 없습니다</p>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    조회대상종목을 선택한 뒤<br />
                    <strong className="text-slate-600">프로파일 실행하기</strong>를 눌러주세요.
                  </p>
                </div>
              ) : (() => {
                const isInitialSummary = summaryPhase === "initial";
                return (
                <div className="flex-1 min-h-0 flex flex-col gap-2">
                  <div
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded-xl bg-sky-50/80 border border-sky-200/80 text-[10.5px] shrink-0 ${
                      isInitialSummary ? "animate-header-switch" : ""
                    }`}
                    style={isInitialSummary ? { animationDelay: "0.08s" } : undefined}
                  >
                    <span className="font-bold text-sky-700 whitespace-nowrap shrink-0">분석 기간 :</span>
                    <div className="flex-1 min-w-0 flex items-center gap-0.5 font-mono font-bold text-sky-900 tabular-nums">
                      <span className="w-[64px] text-center whitespace-nowrap">
                        <AnimatedRollingDate value={resultData.startDate} delay={isInitialSummary ? 80 : 0} duration={450} />
                      </span>
                      <span className="text-sky-400 shrink-0">~</span>
                      <span className="w-[64px] text-center whitespace-nowrap">
                        <AnimatedRollingDate value={resultData.endDate} delay={isInitialSummary ? 80 : 0} duration={450} />
                      </span>
                      <span className="ml-auto w-[66px] text-right text-blue-600 whitespace-nowrap shrink-0">
                        (<AnimatedRollingNumber value={resultData.tradingDays} delay={isInitialSummary ? 80 : 0} duration={450} decimals={0} useGrouping={false} />거래일)
                      </span>
                    </div>
                  </div>
                  <div className="flex-1 min-h-0 grid grid-cols-2 grid-rows-2 gap-2.5 tabular-nums">
                    <div
                      className={`p-3 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between ${
                        isInitialSummary ? "animate-metric-pop" : ""
                      }`}
                      style={isInitialSummary ? { animationDelay: "0.16s" } : undefined}
                    >
                      <div className="text-[11px] font-bold text-slate-500 text-left">연평균 수익률</div>
                      <div
                        className={`text-lg font-black text-right ${
                          selectedMix.cagr >= 0 ? "text-rose-600" : "text-blue-600"
                        }`}
                      >
                        <AnimatedRollingNumber value={selectedMix.cagr} delay={isInitialSummary ? 160 : 0} duration={450} decimals={2} showSign suffix="%" />
                      </div>
                    </div>
                    <div
                      className={`p-3 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between ${
                        isInitialSummary ? "animate-metric-pop" : ""
                      }`}
                      style={isInitialSummary ? { animationDelay: "0.16s" } : undefined}
                    >
                      <div className="text-[11px] font-bold text-slate-500 text-left">연환산 변동성</div>
                      <div className="text-lg font-black text-slate-900 text-right">
                        <AnimatedRollingNumber value={selectedMix.volatility} delay={isInitialSummary ? 160 : 0} duration={450} decimals={2} suffix="%" />
                      </div>
                    </div>
                    <div
                      className={`p-3 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between ${
                        isInitialSummary ? "animate-metric-pop" : ""
                      }`}
                      style={isInitialSummary ? { animationDelay: "0.24s" } : undefined}
                    >
                      <div className="text-[11px] font-bold text-slate-500 text-left">샤프 지수</div>
                      <div className="text-lg font-black text-sky-600 text-right">
                        <AnimatedRollingNumber value={selectedMix.sharpe} delay={isInitialSummary ? 240 : 0} duration={450} decimals={2} />
                      </div>
                    </div>
                    <div
                      className={`p-3 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between ${
                        isInitialSummary ? "animate-metric-pop" : ""
                      }`}
                      style={isInitialSummary ? { animationDelay: "0.24s" } : undefined}
                    >
                      <div className="text-[11px] font-bold text-slate-500 text-left">최대낙폭 (MDD)</div>
                      <div className="text-lg font-black text-blue-600 text-right">
                        <AnimatedRollingNumber value={selectedMix.mdd} delay={isInitialSummary ? 240 : 0} duration={450} decimals={2} suffix="%" />
                      </div>
                    </div>
                  </div>
                </div>
                );
              })()}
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
                <div
                  key={`scatter-card-${chartRunSeq}`}
                  className="bg-white rounded-2xl border border-slate-200/80 shadow-xs px-4 pt-4 pb-1 flex-1 min-h-0 flex flex-col gap-2 animate-card-entrance"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-black text-slate-900 flex items-center gap-1.5">
                        <ScatterChart size={17} className="text-sky-600 shrink-0" />
                        <span>리스크 · 리턴 산점도</span>
                      </h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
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
                    onSelectIdx={handleSelectMix}
                    hiddenTargetIndices={hiddenTargetIndices}
                    hiddenPairKeys={hiddenPairKeys}
                    targetCodes={analyzedTargetLabels}
                  />
                </div>

                {/* 우측 하단: 비중별 성과 비교 */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 lg:h-[295px] lg:min-h-[295px] lg:max-h-[295px] shrink-0 flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-black text-slate-900 flex items-center gap-1.5">
                      <Table2 size={17} className="text-sky-600 shrink-0" />
                      <span>비중별 성과 비교</span>
                    </h2>
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg border bg-sky-50 border-sky-200 text-sky-600">
                      10% 단위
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
                      {(() => {
                        const visibleMixEntries = resultData.mixRows
                          .map((row, idx) => ({ row, idx }))
                          .filter(({ row }) => {
                            const rowKey = row.pairKey || "1-2";
                            const stockDisabled = (row.pairIndices || []).some((i) => hiddenTargetIndices.has(i));
                            return !stockDisabled && !hiddenPairKeys.includes(rowKey);
                          });

                        if (visibleMixEntries.length === 0) {
                          return (
                            <tr>
                              <td colSpan={5} className="py-10 text-center text-xs font-bold text-slate-400">
                                선택된 프로파일 조합이 없습니다. 좌측 프로파일 조합에서 항목을 체크해 주세요.
                              </td>
                            </tr>
                          );
                        }

                        return visibleMixEntries.map(({ row, idx }, visibleIdx) => {
                        const active = idx === selectedIdx;
                        const indices = row.pairIndices || [];
                        const isPair = indices.length >= 2;
                        const leftLabel = isPair
                          ? analyzedTargetLabels[indices[0]] || formatDisplayName(resultData.mixAssetNames?.[indices[0]] || "")
                          : analyzedTargetLabels[0] || formatDisplayName(resultData.mixLabels?.a || "");
                        const rightLabel = isPair
                          ? analyzedTargetLabels[indices[1]] || formatDisplayName(resultData.mixAssetNames?.[indices[1]] || "")
                          : "";
                        const pairColor = pairColorMap[row.pairKey || "1-2"] || PAIR_COLOR_PALETTE[0];
                        return (
                          <tr
                            key={`${mixListAnimSeq}-${row.pairKey || "1-2"}-${row.w1}-${row.w2}`}
                            onClick={() => handleSelectMix(idx)}
                            className={`cursor-pointer transition-colors opacity-0 animate-row-fade stagger-${(visibleIdx % 9) + 1} ${
                              active
                                ? "bg-sky-50/80 font-extrabold text-sky-950"
                                : "hover:bg-slate-50 text-slate-700"
                            }`}
                          >
                            <td className="py-2.5 px-3">
                              {isPair ? (
                                <div className="w-full grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_82px] items-center gap-1.5">
                                  <span
                                    className="truncate text-center font-mono text-[11px] font-bold"
                                    style={{ color: pairColor }}
                                  >
                                    {leftLabel}
                                  </span>
                                  <span className="text-slate-400">:</span>
                                  <span
                                    className="truncate text-center font-mono text-[11px] font-bold"
                                    style={{ color: pairColor }}
                                  >
                                    {rightLabel}
                                  </span>
                                  <span className="text-center font-bold" style={{ color: pairColor }}>
                                    ({row.w1} : {row.w2})
                                  </span>
                                </div>
                              ) : (
                                <div className="text-center truncate">
                                  <span
                                    className="font-mono text-[11px] font-bold"
                                    style={{ color: pairColor }}
                                  >
                                    {leftLabel}
                                  </span>{" "}
                                  <span className="font-bold" style={{ color: pairColor }}>(100)</span>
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
                            <td className="py-2.5 px-2 text-center font-bold">{row.volatility}%</td>
                            <td className="py-2.5 px-2 text-center font-bold text-blue-600">{row.mdd}%</td>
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
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
              </>
            )}
          </div>
        </div>
      )}

      {isMounted && isStockTooltipOpen && activeStockTooltip && createPortal((() => {
        const isMobileViewport = typeof window !== "undefined" && window.innerWidth < 768;
        const arrowPosClass = isMobileViewport ? "left-1/2 -translate-x-1/2" : "left-5";
        return (
        <div
          className={`fixed z-[9999] pointer-events-none -translate-y-full pb-2 transition-[top,left] duration-150 ease-out ${
            isMobileViewport ? "-translate-x-1/2" : ""
          }`}
          style={{
            top: activeStockTooltip.top - 6,
            left: isMobileViewport ? "50%" : activeStockTooltip.left
          }}
        >
          {activeStockTooltip.pair ? (
            <div
              className={`relative bg-slate-900/95 text-white text-xs px-3 py-2 rounded-xl shadow-2xl backdrop-blur-md border border-slate-700/70 space-y-1.5 max-w-[calc(100vw-24px)] ${
                isStockTooltipClosing ? "animate-tooltip-out" : "animate-tooltip-in"
              }`}
            >
              {activeStockTooltip.pair.map((etf, idx) => (
                <div key={etf.code || idx} className="flex items-center gap-2 min-w-0">
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 ${
                      etf.isDom
                        ? "bg-blue-500/20 text-blue-300 border border-blue-400/30"
                        : "bg-amber-500/20 text-amber-300 border border-amber-400/30"
                    }`}
                  >
                    {etf.isDom ? "국내" : "해외"}
                  </span>
                  <span className="font-bold text-white tracking-tight min-w-0 truncate">
                    {etf.name || etf.code}
                  </span>
                  {etf.code && (
                    <span
                      className={`ml-auto box-content w-[8ch] text-center shrink-0 font-mono text-[10px] font-bold border-l border-slate-700/80 pl-2 ${
                        etf.isDom ? "text-blue-300" : "text-amber-300"
                      }`}
                    >
                      {etf.code.toUpperCase()}
                    </span>
                  )}
                </div>
              ))}
              <div className={`absolute top-full -mt-[1px] w-0 h-0 border-x-4 border-x-transparent border-t-[5px] border-t-slate-900/95 ${arrowPosClass}`} />
            </div>
          ) : (
            <div
              className={`relative bg-slate-900/95 text-white text-xs px-3 py-1.5 rounded-xl shadow-2xl backdrop-blur-md border border-slate-700/70 flex items-center gap-2 max-w-[calc(100vw-24px)] ${
                isStockTooltipClosing ? "animate-tooltip-out" : "animate-tooltip-in"
              }`}
            >
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 ${
                  activeStockTooltip.isDomestic
                    ? "bg-blue-500/20 text-blue-300 border border-blue-400/30"
                    : "bg-amber-500/20 text-amber-300 border border-amber-400/30"
                }`}
              >
                {activeStockTooltip.isDomestic ? "국내" : "해외"}
              </span>
              <span className="font-bold text-white tracking-tight min-w-0 truncate">
                {activeStockTooltip.name}
              </span>
              {activeStockTooltip.code && (
                <span
                  className={`ml-auto box-content w-[8ch] text-center shrink-0 font-mono text-[10px] font-bold border-l border-slate-700/80 pl-2 ${
                    activeStockTooltip.isDomestic ? "text-blue-300" : "text-amber-300"
                  }`}
                >
                  {activeStockTooltip.code.toUpperCase()}
                </span>
              )}
              <div className={`absolute top-full -mt-[1px] w-0 h-0 border-x-4 border-x-transparent border-t-[5px] border-t-slate-900/95 ${arrowPosClass}`} />
            </div>
          )}
        </div>
        );
      })(),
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
    </>
  );
}
