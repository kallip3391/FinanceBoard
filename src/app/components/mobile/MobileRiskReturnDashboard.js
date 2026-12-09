"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Compass,
  Sliders,
  Plus,
  Trash2,
  RefreshCw,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown
} from "lucide-react";

const PERIOD_OPTIONS = [
  { id: "1y", label: "1년" },
  { id: "3y", label: "3년" },
  { id: "5y", label: "5년" },
  { id: "10y", label: "10년" },
  { id: "max", label: "전체" }
];

const PERIOD_LABEL_MAP = {
  "1y": "1년",
  "3y": "3년",
  "5y": "5년",
  "10y": "10년",
  max: "전체"
};

const PAIR_COLOR_PALETTE = [
  "#0284c7",
  "#8b5cf6",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#06b6d4"
];

const formatRollingValue = (val, decimals, showSign, suffix, emptyText) => {
  if (val == null || Number.isNaN(Number(val))) return emptyText;
  const num = Number(val);
  const formattedNum =
    decimals > 0
      ? num.toLocaleString(undefined, {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals
        })
      : Math.round(num).toLocaleString();
  const sign = showSign && num > 0 ? "+" : "";
  return `${sign}${formattedNum}${suffix}`;
};

function MobileRollingNumber({
  value,
  duration = 550,
  decimals = 0,
  showSign = false,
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
        spanRef.current.textContent = formatRollingValue(endVal, decimals, showSign, suffix, emptyText);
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
        spanRef.current.textContent = formatRollingValue(current, decimals, showSign, suffix, emptyText);
      }

      if (progress < 1) {
        animationFrame = requestAnimationFrame(step);
      } else {
        if (spanRef.current) {
          spanRef.current.textContent = formatRollingValue(endVal, decimals, showSign, suffix, emptyText);
        }
        prevValueRef.current = endVal;
      }
    };

    animationFrame = requestAnimationFrame(step);
    return () => {
      if (animationFrame) cancelAnimationFrame(animationFrame);
    };
  }, [value, duration, decimals, showSign, suffix, emptyText]);

  const initialText =
    value != null && !Number.isNaN(Number(value))
      ? formatRollingValue(0, decimals, showSign, suffix, emptyText)
      : emptyText;

  return <span ref={spanRef}>{initialText}</span>;
}

const isDomesticItem = (item) =>
  Boolean(
    item?.currency === "KRW" ||
      /^\d[0-9A-Z]{5}/i.test(String(item?.code || "")) ||
      item?.market === "KOSPI" ||
      item?.market === "KOSDAQ"
  );

