"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Search,
  RefreshCw,
  Trash2,
  Sliders,
  Plus,
  X,
  ChevronLeft,
  ChevronRight
} from "lucide-react";

const SECTOR_BADGE_STYLES = {
  IT: "bg-blue-50 text-blue-700 border-blue-200",
  커뮤니케이션: "bg-violet-50 text-violet-700 border-violet-200",
  경기소비재: "bg-amber-50 text-amber-700 border-amber-200",
  필수소비재: "bg-emerald-50 text-emerald-700 border-emerald-200",
  헬스케어: "bg-rose-50 text-rose-700 border-rose-200",
  금융: "bg-sky-50 text-sky-700 border-sky-200",
  산업재: "bg-indigo-50 text-indigo-700 border-indigo-200",
  에너지: "bg-orange-50 text-orange-700 border-orange-200",
  소재: "bg-teal-50 text-teal-700 border-teal-200",
  유틸리티: "bg-lime-50 text-lime-700 border-lime-200",
  부동산: "bg-pink-50 text-pink-700 border-pink-200"
};

const TOP_OV_STYLES = [
  "bg-rose-100 text-rose-700 border-rose-300",
  "bg-amber-100 text-amber-700 border-amber-300",
  "bg-sky-100 text-sky-700 border-sky-300"
];

const formatRollingValue = (val, decimals, suffix, emptyText) => {
  if (val == null || Number.isNaN(Number(val))) return emptyText;
  const num = Number(val);
  const formatted =
    decimals > 0
      ? num.toLocaleString(undefined, {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals
        })
      : Math.round(num).toLocaleString();
  return `${formatted}${suffix}`;
};

function MobileRollingNumber({
  value,
  duration = 500,
  decimals = 0,
  suffix = "",
  emptyText = "-"
}) {
  const spanRef = useRef(null);
  const prevValueRef = useRef(0);

  useEffect(() => {
    if (value == null || Number.isNaN(Number(value))) {
      if (spanRef.current) spanRef.current.textContent = emptyText;
      prevValueRef.current = 0;
      return;
    }

    const endVal = Number(value);
    const startVal = Number(prevValueRef.current) || 0;
    if (startVal === endVal) {
      if (spanRef.current) {
        spanRef.current.textContent = formatRollingValue(endVal, decimals, suffix, emptyText);
      }
      return;
    }

    let startTime = null;
    let animationFrame;

    const step = (timestamp) => {
      if (!startTime) startTime = timestamp;
      const progress = Math.min((timestamp - startTime) / duration, 1);
      const easeProgress = 1 - Math.pow(1 - progress, 4);
      const current = startVal + (endVal - startVal) * easeProgress;

      if (spanRef.current) {
        spanRef.current.textContent = formatRollingValue(current, decimals, suffix, emptyText);
      }

      if (progress < 1) {
        animationFrame = requestAnimationFrame(step);
      } else {
        if (spanRef.current) {
          spanRef.current.textContent = formatRollingValue(endVal, decimals, suffix, emptyText);
        }
        prevValueRef.current = endVal;
      }
    };

    animationFrame = requestAnimationFrame(step);
    return () => {
      if (animationFrame) cancelAnimationFrame(animationFrame);
    };
  }, [value, duration, decimals, suffix, emptyText]);

  const initialText =
    value != null && !Number.isNaN(Number(value))
      ? formatRollingValue(0, decimals, suffix, emptyText)
      : emptyText;

  return <span ref={spanRef}>{initialText}</span>;
}

function OverlapIcon({ size = 18, className = "" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className={className}>
      <circle cx="9.5" cy="12" r="5.5" />
      <circle cx="14.5" cy="12" r="5.5" />
    </svg>
  );
}

