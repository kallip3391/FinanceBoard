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

const ETF_COLORS = ["#0284c7", "#10b981", "#f59e0b"];
const RECENT_STORAGE_KEY = "fb_etf_overlap_recent_v1";

const DEFAULT_RECENT_ETFS = [
  { code: "360750", symbol: "360750.KS", name: "TIGER 미국S&P500", isDom: true, currency: "KRW" },
  { code: "SCHD", symbol: "SCHD", name: "Schwab U.S. Dividend Equity ETF", isDom: false, currency: "USD" },
  { code: "TLT", symbol: "TLT", name: "iShares 20+ Year Treasury Bond ETF", isDom: false, currency: "USD" }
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

function OverlapIcon({ size = 22, className = "" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className={className}>
      <circle cx="9.5" cy="12" r="5.5" />
      <circle cx="14.5" cy="12" r="5.5" />
    </svg>
  );
}

export default function EtfOverlapPage() {
  const { user } = useAuth();

  const [selectedEtfs, setSelectedEtfs] = useState([]);
  const [recentEtfs, setRecentEtfs] = useState(DEFAULT_RECENT_ETFS);
  const [resultData, setResultData] = useState(null);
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

  const searchContainerRef = useRef(null);
  const searchInputRef = useRef(null);
  const removeTimerRef = useRef(null);

  useEffect(() => {
    setIsMounted(true);
    return () => {
      if (removeTimerRef.current) clearTimeout(removeTimerRef.current);
    };
  }, []);

  // 최근 조회 종목 localStorage 로드
  useEffect(() => {
    try {
      const saved = localStorage.getItem(RECENT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRecentEtfs(parsed.slice(0, 3));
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
      const next = merged.slice(0, 3);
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
    const isDom = Boolean(
      item.isDom ||
      item.currency === "KRW" ||
      /^\d[0-9A-Z]{5}$/i.test(rawCode) ||
      item.market === "KOSPI" ||
      item.market === "KOSDAQ"
    );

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
      setResultData(json);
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
  const activeSectors = (resultData?.sectors || []).filter((s) => s.pct > 0).slice(0, 4);
  const emptySectorCount = Math.max(0, 4 - activeSectors.length);
  const rows = resultData?.rows || [];

  return (
    <div className="w-full max-w-[1680px] mx-auto px-4 py-4 md:p-0 space-y-6 animate-fade-in text-slate-800">
      {/* 1. 최상단 페이지 헤더 */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 animate-page-slide">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shadow-md shadow-teal-500/20 shrink-0">
            <OverlapIcon size={22} />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
              ETF 중복 종목 분석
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
                          <span>{i + 1}번 ETF (선택 안됨)</span>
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
                  {recentEtfs.map((item) => {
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

              {errorMsg && (
                <div className="px-2.5 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold flex items-center gap-1.5">
                  <AlertCircle size={13} className="shrink-0" />
                  <span className="truncate" title={errorMsg}>{errorMsg}</span>
                </div>
              )}

              {/* 실행 버튼 */}
              <div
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
                {resultData && (
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg border bg-slate-50 border-slate-200 font-mono text-slate-700 truncate max-w-[170px]">
                    {summary?.badge || selectedEtfs.map((e) => e.code).join(" · ")}
                  </span>
                )}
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
              ) : (
                <>
                  <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-teal-50 border border-teal-200 text-[10.5px]">
                    <span className="font-bold text-teal-800">비교 기준 :</span>
                    <span className="font-mono font-bold text-teal-900 truncate">
                      {summary?.scope || "분석 대기 중"}
                    </span>
                  </div>

                  <div className="flex-1 min-h-0 grid grid-cols-2 grid-rows-3 gap-2 tabular-nums">
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between min-w-0">
                      <div className="text-[10.5px] font-bold text-slate-500">전체 중복 비중</div>
                      <div className="text-base font-black text-teal-600 text-right truncate">
                        {summary?.overlap || "-"}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between min-w-0">
                      <div className="text-[10.5px] font-bold text-slate-500">중복 종목 수</div>
                      <div className="text-base font-black text-slate-900 text-right truncate">
                        {summary?.count || "-"}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between min-w-0">
                      <div className="text-[10.5px] font-bold text-slate-500">상위 10개 중복합</div>
                      <div className="text-base font-black text-sky-600 text-right truncate">
                        {summary?.top10 || "-"}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between min-w-0">
                      <div className="text-[10.5px] font-bold text-slate-500">포트폴리오 분산도</div>
                      <div
                        className="text-[15px] font-black text-right truncate"
                        style={{ color: summary?.levelHex || "#64748b" }}
                      >
                        {summary?.level || "-"}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between min-w-0">
                      <div className="text-[10.5px] font-bold text-slate-500">최대 중복 종목</div>
                      <div
                        className="text-[13.5px] font-black text-slate-800 text-right truncate"
                        title={summary?.maxStock || "-"}
                      >
                        {summary?.maxStock || "-"}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between min-w-0">
                      <div className="text-[10.5px] font-bold text-slate-500">최대 중복 섹터</div>
                      <div
                        className="text-[13.5px] font-black text-sky-600 text-right truncate"
                        title={summary?.maxSector || "-"}
                      >
                        {summary?.maxSector || "-"}
                      </div>
                    </div>
                  </div>
                </>
              )}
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
                <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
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
                        <svg viewBox="0 0 380 220" className="w-full max-w-[360px] h-full max-h-[210px]">
                          <circle
                            cx="136"
                            cy="110"
                            r="82"
                            fill={resultEtfs[0].color}
                            fillOpacity="0.16"
                            stroke={resultEtfs[0].color}
                            strokeWidth="2.2"
                          />
                          <circle
                            cx="244"
                            cy="110"
                            r="82"
                            fill={resultEtfs[1].color}
                            fillOpacity="0.16"
                            stroke={resultEtfs[1].color}
                            strokeWidth="2.2"
                          />
                          <ellipse cx="190" cy="110" rx="26" ry="54" fill="#0d9488" fillOpacity="0.15" />

                          <text x="98" y="92" textAnchor="middle" fontSize="11.5" fontWeight="800" fill={resultEtfs[0].color}>
                            {resultEtfs[0].code} 고유
                          </text>
                          <text x="98" y="114" textAnchor="middle" fontSize="18" fontWeight="900" fill="#0f172a">
                            {resultData.venn.leftOnly}
                          </text>
                          <text x="98" y="131" textAnchor="middle" fontSize="10" fontWeight="700" fill="#64748b">
                            {resultData.venn.leftCount}
                          </text>

                          <rect x="152" y="79" width="76" height="62" rx="12" fill="#0f766e" />
                          <text x="190" y="97" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#ccfbf1">
                            중복 비중
                          </text>
                          <text x="190" y="117" textAnchor="middle" fontSize="17" fontWeight="900" fill="#ffffff">
                            {resultData.venn.overlap}
                          </text>
                          <text x="190" y="132" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#99f6e4">
                            {resultData.venn.overlapCount}
                          </text>

                          <text x="282" y="92" textAnchor="middle" fontSize="11.5" fontWeight="800" fill={resultEtfs[1].color}>
                            {resultEtfs[1].code} 고유
                          </text>
                          <text x="282" y="114" textAnchor="middle" fontSize="18" fontWeight="900" fill="#0f172a">
                            {resultData.venn.rightOnly}
                          </text>
                          <text x="282" y="131" textAnchor="middle" fontSize="10" fontWeight="700" fill="#64748b">
                            {resultData.venn.rightCount}
                          </text>
                        </svg>
                      )}

                      {resultData.venn3 && resultEtfs.length >= 3 && (
                        <svg viewBox="0 0 380 230" className="w-full max-w-[360px] h-full max-h-[215px]">
                          <circle
                            cx="145"
                            cy="92"
                            r="74"
                            fill={resultEtfs[0].color}
                            fillOpacity="0.15"
                            stroke={resultEtfs[0].color}
                            strokeWidth="2.2"
                          />
                          <circle
                            cx="235"
                            cy="92"
                            r="74"
                            fill={resultEtfs[1].color}
                            fillOpacity="0.15"
                            stroke={resultEtfs[1].color}
                            strokeWidth="2.2"
                          />
                          <circle
                            cx="190"
                            cy="148"
                            r="74"
                            fill={resultEtfs[2].color}
                            fillOpacity="0.15"
                            stroke={resultEtfs[2].color}
                            strokeWidth="2.2"
                          />

                          <text x="106" y="64" textAnchor="middle" fontSize="12" fontWeight="900" fill={resultEtfs[0].color}>
                            {resultEtfs[0].code}
                          </text>
                          <text x="106" y="79" textAnchor="middle" fontSize="10" fontWeight="700" fill="#64748b">
                            {resultEtfs[0].totalHoldings}종목
                          </text>

                          <text x="274" y="64" textAnchor="middle" fontSize="12" fontWeight="900" fill={resultEtfs[1].color}>
                            {resultEtfs[1].code}
                          </text>
                          <text x="274" y="79" textAnchor="middle" fontSize="10" fontWeight="700" fill="#64748b">
                            {resultEtfs[1].totalHoldings}종목
                          </text>

                          <text x="190" y="196" textAnchor="middle" fontSize="12" fontWeight="900" fill={resultEtfs[2].color}>
                            {resultEtfs[2].code}
                          </text>
                          <text x="190" y="210" textAnchor="middle" fontSize="10" fontWeight="700" fill="#64748b">
                            {resultEtfs[2].totalHoldings}종목
                          </text>

                          {/* 쌍별 배지 */}
                          <rect
                            x="163"
                            y="45"
                            width="54"
                            height="26"
                            rx="8"
                            fill="#ffffff"
                            fillOpacity="0.95"
                            stroke={resultData.venn3.p12 === "0%" || resultData.venn3.p12 === "0.0%" ? "#cbd5e1" : "#0284c7"}
                            strokeWidth="1.3"
                          />
                          <text
                            x="190"
                            y="57"
                            textAnchor="middle"
                            fontSize="9"
                            fontWeight="800"
                            fill={resultData.venn3.p12 === "0%" || resultData.venn3.p12 === "0.0%" ? "#94a3b8" : "#0284c7"}
                          >
                            {resultEtfs[0].code}·{resultEtfs[1].code}
                          </text>
                          <text
                            x="190"
                            y="68"
                            textAnchor="middle"
                            fontSize="10.5"
                            fontWeight="900"
                            fill={resultData.venn3.p12 === "0%" || resultData.venn3.p12 === "0.0%" ? "#94a3b8" : "#0f172a"}
                          >
                            {resultData.venn3.p12}
                          </text>

                          <rect
                            x="105"
                            y="122"
                            width="54"
                            height="26"
                            rx="8"
                            fill="#ffffff"
                            fillOpacity="0.95"
                            stroke={resultData.venn3.p13 === "0%" || resultData.venn3.p13 === "0.0%" ? "#cbd5e1" : resultEtfs[2].color}
                            strokeWidth="1.3"
                          />
                          <text
                            x="132"
                            y="134"
                            textAnchor="middle"
                            fontSize="9"
                            fontWeight="800"
                            fill={resultData.venn3.p13 === "0%" || resultData.venn3.p13 === "0.0%" ? "#94a3b8" : resultEtfs[2].color}
                          >
                            {resultEtfs[0].code}·{resultEtfs[2].code}
                          </text>
                          <text
                            x="132"
                            y="145"
                            textAnchor="middle"
                            fontSize="10.5"
                            fontWeight="900"
                            fill={resultData.venn3.p13 === "0%" || resultData.venn3.p13 === "0.0%" ? "#94a3b8" : "#0f172a"}
                          >
                            {resultData.venn3.p13}
                          </text>

                          <rect
                            x="221"
                            y="122"
                            width="54"
                            height="26"
                            rx="8"
                            fill="#ffffff"
                            fillOpacity="0.95"
                            stroke={resultData.venn3.p23 === "0%" || resultData.venn3.p23 === "0.0%" ? "#cbd5e1" : "#10b981"}
                            strokeWidth="1.3"
                          />
                          <text
                            x="248"
                            y="134"
                            textAnchor="middle"
                            fontSize="9"
                            fontWeight="800"
                            fill={resultData.venn3.p23 === "0%" || resultData.venn3.p23 === "0.0%" ? "#94a3b8" : "#059669"}
                          >
                            {resultEtfs[1].code}·{resultEtfs[2].code}
                          </text>
                          <text
                            x="248"
                            y="145"
                            textAnchor="middle"
                            fontSize="10.5"
                            fontWeight="900"
                            fill={resultData.venn3.p23 === "0%" || resultData.venn3.p23 === "0.0%" ? "#94a3b8" : "#0f172a"}
                          >
                            {resultData.venn3.p23}
                          </text>

                          {/* 중앙 3종목 전체 교집합 */}
                          <rect
                            x="159"
                            y="96"
                            width="62"
                            height="32"
                            rx="10"
                            fill={resultData.venn3.center === "0%" || resultData.venn3.center === "0.0%" ? "#64748b" : "#0f766e"}
                          />
                          <text x="190" y="109" textAnchor="middle" fontSize="9" fontWeight="700" fill="#e2e8f0">
                            3종목 공통
                          </text>
                          <text x="190" y="123" textAnchor="middle" fontSize="12" fontWeight="900" fill="#ffffff">
                            {resultData.venn3.center}
                          </text>
                        </svg>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 tabular-nums">
                      {(resultData.dist || []).map((d) => (
                        <div
                          key={d.label}
                          className="bg-white border border-slate-200 rounded-xl py-1.5 px-2 text-center"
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
                    <div>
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
                        {uniqueSplit.map((u) => (
                          <div key={u.code} className="flex flex-col gap-1">
                            <div className="flex items-center justify-between text-[11.5px] font-bold">
                              <span className="font-mono" style={{ color: u.color }}>
                                {u.code}
                              </span>
                              <span className="text-[11px] text-slate-700">
                                중복 <strong style={{ color: u.color }}>{u.overlapPct}%</strong> · 고유{" "}
                                <strong>{u.uniquePct}%</strong>
                              </span>
                            </div>
                            <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden flex">
                              <div
                                className="h-full"
                                style={{ width: `${u.overlapPct}%`, backgroundColor: u.color }}
                              />
                              <div className="h-full bg-slate-300" style={{ width: `${u.uniquePct}%` }} />
                            </div>
                          </div>
                        ))}
                        {uniqueSplit.length < 3 && (
                          <div className="flex flex-col gap-1 opacity-65">
                            <div className="flex items-center justify-between text-[11.5px] font-bold">
                              <span className="text-slate-400 font-semibold">3번 ETF (선택 안됨)</span>
                              <span className="text-[10.5px] text-slate-300 font-semibold">추가 비교 가능</span>
                            </div>
                            <div className="w-full h-2.5 rounded-full border border-dashed border-slate-300" />
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="border-t border-slate-200 pt-2.5">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-xs font-black text-slate-700">주요 중복 섹터 분포</span>
                        <span className="text-[10.5px] font-semibold text-slate-400">상위 4개 섹터 기준</span>
                      </div>
                      <div className="flex flex-col gap-1.5 tabular-nums">
                        {activeSectors.map((sc) => (
                          <div key={sc.name} className="flex flex-col gap-0.5">
                            <div className="flex items-center justify-between text-[11.5px] font-bold">
                              <span className="text-slate-700">{sc.name}</span>
                              <span className="text-slate-800">{sc.pct}%</span>
                            </div>
                            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.min(100, sc.pct * 2.5)}%`,
                                  backgroundColor: sc.color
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
                            <div className="w-full h-2 rounded-full border border-dashed border-slate-300" />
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
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 lg:h-[365px] shrink-0 flex flex-col gap-2.5 animate-card-entrance stagger-1">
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
                  <table className="w-full table-fixed text-xs tabular-nums border-collapse">
                    <thead className="text-slate-500 border-b border-slate-200 bg-slate-50/95 sticky top-0 z-10">
                      <tr>
                        <th className="py-2.5 px-2 text-center font-bold w-[6%]">순위</th>
                        <th className="py-2.5 px-3 text-left font-bold w-[28%]">종목명 (티커)</th>
                        {resultEtfs.map((e) => (
                          <th
                            key={e.code}
                            className="py-2.5 px-2 text-center font-bold font-mono"
                            style={{ color: e.color }}
                          >
                            {e.code} 비중
                          </th>
                        ))}
                        <th className="py-2.5 px-2 text-center font-bold text-teal-700 w-[14%]">중복 비중</th>
                        <th className="py-2.5 px-2 text-center font-bold w-[12%]">섹터</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((r, idx) => (
                        <tr
                          key={`${r.code}-${idx}`}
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
                              <span className="text-[10.5px] font-mono font-bold text-slate-400 shrink-0">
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
    </div>
  );
}