export default function MobileRiskReturnDashboard({
  user,
  period,
  setPeriod,
  targetStocks,
  setTargetStocks,
  recentStocks = [],
  hiddenTargetSymbols,
  hiddenPairKeys,
  hiddenTargetIndices,
  analyzedTargetCodes,
  analyzedTargetDoms,
  analyzedTargetLabels,
  pairColorMap,
  loading,
  resultData,
  setResultData,
  selectedIdx,
  handleSelectMix,
  handleAddTargetStock,
  handleAnimatedRemoveStock,
  toggleTargetChartVisibility,
  removingStockKey,
  shiftCounts,
  handleRunAnalysis,
  setRunBtnTooltipPos,
  setHoveredStockTooltip,
  showAlert,
  StockSearchFieldComponent,
  ScatterChartComponent,
  formatDisplayName
}) {
  // 0: 요약지표, 1: 산점도차트, 2: 성과비교
  const [resultTab, setResultTab] = useState(0);
  const [executedPeriod, setExecutedPeriod] = useState(period);
  const [isMixDropdownOpen, setIsMixDropdownOpen] = useState(false);
  const mixDropdownRef = useRef(null);
  const runBtnRef = useRef(null);
  const runTooltipTimerRef = useRef(null);
  const stockTooltipTimerRef = useRef(null);
  const outsideDismissCleanupRef = useRef(null);
  const tableHeaderScrollRef = useRef(null);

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
    return () => {
      if (stockTooltipTimerRef.current) clearTimeout(stockTooltipTimerRef.current);
      if (runTooltipTimerRef.current) clearTimeout(runTooltipTimerRef.current);
      if (outsideDismissCleanupRef.current) outsideDismissCleanupRef.current();
    };
  }, []);

  useEffect(() => {
    if (!isMixDropdownOpen) return;
    const handleOutside = (e) => {
      if (mixDropdownRef.current && !mixDropdownRef.current.contains(e.target)) {
        setIsMixDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
    };
  }, [isMixDropdownOpen]);

  const selectedMix = resultData?.mixRows?.[selectedIdx] || null;
  const executedPeriodLabel = PERIOD_LABEL_MAP[executedPeriod] || "5년";

  const handleRun = () => {
    if (targetStocks.length < 2) {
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
        showAlert("분석 안내", "조회대상종목을 2개 이상 선택해 주세요 (최대 3개).", "warning");
      }
      return;
    }
    setExecutedPeriod(period);
    setResultTab(0);
    handleRunAnalysis();
  };

  const handleEdit = () => {
    setResultData(null);
    setResultTab(0);
  };

  const handleCancel = () => {
    setResultData(null);
    setTargetStocks([]);
    setResultTab(0);
  };

  const visibleMixEntries = (resultData?.mixRows || [])
    .map((row, idx) => ({ row, idx }))
    .filter(({ row }) => {
      const rowKey = row.pairKey || "1-2";
      const stockDisabled = (row.pairIndices || []).some((i) => hiddenTargetIndices.has(i));
      return !stockDisabled && !hiddenPairKeys.includes(rowKey);
    });

  return (
    <div style={{ maxWidth: "100vw", overflowX: "hidden" }} className="flex flex-col gap-0 bg-slate-50">
      <div className="flex flex-col gap-3 px-3 pt-3 pb-1" style={{ maxWidth: "100%" }}>
      {!user ? (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 px-4 py-5 rounded-2xl text-sm text-center font-medium mt-2">
          로그인 후 리스크 · 리턴 프로파일을 이용할 수 있습니다.
        </div>
      ) : (
        <>
          {/* ── 모바일 상단 헤더 (백테스트 / 표준편차와 동일한 1단 스위처) ── */}
          <div className="flex items-center justify-between bg-white px-4 py-3 rounded-2xl border border-slate-100 shadow-sm opacity-0 animate-feed-lift stagger-1">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shadow-xs shrink-0">
                <Compass size={18} strokeWidth={2.5} />
              </div>
              <div className="min-w-0">
                <h1 className="text-base font-extrabold text-slate-800 tracking-tight leading-tight truncate">
                  리스크 · 리턴 프로파일
                </h1>
                <span className="text-[11px] font-semibold text-slate-400 leading-[24px] block truncate">
                  맞춤 자산 배분 비중 기반 과거 수익률
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0 ml-2">
              <Link
                href="/volatility"
                className="p-1 text-slate-600 hover:text-slate-900 active:scale-90 transition-all cursor-pointer"
                aria-label="표준편차 분석으로 이동"
                title="표준편차 분석으로 이동"
              >
                <ChevronLeft size={18} strokeWidth={2.5} />
              </Link>
              <span className="text-[14px] font-black text-slate-800 tracking-tight min-w-[46px] text-center select-none">
                프로파일
              </span>
              <Link
                href="/etf-overlap"
                className="p-1 text-slate-600 hover:text-slate-900 active:scale-90 transition-all cursor-pointer"
                aria-label="ETF 중복 종목 분석으로 이동"
                title="ETF 중복 종목 분석으로 이동"
              >
                <ChevronRight size={18} strokeWidth={2.5} />
              </Link>
            </div>
          </div>

          {/* ════════════════════════════════════════════════════════ */}
          {/* [조회전 화면] 프로파일 설정 (최대 3종목)                  */}
          {/* ════════════════════════════════════════════════════════ */}
          {!loading && !resultData && (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3.5 space-y-3 opacity-0 animate-feed-lift stagger-1">
              {/* 카드 헤더 */}
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <h2 className="text-[14.5px] font-black text-slate-900 tracking-tight flex items-center gap-1.5">
                  <Sliders size={16} className="text-sky-600" />
                  프로파일 설정
                </h2>
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border transition-colors ${
                    targetStocks.length === 0
                      ? "bg-slate-50 border-slate-200 text-slate-500"
                      : targetStocks.length < 3
                        ? "bg-sky-50 border-sky-200 text-sky-600"
                        : "bg-emerald-50 border-emerald-200 text-emerald-600"
                  }`}
                >
                  {targetStocks.length > 0 && targetStocks.length < 3
                    ? `${targetStocks.length}종목`
                    : "최대 3종목"}
                </span>
              </div>

              {/* 종목 검색창 */}
              <StockSearchFieldComponent
                mobile
                placeholder={
                  targetStocks.length >= 3
                    ? "최대 3종목 선택 완료"
                    : "+ 종목명 / 티커 / 종목코드 입력 후 Enter..."
                }
                disabled={targetStocks.length >= 3}
                ariaLabel="조회대상종목 검색"
                onSelect={(stock) => handleAddTargetStock(stock, 3)}
                onEmptySearchAlert={(q) =>
                  showAlert(
                    "검색 결과 없음",
                    `"${q}" 검색 결과가 없습니다.\n티커 또는 종목명을 다시 확인해주세요.`,
                    "error"
                  )
                }
              />

              {/* 3종목 슬롯 (120px 고정) */}
              {targetStocks.length === 0 ? (
                <div className="h-[120px] border-2 border-dashed border-slate-200/90 rounded-2xl px-4 flex flex-col items-center justify-center text-center bg-slate-50/40 animate-card-entrance">
                  <div className="w-9 h-9 rounded-full bg-sky-50 text-sky-500 flex items-center justify-center mb-2 shadow-2xs">
                    <Plus size={18} strokeWidth={2.5} />
                  </div>
                  <p className="text-xs font-black text-slate-800 leading-tight">
                    추가된 종목이 없습니다
                  </p>
                  <p className="text-[11px] font-medium text-slate-400 mt-1 leading-tight">
                    상단 검색창에서 종목을 검색하여 추가하세요.
                  </p>
                </div>
              ) : (
                <div className="h-[120px] space-y-1.5 overflow-hidden">
                  {[0, 1, 2].map((slotIdx) => {
                    const item = targetStocks[slotIdx];
                    if (!item) {
                      return (
                        <div
                          key={`empty-slot-${slotIdx}`}
                          className="h-[36px] rounded-xl border border-dashed border-slate-200/90 bg-slate-50/40 flex items-center justify-center gap-1 text-[11px] text-slate-400 animate-fade-in"
                        >
                          <Plus size={12} />
                          <span>대상종목 {slotIdx + 1}</span>
                        </div>
                      );
                    }
                    const isDom = isDomesticItem(item);
                    const itemKey = item.symbol || item.code || String(slotIdx);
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
                              isDom
                                ? "bg-blue-50 text-blue-600 border-blue-200"
                                : "bg-amber-50 text-amber-700 border-amber-300"
                            }`}
                          >
                            {isDom ? "국내" : "해외"}
                          </span>
                          <span className="text-xs font-extrabold text-slate-900 truncate">
                            {formatDisplayName(item.name || item.code)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`text-[11px] font-extrabold font-mono ${
                              isDom ? "text-blue-600" : "text-amber-500"
                            }`}
                          >
                            {item.code || item.symbol}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAnimatedRemoveStock(slotIdx, itemKey)}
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

              {/* 최근 조회 종목 */}
              <div className="pt-2 border-t border-slate-100 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-slate-500">최근 조회 종목</span>
                  <span className="text-[10px] font-semibold text-slate-400">클릭 시 위 슬롯에 추가</span>
                </div>
                <div className="space-y-1.5">
                  {recentStocks.slice(0, 3).map((item, idx) => {
                    const isDom = isDomesticItem(item);
                    const isAlreadyAdded = targetStocks.some((s) => s.symbol === item.symbol || s.code === item.code);
                    const isFull = targetStocks.length >= 3;
                    return (
                      <button
                        key={`recent-${item.symbol || item.code}-${idx}`}
                        type="button"
                        disabled={isAlreadyAdded || isFull}
                        onClick={() => handleAddTargetStock(item, 3)}
                        className={`w-full h-[40px] px-2.5 rounded-xl border flex items-center justify-between gap-2 text-left transition-all ${
                          isAlreadyAdded || isFull
                            ? "bg-slate-50/70 border-slate-100 opacity-55 cursor-not-allowed"
                            : "bg-slate-50/60 border-slate-200/80 hover:border-sky-300 hover:bg-sky-50/40 active:scale-[0.99] cursor-pointer"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <span
                            className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border shrink-0 leading-none ${
                              isDom
                                ? "bg-blue-50 text-blue-600 border-blue-200"
                                : "bg-amber-50 text-amber-700 border-amber-200"
                            }`}
                          >
                            {isDom ? "국내" : "해외"}
                          </span>
                          <span className="text-[11.5px] font-bold text-slate-800 truncate">
                            {formatDisplayName(item.name || item.code)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`text-[10.5px] font-mono font-bold ${
                              isDom ? "text-blue-600" : "text-amber-500"
                            }`}
                          >
                            {item.code}
                          </span>
                          <span className="text-[10.5px] font-extrabold text-sky-600">
                            {isAlreadyAdded ? "추가됨" : "+ 추가"}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                  {recentStocks.length < 3 &&
                    Array.from({ length: 3 - recentStocks.length }).map((_, emptyIdx) => (
                      <div
                        key={`recent-empty-${emptyIdx}`}
                        className="h-[40px] rounded-xl border border-dashed border-slate-200/90 bg-slate-50/40"
                      />
                    ))}
                </div>
              </div>

              {/* 분석 기간 */}
              <div className="pt-2.5 border-t border-slate-100">
                <span className="block text-[11px] font-bold text-slate-500 mb-1.5">
                  분석 기간
                </span>
                <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 rounded-xl">
                  {PERIOD_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPeriod(opt.id)}
                      className={`py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                        period === opt.id
                          ? "bg-sky-600 text-white font-black shadow-xs"
                          : "text-slate-500 hover:text-slate-900"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 프로파일 실행하기 버튼 */}
              <button
                ref={runBtnRef}
                type="button"
                onClick={handleRun}
                disabled={loading}
                className={`w-full py-3 rounded-xl font-black text-sm flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  targetStocks.length < 2
                    ? "bg-slate-200 text-slate-400 shadow-none"
                    : "bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white shadow-lg shadow-sky-500/25 active:scale-[0.98]"
                }`}
              >
                <span>🚀 프로파일 실행하기</span>
              </button>
            </div>
          )}

          {/* ════════════════════════════════════════════════════════ */}
          {/* [조회후 1 · 2 · 3 화면] 요약지표 / 산점도차트 / 성과비교   */}
          {/* ════════════════════════════════════════════════════════ */}
          {(loading || resultData) && (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3.5 space-y-3 opacity-0 animate-feed-lift stagger-1">
              {/* 상단 헤더 + 수정/취소 버튼 + 조회 종목 체크 목록 + 3탭 */}
              <div className="pb-2.5 border-b border-slate-100 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h2 className="text-[14.5px] font-black text-slate-900 tracking-tight flex items-center gap-1.5 truncate">
                      <Sliders size={16} className="text-sky-600 shrink-0" />
                      프로파일 설정
                    </h2>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-sky-50 text-sky-600 border border-sky-200/80 shrink-0">
                      {loading ? (PERIOD_LABEL_MAP[period] || "5년") : executedPeriodLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleEdit}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-600 text-[11px] font-bold border border-sky-200 shadow-2xs active:scale-95 transition-all cursor-pointer disabled:opacity-50"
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

                {/* 조회된 종목 3칸 고정 목록 (체크박스 토글 가능) */}
                <div className="border border-slate-200/90 rounded-xl p-1.5 bg-slate-50/30">
                  <div className="h-[92px] space-y-1 overflow-hidden">
                    {targetStocks.slice(0, 3).map((item, idx) => {
                      const isDom = isDomesticItem(item);
                      const isVisible = !hiddenTargetSymbols.includes(item.symbol);
                      return (
                        <div
                          key={`res-chip-${item.symbol || idx}`}
                          className={`h-[28px] px-2.5 rounded-lg bg-white border border-slate-200/80 flex items-center justify-between gap-2 shadow-2xs transition-opacity ${
                            isVisible ? "opacity-100" : "opacity-55"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => toggleTargetChartVisibility(item.symbol)}
                              className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 transition-colors cursor-pointer ${
                                isVisible
                                  ? "bg-sky-600 border-sky-600 text-white"
                                  : "bg-white border-slate-300 text-transparent"
                              }`}
                              aria-label={`${formatDisplayName(item.name)} 차트 표시 토글`}
                            >
                              <Check size={10} strokeWidth={3} />
                            </button>
                            <span
                              className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border shrink-0 leading-none ${
                                isDom
                                  ? "bg-blue-50 text-blue-600 border-blue-200"
                                  : "bg-amber-50 text-amber-700 border-amber-200"
                              }`}
                            >
                              {isDom ? "국내" : "해외"}
                            </span>
                            <span className="text-[11px] font-bold text-slate-800 truncate">
                              {formatDisplayName(item.name || item.code)}
                            </span>
                          </div>
                          <span
                            className={`font-mono text-[10.5px] font-extrabold shrink-0 ${
                              isDom ? "text-blue-600" : "text-amber-500"
                            }`}
                          >
                            {item.code || item.symbol}
                          </span>
                        </div>
                      );
                    })}
                    {targetStocks.length < 3 &&
                      Array.from({ length: 3 - targetStocks.length }).map((_, emptyIdx) => (
                        <div
                          key={`res-empty-${emptyIdx}`}
                          className="h-[28px] rounded-lg border border-dashed border-slate-200/90 bg-slate-50/40"
                        />
                      ))}
                  </div>
                </div>

                {/* 1. 요약지표 / 2. 산점도차트 / 3. 성과비교 탭 */}
                <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-xl">
                  {[
                    { idx: 0, label: "요약지표" },
                    { idx: 1, label: "산점도차트" },
                    { idx: 2, label: "성과비교" }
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
                          ? "bg-sky-600 text-white font-black shadow-xs"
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
                    <div className="w-12 h-12 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center shadow-2xs animate-pulse">
                      <RefreshCw size={24} className="animate-spin text-sky-600" />
                    </div>
                    <p className="text-sm font-black text-slate-800">
                      리스크 · 리턴 프로파일 분석 중...
                    </p>
                    <p className="text-[11px] text-slate-500 max-w-xs leading-relaxed">
                      과거 주가 시세와 환율 데이터를 바탕으로 조합별 위험·수익 지표를 계산하고 있습니다.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* [1번 탭] 요약지표 */}
                    {resultTab === 0 && (
                      <div className="h-full flex flex-col gap-2">
                        {/* 분석 기간 */}
                        <div className="px-2.5 py-1.5 rounded-xl bg-sky-50/80 border border-sky-200/80 text-[10.5px] shrink-0 flex items-center justify-between gap-1 font-mono font-bold text-sky-900 tabular-nums">
                          <span className="font-sans font-bold text-sky-700 shrink-0">분석기간 :</span>
                          <span className="truncate">
                            {resultData.startDate} ~ {resultData.endDate}
                          </span>
                          <span className="text-blue-600 shrink-0">
                            ({resultData.tradingDays}거래일)
                          </span>
                        </div>

                        {/* 선택 비중 드롭다운 */}
                        {selectedMix && (() => {
                          const renderMixLabel = (mix) => {
                            const indices = mix.pairIndices || [];
                            const isPair = indices.length >= 2;
                            const leftCode = isPair
                              ? analyzedTargetCodes[indices[0]] || String(indices[0] + 1)
                              : analyzedTargetCodes[0] || "";
                            const rightCode = isPair
                              ? analyzedTargetCodes[indices[1]] || String(indices[1] + 1)
                              : "";
                            const leftDom = isPair ? Boolean(analyzedTargetDoms[indices[0]]) : Boolean(analyzedTargetDoms[0]);
                            const rightDom = isPair ? Boolean(analyzedTargetDoms[indices[1]]) : false;
                            return (
                              <span className="font-mono font-extrabold text-[11px] truncate">
                                <span className={leftDom ? "text-blue-600" : "text-amber-600"}>{leftCode}</span>{" "}
                                <span className="text-slate-700">{isPair ? mix.w1 : 100}%</span>
                                {isPair && (
                                  <>
                                    <span className="text-slate-400"> · </span>
                                    <span className={rightDom ? "text-blue-600" : "text-amber-600"}>{rightCode}</span>{" "}
                                    <span className="text-slate-700">{mix.w2}%</span>
                                  </>
                                )}
                              </span>
                            );
                          };

                          return (
                            <div className="relative shrink-0" ref={mixDropdownRef}>
                              <button
                                type="button"
                                onClick={() => setIsMixDropdownOpen((prev) => !prev)}
                                className="w-full px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-left cursor-pointer hover:border-sky-300 transition-colors"
                              >
                                <span className="text-[11px] font-bold text-slate-500 shrink-0">선택 비중</span>
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {renderMixLabel(selectedMix)}
                                  <ChevronDown
                                    size={15}
                                    className={`text-slate-400 shrink-0 transition-transform ${
                                      isMixDropdownOpen ? "rotate-180" : ""
                                    }`}
                                  />
                                </div>
                              </button>

                              {isMixDropdownOpen && (
                                <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-40 max-h-[196px] overflow-y-auto divide-y divide-slate-100 animate-tooltip-in">
                                  {visibleMixEntries.length === 0 ? (
                                    <div className="px-3 py-3 text-center text-[11px] font-bold text-slate-400">
                                      선택 가능한 비중 조합이 없습니다.
                                    </div>
                                  ) : (
                                    visibleMixEntries.map(({ row, idx }) => {
                                      const isActive = idx === selectedIdx;
                                      return (
                                        <button
                                          key={`mix-opt-${row.pairKey || "1-2"}-${row.w1}-${row.w2}`}
                                          type="button"
                                          onClick={() => {
                                            handleSelectMix(idx);
                                            setIsMixDropdownOpen(false);
                                          }}
                                          className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                                            isActive ? "bg-sky-50/90" : "hover:bg-slate-50"
                                          }`}
                                        >
                                          <div className="min-w-0 flex items-center gap-2">
                                            {renderMixLabel(row)}
                                          </div>
                                          <div className="flex items-center gap-1.5 shrink-0">
                                            {row.isMaxSharpe && (
                                              <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                최대 샤프
                                              </span>
                                            )}
                                            {!row.isMaxSharpe && row.isMinVol && (
                                              <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200">
                                                최소 변동성
                                              </span>
                                            )}
                                            {isActive && <Check size={13} className="text-sky-600" strokeWidth={3} />}
                                          </div>
                                        </button>
                                      );
                                    })
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {/* 2x2 요약 지표 카드 (칸 높이에 맞게 균등 채움) */}
                        {selectedMix ? (
                          <div className="flex-1 min-h-0 grid grid-cols-2 grid-rows-2 gap-2.5 tabular-nums">
                            <div className="h-full p-3 rounded-2xl bg-slate-50 border border-slate-200/70 flex flex-col justify-between">
                              <div className="text-[11.5px] font-bold text-slate-600">연평균 수익률</div>
                              <div
                                className={`text-xl font-black text-right ${
                                  selectedMix.cagr >= 0 ? "text-rose-600" : "text-blue-600"
                                }`}
                              >
                                <MobileRollingNumber
                                  value={selectedMix.cagr}
                                  decimals={2}
                                  showSign
                                  suffix="%"
                                />
                              </div>
                            </div>

                            <div className="h-full p-3 rounded-2xl bg-slate-50 border border-slate-200/70 flex flex-col justify-between">
                              <div className="text-[11.5px] font-bold text-slate-600">연환산 변동성</div>
                              <div className="text-xl font-black text-slate-900 text-right">
                                <MobileRollingNumber
                                  value={selectedMix.volatility}
                                  decimals={2}
                                  suffix="%"
                                />
                              </div>
                            </div>

                            <div className="h-full p-3 rounded-2xl bg-slate-50 border border-slate-200/70 flex flex-col justify-between">
                              <div className="text-[11.5px] font-bold text-slate-600">샤프 지수</div>
                              <div className="text-xl font-black text-sky-600 text-right">
                                <MobileRollingNumber
                                  value={selectedMix.sharpe}
                                  decimals={2}
                                />
                              </div>
                            </div>

                            <div className="h-full p-3 rounded-2xl bg-slate-50 border border-slate-200/70 flex flex-col justify-between">
                              <div className="text-[11.5px] font-bold text-slate-600">최대낙폭 (MDD)</div>
                              <div className="text-xl font-black text-blue-600 text-right">
                                <MobileRollingNumber
                                  value={selectedMix.mdd}
                                  decimals={2}
                                  suffix="%"
                                />
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="flex-1 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 flex items-center justify-center text-xs font-bold text-slate-400">
                            선택된 조합이 없습니다
                          </div>
                        )}
                      </div>
                    )}

                    {/* [2번 탭] 산점도차트 */}
                    {resultTab === 1 && (
                      <div className="h-full flex items-center justify-center">
                        <ScatterChartComponent
                          data={resultData}
                          xMode="vol"
                          selectedIdx={selectedIdx}
                          onSelectIdx={handleSelectMix}
                          hiddenTargetIndices={hiddenTargetIndices}
                          hiddenPairKeys={hiddenPairKeys}
                          targetCodes={analyzedTargetLabels}
                          compact
                        />
                      </div>
                    )}

                    {/* [3번 탭] 성과비교 (좌측 종목 고정 + 상하/좌우 분리 스크롤) */}
                    {resultTab === 2 && (
                      <div className="h-full flex flex-col rounded-xl border border-slate-200/80 overflow-hidden bg-white animate-fade-in">
                        {/* 상단 고정 헤더 */}
                        <div className="flex bg-slate-50 text-slate-500 border-b border-slate-200 text-xs shrink-0">
                          <div className="w-[132px] shrink-0 h-[36px] px-2 flex items-center justify-center font-bold border-r border-slate-200/80">
                            종목
                          </div>
                          <div
                            ref={tableHeaderScrollRef}
                            className="flex-1 min-w-0 overflow-hidden"
                          >
                            <div
                              className="flex items-center h-[36px]"
                              style={{ width: "364px" }}
                            >
                              <div className="w-[76px] shrink-0 px-1.5 text-center font-bold whitespace-nowrap">
                                비중
                              </div>
                              <div className="w-[96px] shrink-0 px-1.5 text-center font-bold whitespace-nowrap">
                                연평균 수익률
                              </div>
                              <div className="w-[96px] shrink-0 px-1.5 text-center font-bold whitespace-nowrap">
                                연환산 변동성
                              </div>
                              <div className="w-[96px] shrink-0 px-1.5 text-center font-bold whitespace-nowrap">
                                최대낙폭 (MDD)
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* 본문 영역 (상하 스크롤) */}
                        <div
                          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain mobile-hidden-scrollbar"
                          onScroll={() => setHoveredStockTooltip?.(null)}
                        >
                          {visibleMixEntries.length === 0 ? (
                            <div className="py-12 text-center text-xs font-bold text-slate-400">
                              선택된 프로파일 조합이 없습니다.
                            </div>
                          ) : (
                            <div className="flex items-start">
                              {/* 좌측 고정 종목명 컬럼 */}
                              <div className="w-[132px] shrink-0 border-r border-slate-100 divide-y divide-slate-100 bg-white">
                                {visibleMixEntries.map(({ row, idx }, visibleIdx) => {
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
                                    <div
                                      key={`mob-mix-name-${row.pairKey || "1-2"}-${row.w1}-${row.w2}`}
                                      data-stock-tooltip-trigger="true"
                                      onClick={(e) => {
                                        handleSelectMix(idx);
                                        if (!setHoveredStockTooltip) return;
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        if (isPair) {
                                          const i0 = indices[0];
                                          const i1 = indices[1];
                                          showMobileStockTooltip({
                                            pair: [
                                              {
                                                name: formatDisplayName(resultData.mixAssetNames?.[i0] || leftLabel),
                                                code: analyzedTargetCodes[i0] || "",
                                                isDom: Boolean(analyzedTargetDoms[i0]),
                                              },
                                              {
                                                name: formatDisplayName(resultData.mixAssetNames?.[i1] || rightLabel),
                                                code: analyzedTargetCodes[i1] || "",
                                                isDom: Boolean(analyzedTargetDoms[i1]),
                                              },
                                            ],
                                            top: rect.top,
                                            left: rect.left,
                                          });
                                        } else {
                                          showMobileStockTooltip({
                                            name: formatDisplayName(resultData.mixAssetNames?.[0] || leftLabel),
                                            code: analyzedTargetCodes[0] || "",
                                            isDomestic: Boolean(analyzedTargetDoms[0]),
                                            top: rect.top,
                                            left: rect.left,
                                          });
                                        }
                                      }}
                                      className={`h-[38px] px-2 flex items-center cursor-pointer transition-colors opacity-0 animate-row-fade stagger-${(visibleIdx % 9) + 1} ${
                                        active
                                          ? "bg-sky-50 font-extrabold text-sky-950"
                                          : "bg-white hover:bg-slate-50 text-slate-700"
                                      }`}
                                    >
                                      {isPair ? (
                                        <div className="w-full grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1 text-[11px] font-bold">
                                          <span className="truncate text-center" style={{ color: pairColor }} title={leftLabel}>
                                            {leftLabel}
                                          </span>
                                          <span className="text-slate-400">:</span>
                                          <span className="truncate text-center" style={{ color: pairColor }} title={rightLabel}>
                                            {rightLabel}
                                          </span>
                                        </div>
                                      ) : (
                                        <div className="w-full truncate text-center text-[11px] font-bold" style={{ color: pairColor }} title={leftLabel}>
                                          {leftLabel}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>

                              {/* 우측 가로 스크롤 컬럼 (비중 ~ 최대낙폭) */}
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
                                  style={{ width: "364px" }}
                                >
                                  {visibleMixEntries.map(({ row, idx }, visibleIdx) => {
                                    const active = idx === selectedIdx;
                                    const indices = row.pairIndices || [];
                                    const isPair = indices.length >= 2;
                                    const pairColor = pairColorMap[row.pairKey || "1-2"] || PAIR_COLOR_PALETTE[0];
                                    return (
                                      <div
                                        key={`mob-mix-val-${row.pairKey || "1-2"}-${row.w1}-${row.w2}`}
                                        onClick={() => handleSelectMix(idx)}
                                        className={`h-[38px] flex items-center text-xs cursor-pointer transition-colors opacity-0 animate-row-fade stagger-${(visibleIdx % 9) + 1} ${
                                          active
                                            ? "bg-sky-50 font-extrabold text-sky-950"
                                            : "hover:bg-slate-50 text-slate-700"
                                        }`}
                                      >
                                        <div className="w-[76px] shrink-0 px-1.5 text-center font-bold whitespace-nowrap text-[11px]" style={{ color: pairColor }}>
                                          {isPair ? `${row.w1} : ${row.w2}` : "100"}
                                        </div>
                                        <div
                                          className={`w-[96px] shrink-0 px-1.5 text-center font-bold whitespace-nowrap ${
                                            row.cagr >= 0 ? "text-rose-600" : "text-blue-600"
                                          }`}
                                        >
                                          {row.cagr > 0 ? `+${row.cagr}%` : `${row.cagr}%`}
                                        </div>
                                        <div className="w-[96px] shrink-0 px-1.5 text-center font-bold whitespace-nowrap">
                                          {row.volatility}%
                                        </div>
                                        <div className="w-[96px] shrink-0 px-1.5 text-center font-bold text-blue-600 whitespace-nowrap">
                                          {row.mdd}%
                                        </div>
                                      </div>
                                    );
                                  })}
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
