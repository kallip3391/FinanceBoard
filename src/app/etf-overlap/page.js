"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  Search,
  RefreshCw,
  Trash2,
  Sliders,
  BarChart2,
  Table2,
  AlertCircle
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useAnimatedDataModal } from "@/hooks/useAnimatedModal";
import MobileEtfOverlapDashboard from "@/app/components/mobile/MobileEtfOverlapDashboard";

const ETF_COLORS = ["#8b5cf6", "#10b981", "#f59e0b"];
const RECENT_STORAGE_KEY = "fb_etf_overlap_recent_v1";

const DEFAULT_RECENT_ETFS = [
  { code: "360750", symbol: "360750.KS", name: "TIGER 미국S&P500", isDom: true, currency: "KRW" },
  { code: "SCHD", symbol: "SCHD", name: "Schwab U.S. Dividend Equity ETF", isDom: false, currency: "USD" },
  { code: "QQQ", symbol: "QQQ", name: "Invesco QQQ Trust", isDom: false, currency: "USD" },
  { code: "SPY", symbol: "SPY", name: "SPDR S&P 500 ETF Trust", isDom: false, currency: "USD" },
  { code: "VOO", symbol: "VOO", name: "Vanguard S&P 500 ETF", isDom: false, currency: "USD" }
];

const SECTOR_BADGE_STYLES = {
  "IT": "bg-blue-50 text-blue-700 border-blue-200",
  "커뮤니케이션": "bg-violet-50 text-violet-700 border-violet-200",
  "경기소비재": "bg-amber-50 text-amber-700 border-amber-200",
  "필수소비재": "bg-emerald-50 text-emerald-700 border-emerald-200",
  "헬스케어": "bg-rose-50 text-rose-700 border-rose-200",
  "금융": "bg-sky-50 text-sky-700 border-sky-200",
  "산업재": "bg-indigo-50 text-indigo-700 border-indigo-200",
  "에너지": "bg-orange-50 text-orange-700 border-orange-200",
  "소재": "bg-teal-50 text-teal-700 border-teal-200",
  "유틸리티": "bg-lime-50 text-lime-700 border-lime-200",
  "부동산": "bg-pink-50 text-pink-700 border-pink-200"
};

const TOP_OV_STYLES = [
  "bg-rose-100 text-rose-700 border-rose-300",
  "bg-amber-100 text-amber-700 border-amber-300",
  "bg-sky-100 text-sky-700 border-sky-300"
];

const TOP_RANK_COLORS = ["text-rose-700", "text-amber-700", "text-sky-700"];

const getEtfLabel = (etf) => (etf?.isDom ? (etf.name || etf.code) : etf?.code || "");
const getShortEtfLabel = (etf, maxLen = 9) => {
  const lbl = getEtfLabel(etf);
  return lbl.length > maxLen ? `${lbl.slice(0, maxLen)}…` : lbl;
};

const NON_EQUITY_CODES = new Set([
  "TLT", "IEF", "SHY", "SGOV", "BIL", "BND", "AGG", "LQD", "HYG", "TIP",
  "EDV", "VGLT", "VGIT", "VGSH", "TMF", "TMV", "GLD", "IAU", "SLV", "USO", "DBC"
]);
const NON_EQUITY_NAME_RE = /bond|treasury|fixed income|high yield|municipal|commodity|gold|silver|채권|국채|미국채|회사채|통안채|단기채|금현물|원자재/i;

const isUnsupportedNonEquityEtf = (code, name) =>
  NON_EQUITY_CODES.has(String(code || "").toUpperCase()) ||
  NON_EQUITY_NAME_RE.test(String(name || ""));

const DOMESTIC_ETF_NAME_RE = /\b(KODEX|TIGER|ACE|RISE|KBSTAR|SOL|HANARO|ARIRANG|PLUS|KOSEF|TIMEFOLIO|TIME|KIWOOM|KOACT|WON|WOORI|1Q|BNK|FOCUS|TREX|UNICORN|VITA|TRUSTON|KCGI|HK|ETF|ETN)\b|마이다스|메리츠|히어로즈|에셋플러스|파워|마이티|다올|우리/i;

const isIndividualStockItem = (item, isDom, displayName) => {
  const qt = String(item?.quoteType || "").toUpperCase();
  if (qt && qt !== "ETF") return true;
  if (isDom && displayName && !DOMESTIC_ETF_NAME_RE.test(displayName)) return true;
  return false;
};

function OverlapIcon({ size = 22, className = "" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className={className}>
      <circle cx="9.5" cy="12" r="5.5" />
      <circle cx="14.5" cy="12" r="5.5" />
    </svg>
  );
}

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