export default function MobileEtfOverlapDashboard({
  user,
  selectedEtfs,
  setSelectedEtfs,
  recentEtfs,
  resultData,
  setResultData,
  loading,
  searchQuery,
  searchResults,
  isSearching,
  isSearchOpen,
  setIsSearchOpen,
  selectedSearchIndex,
  setSelectedSearchIndex,
  removingStockKey,
  shiftCounts,
  handleSearchInputChange,
  handleSearchKeyDown,
  executeSearch,
  addEtf,
  handleAnimatedRemoveEtf,
  runOverlapAnalysis,
  setRunBtnTooltipPos,
  setHoveredStockTooltip,
  setErrorMsg,
  getShortEtfLabel
}) {
  // 0: 요약지표, 1: 중복차트, 2: 구성종목
  const [resultTab, setResultTab] = useState(0);
  const mobileSearchRef = useRef(null);
  const runBtnRef = useRef(null);
  const tableHeaderScrollRef = useRef(null);
  const runTooltipTimerRef = useRef(null);
  const stockTooltipTimerRef = useRef(null);
  const outsideDismissCleanupRef = useRef(null);

  const dismissPopups = () => {
    if (stockTooltipTimerRef.current) {
      clearTimeout(stockTooltipTimerRef.current);
      stockTooltipTimerRef.current = null;
    }
    if (runTooltipTimerRef.current) {
      clearTimeout(runTooltipTimerRef.current);
      runTooltipTimerRef.current = null;
    }
    if (outsideDismissCleanupRef.current) {
      outsideDismissCleanupRef.current();
      outsideDismissCleanupRef.current = null;
    }
    setHoveredStockTooltip?.(null);
    setRunBtnTooltipPos?.(null);
  };

  const attachOutsideDismiss = () => {
    if (outsideDismissCleanupRef.current) {
      outsideDismissCleanupRef.current();
      outsideDismissCleanupRef.current = null;
    }
    const timer = setTimeout(() => {
      const handleOutside = (e) => {
        if (runBtnRef.current?.contains(e.target)) return;
        if (e.target?.closest?.("[data-stock-tooltip-trigger]")) return;
        dismissPopups();
      };
      document.addEventListener("mousedown", handleOutside);
      document.addEventListener("touchstart", handleOutside);
      outsideDismissCleanupRef.current = () => {
        document.removeEventListener("mousedown", handleOutside);
        document.removeEventListener("touchstart", handleOutside);
      };
    }, 0);
    outsideDismissCleanupRef.current = () => clearTimeout(timer);
  };

  const showMobileStockTooltip = (payload) => {
    if (!setHoveredStockTooltip) return;
    if (stockTooltipTimerRef.current) clearTimeout(stockTooltipTimerRef.current);
    setHoveredStockTooltip(payload);
    attachOutsideDismiss();
    stockTooltipTimerRef.current = setTimeout(() => {
      setHoveredStockTooltip(null);
      stockTooltipTimerRef.current = null;
      if (outsideDismissCleanupRef.current && !runTooltipTimerRef.current) {
        outsideDismissCleanupRef.current();
        outsideDismissCleanupRef.current = null;
      }
    }, 2000);
  };

  useEffect(() => {
    const handleOutsideSearch = (e) => {
      if (
        mobileSearchRef.current &&
        mobileSearchRef.current.offsetParent !== null &&
        !mobileSearchRef.current.contains(e.target)
      ) {
        setIsSearchOpen(false);
        setSelectedSearchIndex?.(0);
      }
    };
    document.addEventListener("mousedown", handleOutsideSearch);
    document.addEventListener("touchstart", handleOutsideSearch);
    return () => {
      document.removeEventListener("mousedown", handleOutsideSearch);
      document.removeEventListener("touchstart", handleOutsideSearch);
      if (stockTooltipTimerRef.current) clearTimeout(stockTooltipTimerRef.current);
      if (runTooltipTimerRef.current) clearTimeout(runTooltipTimerRef.current);
      if (outsideDismissCleanupRef.current) outsideDismissCleanupRef.current();
    };
  }, [setIsSearchOpen, setSelectedSearchIndex]);

  const handleRun = () => {
    if (selectedEtfs.length < 2) {
      if (setRunBtnTooltipPos && runBtnRef.current) {
        const rect = runBtnRef.current.getBoundingClientRect();
        if (runTooltipTimerRef.current) clearTimeout(runTooltipTimerRef.current);
        setRunBtnTooltipPos({
          top: rect.top + 8,
          left: rect.left + rect.width / 2
        });
        attachOutsideDismiss();
        runTooltipTimerRef.current = setTimeout(() => {
          setRunBtnTooltipPos(null);
          runTooltipTimerRef.current = null;
          if (outsideDismissCleanupRef.current && !stockTooltipTimerRef.current) {
            outsideDismissCleanupRef.current();
            outsideDismissCleanupRef.current = null;
          }
        }, 2000);
      } else {
        setErrorMsg?.("최소 2개 이상의 ETF를 선택해 주세요.");
      }
      return;
    }
    dismissPopups();
    setResultTab(0);
    runOverlapAnalysis();
  };

  const handleEdit = () => {
    dismissPopups();
    setResultData(null);
    setResultTab(0);
  };

  const handleCancel = () => {
    dismissPopups();
    setResultData(null);
    setSelectedEtfs([]);
    setResultTab(0);
  };

  const summary = resultData?.summary;
  const resultEtfs = resultData?.etfs || selectedEtfs;
  const rows = resultData?.rows || [];
  const overlapVal = summary?.overlap ? parseFloat(summary.overlap) : null;
  const countVal = summary?.count ? parseInt(summary.count, 10) : null;
  const top10Val = summary?.top10 ? parseFloat(summary.top10) : null;

  return (
    <div style={{ maxWidth: "100vw", overflowX: "hidden" }} className="flex flex-col gap-0 bg-slate-50">
      <div className="flex flex-col gap-3 px-3 pt-3 pb-1" style={{ maxWidth: "100%" }}>
        {!user ? (
          <div className="bg-amber-50 border border-amber-200 text-amber-800 px-4 py-5 rounded-2xl text-sm text-center font-medium mt-2">
            로그인 후 ETF 중복 종목 분석을 이용할 수 있습니다.
          </div>
        ) : (
          <>
            {/* ── 모바일 상단 헤더 (프로파일 / 표준편차 / 백테스트와 동일한 1단 스위처) ── */}
            <div className="flex items-center justify-between bg-white px-4 py-3 rounded-2xl border border-slate-100 shadow-sm opacity-0 animate-feed-lift stagger-1">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
                  <OverlapIcon size={18} />
                </div>
                <div className="min-w-0">
                  <h1 className="text-base font-extrabold text-slate-800 tracking-tight leading-tight truncate">
                    ETF 중복 종목 분석
                  </h1>
                  <span className="text-[11px] font-semibold text-slate-400 leading-[24px] block truncate">
                    비교 대상 ETF 보유종목 및 중복 비중 비교
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0 ml-2">
                <Link
                  href="/risk-return"
                  className="p-1 text-slate-600 hover:text-slate-900 active:scale-90 transition-all cursor-pointer"
                  aria-label="리스크 · 리턴 프로파일로 이동"
                  title="리스크 · 리턴 프로파일로 이동"
                >
                  <ChevronLeft size={18} strokeWidth={2.5} />
                </Link>
                <span className="text-[14px] font-black text-slate-800 tracking-tight min-w-[46px] text-center select-none">
                  중복종목
                </span>
                <button
                  type="button"
                  disabled
                  className="p-1 text-slate-200 cursor-not-allowed"
                  aria-label="현재 ETF 중복 종목 분석 화면입니다"
                >
                  <ChevronRight size={18} strokeWidth={2.5} />
                </button>
              </div>
            </div>

            {/* ════════════════════════════════════════════════════════ */}
            {/* [조회전 화면] 비교 ETF 설정 (최대 3종목)                  */}
            {/* ════════════════════════════════════════════════════════ */}
            {!loading && !resultData && (
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3.5 space-y-3 opacity-0 animate-feed-lift stagger-1">
                {/* 카드 헤더 */}
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <h2 className="text-[14.5px] font-black text-slate-900 tracking-tight flex items-center gap-1.5">
                    <Sliders size={16} className="text-teal-600" />
                    비교 ETF 설정
                  </h2>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border transition-colors ${
                      selectedEtfs.length === 0
                        ? "bg-slate-50 border-slate-200 text-slate-500"
                        : selectedEtfs.length < 3
                          ? "bg-teal-50 border-teal-200 text-teal-600"
                          : "bg-emerald-50 border-emerald-200 text-emerald-600"
                    }`}
                  >
                    {selectedEtfs.length > 0 && selectedEtfs.length < 3
                      ? `${selectedEtfs.length}종목`
                      : "최대 3종목"}
                  </span>
                </div>

                {/* 종목 검색창 (백테스트/프로파일과 동일 스타일) */}
                <div className="relative" ref={mobileSearchRef}>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (selectedEtfs.length < 3) executeSearch(searchQuery);
                    }}
                    className="relative flex items-center"
                  >
                    <input
                      type="text"
                      enterKeyHint="search"
                      disabled={selectedEtfs.length >= 3}
                      aria-label="비교할 ETF 검색"
                      value={searchQuery}
                      onChange={handleSearchInputChange}
                      onKeyDown={handleSearchKeyDown}
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck="false"
                      className={`mobile-compact-input w-full h-[36px] pl-3.5 pr-9 py-0 text-[13px] leading-normal bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-semibold transition-all uppercase ${
                        selectedEtfs.length >= 3 ? "opacity-55 cursor-not-allowed bg-slate-100" : ""
                      }`}
                    />
                    {!searchQuery && (
                      <span className="pointer-events-none absolute left-3.5 right-9 top-1/2 -translate-y-1/2 text-xs font-normal text-slate-400 truncate select-none">
                        {selectedEtfs.length >= 3
                          ? "최대 3종목 선택 완료"
                          : "+ ETF명 / 티커 / 종목코드 입력 후 Enter..."}
                      </span>
                    )}
                    {isSearching ? (
                      <RefreshCw size={16} className="absolute right-3 text-slate-400 animate-spin" />
                    ) : (
                      <button
                        type="submit"
                        disabled={selectedEtfs.length >= 3}
                        onMouseDown={(e) => e.preventDefault()}
                        className="absolute right-2.5 p-1 text-slate-400 hover:text-teal-600 transition-colors cursor-pointer disabled:cursor-not-allowed"
                        aria-label="ETF 검색"
                      >
                        <Search size={16} />
                      </button>
                    )}
                  </form>

                  {isSearchOpen && searchResults.length > 0 && (
                    <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden divide-y divide-slate-100 max-h-[216px] overflow-y-auto text-xs animate-fade-in">
                      {searchResults.map((item, idx) => {
                        const isSel = selectedSearchIndex === idx;
                        const isDom =
                          item.currency === "KRW" ||
                          item.market === "KOSPI" ||
                          item.market === "KOSDAQ" ||
                          /^\d[0-9A-Z]{5}/i.test(item.code || "");
                        return (
                          <button
                            key={`${item.code}-${idx}`}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => addEtf(item)}
                            style={{ animationDelay: `${idx * 40}ms` }}
                            className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between transition-colors cursor-pointer opacity-0 animate-feed-lift ${
                              isSel
                                ? "bg-teal-50/90 text-teal-950 font-bold border-l-3 border-teal-600 pl-3"
                                : "hover:bg-slate-50 active:bg-teal-50/60 text-slate-800"
                            }`}
                          >
                            <div className="min-w-0 pr-2 flex-1">
                              <div className="truncate text-xs font-bold leading-tight">{item.name}</div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span
                                  className={`text-[9px] font-bold px-1.5 py-0.2 rounded shrink-0 ${
                                    isDom
                                      ? "bg-blue-50 text-blue-600 border border-blue-200/60"
                                      : "bg-amber-50 text-amber-700 border border-amber-200/60"
                                  }`}
                                >
                                  {isDom ? "국내" : "해외"}
                                </span>
                                <span
                                  className={`text-[10px] font-mono truncate ${
                                    isSel ? "text-teal-600" : "text-slate-400"
                                  }`}
                                >
                                  {item.code}{item.market ? ` · ${item.market}` : ""}
                                </span>
                              </div>
                            </div>
                            <div className="shrink-0 flex items-center ml-2">
                              {isSel ? (
                                <span className="text-[10px] px-2 py-0.5 rounded-md bg-teal-600 text-white font-black shadow-2xs flex items-center gap-1">
                                  선택됨 <span className="text-[9px] opacity-80">↵</span>
                                </span>
                              ) : (
                                <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 font-bold">
                                  추가
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 3종목 슬롯 (120px 고정) */}
                {selectedEtfs.length === 0 ? (
                  <div className="h-[120px] border-2 border-dashed border-slate-200/90 rounded-2xl px-4 flex flex-col items-center justify-center text-center bg-slate-50/40 animate-card-entrance">
                    <div className="w-9 h-9 rounded-full bg-teal-50 text-teal-600 flex items-center justify-center mb-2 shadow-2xs">
                      <Plus size={18} strokeWidth={2.5} />
                    </div>
                    <p className="text-xs font-black text-slate-800 leading-tight">
                      추가된 종목이 없습니다
                    </p>
                    <p className="text-[11px] font-medium text-slate-400 mt-1 leading-tight">
                      상단 검색창에서 ETF를 검색하여 추가하세요.
                    </p>
                  </div>
                ) : (
                  <div className="h-[120px] space-y-1.5 overflow-hidden">
                    {[0, 1, 2].map((slotIdx) => {
                      const item = selectedEtfs[slotIdx];
                      if (!item) {
                        return (
                          <div
                            key={`etf-empty-${slotIdx}`}
                            className="h-[36px] rounded-xl border border-dashed border-slate-200/90 bg-slate-50/40 flex items-center justify-center gap-1 text-[11px] text-slate-400 animate-fade-in"
                          >
                            <Plus size={12} />
                            <span>대상종목 {slotIdx + 1}</span>
                          </div>
                        );
                      }
                      const itemKey = item.code || String(slotIdx);
                      const isRemoving = removingStockKey === itemKey;
                      const shiftInfo = shiftCounts[itemKey];
                      return (
                        <div
                          key={`${itemKey}-${shiftInfo?.gen || 0}`}
                          style={shiftInfo ? { animationDelay: `${Math.min(shiftInfo.order, 5) * 55}ms` } : undefined}
                          className={`h-[36px] flex items-center justify-between gap-2 rounded-xl border px-2.5 bg-white border-slate-200/80 shadow-2xs transition-all duration-200 ease-out ${
                            isRemoving
                              ? "opacity-0 translate-y-2 scale-[0.98] pointer-events-none"
                              : "animate-card-entrance"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border shrink-0 ${
                                item.isDom
                                  ? "bg-blue-50 text-blue-600 border-blue-200"
                                  : "bg-amber-50 text-amber-700 border-amber-300"
                              }`}
                            >
                              {item.isDom ? "국내" : "해외"}
                            </span>
                            <span className="text-xs font-extrabold text-slate-900 truncate">
                              {item.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`text-[11px] font-extrabold font-mono ${
                                item.isDom ? "text-blue-600" : "text-amber-500"
                              }`}
                            >
                              {item.code}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAnimatedRemoveEtf(slotIdx, itemKey, item.code)}
                              disabled={removingStockKey !== null}
                              className="p-1 text-slate-400 hover:text-rose-500 active:scale-90 transition-colors cursor-pointer disabled:opacity-50"
                              aria-label={`${item.name} 삭제`}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 최근 조회 종목 (최대 3개) */}
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-slate-500">최근 조회 종목</span>
                    <span className="text-[10px] font-semibold text-slate-400">클릭 시 위 슬롯에 추가</span>
                  </div>
                  <div className="space-y-1.5">
                    {recentEtfs.slice(0, 5).map((item, idx) => {
                      const isAlreadyAdded = selectedEtfs.some(
                        (e) => e.code.toUpperCase() === String(item.code || "").toUpperCase()
                      );
                      const isFull = selectedEtfs.length >= 3;
                      return (
                        <button
                          key={`recent-etf-${item.code}-${idx}`}
                          type="button"
                          disabled={isAlreadyAdded || isFull}
                          onClick={() => addEtf(item)}
                          className={`w-full h-[38px] px-2.5 rounded-xl border flex items-center justify-between gap-2 text-left transition-all ${
                            isAlreadyAdded || isFull
                              ? "bg-slate-50/70 border-slate-100 opacity-55 cursor-not-allowed"
                              : "bg-slate-50/60 border-slate-200/80 hover:border-teal-300 hover:bg-teal-50/40 active:scale-[0.99] cursor-pointer"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span
                              className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border shrink-0 leading-none ${
                                item.isDom
                                  ? "bg-blue-50 text-blue-600 border-blue-200"
                                  : "bg-amber-50 text-amber-700 border-amber-200"
                              }`}
                            >
                              {item.isDom ? "국내" : "해외"}
                            </span>
                            <span className="text-[11.5px] font-bold text-slate-800 truncate">
                              {item.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`text-[10.5px] font-mono font-bold ${
                                item.isDom ? "text-blue-600" : "text-amber-500"
                              }`}
                            >
                              {item.code}
                            </span>
                            <span className="text-[10.5px] font-extrabold text-teal-600">
                              {isAlreadyAdded ? "추가됨" : "+ 추가"}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                    {recentEtfs.length < 5 &&
                      Array.from({ length: 5 - recentEtfs.length }).map((_, emptyIdx) => (
                        <div
                          key={`recent-etf-empty-${emptyIdx}`}
                          className="h-[38px] rounded-xl border border-dashed border-slate-200/90 bg-slate-50/40"
                        />
                      ))}
                  </div>
                </div>

                {/* 종목분석 실행하기 버튼 */}
                <button
                  ref={runBtnRef}
                  type="button"
                  onClick={handleRun}
                  disabled={loading}
                  className={`w-full py-3 rounded-xl font-black text-sm flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    selectedEtfs.length < 2
                      ? "bg-slate-200 text-slate-400 shadow-none"
                      : "bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white shadow-lg shadow-teal-500/25 active:scale-[0.98]"
                  }`}
                >
                  <span>🚀 종목분석 실행하기</span>
                </button>
              </div>
            )}

            {/* ════════════════════════════════════════════════════════ */}
            {/* [조회후 1 · 2 · 3 화면] 요약지표 / 중복차트 / 구성종목     */}
            {/* ════════════════════════════════════════════════════════ */}
            {(loading || resultData) && (
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3.5 space-y-3 opacity-0 animate-feed-lift stagger-1">
                {/* 상단 헤더 + 수정/취소 + 3종목 목록 + 3탭 */}
                <div className="pb-2.5 border-b border-slate-100 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[14.5px] font-black text-slate-900 tracking-tight flex items-center gap-1.5 truncate">
                      <Sliders size={16} className="text-teal-600 shrink-0" />
                      비교 ETF 설정
                    </h2>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={handleEdit}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-600 text-[11px] font-bold border border-teal-200 shadow-2xs active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                      >
                        <Sliders size={11} strokeWidth={2.5} />
                        <span>수정</span>
                      </button>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={handleCancel}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-bold border border-rose-200 shadow-2xs active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                      >
                        <X size={12} strokeWidth={2.5} />
                        <span>취소</span>
                      </button>
                    </div>
                  </div>

                  {/* 조회된 ETF 3칸 고정 목록 */}
                  <div className="border border-slate-200/90 rounded-xl p-1.5 bg-slate-50/30">
                    <div className="h-[92px] space-y-1 overflow-hidden">
                      {resultEtfs.slice(0, 3).map((item, idx) => (
                        <div
                          key={`res-etf-${item.code || idx}`}
                          className="h-[28px] px-2.5 rounded-lg bg-white border border-slate-200/80 flex items-center justify-between gap-2 shadow-2xs"
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: item.color }}
                            />
                            <span
                              className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border shrink-0 leading-none ${
                                item.isDom
                                  ? "bg-blue-50 text-blue-600 border-blue-200"
                                  : "bg-amber-50 text-amber-700 border-amber-200"
                              }`}
                            >
                              {item.isDom ? "국내" : "해외"}
                            </span>
                            <span className="text-[11px] font-bold text-slate-800 truncate">
                              {item.name}
                            </span>
                          </div>
                          <span
                            className={`font-mono text-[10.5px] font-extrabold shrink-0 ${
                              item.isDom ? "text-blue-600" : "text-amber-500"
                            }`}
                          >
                            {item.code}
                          </span>
                        </div>
                      ))}
                      {resultEtfs.length < 3 &&
                        Array.from({ length: 3 - resultEtfs.length }).map((_, emptyIdx) => (
                          <div
                            key={`res-etf-empty-${emptyIdx}`}
                            className="h-[28px] rounded-lg border border-dashed border-slate-200/90 bg-slate-50/40"
                          />
                        ))}
                    </div>
                  </div>

                  {/* 1. 요약지표 / 2. 중복차트 / 3. 구성종목 탭 */}
                  <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-xl">
                    {[
                      { idx: 0, label: "요약지표" },
                      { idx: 1, label: "중복차트" },
                      { idx: 2, label: "구성종목" }
                    ].map((tab) => (
                      <button
                        key={tab.idx}
                        type="button"
                        onClick={() => {
                          dismissPopups();
                          setResultTab(tab.idx);
                        }}
                        className={`py-1.5 text-[11.5px] font-bold rounded-lg transition-all cursor-pointer ${
                          resultTab === tab.idx
                            ? "bg-teal-600 text-white font-black shadow-xs"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* ── 탭별 결과 본문 (고정 높이 313px) ── */}
                <div className="h-[313px] min-h-[313px] max-h-[313px]">
                  {loading ? (
                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/40 h-full flex flex-col items-center justify-center p-5 text-center gap-3 animate-fade-in">
                      <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center shadow-2xs animate-pulse">
                        <RefreshCw size={24} className="animate-spin text-teal-600" />
                      </div>
                      <p className="text-sm font-black text-slate-800">
                        ETF 중복 종목 분석 중...
                      </p>
                      <p className="text-[11px] text-slate-500 max-w-xs leading-relaxed">
                        국내·해외 ETF의 구성종목과 비중 데이터를 수집하여 중복률과 분산도를 계산하고 있습니다.
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* [1번 탭] 요약지표 */}
                      {resultTab === 0 && (
                        <div className="h-full flex flex-col gap-2">
                          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-teal-50 border border-teal-200 text-[10.5px] shrink-0">
                            <span className="font-bold text-teal-800 shrink-0">비교 기준 :</span>
                            <span className="font-mono font-bold text-teal-900 truncate">
                              {summary?.scope || "분석 대기 중"}
                            </span>
                          </div>

                          <div className="flex-1 min-h-0 grid grid-cols-2 grid-rows-3 gap-2 tabular-nums">
                            <div className="h-full p-2.5 rounded-2xl bg-slate-50 border border-slate-200/70 flex flex-col justify-between min-w-0">
                              <div className="text-[11px] font-bold text-slate-500">전체 중복 비중</div>
                              <div className="text-lg font-black text-teal-600 text-right truncate">
                                <MobileRollingNumber value={overlapVal} decimals={1} suffix="%" />
                              </div>
                            </div>
                            <div className="h-full p-2.5 rounded-2xl bg-slate-50 border border-slate-200/70 flex flex-col justify-between min-w-0">
                              <div className="text-[11px] font-bold text-slate-500">중복 종목 수</div>
                              <div className="text-lg font-black text-slate-900 text-right truncate">
                                <MobileRollingNumber value={countVal} decimals={0} suffix="종목" />
                              </div>
                            </div>
                            <div className="h-full p-2.5 rounded-2xl bg-slate-50 border border-slate-200/70 flex flex-col justify-between min-w-0">
                              <div className="text-[11px] font-bold text-slate-500">상위 10개 중복합</div>
                              <div className="text-lg font-black text-sky-600 text-right truncate">
                                <MobileRollingNumber value={top10Val} decimals={1} suffix="%" />
                              </div>
                            </div>
                            <div className="h-full p-2.5 rounded-2xl bg-slate-50 border border-slate-200/70 flex flex-col justify-between min-w-0">
                              <div className="text-[11px] font-bold text-slate-500">포트폴리오 분산도</div>
                              <div
                                className="text-[15px] font-black text-right truncate"
                                style={{ color: summary?.levelHex || "#64748b" }}
                              >
                                {summary?.level || "-"}
                              </div>
                            </div>
                            <div className="h-full p-2.5 rounded-2xl bg-slate-50 border border-slate-200/70 flex flex-col justify-between min-w-0">
                              <div className="text-[11px] font-bold text-slate-500">최대 중복 종목</div>
                              <div className="text-[13px] font-black text-slate-800 text-right truncate">
                                {summary?.maxStock || "-"}
                              </div>
                            </div>
                            <div className="h-full p-2.5 rounded-2xl bg-slate-50 border border-slate-200/70 flex flex-col justify-between min-w-0">
                              <div className="text-[11px] font-bold text-slate-500">최대 중복 섹터</div>
                              <div className="text-[13px] font-black text-sky-600 text-right truncate">
                                {summary?.maxSector || "-"}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* [2번 탭] 중복차트 */}
                      {resultTab === 1 && (
                        <div className="h-full flex flex-col gap-2">
                          <div className="flex-1 min-h-0 flex items-center justify-center">
                            {resultData.venn && resultEtfs.length >= 2 && (
                              <svg viewBox="42 18 296 184" className="w-full h-full max-h-[245px]">
                                <defs>
                                  <radialGradient id="mobVennGrad0" cx="38%" cy="35%" r="68%">
                                    <stop offset="0%" stopColor={resultEtfs[0].color} stopOpacity="0.26" />
                                    <stop offset="100%" stopColor={resultEtfs[0].color} stopOpacity="0.06" />
                                  </radialGradient>
                                  <radialGradient id="mobVennGrad1" cx="62%" cy="35%" r="68%">
                                    <stop offset="0%" stopColor={resultEtfs[1].color} stopOpacity="0.26" />
                                    <stop offset="100%" stopColor={resultEtfs[1].color} stopOpacity="0.06" />
                                  </radialGradient>
                                </defs>
                                <circle cx="132" cy="110" r="76" fill="url(#mobVennGrad0)" stroke={resultEtfs[0].color} strokeOpacity="0.78" strokeWidth="1.8" className="animate-venn-circle" />
                                <circle cx="248" cy="110" r="76" fill="url(#mobVennGrad1)" stroke={resultEtfs[1].color} strokeOpacity="0.78" strokeWidth="1.8" className="animate-venn-circle" style={{ animationDelay: "90ms" }} />
                                {[
                                  { etf: resultEtfs[0], x: 95, only: resultData.venn.leftOnly, count: resultData.venn.leftCount, delay: "180ms" },
                                  { etf: resultEtfs[1], x: 285, only: resultData.venn.rightOnly, count: resultData.venn.rightCount, delay: "240ms" },
                                ].map((item, idx) => {
                                  const w = Math.max(30, String(item.count || "").length * 5.8 + 6);
                                  const alignRight = item.x > 200;
                                  return (
                                    <g
                                      key={item.etf.code || idx}
                                      data-stock-tooltip-trigger="true"
                                      className="opacity-0 animate-fade-in cursor-pointer"
                                      style={{ animationDelay: item.delay }}
                                      onClick={(e) => {
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        showMobileStockTooltip({
                                          name: item.etf.name || item.etf.code,
                                          code: item.etf.code,
                                          isDomestic: item.etf.isDom,
                                          alignRight,
                                          top: rect.top,
                                          left: alignRight ? rect.right : rect.left,
                                        });
                                      }}
                                    >
                                      <rect x={item.x - 46} y="76" width="92" height="64" rx="8" fill="transparent" />
                                      <text x={item.x} y="90" textAnchor="middle" fontSize="9.5" fontWeight="800" fill={item.etf.color}>
                                        {getShortEtfLabel(item.etf, 11)}
                                      </text>
                                      <text x={item.x} y="113" textAnchor="middle" fontSize="15.5" fontWeight="900" fill="#0f172a">
                                        {item.only}
                                      </text>
                                      <rect x={item.x - w / 2} y="122" width={w} height="14" rx="4" fill={item.etf.color} fillOpacity="0.12" stroke={item.etf.color} strokeOpacity="0.45" strokeWidth="0.9" />
                                      <text x={item.x} y="131.5" textAnchor="middle" fontSize="8.5" fontWeight="800" fill={item.etf.color}>
                                        {item.count}
                                      </text>
                                    </g>
                                  );
                                })}
                                <g className="animate-rr-dot-enter" style={{ animationDelay: "300ms" }}>
                                  <text x="190" y="90" textAnchor="middle" fontSize="10.5" fontWeight="800" fill="#0f766e">중복</text>
                                  <text x="190" y="113" textAnchor="middle" fontSize="15.5" fontWeight="900" fill="#0f172a">
                                    {resultData.venn.overlap}
                                  </text>
                                  {(() => {
                                    const w = Math.max(30, String(resultData.venn.overlapCount || "").length * 5.8 + 6);
                                    return (
                                      <rect x={190 - w / 2} y="122" width={w} height="14" rx="4" fill="#0d9488" fillOpacity="0.12" stroke="#0d9488" strokeOpacity="0.45" strokeWidth="0.9" />
                                    );
                                  })()}
                                  <text x="190" y="131.5" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#0f766e">
                                    {resultData.venn.overlapCount}
                                  </text>
                                </g>
                              </svg>
                            )}
                            {resultData.venn3 && resultEtfs.length >= 3 && (
                              <svg viewBox="10 6 360 226" className="w-full h-full max-h-[245px]">
                                <defs>
                                  <radialGradient id="mobVenn3Grad0" cx="35%" cy="35%" r="68%">
                                    <stop offset="0%" stopColor={resultEtfs[0].color} stopOpacity="0.24" />
                                    <stop offset="100%" stopColor={resultEtfs[0].color} stopOpacity="0.06" />
                                  </radialGradient>
                                  <radialGradient id="mobVenn3Grad1" cx="65%" cy="35%" r="68%">
                                    <stop offset="0%" stopColor={resultEtfs[1].color} stopOpacity="0.24" />
                                    <stop offset="100%" stopColor={resultEtfs[1].color} stopOpacity="0.06" />
                                  </radialGradient>
                                  <radialGradient id="mobVenn3Grad2" cx="50%" cy="68%" r="68%">
                                    <stop offset="0%" stopColor={resultEtfs[2].color} stopOpacity="0.24" />
                                    <stop offset="100%" stopColor={resultEtfs[2].color} stopOpacity="0.06" />
                                  </radialGradient>
                                </defs>
                                <circle cx="145" cy="92" r="74" fill="url(#mobVenn3Grad0)" stroke={resultEtfs[0].color} strokeOpacity="0.78" strokeWidth="1.9" className="animate-venn-circle" />
                                <circle cx="235" cy="92" r="74" fill="url(#mobVenn3Grad1)" stroke={resultEtfs[1].color} strokeOpacity="0.78" strokeWidth="1.9" className="animate-venn-circle" style={{ animationDelay: "90ms" }} />
                                <circle cx="190" cy="148" r="74" fill="url(#mobVenn3Grad2)" stroke={resultEtfs[2].color} strokeOpacity="0.78" strokeWidth="1.9" className="animate-venn-circle" style={{ animationDelay: "180ms" }} />
                                {[
                                  { etf: resultEtfs[0], x: 106, yName: 58, yPct: 77, yBadge: 85, delay: "150ms" },
                                  { etf: resultEtfs[1], x: 274, yName: 58, yPct: 77, yBadge: 85, delay: "210ms" },
                                  { etf: resultEtfs[2], x: 190, yName: 172, yPct: 191, yBadge: 199, delay: "270ms" },
                                ].map((item, idx) => {
                                  const soloPct = resultData.venn3.solo?.[idx]?.pct ?? `${resultData.uniqueSplit?.[idx]?.uniquePct ?? 0}%`;
                                  const soloCount = resultData.venn3.solo?.[idx]?.count ?? `${item.etf.totalHoldings}종목`;
                                  const w = Math.max(30, String(soloCount || "").length * 5.8 + 6);
                                  const alignRight = item.x > 200;
                                  return (
                                    <g
                                      key={item.etf.code || idx}
                                      data-stock-tooltip-trigger="true"
                                      className="opacity-0 animate-fade-in cursor-pointer"
                                      style={{ animationDelay: item.delay }}
                                      onClick={(e) => {
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        showMobileStockTooltip({
                                          name: item.etf.name || item.etf.code,
                                          code: item.etf.code,
                                          isDomestic: item.etf.isDom,
                                          alignRight,
                                          top: rect.top,
                                          left: alignRight ? rect.right : rect.left,
                                        });
                                      }}
                                    >
                                      <rect x={item.x - 44} y={item.yName - 13} width="88" height={item.yBadge + 17 - (item.yName - 13)} rx="8" fill="transparent" />
                                      <text x={item.x} y={item.yName} textAnchor="middle" fontSize="9.5" fontWeight="800" fill={item.etf.color}>
                                        {getShortEtfLabel(item.etf, 10)}
                                      </text>
                                      <text x={item.x} y={item.yPct} textAnchor="middle" fontSize="13.5" fontWeight="900" fill="#0f172a">
                                        {soloPct}
                                      </text>
                                      <rect x={item.x - w / 2} y={item.yBadge} width={w} height="14" rx="4" fill={item.etf.color} fillOpacity="0.12" stroke={item.etf.color} strokeOpacity="0.45" strokeWidth="0.9" />
                                      <text x={item.x} y={item.yBadge + 9.5} textAnchor="middle" fontSize="8.5" fontWeight="800" fill={item.etf.color}>
                                        {soloCount}
                                      </text>
                                    </g>
                                  );
                                })}
                                {[
                                  { key: "p12", delay: "290ms", points: "98,29 164,29 190,54", cx: 190, cy: 54, rectX: 14, rectY: 10, strokeColor: resultEtfs[0].color, textColor: resultEtfs[0].color, etfA: resultEtfs[0], etfB: resultEtfs[1], val: resultData.venn3.p12, count: resultData.venn3.p12Count },
                                  { key: "p13", delay: "340ms", points: "98,196 116,196 138,144", cx: 138, cy: 144, rectX: 14, rectY: 177, strokeColor: resultEtfs[2].color, textColor: resultEtfs[2].color, etfA: resultEtfs[0], etfB: resultEtfs[2], val: resultData.venn3.p13, count: resultData.venn3.p13Count },
                                  { key: "p23", delay: "390ms", points: "282,196 264,196 242,144", cx: 242, cy: 144, rectX: 282, rectY: 177, strokeColor: "#10b981", textColor: "#059669", etfA: resultEtfs[1], etfB: resultEtfs[2], val: resultData.venn3.p23, count: resultData.venn3.p23Count },
                                ].map((c) => {
                                  const isZero = c.val === "0%" || c.val === "0.0%";
                                  const lineColor = isZero ? "#cbd5e1" : c.strokeColor;
                                  const labelColor = isZero ? "#94a3b8" : c.textColor;
                                  return (
                                    <g key={c.key} className="opacity-0 animate-fade-in" style={{ animationDelay: c.delay }}>
                                      <polyline points={c.points} fill="none" stroke={lineColor} strokeWidth="1.2" strokeDasharray="3 2" />
                                      <circle cx={c.cx} cy={c.cy} r="2.6" fill={lineColor} />
                                      <g
                                        data-stock-tooltip-trigger="true"
                                        className="cursor-pointer"
                                        onClick={(e) => {
                                          const rect = e.currentTarget.getBoundingClientRect();
                                          const alignRight = c.rectX > 200;
                                          showMobileStockTooltip({
                                            pair: [c.etfA, c.etfB],
                                            val: c.val,
                                            alignRight,
                                            top: rect.top,
                                            left: alignRight ? rect.right : rect.left,
                                          });
                                        }}
                                      >
                                        <rect x={c.rectX} y={c.rectY} width="84" height="38" rx="8" fill="#ffffff" fillOpacity="0.95" stroke={lineColor} strokeOpacity="0.6" strokeWidth="1.2" />
                                        <text x={c.rectX + 7} y={c.rectY + 11} textAnchor="start" fontSize="7.5" fontWeight="800" fill={labelColor}>
                                          · {getShortEtfLabel(c.etfA, 9)}
                                        </text>
                                        <text x={c.rectX + 7} y={c.rectY + 21} textAnchor="start" fontSize="7.5" fontWeight="800" fill={labelColor}>
                                          · {getShortEtfLabel(c.etfB, 9)}
                                        </text>
                                        <text x={c.rectX + 42} y={c.rectY + 33} textAnchor="middle" fontSize="8.5" fontWeight="900" fill={isZero ? "#94a3b8" : "#0f172a"}>
                                          {`${c.val}${c.count ? ` (${c.count})` : ""}`}
                                        </text>
                                      </g>
                                    </g>
                                  );
                                })}
                                {(() => {
                                  const isZero = resultData.venn3.center === "0%" || resultData.venn3.center === "0.0%";
                                  const lineColor = isZero ? "#cbd5e1" : "#0d9488";
                                  return (
                                    <g className="opacity-0 animate-fade-in" style={{ animationDelay: "420ms" }}>
                                      <polyline points="282,29 252,29 190,111" fill="none" stroke={lineColor} strokeWidth="1.2" strokeDasharray="3 2" />
                                      <circle cx="190" cy="111" r="2.6" fill={lineColor} />
                                      <rect x="282" y="14" width="84" height="30" rx="9" fill={isZero ? "#ffffff" : "#f0fdfa"} fillOpacity="0.95" stroke={lineColor} strokeOpacity={isZero ? "0.8" : "0.45"} strokeWidth="1.2" />
                                      <text x="324" y="26" textAnchor="middle" fontSize="8.5" fontWeight="800" fill={isZero ? "#94a3b8" : "#0f766e"}>공통</text>
                                      <text x="324" y="38" textAnchor="middle" fontSize="8.5" fontWeight="900" fill={isZero ? "#94a3b8" : "#0f172a"}>
                                        {`${resultData.venn3.center}${resultData.venn3.centerCount ? ` (${resultData.venn3.centerCount})` : ""}`}
                                      </text>
                                    </g>
                                  );
                                })()}
                              </svg>
                            )}
                          </div>
                          <div className="grid grid-cols-3 gap-1.5 tabular-nums shrink-0">
                            {(resultData.dist || []).map((d, dIdx) => (
                              <div
                                key={d.label}
                                className={`bg-slate-50 border border-slate-200/80 rounded-xl py-1.5 px-1.5 text-center opacity-0 animate-feed-lift stagger-${dIdx + 1}`}
                              >
                                <div className="text-[10px] font-bold text-slate-500 truncate">{d.label}</div>
                                <div className="text-xs font-black mt-0.5" style={{ color: d.color }}>
                                  {d.val}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* [3번 탭] 구성종목 (좌측 종목 고정 + 상하/좌우 분리 스크롤) */}
                      {resultTab === 2 && (
                        <div className="h-full flex flex-col rounded-xl border border-slate-200/80 overflow-hidden bg-white animate-fade-in">
                          {/* 상단 고정 헤더 */}
                          <div className="flex bg-slate-50 text-slate-500 border-b border-slate-200 text-xs shrink-0">
                            <div className="w-[126px] shrink-0 h-[36px] px-2 flex items-center justify-center font-bold border-r border-slate-200/80">
                              종목
                            </div>
                            <div
                              ref={tableHeaderScrollRef}
                              className="flex-1 min-w-0 overflow-hidden"
                            >
                              <div
                                className="flex items-center h-[36px]"
                                style={{ width: `${(resultEtfs.length + 2) * 78}px` }}
                              >
                                <div className="w-[78px] shrink-0 px-1.5 text-center font-bold text-teal-700 whitespace-nowrap">
                                  중복 비중
                                </div>
                                {resultEtfs.map((e) => (
                                  <div
                                    key={e.code}
                                    className="w-[78px] shrink-0 px-1.5 text-center font-bold whitespace-nowrap truncate"
                                    style={{ color: e.color }}
                                  >
                                    {getShortEtfLabel(e, 6)}
                                  </div>
                                ))}
                                <div className="w-[78px] shrink-0 px-1.5 text-center font-bold whitespace-nowrap">
                                  섹터
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* 본문 영역 (상하 스크롤) */}
                          <div
                            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain mobile-hidden-scrollbar"
                            onScroll={() => setHoveredStockTooltip?.(null)}
                          >
                            {rows.length === 0 ? (
                              <div className="py-12 text-center text-xs font-bold text-slate-400">
                                공통으로 중복되는 구성종목이 없습니다.
                              </div>
                            ) : (
                              <div className="flex items-start">
                                {/* 좌측 고정 종목명 컬럼 */}
                                <div className="w-[126px] shrink-0 border-r border-slate-100 divide-y divide-slate-100 bg-white">
                                  {rows.map((r, idx) => (
                                    <div
                                      key={`mob-ov-name-${r.code}-${idx}`}
                                      data-stock-tooltip-trigger="true"
                                      onClick={(e) => {
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        showMobileStockTooltip({
                                          name: r.name,
                                          code: r.code,
                                          isDomestic: /^\d[0-9A-Z]{5}$/i.test(String(r.code || "")),
                                          top: rect.top,
                                          left: rect.left
                                        });
                                      }}
                                      className={`h-[38px] px-2 flex items-center cursor-pointer hover:bg-slate-50 opacity-0 animate-row-fade stagger-${(idx % 10) + 1}`}
                                    >
                                      <div className="truncate font-bold text-[11px] text-slate-800 w-full">
                                        {r.name}
                                      </div>
                                    </div>
                                  ))}
                                </div>

                                {/* 우측 가로 스크롤 컬럼 (중복 비중 ~ 섹터) */}
                                <div
                                  onScroll={(e) => {
                                    setHoveredStockTooltip?.(null);
                                    if (tableHeaderScrollRef.current) {
                                      tableHeaderScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
                                    }
                                  }}
                                  className="flex-1 min-w-0 overflow-x-auto overflow-y-hidden overscroll-x-contain mobile-hidden-scrollbar"
                                >
                                  <div
                                    className="divide-y divide-slate-100 tabular-nums"
                                    style={{ width: `${(resultEtfs.length + 2) * 78}px` }}
                                  >
                                    {rows.map((r, idx) => (
                                      <div
                                        key={`mob-ov-val-${r.code}-${idx}`}
                                        className={`h-[38px] flex items-center text-xs hover:bg-slate-50 opacity-0 animate-row-fade stagger-${(idx % 10) + 1}`}
                                      >
                                        <div className="w-[78px] shrink-0 px-1.5 text-center whitespace-nowrap">
                                          <span
                                            className={`inline-block px-1.5 py-0.5 rounded-md border font-black text-[10.5px] ${
                                              TOP_OV_STYLES[idx] || "bg-teal-50 text-teal-700 border-teal-200"
                                            }`}
                                          >
                                            {r.ov.toFixed(2)}%
                                          </span>
                                        </div>
                                        {r.w.map((val, wIdx) => (
                                          <div
                                            key={wIdx}
                                            className={`w-[78px] shrink-0 px-1.5 text-center font-semibold whitespace-nowrap text-[11px] ${
                                              val === 0 ? "text-slate-300" : "text-slate-700"
                                            }`}
                                          >
                                            {val === 0 ? "-" : `${val.toFixed(2)}%`}
                                          </div>
                                        ))}
                                        <div className="w-[78px] shrink-0 px-1.5 text-center whitespace-nowrap">
                                          <span
                                            className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                              SECTOR_BADGE_STYLES[r.sector] || "bg-slate-100 text-slate-600 border-slate-200"
                                            }`}
                                          >
                                            {r.sector}
                                          </span>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