export default function EtfOverlapPage() {
  const { user } = useAuth();

  const [selectedEtfs, setSelectedEtfs] = useState([]);
  const [recentEtfs, setRecentEtfs] = useState(DEFAULT_RECENT_ETFS);
  const [resultData, setResultData] = useState(null);
  const [chartRunSeq, setChartRunSeq] = useState(0);
  const [summaryPhase, setSummaryPhase] = useState("initial");
  const [summaryAnimAlt, setSummaryAnimAlt] = useState(false);
  const hasResultRef = useRef(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  // 검색 상태
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [selectedSearchIndex, setSelectedSearchIndex] = useState(0);
  const [removingStockKey, setRemovingStockKey] = useState(null);
  const [shiftCounts, setShiftCounts] = useState({});
  const [isMounted, setIsMounted] = useState(false);
  const [runBtnTooltipPos, setRunBtnTooltipPos] = useState(null);
  const {
    data: activeRunTooltip,
    isOpen: isRunTooltipOpen,
    isClosing: isRunTooltipClosing
  } = useAnimatedDataModal(selectedEtfs.length < 2 ? runBtnTooltipPos : null, 150);
  const [hoveredStockTooltip, setHoveredStockTooltip] = useState(null);
  const {
    data: activeStockTooltip,
    isOpen: isStockTooltipOpen,
    isClosing: isStockTooltipClosing
  } = useAnimatedDataModal(hoveredStockTooltip, 150);
  const [errorPopup, setErrorPopup] = useState(null);
  const {
    data: activeErrorPopup,
    isOpen: isErrorPopupOpen,
    isClosing: isErrorPopupClosing
  } = useAnimatedDataModal(errorPopup, 150);

  const runBtnContainerRef = useRef(null);
  const searchContainerRef = useRef(null);
  const searchInputRef = useRef(null);
  const removeTimerRef = useRef(null);

  useEffect(() => {
    setIsMounted(true);
    return () => {
      if (removeTimerRef.current) clearTimeout(removeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!errorMsg) {
      setErrorPopup(null);
      return;
    }
    const rect = runBtnContainerRef.current?.getBoundingClientRect();
    setErrorPopup({
      message: errorMsg,
      top: rect ? rect.top + 8 : window.innerHeight - 100,
      left: rect ? rect.left + rect.width / 2 : window.innerWidth / 2
    });
    const timer = setTimeout(() => setErrorMsg(""), 2000);
    return () => clearTimeout(timer);
  }, [errorMsg]);

  // 최근 조회 종목 localStorage 로드
  useEffect(() => {
    try {
      const saved = localStorage.getItem(RECENT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const padded = [...parsed];
          for (const def of DEFAULT_RECENT_ETFS) {
            if (padded.length >= 5) break;
            if (!padded.some((p) => String(p.code || "").toUpperCase() === def.code.toUpperCase())) {
              padded.push(def);
            }
          }
          setRecentEtfs(padded.slice(0, 5));
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const saveRecentEtfs = useCallback((etfsToRecord) => {
    setRecentEtfs((prev) => {
      const merged = [...prev];
      for (const item of etfsToRecord) {
        const code = String(item.code || item.symbol || "").toUpperCase();
        if (!code) continue;
        const filtered = merged.filter((m) => String(m.code || "").toUpperCase() !== code);
        merged.length = 0;
        merged.push(
          {
            code: item.code,
            symbol: item.symbol || item.code,
            name: item.name || item.code,
            isDom: Boolean(item.isDom),
            currency: item.isDom ? "KRW" : "USD"
          },
          ...filtered
        );
      }
      const next = merged.slice(0, 5);
      try {
        localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  // 외부 클릭 시 검색 드롭다운 닫기
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // 종목 검색 실행
  const executeSearch = useCallback(async (q) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setSearchResults([]);
      setIsSearchOpen(false);
      return [];
    }
    setIsSearching(true);
    try {
      const res = await fetch(`/api/stock-search?q=${encodeURIComponent(trimmed)}`);
      if (!res.ok) return [];
      const data = await res.json();
      const list = Array.isArray(data) ? data : [];
      setSearchResults(list);
      setSelectedSearchIndex(0);
      setIsSearchOpen(list.length > 0);
      return list;
    } catch {
      return [];
    } finally {
      setIsSearching(false);
    }
  }, []);

  const handleSearchInputChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    if (!val.trim()) {
      setSearchResults([]);
      setIsSearchOpen(false);
    }
  };

  const addEtf = useCallback((item) => {
    const rawCode = String(item.code || item.symbol || "").replace(/\.(KS|KQ)$/i, "").toUpperCase();
    const displayName = item.name || rawCode;
    const isDom = Boolean(
      item.isDom ||
      item.currency === "KRW" ||
      /^\d[0-9A-Z]{5}$/i.test(rawCode) ||
      item.market === "KOSPI" ||
      item.market === "KOSDAQ"
    );
    const stockTitle = rawCode && displayName !== rawCode ? `${displayName}(${rawCode})` : displayName;
    if (/액티브|active/i.test(displayName)) {
      setErrorMsg(`'${stockTitle}'은(는) 액티브 ETF로, ETF 구성종목 비교를 지원하지 않습니다.`);
      setIsSearchOpen(false);
      return;
    }
    if (isIndividualStockItem(item, isDom, displayName)) {
      setErrorMsg(`'${stockTitle}'은(는) 개별 종목으로, ETF 구성종목 비교를 지원하지 않습니다.`);
      setIsSearchOpen(false);
      return;
    }
    if (isUnsupportedNonEquityEtf(rawCode, displayName)) {
      setErrorMsg(`'${stockTitle}'은(는) 채권·원자재 등 비주식형 ETF로, 주식 구성종목 비교를 지원하지 않습니다.`);
      setIsSearchOpen(false);
      return;
    }

    setSelectedEtfs((prev) => {
      if (prev.length >= 3) {
        setErrorMsg("최대 3개 ETF까지 비교할 수 있습니다.");
        return prev;
      }
      if (prev.some((e) => e.code.toUpperCase() === rawCode)) {
        return prev;
      }
      setErrorMsg("");
      return [
        ...prev,
        {
          code: rawCode,
          symbol: item.symbol || (isDom ? `${rawCode}.KS` : rawCode),
          name: item.name || rawCode,
          isDom,
          currency: isDom ? "KRW" : "USD",
          color: ETF_COLORS[prev.length % ETF_COLORS.length]
        }
      ];
    });
    setSearchQuery("");
    setSearchResults([]);
    setIsSearchOpen(false);
  }, []);

  const removeEtf = useCallback((code) => {
    setSelectedEtfs((prev) =>
      prev
        .filter((e) => e.code !== code)
        .map((e, idx) => ({ ...e, color: ETF_COLORS[idx % ETF_COLORS.length] }))
    );
    setErrorMsg("");
  }, []);

  const handleAnimatedRemoveEtf = useCallback((idx, itemKey, code) => {
    if (removingStockKey !== null) return;
    setHoveredStockTooltip(null);
    setRemovingStockKey(itemKey);
    const movedKeys = selectedEtfs
      .slice(idx + 1)
      .map((e, offset) => e.code || String(idx + 1 + offset));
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
      removeEtf(code);
    }, 180);
  }, [removingStockKey, selectedEtfs, removeEtf]);

  const handleSearchKeyDown = (e) => {
    if (!isSearchOpen || searchResults.length === 0) {
      if (e.key === "Enter") {
        e.preventDefault();
        executeSearch(searchQuery);
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedSearchIndex((prev) => (prev + 1) % searchResults.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedSearchIndex((prev) => (prev - 1 + searchResults.length) % searchResults.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = searchResults[selectedSearchIndex] || searchResults[0];
      if (target) addEtf(target);
    } else if (e.key === "Escape") {
      setIsSearchOpen(false);
    }
  };

  // 중복 분석 실행
  const runOverlapAnalysis = useCallback(async (etfsOverride) => {
    const targetEtfs = etfsOverride || selectedEtfs;
    if (targetEtfs.length < 2) {
      setErrorMsg("최소 2개 이상의 ETF를 선택해 주세요.");
      return;
    }
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/etf-overlap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ etfs: targetEtfs })
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "ETF 중복 분석 중 오류가 발생했습니다.");
        return;
      }
      setSummaryPhase(hasResultRef.current ? "update" : "initial");
      hasResultRef.current = true;
      setSummaryAnimAlt((prev) => !prev);
      setResultData(json);
      setChartRunSeq((prev) => prev + 1);
      if (Array.isArray(json.etfs)) {
        setSelectedEtfs((prev) =>
          prev.map((item) => {
            const matched = json.etfs.find((r) => r.code === item.code);
            return matched
              ? { ...item, name: matched.name, totalHoldings: matched.totalHoldings, color: matched.color }
              : item;
          })
        );
        saveRecentEtfs(json.etfs);
      }
    } catch (err) {
      setErrorMsg(err.message || "네트워크 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  }, [selectedEtfs, saveRecentEtfs]);

  const summary = resultData?.summary;
  const resultEtfs = resultData?.etfs || selectedEtfs;
  const uniqueSplit = resultData?.uniqueSplit || [];
  const activeSectors = (resultData?.sectors || []).filter((s) => s.pct > 0).slice(0, 6);
  const emptySectorCount = Math.max(0, 6 - activeSectors.length);
  const rows = resultData?.rows || [];

  return (
    <>
      {/* 모바일 화면 (768px 미만) 전용 ETF 중복 종목 분석 */}
      <div className="mobile-only-block w-full">
        <MobileEtfOverlapDashboard
          user={user}
          selectedEtfs={selectedEtfs}
          setSelectedEtfs={setSelectedEtfs}
          recentEtfs={recentEtfs}
          resultData={resultData}
          setResultData={setResultData}
          loading={loading}
          searchQuery={searchQuery}
          searchResults={searchResults}
          isSearching={isSearching}
          isSearchOpen={isSearchOpen}
          setIsSearchOpen={setIsSearchOpen}
          selectedSearchIndex={selectedSearchIndex}
          setSelectedSearchIndex={setSelectedSearchIndex}
          removingStockKey={removingStockKey}
          shiftCounts={shiftCounts}
          handleSearchInputChange={handleSearchInputChange}
          handleSearchKeyDown={handleSearchKeyDown}
          executeSearch={executeSearch}
          addEtf={addEtf}
          handleAnimatedRemoveEtf={handleAnimatedRemoveEtf}
          runOverlapAnalysis={runOverlapAnalysis}
          setRunBtnTooltipPos={setRunBtnTooltipPos}
          setHoveredStockTooltip={setHoveredStockTooltip}
          setErrorMsg={setErrorMsg}
          getShortEtfLabel={getShortEtfLabel}
        />
      </div>

      {/* 데스크톱 화면 (768px 이상) 전용 */}
      <div className="desktop-only flex-col w-full max-w-[1680px] mx-auto px-4 py-4 md:p-0 space-y-6 animate-fade-in text-slate-800">
      {/* 1. 최상단 페이지 헤더 */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 animate-page-slide">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shadow-md shadow-teal-500/20 shrink-0">
            <OverlapIcon size={22} />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
              ETF 중복종목 분석
            </h1>
            <p className="text-xs md:text-sm font-medium text-slate-500 mt-0.5">
              비교 대상 ETF(최대 3종목)의 전체 보유종목 중복 비중 및 상위 10개 핵심 공통종목 비교
            </p>
          </div>
        </div>

        {!user && (
          <div className="bg-amber-50 border border-amber-200 text-amber-800 px-4 py-2 rounded-lg text-sm">
            로그인 후 확인할 수 있습니다.
          </div>
        )}
      </div>

      {/* 2. 2컬럼 레이아웃 (좌측 25% + 우측 75%, 높이 900px 통일) */}
      {user && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* ── 좌측 컬럼 ── */}
          <div className="lg:col-span-4 xl:col-span-3 flex flex-col gap-5 lg:h-[900px]">
            {/* 좌측 상단: 비교 ETF 설정 (우측 상단 차트 박스와 동일 높이 515px 유지) */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 lg:h-[515px] shrink-0 flex flex-col gap-2 animate-card-entrance">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                  <Sliders size={15} className="text-teal-600" />
                  <span>비교 ETF 설정</span>
                </h2>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg border bg-teal-50 border-teal-200 text-teal-700">
                  {selectedEtfs.length}종목
                </span>
              </div>

              {/* 검색 입력창 */}
              <div className="relative" ref={searchContainerRef}>
                <div className="relative flex items-center">
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={handleSearchInputChange}
                    onKeyDown={handleSearchKeyDown}
                    placeholder="+ ETF명 / 티커 / 종목코드 입력 후 Enter..."
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck="false"
                    className="w-full h-9 pl-3.5 pr-8 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-700 placeholder:font-normal placeholder:text-slate-400 focus:outline-hidden focus:border-teal-500 focus:bg-white transition-all"
                  />
                  {isSearching ? (
                    <RefreshCw size={13} className="absolute right-3 text-slate-400 animate-spin" />
                  ) : (
                    <button
                      type="button"
                      onClick={() => executeSearch(searchQuery)}
                      className="absolute right-2.5 p-0.5 text-slate-400 hover:text-teal-600 transition-colors cursor-pointer"
                      title="검색"
                    >
                      <Search size={14} />
                    </button>
                  )}
                </div>

                {/* 검색 드롭다운 */}
                {isSearchOpen && searchResults.length > 0 && (
                  <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden divide-y divide-slate-100 max-h-[192px] overflow-y-auto text-xs">
                    {searchResults.map((item, idx) => {
                      const isItemDom =
                        item.currency === "KRW" ||
                        /^\d[0-9A-Z]{5}$/i.test(item.code) ||
                        item.market === "KOSPI" ||
                        item.market === "KOSDAQ";
                      const isSel = selectedSearchIndex === idx;
                      return (
                        <button
                          key={`${item.code}-${idx}`}
                          type="button"
                          onClick={() => addEtf(item)}
                          onMouseEnter={() => setSelectedSearchIndex(idx)}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isSel ? "bg-teal-50" : "hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded border shrink-0 ${
                                isItemDom
                                  ? "bg-blue-50 text-blue-600 border-blue-200/70"
                                  : "bg-amber-50 text-amber-700 border-amber-200/70"
                              }`}
                            >
                              {isItemDom ? "국내" : "해외"}
                            </span>
                            <span className="font-bold text-slate-800 truncate">{item.name}</span>
                          </div>
                          <span
                            className={`font-mono text-[10.5px] font-extrabold shrink-0 ${
                              isItemDom ? "text-blue-600" : "text-amber-600"
                            }`}
                          >
                            {item.code}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 선택된 ETF 슬롯 (최대 3개, 0개일 때는 리스크·리턴과 동일한 빈 상태 박스) */}
              {selectedEtfs.length === 0 ? (
                <div className="h-[176px] shrink-0 px-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 flex flex-col items-center justify-center text-center gap-1.5 animate-summary-pop">
                  <div className="w-8 h-8 rounded-full bg-teal-50 text-teal-600 flex items-center justify-center text-lg font-bold">
                    +
                  </div>
                  <div className="text-xs font-extrabold text-slate-700">추가된 종목이 없습니다</div>
                  <div className="text-[11px] font-medium text-slate-400">
                    상단 검색창에서 종목을 검색하여 추가하세요.
                  </div>
                </div>
              ) : (
                <div className="h-[176px] shrink-0 flex flex-col gap-[7px]">
                  {Array.from({ length: 3 }, (_, i) => {
                    const item = selectedEtfs[i];
                    if (!item) {
                      return (
                        <div
                          key={`empty-${i}`}
                          className="h-[54px] shrink-0 px-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 flex items-center justify-between text-[11px] font-medium text-slate-400 animate-fade-in"
                        >
                          <span>+ 대상종목 {i + 1}</span>
                          <span className="text-[10px] font-bold text-slate-300">비어있음</span>
                        </div>
                      );
                    }
                    const itemKey = item.code || String(i);
                    const isRemoving = removingStockKey === itemKey;
                    const shiftInfo = shiftCounts[itemKey];
                    return (
                      <div
                        key={`${itemKey}-${shiftInfo?.gen || 0}`}
                        style={shiftInfo ? { animationDelay: `${Math.min(shiftInfo.order, 5) * 55}ms` } : undefined}
                        className={`h-[54px] shrink-0 px-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2 transition-all duration-180 ease-out ${
                          isRemoving
                            ? "opacity-0 translate-y-2 scale-[0.98] pointer-events-none"
                            : "opacity-100 animate-summary-pop"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          <span
                            className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded border shrink-0 ${
                              item.isDom
                                ? "bg-blue-50 text-blue-600 border-blue-200"
                                : "bg-amber-50 text-amber-700 border-amber-200"
                            }`}
                          >
                            {item.isDom ? "국내" : "해외"}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div
                              onMouseEnter={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                setHoveredStockTooltip({
                                  name: item.name,
                                  code: item.code,
                                  isDomestic: item.isDom,
                                  top: rect.top,
                                  left: rect.left
                                });
                              }}
                              onMouseLeave={() => setHoveredStockTooltip(null)}
                              className="text-xs font-extrabold text-slate-800 truncate cursor-default"
                            >
                              {item.name}
                            </div>
                            <div className="text-[10.5px] text-slate-400 leading-tight mt-0.5">
                              {item.totalHoldings ? `보유 ${item.totalHoldings}종목` : "분석 대기 중"}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`font-mono text-[11px] font-extrabold ${
                              item.isDom ? "text-blue-600" : "text-amber-600"
                            }`}
                          >
                            {item.code}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAnimatedRemoveEtf(i, itemKey, item.code)}
                            disabled={removingStockKey !== null}
                            className="p-1 text-slate-300 hover:text-rose-500 transition-colors cursor-pointer disabled:opacity-50"
                            title="삭제"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* 최근 조회 종목 */}
              <div className="border-t border-slate-100 pt-2 flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-500">
                  <span>최근 조회 종목</span>
                  <span className="text-[10px] font-semibold text-slate-400">클릭 시 위 슬롯에 추가</span>
                </div>
                <div className="flex flex-col gap-1.5">
                  {recentEtfs.slice(0, 3).map((item) => {
                    const alreadyAdded = selectedEtfs.some((e) => e.code === item.code);
                    const isFull = selectedEtfs.length >= 3;
                    const disabled = alreadyAdded || isFull;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => !disabled && addEtf(item)}
                        disabled={disabled}
                        className={`w-full h-[34px] px-2.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-1.5 text-[11px] text-left transition-all shrink-0 ${
                          disabled
                            ? "opacity-55 cursor-default"
                            : "hover:border-teal-300 hover:bg-teal-50/70 cursor-pointer"
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0 flex-1">
                          <span
                            className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded border shrink-0 ${
                              item.isDom
                                ? "bg-blue-50 text-blue-600 border-blue-200"
                                : "bg-amber-50 text-amber-700 border-amber-200"
                            }`}
                          >
                            {item.isDom ? "국내" : "해외"}
                          </span>
                          <span className="font-bold text-slate-800 truncate">{item.name}</span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`font-mono text-[10.5px] font-extrabold ${
                              item.isDom ? "text-blue-600" : "text-amber-600"
                            }`}
                          >
                            {item.code}
                          </span>
                          <span
                            className={`text-[10.5px] font-extrabold ${
                              alreadyAdded
                                ? "text-teal-700"
                                : isFull
                                ? "text-slate-400"
                                : "text-sky-600"
                            }`}
                          >
                            {alreadyAdded ? "추가됨" : isFull ? "최대 3개" : "+ 추가"}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 실행 버튼 */}
              <div
                ref={runBtnContainerRef}
                className="mt-auto pt-3 border-t border-slate-100"
                onMouseEnter={(e) => {
                  if (selectedEtfs.length < 2) {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setRunBtnTooltipPos({
                      top: rect.top + 12,
                      left: rect.left + rect.width / 2
                    });
                  }
                }}
                onMouseLeave={() => setRunBtnTooltipPos(null)}
              >
                <button
                  type="button"
                  onClick={() => runOverlapAnalysis()}
                  disabled={loading || selectedEtfs.length < 2}
                  className={`w-full py-3 px-4 rounded-xl font-black text-sm tracking-tight transition-all cursor-pointer flex items-center justify-center gap-2 ${
                    selectedEtfs.length < 2
                      ? "bg-slate-200 text-slate-400 shadow-none"
                      : "bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white shadow-md shadow-teal-500/25 disabled:opacity-50 active:scale-[0.99]"
                  }`}
                >
                  {loading ? (
                    <>
                      <RefreshCw size={16} className="animate-spin" />
                      <span>종목분석 계산 중...</span>
                    </>
                  ) : (
                    <>
                      <span>🚀 종목분석 실행하기</span>
                    </>
                  )}
                </button>
              </div>
            </section>

            {/* 좌측 하단: 중복 분석 요약 (우측 하단 TOP 10 박스와 동일 높이 365px 유지) */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 lg:h-[365px] shrink-0 flex flex-col gap-2.5 animate-card-entrance stagger-2">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                  <BarChart2 size={15} className="text-teal-600" />
                  <span>중복 분석 요약</span>
                </h2>
                {resultData && (() => {
                  const headerAnimClass = summaryAnimAlt ? "animate-header-switch-alt" : "animate-header-switch";
                  return (
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border bg-slate-50 border-slate-200 font-mono truncate max-w-[170px] ${headerAnimClass}`}
                      title={summary?.badge || resultEtfs.map(getEtfLabel).join(" · ")}
                    >
                      {resultEtfs.map((etf, idx) => (
                        <span key={etf.code || idx}>
                          {idx > 0 && <span className="text-slate-400"> · </span>}
                          <span className={etf.isDom ? "text-blue-600" : "text-amber-600"}>
                            {etf.code}
                          </span>
                        </span>
                      ))}
                    </span>
                  );
                })()}
              </div>

              {!resultData ? (
                <div className="flex-1 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 flex flex-col items-center justify-center text-center px-4 gap-1.5">
                  <div className="text-xs font-extrabold text-slate-700">분석된 결과가 없습니다</div>
                  <div className="text-[11px] font-medium text-slate-400 leading-relaxed">
                    비교할 ETF를 선택한 뒤
                    <br />
                    <strong className="text-slate-600">종목분석 실행하기</strong>를 눌러주세요.
                  </div>
                </div>
              ) : (() => {
                const isInitialSummary = summaryPhase === "initial";
                const headerAnimClass = summaryAnimAlt ? "animate-header-switch-alt" : "animate-header-switch";
                const overlapVal = summary?.overlap ? parseFloat(summary.overlap) : null;
                const countVal = summary?.count ? parseInt(summary.count, 10) : null;
                const top10Val = summary?.top10 ? parseFloat(summary.top10) : null;
                return (
                <>
                  <div
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-teal-50 border border-teal-200 text-[10.5px] ${
                      isInitialSummary ? "animate-header-switch" : ""
                    }`}
                    style={isInitialSummary ? { animationDelay: "0.08s" } : undefined}
                  >
                    <span className="font-bold text-teal-800">비교 기준 :</span>
                    <span className={`font-mono font-bold text-teal-900 truncate ${!isInitialSummary ? headerAnimClass : ""}`}>
                      {summary?.scope || "분석 대기 중"}
                    </span>
                  </div>

                  <div className="flex-1 min-h-0 grid grid-cols-2 grid-rows-3 gap-2 tabular-nums">
                    <div
                      className={`p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between min-w-0 ${
                        isInitialSummary ? "animate-metric-pop" : ""
                      }`}
                      style={isInitialSummary ? { animationDelay: "0.16s" } : undefined}
                    >
                      <div className="text-[10.5px] font-bold text-slate-500">전체 중복 비중</div>
                      <div className="text-base font-black text-teal-600 text-right truncate">
                        <AnimatedRollingNumber value={overlapVal} delay={isInitialSummary ? 160 : 0} duration={450} decimals={1} suffix="%" />
                      </div>
                    </div>
                    <div
                      className={`p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between min-w-0 ${
                        isInitialSummary ? "animate-metric-pop" : ""
                      }`}
                      style={isInitialSummary ? { animationDelay: "0.16s" } : undefined}
                    >
                      <div className="text-[10.5px] font-bold text-slate-500">중복 종목 수</div>
                      <div className="text-base font-black text-slate-900 text-right truncate">
                        <AnimatedRollingNumber value={countVal} delay={isInitialSummary ? 160 : 0} duration={450} decimals={0} suffix="종목" />
                      </div>
                    </div>
                    <div
                      className={`p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between min-w-0 ${
                        isInitialSummary ? "animate-metric-pop" : ""
                      }`}
                      style={isInitialSummary ? { animationDelay: "0.24s" } : undefined}
                    >
                      <div className="text-[10.5px] font-bold text-slate-500">상위 10개 중복합</div>
                      <div className="text-base font-black text-sky-600 text-right truncate">
                        <AnimatedRollingNumber value={top10Val} delay={isInitialSummary ? 240 : 0} duration={450} decimals={1} suffix="%" />
                      </div>
                    </div>
                    <div
                      className={`p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between min-w-0 ${
                        isInitialSummary ? "animate-metric-pop" : ""
                      }`}
                      style={isInitialSummary ? { animationDelay: "0.24s" } : undefined}
                    >
                      <div className="text-[10.5px] font-bold text-slate-500">포트폴리오 분산도</div>
                      <div
                        className={`text-[15px] font-black text-right truncate ${!isInitialSummary ? headerAnimClass : ""}`}
                        style={{ color: summary?.levelHex || "#64748b" }}
                      >
                        {summary?.level || "-"}
                      </div>
                    </div>
                    <div
                      className={`p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between min-w-0 ${
                        isInitialSummary ? "animate-metric-pop" : ""
                      }`}
                      style={isInitialSummary ? { animationDelay: "0.32s" } : undefined}
                    >
                      <div className="text-[10.5px] font-bold text-slate-500">최대 중복 종목</div>
                      <div
                        className={`text-[13.5px] font-black text-slate-800 text-right truncate ${!isInitialSummary ? headerAnimClass : ""}`}
                        title={summary?.maxStock || "-"}
                      >
                        {summary?.maxStock || "-"}
                      </div>
                    </div>
                    <div
                      className={`p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between min-w-0 ${
                        isInitialSummary ? "animate-metric-pop" : ""
                      }`}
                      style={isInitialSummary ? { animationDelay: "0.32s" } : undefined}
                    >
                      <div className="text-[10.5px] font-bold text-slate-500">최대 중복 섹터</div>
                      <div
                        className={`text-[13.5px] font-black text-sky-600 text-right truncate ${!isInitialSummary ? headerAnimClass : ""}`}
                        title={summary?.maxSector || "-"}
                      >
                        {summary?.maxSector || "-"}
                      </div>
                    </div>
                  </div>
                </>
                );
              })()}
            </section>
          </div>

          {/* ── 우측 컬럼 ── */}
          <div className="lg:col-span-8 xl:col-span-9 flex flex-col gap-5 lg:h-[900px]">
            {!resultData ? (
              <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-8 flex-1 flex flex-col items-center justify-center text-center relative animate-card-entrance stagger-1">
                {loading ? (
                  <div className="flex flex-col items-center justify-center py-16 animate-fade-in">
                    <div className="w-16 h-16 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center mb-4 shadow-sm animate-pulse">
                      <RefreshCw size={32} className="animate-spin text-teal-600" />
                    </div>
                    <h3 className="text-lg md:text-xl font-black text-slate-900 tracking-tight mb-2">
                      ETF 중복 종목 분석 중...
                    </h3>
                    <p className="text-xs md:text-sm text-slate-500 max-w-md leading-relaxed">
                      국내·해외 ETF의 전체 구성종목과 비중 데이터를 수집하여 중복률과 분산도를 계산하고 있습니다.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="w-16 h-16 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center mb-4 shadow-2xs">
                      <BarChart2 size={32} className="stroke-[2.2]" />
                    </div>
                    <h2 className="text-lg md:text-xl font-black text-slate-900 tracking-tight mb-2">
                      종목을 추가하고 ETF 중복 종목 분석을 실행해보세요
                    </h2>
                    <p className="text-xs md:text-sm text-slate-500 max-w-md leading-relaxed mb-8">
                      국내·해외 ETF의 전체 보유종목 및 비중 데이터를 바탕으로 공통 중복 비중, 고유 분산 비중, 섹터 쏠림 및 TOP 10 공통종목을 한눈에 비교합니다.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full max-w-2xl text-left">
                      <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/70 space-y-1.5 opacity-0 animate-feed-lift stagger-1 hover:-translate-y-0.5 hover:border-teal-200/80 transition-all">
                        <div className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 text-xs font-black flex items-center justify-center">
                          1
                        </div>
                        <h4 className="text-xs font-bold text-slate-800">종목 추가</h4>
                        <p className="text-[11px] text-slate-500 leading-normal">
                          좌측 검색창 또는 최근 조회 종목에서 비교할 ETF를 최대 3개까지 추가하세요.
                        </p>
                      </div>
                      <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/70 space-y-1.5 opacity-0 animate-feed-lift stagger-2 hover:-translate-y-0.5 hover:border-teal-200/80 transition-all">
                        <div className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 text-xs font-black flex items-center justify-center">
                          2
                        </div>
                        <h4 className="text-xs font-bold text-slate-800">비교 대상 확인</h4>
                        <p className="text-[11px] text-slate-500 leading-normal">
                          국내·해외 ETF를 자유롭게 조합해 비교할 2~3종목 슬롯 구성을 확인하세요.
                        </p>
                      </div>
                      <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/70 space-y-1.5 opacity-0 animate-feed-lift stagger-3 hover:-translate-y-0.5 hover:border-teal-200/80 transition-all">
                        <div className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 text-xs font-black flex items-center justify-center">
                          3
                        </div>
                        <h4 className="text-xs font-bold text-slate-800">종목분석 실행</h4>
                        <p className="text-[11px] text-slate-500 leading-normal">
                          &apos;🚀 종목분석 실행하기&apos;를 누르면 벤 다이어그램과 TOP 10 결과가 출력됩니다.
                        </p>
                      </div>
                    </div>
                  </>
                )}
              </section>
            ) : (
              <>
            {/* 우측 상단: 시각화 (벤 다이어그램 + 고유/중복 비중 + 섹터 분포) */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 flex-1 min-h-0 flex flex-col gap-3 relative animate-card-entrance">
              {loading && (
                <div className="absolute inset-0 bg-white/65 backdrop-blur-[1px] flex items-center justify-center z-10 rounded-2xl">
                  <RefreshCw size={24} className="text-teal-600 animate-spin" />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-black text-slate-900 flex items-center gap-1.5">
                  <OverlapIcon size={17} className="text-teal-600" />
                  <span>
                    {resultEtfs.length >= 3
                      ? "다종목 중복 관계 및 분산 효과 분석"
                      : "ETF 중복 관계 및 분산 효과 분석"}
                  </span>
                </h2>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg border bg-teal-50 border-teal-200 text-teal-700">
                  {resultEtfs.length >= 3
                    ? "3종목 벤 다이어그램 · 고유비중 뷰"
                    : "2종목 벤 다이어그램 · 고유비중 뷰"}
                </span>
              </div>

              {resultData ? (
                <div key={`viz-grid-${chartRunSeq}`} className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
                  {/* 좌측 서브패널: 벤 다이어그램 + 분포 요약 */}
                  <div className="bg-slate-50/85 border border-slate-100 rounded-2xl p-3.5 flex flex-col justify-between gap-2.5 min-h-0">
                    <div className="flex items-center justify-between gap-2 text-xs font-black text-slate-700">
                      <span>
                        {resultData.venn3 ? "다종목 비중 중복 벤 다이어그램" : "ETF 비중 중복 벤 다이어그램"}
                      </span>
                      <span className="text-[10.5px] font-semibold text-slate-400">
                        {resultData.venn3 ? "교집합 영역별 가중 중복률" : "전체 구성종목 가중 중복률"}
                      </span>
                    </div>

                    <div className="flex-1 min-h-0 flex items-center justify-center">
                      {resultData.venn && resultEtfs.length >= 2 && (
                        <svg viewBox="42 18 296 184" className="w-full max-w-[460px] h-full max-h-[300px]">
                          <defs>
                            <radialGradient id="vennGrad0" cx="38%" cy="35%" r="68%">
                              <stop offset="0%" stopColor={resultEtfs[0].color} stopOpacity="0.26" />
                              <stop offset="100%" stopColor={resultEtfs[0].color} stopOpacity="0.06" />
                            </radialGradient>
                            <radialGradient id="vennGrad1" cx="62%" cy="35%" r="68%">
                              <stop offset="0%" stopColor={resultEtfs[1].color} stopOpacity="0.26" />
                              <stop offset="100%" stopColor={resultEtfs[1].color} stopOpacity="0.06" />
                            </radialGradient>
                            <linearGradient id="lensGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                              <stop offset="0%" stopColor="#14b8a6" stopOpacity="0.14" />
                              <stop offset="100%" stopColor="#0d9488" stopOpacity="0.22" />
                            </linearGradient>
                            <clipPath id="leftCircleClip">
                              <circle cx="136" cy="110" r="82" />
                            </clipPath>
                            <filter id="vennShadow" x="-12%" y="-12%" width="124%" height="124%">
                              <feDropShadow dx="0" dy="5" stdDeviation="6" floodColor="#0f172a" floodOpacity="0.07" />
                            </filter>
                            <filter id="pillShadow" x="-20%" y="-20%" width="140%" height="150%">
                              <feDropShadow dx="0" dy="4" stdDeviation="6" floodColor="#0f172a" floodOpacity="0.09" />
                            </filter>
                          </defs>

                          {/* 좌/우 ETF 원 */}
                          <circle
                            cx="136"
                            cy="110"
                            r="82"
                            fill="url(#vennGrad0)"
                            stroke={resultEtfs[0].color}
                            strokeOpacity="0.78"
                            strokeWidth="1.9"
                            filter="url(#vennShadow)"
                            className="animate-venn-circle"
                          />
                          <circle
                            cx="244"
                            cy="110"
                            r="82"
                            fill="url(#vennGrad1)"
                            stroke={resultEtfs[1].color}
                            strokeOpacity="0.78"
                            strokeWidth="1.9"
                            filter="url(#vennShadow)"
                            className="animate-venn-circle"
                            style={{ animationDelay: "100ms" }}
                          />
                          {/* 정확한 기하학적 교집합 렌즈 하이라이트 */}
                          <circle
                            cx="244"
                            cy="110"
                            r="82"
                            clipPath="url(#leftCircleClip)"
                            fill="url(#lensGrad)"
                            className="opacity-0 animate-fade-in"
                            style={{ animationDelay: "260ms" }}
                          />

                          {[
                            {
                              etf: resultEtfs[0],
                              x: 95,
                              only: resultData.venn.leftOnly,
                              count: resultData.venn.leftCount,
                              delay: "180ms",
                              alignRight: false,
                            },
                            {
                              etf: resultEtfs[1],
                              x: 285,
                              only: resultData.venn.rightOnly,
                              count: resultData.venn.rightCount,
                              delay: "240ms",
                              alignRight: true,
                            },
                          ].map((item, idx) => {
                            const w = Math.max(30, String(item.count || "").length * 5.8 + 6);
                            return (
                              <g
                                key={item.etf.code || idx}
                                className="opacity-0 animate-fade-in cursor-default"
                                style={{ animationDelay: item.delay }}
                                onMouseEnter={(e) => {
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  setHoveredStockTooltip({
                                    name: item.etf.name || item.etf.code,
                                    code: item.etf.code,
                                    isDomestic: item.etf.isDom,
                                    alignRight: item.alignRight,
                                    top: rect.top,
                                    left: item.alignRight ? rect.right : rect.left,
                                  });
                                }}
                                onMouseLeave={() => setHoveredStockTooltip(null)}
                              >
                                <rect
                                  x={item.x - 46}
                                  y="76"
                                  width="92"
                                  height="64"
                                  rx="8"
                                  fill="transparent"
                                />
                                <text
                                  x={item.x}
                                  y="90"
                                  textAnchor="middle"
                                  fontSize="9.5"
                                  fontWeight="800"
                                  fill={item.etf.color}
                                >
                                  {getShortEtfLabel(item.etf, 11)}
                                </text>
                                <text
                                  x={item.x}
                                  y="113"
                                  textAnchor="middle"
                                  fontSize="15.5"
                                  fontWeight="900"
                                  fill="#0f172a"
                                  style={{ letterSpacing: "-0.02em" }}
                                >
                                  {item.only}
                                </text>
                                <rect
                                  x={item.x - w / 2}
                                  y="122"
                                  width={w}
                                  height="14"
                                  rx="4"
                                  fill={item.etf.color}
                                  fillOpacity="0.12"
                                  stroke={item.etf.color}
                                  strokeOpacity="0.45"
                                  strokeWidth="0.9"
                                />
                                <text
                                  x={item.x}
                                  y="131.5"
                                  textAnchor="middle"
                                  fontSize="8.5"
                                  fontWeight="800"
                                  fill={item.etf.color}
                                >
                                  {item.count}
                                </text>
                              </g>
                            );
                          })}

                          {/* 중앙 중복 텍스트 (박스 없이 교집합 렌즈 위에 자연스럽게 배치) */}
                          <g className="animate-rr-dot-enter" style={{ animationDelay: "300ms" }}>
                            <text x="190" y="90" textAnchor="middle" fontSize="10.5" fontWeight="800" fill="#0f766e">
                              중복
                            </text>
                            <text x="190" y="113" textAnchor="middle" fontSize="15.5" fontWeight="900" fill="#0f172a" style={{ letterSpacing: "-0.02em" }}>
                              {resultData.venn.overlap}
                            </text>
                            {(() => {
                              const w = Math.max(30, String(resultData.venn.overlapCount || "").length * 5.8 + 6);
                              return (
                                <rect
                                  x={190 - w / 2}
                                  y="122"
                                  width={w}
                                  height="14"
                                  rx="4"
                                  fill="#0d9488"
                                  fillOpacity="0.12"
                                  stroke="#0d9488"
                                  strokeOpacity="0.45"
                                  strokeWidth="0.9"
                                />
                              );
                            })()}
                            <text x="190" y="131.5" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#0f766e">
                              {resultData.venn.overlapCount}
                            </text>
                          </g>

                          {/* 2종목 우측 원은 위 map에서 렌더링 */}
                        </svg>
                      )}

                      {resultData.venn3 && resultEtfs.length >= 3 && (
                        <svg viewBox="10 6 360 226" className="w-full max-w-[480px] h-full max-h-[300px]">
                          <defs>
                            <radialGradient id="venn3Grad0" cx="35%" cy="35%" r="68%">
                              <stop offset="0%" stopColor={resultEtfs[0].color} stopOpacity="0.24" />
                              <stop offset="100%" stopColor={resultEtfs[0].color} stopOpacity="0.06" />
                            </radialGradient>
                            <radialGradient id="venn3Grad1" cx="65%" cy="35%" r="68%">
                              <stop offset="0%" stopColor={resultEtfs[1].color} stopOpacity="0.24" />
                              <stop offset="100%" stopColor={resultEtfs[1].color} stopOpacity="0.06" />
                            </radialGradient>
                            <radialGradient id="venn3Grad2" cx="50%" cy="68%" r="68%">
                              <stop offset="0%" stopColor={resultEtfs[2].color} stopOpacity="0.24" />
                              <stop offset="100%" stopColor={resultEtfs[2].color} stopOpacity="0.06" />
                            </radialGradient>
                            <linearGradient id="center3PillGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="#0d9488" />
                              <stop offset="100%" stopColor="#047857" />
                            </linearGradient>
                            <filter id="venn3Shadow" x="-12%" y="-12%" width="124%" height="124%">
                              <feDropShadow dx="0" dy="4" stdDeviation="5" floodColor="#0f172a" floodOpacity="0.06" />
                            </filter>
                          </defs>
                          <circle
                            cx="145"
                            cy="92"
                            r="74"
                            fill="url(#venn3Grad0)"
                            stroke={resultEtfs[0].color}
                            strokeOpacity="0.78"
                            strokeWidth="1.9"
                            filter="url(#venn3Shadow)"
                            className="animate-venn-circle"
                          />
                          <circle
                            cx="235"
                            cy="92"
                            r="74"
                            fill="url(#venn3Grad1)"
                            stroke={resultEtfs[1].color}
                            strokeOpacity="0.78"
                            strokeWidth="1.9"
                            filter="url(#venn3Shadow)"
                            className="animate-venn-circle"
                            style={{ animationDelay: "90ms" }}
                          />
                          <circle
                            cx="190"
                            cy="148"
                            r="74"
                            fill="url(#venn3Grad2)"
                            stroke={resultEtfs[2].color}
                            strokeOpacity="0.78"
                            strokeWidth="1.9"
                            filter="url(#venn3Shadow)"
                            className="animate-venn-circle"
                            style={{ animationDelay: "180ms" }}
                          />

                          {[
                            { etf: resultEtfs[0], x: 106, yName: 58, yPct: 77, yBadge: 85, delay: "150ms" },
                            { etf: resultEtfs[1], x: 274, yName: 58, yPct: 77, yBadge: 85, delay: "210ms" },
                            { etf: resultEtfs[2], x: 190, yName: 172, yPct: 191, yBadge: 199, delay: "270ms" },
                          ].map((item, idx) => {
                            const soloPct =
                              resultData.venn3.solo?.[idx]?.pct ??
                              `${resultData.uniqueSplit?.[idx]?.uniquePct ?? 0}%`;
                            const soloCount =
                              resultData.venn3.solo?.[idx]?.count ??
                              `${item.etf.totalHoldings}종목`;
                            const w = Math.max(30, String(soloCount || "").length * 5.8 + 6);
                            return (
                              <g
                                key={item.etf.code || idx}
                                className="opacity-0 animate-fade-in cursor-default"
                                style={{ animationDelay: item.delay }}
                                onMouseEnter={(e) => {
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const alignRight = item.x > 200;
                                  setHoveredStockTooltip({
                                    name: item.etf.name || item.etf.code,
                                    code: item.etf.code,
                                    isDomestic: item.etf.isDom,
                                    alignRight,
                                    top: rect.top,
                                    left: alignRight ? rect.right : rect.left,
                                  });
                                }}
                                onMouseLeave={() => setHoveredStockTooltip(null)}
                              >
                                <rect
                                  x={item.x - 44}
                                  y={item.yName - 13}
                                  width="88"
                                  height={item.yBadge + 17 - (item.yName - 13)}
                                  rx="8"
                                  fill="transparent"
                                />
                                <text
                                  x={item.x}
                                  y={item.yName}
                                  textAnchor="middle"
                                  fontSize="9.5"
                                  fontWeight="800"
                                  fill={item.etf.color}
                                >
                                  {getShortEtfLabel(item.etf, 10)}
                                </text>
                                <text
                                  x={item.x}
                                  y={item.yPct}
                                  textAnchor="middle"
                                  fontSize="13.5"
                                  fontWeight="900"
                                  fill="#0f172a"
                                  style={{ letterSpacing: "-0.02em" }}
                                >
                                  {soloPct}
                                </text>
                                <rect
                                  x={item.x - w / 2}
                                  y={item.yBadge}
                                  width={w}
                                  height="14"
                                  rx="4"
                                  fill={item.etf.color}
                                  fillOpacity="0.12"
                                  stroke={item.etf.color}
                                  strokeOpacity="0.45"
                                  strokeWidth="0.9"
                                />
                                <text
                                  x={item.x}
                                  y={item.yBadge + 9.5}
                                  textAnchor="middle"
                                  fontSize="8.5"
                                  fontWeight="800"
                                  fill={item.etf.color}
                                >
                                  {soloCount}
                                </text>
                              </g>
                            );
                          })}

                          {/* 쌍별 배지 (차트 밖 지시선 Callout) */}
                          {[
                            {
                              key: "p12",
                              delay: "290ms",
                              points: "98,29 164,29 190,54",
                              cx: 190,
                              cy: 54,
                              rectX: 14,
                              rectY: 10,
                              strokeColor: resultEtfs[0].color,
                              textColor: resultEtfs[0].color,
                              etfA: resultEtfs[0],
                              etfB: resultEtfs[1],
                              val: resultData.venn3.p12,
                              count: resultData.venn3.p12Count,
                            },
                            {
                              key: "p13",
                              delay: "340ms",
                              points: "98,196 116,196 138,144",
                              cx: 138,
                              cy: 144,
                              rectX: 14,
                              rectY: 177,
                              strokeColor: resultEtfs[2].color,
                              textColor: resultEtfs[2].color,
                              etfA: resultEtfs[0],
                              etfB: resultEtfs[2],
                              val: resultData.venn3.p13,
                              count: resultData.venn3.p13Count,
                            },
                            {
                              key: "p23",
                              delay: "390ms",
                              points: "282,196 264,196 242,144",
                              cx: 242,
                              cy: 144,
                              rectX: 282,
                              rectY: 177,
                              strokeColor: "#10b981",
                              textColor: "#059669",
                              etfA: resultEtfs[1],
                              etfB: resultEtfs[2],
                              val: resultData.venn3.p23,
                              count: resultData.venn3.p23Count,
                            },
                          ].map((c) => {
                            const isZero = c.val === "0%" || c.val === "0.0%";
                            const lineColor = isZero ? "#cbd5e1" : c.strokeColor;
                            const labelColor = isZero ? "#94a3b8" : c.textColor;
                            return (
                              <g key={c.key} className="opacity-0 animate-fade-in" style={{ animationDelay: c.delay }}>
                                <polyline
                                  points={c.points}
                                  fill="none"
                                  stroke={lineColor}
                                  strokeWidth="1.2"
                                  strokeDasharray="3 2"
                                />
                                <circle cx={c.cx} cy={c.cy} r="2.6" fill={lineColor} />
                                <g
                                  className="cursor-default"
                                  onMouseEnter={(e) => {
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    const alignRight = c.rectX > 200;
                                    setHoveredStockTooltip({
                                      pair: [c.etfA, c.etfB],
                                      val: c.val,
                                      alignRight,
                                      top: rect.top,
                                      left: alignRight ? rect.right : rect.left,
                                    });
                                  }}
                                  onMouseLeave={() => setHoveredStockTooltip(null)}
                                >
                                  <rect
                                    x={c.rectX}
                                    y={c.rectY}
                                    width="84"
                                    height="38"
                                    rx="8"
                                    fill="#ffffff"
                                    fillOpacity="0.95"
                                    stroke={lineColor}
                                    strokeOpacity="0.6"
                                    strokeWidth="1.2"
                                  />
                                  <text
                                    x={c.rectX + 7}
                                    y={c.rectY + 11}
                                    textAnchor="start"
                                    fontSize="7.5"
                                    fontWeight="800"
                                    fill={labelColor}
                                  >
                                    · {getShortEtfLabel(c.etfA, 9)}
                                  </text>
                                  <text
                                    x={c.rectX + 7}
                                    y={c.rectY + 21}
                                    textAnchor="start"
                                    fontSize="7.5"
                                    fontWeight="800"
                                    fill={labelColor}
                                  >
                                    · {getShortEtfLabel(c.etfB, 9)}
                                  </text>
                                  <text
                                    x={c.rectX + 42}
                                    y={c.rectY + 33}
                                    textAnchor="middle"
                                    fontSize="8.5"
                                    fontWeight="900"
                                    fill={isZero ? "#94a3b8" : "#0f172a"}
                                  >
                                    {`${c.val}${c.count ? ` (${c.count})` : ""}`}
                                  </text>
                                </g>
                              </g>
                            );
                          })}

                          {/* 중앙 3종목 전체 교집합 -> 우측 상단 지시선 Callout */}
                          {(() => {
                            const isZero = resultData.venn3.center === "0%" || resultData.venn3.center === "0.0%";
                            const lineColor = isZero ? "#cbd5e1" : "#0d9488";
                            return (
                              <g className="opacity-0 animate-fade-in" style={{ animationDelay: "420ms" }}>
                                <polyline
                                  points="282,29 252,29 190,111"
                                  fill="none"
                                  stroke={lineColor}
                                  strokeWidth="1.2"
                                  strokeDasharray="3 2"
                                />
                                <circle cx="190" cy="111" r="2.6" fill={lineColor} />
                                <rect
                                  x="282"
                                  y="14"
                                  width="84"
                                  height="30"
                                  rx="9"
                                  fill={isZero ? "#ffffff" : "#f0fdfa"}
                                  fillOpacity="0.95"
                                  stroke={lineColor}
                                  strokeOpacity={isZero ? "0.8" : "0.45"}
                                  strokeWidth="1.2"
                                />
                                <text
                                  x="324"
                                  y="26"
                                  textAnchor="middle"
                                  fontSize="8.5"
                                  fontWeight="800"
                                  fill={isZero ? "#94a3b8" : "#0f766e"}
                                >
                                  공통
                                </text>
                                <text
                                  x="324"
                                  y="38"
                                  textAnchor="middle"
                                  fontSize="8.5"
                                  fontWeight="900"
                                  fill={isZero ? "#94a3b8" : "#0f172a"}
                                >
                                  {`${resultData.venn3.center}${resultData.venn3.centerCount ? ` (${resultData.venn3.centerCount})` : ""}`}
                                </text>
                              </g>
                            );
                          })()}
                        </svg>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 tabular-nums">
                      {(resultData.dist || []).map((d, dIdx) => (
                        <div
                          key={d.label}
                          className={`bg-white border border-slate-200 rounded-xl py-1.5 px-2 text-center opacity-0 animate-feed-lift stagger-${dIdx + 1}`}
                        >
                          <div className="text-[10px] font-bold text-slate-500 truncate">{d.label}</div>
                          <div className="text-xs font-black mt-0.5" style={{ color: d.color }}>
                            {d.val}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 우측 서브패널: ETF별 중복 vs 고유 비중 + 주요 중복 섹터 분포 */}
                  <div className="bg-slate-50/85 border border-slate-100 rounded-2xl p-3.5 flex flex-col justify-between gap-2.5 min-h-0">
                    <div className="opacity-0 animate-feed-lift" style={{ animationDelay: "320ms" }}>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-xs font-black text-slate-700">ETF별 중복 vs 고유 비중</span>
                        <span className="text-[10.5px] font-semibold text-slate-400 inline-flex items-center gap-2">
                          <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-[2px] bg-teal-600 inline-block" />
                            타 ETF와 중복
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-[2px] bg-slate-300 inline-block" />
                            단독 고유
                          </span>
                        </span>
                      </div>
                      <div className="flex flex-col gap-2 tabular-nums">
                        {uniqueSplit.map((u, uIdx) => (
                          <div key={u.code} className="flex flex-col gap-1">
                            <div className="flex items-center justify-between gap-2 text-[11.5px] font-bold">
                              <span className="truncate" style={{ color: u.color }} title={u.label || u.code}>
                                {u.label || u.code}
                              </span>
                              <span className="text-[11px] text-slate-700 shrink-0">
                                중복 <strong style={{ color: u.color }}>{u.overlapPct}%</strong> · 고유{" "}
                                <strong>{u.uniquePct}%</strong>
                              </span>
                            </div>
                            <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full animate-bar-grow-x"
                                style={{
                                  width: `${u.overlapPct}%`,
                                  backgroundColor: u.color,
                                  animationDelay: `${850 + uIdx * 80}ms`
                                }}
                              />
                            </div>
                          </div>
                        ))}
                        {uniqueSplit.length < 3 && (
                          <div className="flex flex-col gap-1 opacity-65">
                            <div className="flex items-center justify-between text-[11.5px] font-bold">
                              <span className="text-slate-400 font-semibold">대상종목 3</span>
                              <span className="text-[10.5px] text-slate-300 font-semibold">추가 비교 가능</span>
                            </div>
                            <div className="w-full h-2.5 rounded-full border border-dashed border-slate-300" />
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="border-t border-slate-200 pt-2.5 opacity-0 animate-feed-lift" style={{ animationDelay: "460ms" }}>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-xs font-black text-slate-700">주요 중복 섹터 분포</span>
                        <span className="text-[10.5px] font-semibold text-slate-400">상위 6개 섹터 기준</span>
                      </div>
                      <div className="flex flex-col gap-1.5 tabular-nums">
                        {activeSectors.map((sc, sIdx) => (
                          <div key={sc.name} className="flex flex-col gap-0.5">
                            <div className="flex items-center justify-between text-[11.5px] font-bold">
                              <span className="text-slate-700">{sc.name}</span>
                              <span className="text-slate-800">{sc.pct}%</span>
                            </div>
                            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full animate-bar-grow-x"
                                style={{
                                  width: `${Math.min(100, sc.pct * 2.5)}%`,
                                  backgroundColor: sc.color,
                                  animationDelay: `${940 + sIdx * 65}ms`
                                }}
                              />
                            </div>
                          </div>
                        ))}
                        {Array.from({ length: emptySectorCount }, (_, idx) => (
                          <div key={`empty-sec-${idx}`} className="flex flex-col gap-0.5 opacity-65">
                            <div className="flex items-center justify-between text-[11.5px] font-bold">
                              <span className="text-slate-400 font-semibold">
                                {activeSectors.length + idx + 1}위 섹터 (해당 없음)
                              </span>
                              <span className="text-[10.5px] text-slate-300 font-semibold">0.0%</span>
                            </div>
                            <div className="w-full h-2.5 rounded-full border border-dashed border-slate-300" />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
                  <OverlapIcon size={32} className="text-slate-300" />
                  <span>좌측에서 비교할 ETF를 2~3개 선택하고 종목분석 실행하기를 눌러 주세요.</span>
                </div>
              )}
            </section>

            {/* 우측 하단: 중복 구성종목 TOP 10 */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 lg:h-[365px] shrink-0 flex flex-col gap-2.5 relative animate-card-entrance stagger-1">
              {loading && (
                <div className="absolute inset-0 bg-white/65 backdrop-blur-[1px] flex items-center justify-center z-20 rounded-2xl">
                  <RefreshCw size={22} className="text-teal-600 animate-spin" />
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-black text-slate-900 flex items-center gap-1.5">
                  <Table2 size={17} className="text-teal-600" />
                  <span>중복 구성종목 TOP 10</span>
                </h2>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg border bg-slate-50 border-slate-200 text-slate-600">
                    {summary?.extraBadge || "분석 대기 중"}
                  </span>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg border bg-teal-50 border-teal-200 text-teal-700">
                    중복 비중순
                  </span>
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-auto">
                {rows.length > 0 ? (
                  <table key={`top10-table-${chartRunSeq}`} className="w-full table-fixed text-xs tabular-nums border-collapse">
                    <thead className="text-slate-500 border-b border-slate-200 bg-slate-50/95 sticky top-0 z-10">
                      <tr>
                        <th className="py-2.5 px-2 text-center font-bold w-[6%]">순위</th>
                        <th className="py-2.5 px-3 text-center font-bold w-[28%]">종목명 (티커)</th>
                        {resultEtfs.map((e) => (
                          <th
                            key={e.code}
                            className="py-2.5 px-2 text-center font-bold font-mono truncate"
                            style={{ color: e.color }}
                            title={`${getEtfLabel(e)} 비중`}
                          >
                            {getShortEtfLabel(e, 10)} 비중
                          </th>
                        ))}
                        <th className="py-2.5 px-2 text-center font-bold text-teal-700 w-[14%]">중복 비중</th>
                        <th className="py-2.5 px-2 text-center font-bold w-[12%]">섹터</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((r, idx) => (
                        <tr
                          key={`${chartRunSeq}-${r.code}-${idx}`}
                          className={`hover:bg-slate-50 transition-colors opacity-0 animate-row-fade stagger-${(idx % 10) + 1}`}
                        >
                          <td
                            className={`py-2 px-2 text-center font-mono font-extrabold ${
                              TOP_RANK_COLORS[idx] || "text-slate-400"
                            }`}
                          >
                            {idx + 1}
                          </td>
                          <td className="py-2 px-3">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-bold text-slate-800 truncate">{r.name}</span>
                              <span
                                className={`text-[10.5px] font-mono font-bold shrink-0 ${
                                  /^\d[0-9A-Z]{5}$/i.test(String(r.code || "")) || /[가-힣]/.test(String(r.code || ""))
                                    ? "text-blue-600"
                                    : "text-amber-600"
                                }`}
                              >
                                {r.code}
                              </span>
                            </div>
                          </td>
                          {r.w.map((val, wIdx) =>
                            val === 0 ? (
                              <td key={wIdx} className="py-2 px-2 text-center font-semibold text-slate-300">
                                -
                              </td>
                            ) : (
                              <td key={wIdx} className="py-2 px-2 text-center font-semibold text-slate-700">
                                {val.toFixed(2)}%
                              </td>
                            )
                          )}
                          <td className="py-2 px-2 text-center">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md border font-black text-[11px] ${
                                TOP_OV_STYLES[idx] || "bg-teal-50 text-teal-700 border-teal-200"
                              }`}
                            >
                              {r.ov.toFixed(2)}%
                            </span>
                          </td>
                          <td className="py-2 px-2 text-center">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${
                                SECTOR_BADGE_STYLES[r.sector] || "bg-slate-100 text-slate-600 border-slate-200"
                              }`}
                            >
                              {r.sector}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="h-full flex items-center justify-center text-slate-400 text-xs">
                    {loading ? "구성종목을 비교하고 있습니다..." : "표시할 중복 구성종목이 없습니다."}
                  </div>
                )}
              </div>
            </section>
              </>
            )}
          </div>
        </div>
      )}

      {isMounted && isStockTooltipOpen && activeStockTooltip && createPortal((() => {
        const isMobileViewport = typeof window !== "undefined" && window.innerWidth < 768;
        const arrowPosClass = isMobileViewport
          ? "left-1/2 -translate-x-1/2"
          : activeStockTooltip.alignRight
            ? "right-5"
            : "left-5";
        return (
        <div
          className={`fixed z-[9999] pointer-events-none -translate-y-full pb-2 w-max max-w-[calc(100vw-24px)] transition-[top,left] duration-150 ease-out ${
            isMobileViewport ? "-translate-x-1/2" : activeStockTooltip.alignRight ? "-translate-x-full" : ""
          }`}
          style={{
            top: activeStockTooltip.top - 6,
            left: isMobileViewport ? "50%" : activeStockTooltip.left
          }}
        >
          {activeStockTooltip.pair ? (
            <div
              className={`relative bg-slate-900/95 text-white text-xs px-3 py-2 rounded-xl shadow-2xl backdrop-blur-md border border-slate-700/70 space-y-1.5 ${
                isStockTooltipClosing ? "animate-tooltip-out" : "animate-tooltip-in"
              }`}
            >
              {activeStockTooltip.pair.map((etf, idx) => (
                <div key={etf.code || idx} className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: etf.color }}
                  />
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 ${
                      etf.isDom
                        ? "bg-blue-500/20 text-blue-300 border border-blue-400/30"
                        : "bg-amber-500/20 text-amber-300 border border-amber-400/30"
                    }`}
                  >
                    {etf.isDom ? "국내" : "해외"}
                  </span>
                  <span className="font-bold text-white tracking-tight min-w-0 break-keep leading-snug">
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
              <div
                className={`absolute top-full -mt-[1px] w-0 h-0 border-x-4 border-x-transparent border-t-[5px] border-t-slate-900/95 ${arrowPosClass}`}
              />
            </div>
          ) : (
            <div
              className={`relative bg-slate-900/95 text-white text-xs px-3 py-1.5 rounded-xl shadow-2xl backdrop-blur-md border border-slate-700/70 flex items-center gap-2 ${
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
              <span className="font-bold text-white tracking-tight min-w-0 break-keep leading-snug">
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
              <div
                className={`absolute top-full -mt-[1px] w-0 h-0 border-x-4 border-x-transparent border-t-[5px] border-t-slate-900/95 ${arrowPosClass}`}
              />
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

      {isMounted && isErrorPopupOpen && activeErrorPopup && createPortal(
        <div
          className="fixed z-[9999] -translate-x-1/2 -translate-y-full pb-2 transition-[top,left] duration-150 ease-out cursor-pointer"
          style={{ top: activeErrorPopup.top - 4, left: activeErrorPopup.left }}
          onClick={() => setErrorMsg("")}
        >
          <div
            className={`relative bg-slate-900/95 text-white text-xs px-3.5 py-2 rounded-xl shadow-2xl backdrop-blur-md border border-rose-500/40 flex items-start gap-2 max-w-[320px] sm:max-w-[360px] font-bold leading-snug ${
              isErrorPopupClosing ? "animate-tooltip-out" : "animate-tooltip-in"
            }`}
          >
            <AlertCircle size={14} className="text-rose-400 shrink-0 mt-0.5" />
            <span>
              {(() => {
                const msg = String(activeErrorPopup.message || "");
                const m = msg.match(/^'([^']+)'([\s\S]*)$/);
                if (!m) return msg;
                const stockLabel = m[1];
                const matchedEtf = selectedEtfs.find(
                  (e) => (e.name || e.code) === stockLabel || e.code === stockLabel
                );
                const isDomStock = matchedEtf
                  ? Boolean(matchedEtf.isDom)
                  : /[가-힣]/.test(stockLabel) || /^\d[0-9A-Z]{5}$/i.test(stockLabel);
                return (
                  <>
                    <span className={`${isDomStock ? "text-blue-300" : "text-amber-300"} font-black`}>
                      {stockLabel}
                    </span>
                    {m[2]}
                  </>
                );
              })()}
            </span>
            <div className="absolute top-full left-1/2 -translate-x-1/2 -mt-[1px] w-0 h-0 border-x-4 border-x-transparent border-t-[5px] border-t-slate-900/95" />
          </div>
        </div>,
        document.body
      )}
      </div>
    </>
  );
}
