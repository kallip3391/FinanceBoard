"use client";

import { memo, useState, useEffect, useRef, useMemo, useCallback } from "react";
import { 
  TrendingUp, 
  TrendingDown, 
  Layers, 
  BarChart2, 
  RefreshCw,
  ArrowLeftRight
} from "lucide-react";
import {
  AreaChart,
  Area,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from "recharts";

// Recharts 차트 툴팁 등장/퇴장 부드러운 전환 래퍼
function SmoothRechartsTooltip({ active, payload, render }) {
  const [cachedPayload, setCachedPayload] = useState(null);
  const hasActive = Boolean(active && payload && payload.length > 0);

  if (hasActive && payload !== cachedPayload) {
    setCachedPayload(payload);
  }

  const displayPayload = hasActive ? payload : cachedPayload;
  if (!displayPayload || displayPayload.length === 0) return null;

  return (
    <div
      className={`transition-all duration-200 ease-out ${
        hasActive
          ? "opacity-100 translate-y-0 scale-100 animate-tooltip-in"
          : "opacity-0 translate-y-1.5 scale-95"
      }`}
    >
      {render(displayPayload)}
    </div>
  );
}

// 원 단위 정확한 금액 표기 헬퍼 (예: 256,123,456원)
const formatExactWon = (val) => {
  if (val == null || isNaN(val)) return "0원";
  return `${Math.round(val).toLocaleString()}원`;
};

// ── 상단 요약 카드 숫자 롤링 카운터 (직접 DOM 렌더링으로 리액트 부하 0%, 부드러운 롤링 전환) ──
function AnimatedRollingNumber({
  value,
  duration = 400,
  decimals = 0,
  showSign = false,
  prefix = "",
  suffix = "",
  formatFn,
  emptyText = "-",
  animateOnMount = false
}) {
  const spanRef = useRef(null);
  const prevValueRef = useRef(animateOnMount ? 0 : (value != null && !isNaN(value) ? Number(value) : null));
  const isFirstMountRef = useRef(true);

  // 값 포맷터 헬퍼
  const format = useCallback(
    (val) => {
      if (val == null || isNaN(val)) return emptyText;
      if (formatFn) return formatFn(val);
      let formattedNum = "";
      if (decimals > 0) {
        formattedNum = val.toLocaleString(undefined, {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals
        });
      } else {
        formattedNum = Math.round(val).toLocaleString();
      }
      const sign = showSign && val > 0 ? "+" : "";
      return `${sign}${prefix}${formattedNum}${suffix}`;
    },
    [emptyText, formatFn, decimals, showSign, prefix, suffix]
  );

  useEffect(() => {
    if (value == null || isNaN(value)) {
      if (spanRef.current) spanRef.current.textContent = emptyText;
      prevValueRef.current = null;
      return;
    }

    const endVal = Number(value);

    // 컴포넌트 첫 마운트 시 (animateOnMount가 true면 0부터 롤링, 아니면 즉시 최종값 표시)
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
    let animationFrame;

    const step = (timestamp) => {
      if (!startTime) startTime = timestamp;
      const progress = Math.min((timestamp - startTime) / duration, 1);
      // easeOutQuad: 초반부터 후반까지 균일하고 부드러운 감속 곡선 (단절감 없이 부드럽게 롤링)
      const easeProgress = 1 - (1 - progress) * (1 - progress);
      const current = startVal + (endVal - startVal) * easeProgress;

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
    return () => {
      if (animationFrame) cancelAnimationFrame(animationFrame);
    };
  }, [value, duration, animateOnMount, emptyText, format]);

  const initialNum = value != null && !isNaN(value) ? (animateOnMount ? 0 : Number(value)) : null;
  return <span ref={spanRef}>{format(initialNum)}</span>;
}

// ═════════════════════════════════════════════════════════════════════
// [우측] 백테스트 분석 결과 대시보드 컴포넌트 (React.memo 메모이제이션)
// 좌측의 검색어 타이핑, 비중 슬라이더 조절 시 불필요한 Recharts 대용량 SVG 재계산을 차단
// ═════════════════════════════════════════════════════════════════════
const YearOnlyTick = ({ x, y, payload, yearTickSet }) => {
  const label = yearTickSet[payload.value];
  if (!label) return null;
  return (
    <text x={x} y={y + 12} textAnchor="middle" fill="#94a3b8" fontSize={11} fontWeight={600}>
      {label}
    </text>
  );
};

const BacktestDashboard = memo(function BacktestDashboard({
  resultData,
  loading,
  benchmarks,
  executedConfig,
  isMounted,
  formatWon
}) {
  const [showBenchmarkAsset, setShowBenchmarkAsset] = useState(false);
  const summary = resultData?.summary;
  const chartSeries = useMemo(() => resultData?.chartSeries || [], [resultData?.chartSeries]);
  const lastChartPoint = chartSeries.length > 0 ? chartSeries[chartSeries.length - 1] : null;
  const annualReturns = resultData?.annualReturns || [];

  // X축 연도 첫 등장 데이터에만 YYYY 표시 (첫 번째 연도는 겹침 방지를 위해 제외)
  const yearTickSet = useMemo(() => {
    const seen = new Set();
    return chartSeries.reduce((acc, item) => {
      const fullYear = "20" + item.date.slice(0, 2); // YY → YYYY
      if (!seen.has(fullYear)) {
        seen.add(fullYear);
        if (seen.size > 1) {
          acc[item.date] = fullYear;
        }
      }
      return acc;
    }, {});
  }, [chartSeries]);

  return (
    <div className={`lg:col-span-8 xl:col-span-9 ${!resultData ? "flex flex-col" : "space-y-3 animate-fade-in"}`}>
      {!resultData ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-8 md:p-12 shadow-xs text-center flex flex-col items-center justify-center flex-1 w-full min-h-[580px] lg:min-h-[935px] lg:h-[935px] animate-card-entrance stagger-1">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 animate-fade-in">
              <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4 shadow-sm animate-pulse">
                <RefreshCw size={32} className="animate-spin text-indigo-600" />
              </div>
              <h3 className="text-lg md:text-xl font-black text-slate-900 tracking-tight mb-2">
                백테스트 시뮬레이션 분석 중...
              </h3>
              <p className="text-xs md:text-sm text-slate-500 max-w-md leading-relaxed">
                과거 주가 시세, 환율 시계열 데이터 및 리밸런싱 로직을 계산하고 있습니다.
              </p>
            </div>
          ) : (
            <>
              <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4 shadow-2xs">
                <Layers size={32} className="stroke-[2.2]" />
              </div>
              <h3 className="text-lg md:text-xl font-black text-slate-900 tracking-tight mb-2">
                포트폴리오를 구성하고 백테스트를 실행해보세요
              </h3>
              <p className="text-xs md:text-sm text-slate-500 max-w-md leading-relaxed mb-8">
                실제 일별 주가 시세와 원/달러 환율 시계열 데이터를 바탕으로 자산 성장 추이, MDD, 샤프지수 및 벤치마크(S&amp;P 500, 나스닥 100) 비교 분석을 제공합니다.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full max-w-2xl text-left">
                <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/70 space-y-1.5 opacity-0 animate-feed-lift stagger-1 hover:-translate-y-0.5 hover:border-indigo-200/80 transition-all">
                  <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 text-xs font-black flex items-center justify-center">1</div>
                  <h4 className="text-xs font-bold text-slate-800">종목 추가</h4>
                  <p className="text-[11px] text-slate-500 leading-normal">
                    좌측 검색창에서 종목을 검색하거나 &apos;내 보유자산 불러오기&apos;를 클릭하세요.
                  </p>
                </div>
                <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/70 space-y-1.5 opacity-0 animate-feed-lift stagger-2 hover:-translate-y-0.5 hover:border-indigo-200/80 transition-all">
                  <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 text-xs font-black flex items-center justify-center">2</div>
                  <h4 className="text-xs font-bold text-slate-800">비중 설정</h4>
                  <p className="text-[11px] text-slate-500 leading-normal">
                    슬라이더나 숫자로 비중을 조절하여 총합 100%를 맞추세요. (균등 배분 지원)
                  </p>
                </div>
                <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/70 space-y-1.5 opacity-0 animate-feed-lift stagger-3 hover:-translate-y-0.5 hover:border-indigo-200/80 transition-all">
                  <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 text-xs font-black flex items-center justify-center">3</div>
                  <h4 className="text-xs font-bold text-slate-800">백테스트 실행</h4>
                  <p className="text-[11px] text-slate-500 leading-normal">
                    투자금, 적립금, 기간 설정 후 &apos;🚀 백테스트 실행하기&apos;를 누르면 결과가 출력됩니다.
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        <>
          {/* ──────────────────────────────────────────────────────── */}
          {/* 상단 4대 성과 지표 KPI 카드                              */}
          {/* ──────────────────────────────────────────────────────── */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            
            {/* ① 최종 자산 (누적수익률) */}
            <div className="bg-white rounded-2xl border border-slate-200/80 py-3 px-4 shadow-xs flex flex-col justify-between hover:border-slate-300 transition-colors h-[162px] min-h-[162px] max-h-[162px] shrink-0 animate-card-entrance relative hover:z-30">
              <div>
                <div className="flex items-center justify-between text-slate-500 mb-1">
                  <span className="text-xs font-bold text-slate-600 tracking-tight">① 최종 자산 (누적수익률)</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-600 border border-indigo-200/80">
                    원화 합산
                  </span>
                </div>
                <div className="text-right">
                  <div className="relative group inline-block cursor-help">
                    <div className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight leading-tight hover:text-indigo-600 transition-colors">
                      <AnimatedRollingNumber
                        value={summary?.finalValue ?? summary?.finalBalance}
                        formatFn={(val) => formatExactWon(val)}
                      />
                    </div>
                    {/* 마우스 호버 시 나타나는 환차익 다크 글래스모피즘 툴팁 */}
                    <div className="absolute right-0 bottom-full mb-2 flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/95 text-white text-xs font-bold shadow-2xl backdrop-blur-md border border-slate-700/80 pointer-events-none z-50 whitespace-nowrap opacity-0 invisible translate-y-1.5 scale-95 group-hover:opacity-100 group-hover:visible group-hover:translate-y-0 group-hover:scale-100 transition-all duration-200 ease-out">
                      <span className="text-indigo-400">환차익 :</span>
                      <span className="text-white font-black">
                        ${summary?.fxProfitUsd !== undefined ? Math.abs(summary.fxProfitUsd).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00"}
                      </span>
                      <span className="text-indigo-300">
                        [{(summary?.fxImpactPct ?? 0) >= 0 ? `+${summary?.fxImpactPct ?? 0}%` : `${summary?.fxImpactPct ?? 0}%`}]
                      </span>
                      {/* 하단 툴팁 화살표 */}
                      <div className="absolute top-full right-6 -mt-[1px] w-0 h-0 border-x-4 border-x-transparent border-t-[5px] border-t-slate-900/95" />
                    </div>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 mt-0.5">
                    <span className="text-[11px] font-bold text-slate-700">
                      원금 : <strong className="text-indigo-600 font-bold tabular-nums">
                        <AnimatedRollingNumber
                          value={summary?.investedCapital}
                          formatFn={(val) => formatExactWon(val)}
                        />
                      </strong>
                    </span>
                    <div className={`text-xs sm:text-sm font-bold tracking-tight shrink-0 ${(summary?.totalReturnRate ?? summary?.totalReturn ?? 0) >= 0 ? "text-rose-500" : "text-blue-500"}`}>
                      (
                      <AnimatedRollingNumber
                        value={summary?.totalReturnRate ?? summary?.totalReturn}
                        decimals={1}
                        showSign={true}
                        suffix="%"
                      />
                      )
                    </div>
                  </div>
                </div>
              </div>

              {/* 하단 국내 / 해외 (원화·외화 세로 배치) */}
              <div className="mt-1.5 pt-1.5 border-t border-slate-100 min-h-[46px] flex flex-col justify-center text-[11px] text-slate-700 font-medium leading-tight space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-700 shrink-0">국내:</span>
                  <strong className="text-blue-600 font-bold text-right tabular-nums">
                    <AnimatedRollingNumber
                      value={summary?.domesticWon ?? 0}
                      formatFn={(val) => formatExactWon(val)}
                    />
                  </strong>
                </div>
                <div className="relative group flex items-start justify-between gap-2 w-full cursor-help">
                  <span className="font-bold text-slate-700 shrink-0 hover:text-slate-900 transition-colors">해외:</span>
                  <div className="flex flex-col items-end text-right tabular-nums transition-colors">
                    <strong className="text-amber-500 font-bold">
                      <AnimatedRollingNumber
                        value={summary?.foreignWon ?? 0}
                        formatFn={(val) => formatExactWon(val)}
                      />
                    </strong>
                    <span className="text-[10px] text-amber-500 font-semibold">
                      <AnimatedRollingNumber
                        value={summary?.foreignUsd}
                        formatFn={(val) => val != null ? `($${Math.round(val).toLocaleString()})` : "($0)"}
                      />
                    </span>
                  </div>
                  {/* 마우스 호버 시 나타나는 환차익 다크 글래스모피즘 툴팁 */}
                  <div className="absolute left-0 bottom-full mb-2 flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/95 text-white text-xs font-bold shadow-2xl backdrop-blur-md border border-slate-700/80 pointer-events-none z-50 whitespace-nowrap opacity-0 invisible translate-y-1.5 scale-95 group-hover:opacity-100 group-hover:visible group-hover:translate-y-0 group-hover:scale-100 transition-all duration-200 ease-out">
                    <span className="text-indigo-400">환차익 :</span>
                    <span className="text-white font-black">
                      ${summary?.fxProfitUsd !== undefined ? Math.abs(summary.fxProfitUsd).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00"}
                    </span>
                    <span className="text-indigo-300">
                      [{(summary?.fxImpactPct ?? 0) >= 0 ? `+${summary?.fxImpactPct ?? 0}%` : `${summary?.fxImpactPct ?? 0}%`}]
                    </span>
                    {/* 하단 툴팁 화살표 */}
                    <div className="absolute top-full left-6 -mt-[1px] w-0 h-0 border-x-4 border-x-transparent border-t-[5px] border-t-slate-900/95" />
                  </div>
                </div>
              </div>
            </div>

            {/* ② 최대 낙폭 (MDD) */}
            <div className="bg-white rounded-2xl border border-slate-200/80 py-3.5 px-4 shadow-xs flex flex-col justify-between hover:border-slate-300 transition-colors h-[162px] min-h-[162px] max-h-[162px] shrink-0 animate-card-entrance stagger-1 relative hover:z-30">
              <div>
                <div className="flex items-center justify-between text-slate-500 mb-1.5">
                  <span className="text-xs font-bold text-slate-600 tracking-tight">② 최대 낙폭 (MDD)</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-600 border border-blue-200/80">
                    하방 방어력
                  </span>
                </div>
                <div className="text-right">
                  <div className="text-xl sm:text-2xl font-black text-blue-600 tracking-tight leading-tight">
                    <AnimatedRollingNumber
                      value={summary?.maxDrawdown}
                      decimals={1}
                      suffix="%"
                      emptyText="-"
                    />
                  </div>
                </div>
              </div>

              <div className="mt-2.5 pt-2 border-t border-slate-100 h-[46px] flex items-center justify-between text-xs font-semibold text-slate-700">
                <span className="text-slate-500 font-medium">비교지수</span>
                <div className="flex flex-col items-end space-y-1">
                  <div className="flex items-center justify-end gap-2 text-[11px] leading-tight">
                    <span className={`w-[58px] font-bold transition-colors ${benchmarks.includes("SPY") ? "text-slate-800" : "text-slate-400"}`}>
                      S&P500
                    </span>
                    <span 
                      key={benchmarks.includes("SPY") ? "spy-on" : "spy-off"}
                      className={`w-12 text-right font-bold transition-colors ${benchmarks.includes("SPY") && summary?.spyDrawdown !== undefined && summary?.spyDrawdown !== null ? "text-blue-600" : "text-slate-300 font-normal"}`}
                    >
                      {benchmarks.includes("SPY") && summary?.spyDrawdown !== undefined && summary?.spyDrawdown !== null ? (
                        <AnimatedRollingNumber
                          value={summary?.spyDrawdown}
                          decimals={1}
                          suffix="%"
                        />
                      ) : "-"}
                    </span>
                  </div>
                  <div className="flex items-center justify-end gap-2 text-[11px] leading-tight">
                    <span className={`w-[58px] font-bold transition-colors ${benchmarks.includes("QQQ") ? "text-slate-800" : "text-slate-400"}`}>
                      나스닥 100
                    </span>
                    <span 
                      key={benchmarks.includes("QQQ") ? "qqq-on" : "qqq-off"}
                      className={`w-12 text-right font-bold transition-colors ${benchmarks.includes("QQQ") && summary?.qqqDrawdown !== undefined && summary?.qqqDrawdown !== null ? "text-blue-600" : "text-slate-300 font-normal"}`}
                    >
                      {benchmarks.includes("QQQ") && summary?.qqqDrawdown !== undefined && summary?.qqqDrawdown !== null ? (
                        <AnimatedRollingNumber
                          value={summary?.qqqDrawdown}
                          decimals={1}
                          suffix="%"
                        />
                      ) : "-"}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* ③ 샤프 지수 (Sharpe Ratio) */}
            <div className="bg-white rounded-2xl border border-slate-200/80 py-3.5 px-4 shadow-xs flex flex-col justify-between hover:border-slate-300 transition-colors h-[162px] min-h-[162px] max-h-[162px] shrink-0 animate-card-entrance stagger-2 relative hover:z-30">
              <div>
                <div className="flex items-center justify-between text-slate-500 mb-1.5">
                  <span className="text-xs font-bold text-slate-600 tracking-tight">③ 샤프 지수 (Sharpe)</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200/80">
                    수익 가성비
                  </span>
                </div>
                <div className="text-right">
                  <div className="relative group inline-block cursor-help">
                    <div className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight leading-tight hover:text-emerald-600 transition-colors">
                      <AnimatedRollingNumber
                        value={summary?.sharpeRatio}
                        decimals={2}
                        emptyText="-"
                      />
                    </div>
                    {/* 마우스 호버 시 나타나는 샤프 지수 다크 글래스모피즘 툴팁 */}
                    <div className="absolute right-0 bottom-full mb-2 flex flex-col gap-1.5 p-3 rounded-xl bg-slate-900/95 text-white text-[11px] shadow-2xl backdrop-blur-md border border-slate-700/80 pointer-events-none z-50 whitespace-nowrap opacity-0 invisible translate-y-1.5 scale-95 group-hover:opacity-100 group-hover:visible group-hover:translate-y-0 group-hover:scale-100 transition-all duration-200 ease-out text-left">
                      <div className="flex items-center gap-1.5 font-bold text-emerald-400">
                        <span>💡 샤프 지수 (Sharpe Ratio)</span>
                      </div>
                      <p className="text-slate-200 font-medium text-xs">
                        위험을 감수한 대가로 수익을 얼마나 챙겼는가?
                      </p>
                      <div className="text-[10.5px] text-slate-300 border-t border-slate-700/60 pt-2 mt-0.5 flex flex-col space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-emerald-400 font-bold">•</span>
                          <span>1.0 미만 (보통) : 위험 감수 대비 수익률이 낮음</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-emerald-400 font-bold">•</span>
                          <span>1.0 ~ 1.5 (우수) : 금융 시장에서 인정하는 양호하고 탄탄한 투자 전략</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-emerald-400 font-bold">•</span>
                          <span>1.5 ~ 2.0 (매우 우수): 변동성을 잘 통제하면서 높은 수익달성</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-emerald-400 font-bold">•</span>
                          <span>2.0 이상 (최우수): 글로벌 탑티어 헤지펀드 수준의 탁월한 리스크관리</span>
                        </div>
                      </div>
                      {/* 하단 툴팁 화살표 */}
                      <div className="absolute top-full right-6 -mt-[1px] w-0 h-0 border-x-4 border-x-transparent border-t-[5px] border-t-slate-900/95" />
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-2.5 pt-2 border-t border-slate-100 h-[46px] flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">성과 평가</span>
                <span className="font-bold text-emerald-600 bg-emerald-50/80 px-2.5 py-0.5 rounded-md text-xs border border-emerald-200/60">
                  {summary?.sharpeRatio >= 1.5 ? "매우 우수 (Very Good)" : summary?.sharpeRatio >= 1.0 ? "우수 (Good)" : "보통 (Moderate)"}
                </span>
              </div>
            </div>

            {/* ④ 벤치마크 상관계수 (r) <-> ⑤ 벤치마크 최종자산 전환 카드 */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => setShowBenchmarkAsset((prev) => !prev)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setShowBenchmarkAsset((prev) => !prev);
                }
              }}
              className="bg-white rounded-2xl border border-slate-200/80 py-3.5 px-3.5 sm:px-4 shadow-xs flex flex-col justify-between hover:border-slate-300 transition-all h-[162px] min-h-[162px] max-h-[162px] shrink-0 animate-card-entrance stagger-3 relative hover:z-30 cursor-pointer active:scale-[0.99] select-none"
            >
              <div>
                <div className="flex items-center justify-between text-slate-500 mb-1 gap-1.5">
                  <span
                    key={showBenchmarkAsset ? "desk-bench-title-asset" : "desk-bench-title-corr"}
                    className="text-xs font-bold text-slate-600 tracking-tight truncate animate-header-switch"
                  >
                    {showBenchmarkAsset ? "⑤ 벤치마크 최종자산" : "④ 벤치마크 상관계수 (r)"}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      key={showBenchmarkAsset ? "desk-bench-pill-asset" : "desk-bench-pill-corr"}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200/80 animate-header-switch"
                    >
                      {showBenchmarkAsset ? "원화 합산" : "지수 추종도"}
                    </span>
                    <span className="w-5 h-5 rounded-md bg-purple-50 text-purple-600 border border-purple-200/70 flex items-center justify-center">
                      <ArrowLeftRight size={11} strokeWidth={2.4} />
                    </span>
                  </div>
                </div>

                <div className="relative group w-full">
                  <div className="w-full space-y-0.5 tabular-nums">
                    {/* S&P500 */}
                    <div className="h-[27px] flex items-start justify-between gap-2">
                      <span className={`text-xs sm:text-sm font-bold transition-colors shrink-0 ${benchmarks.includes("SPY") ? "text-purple-950" : "text-slate-400"}`}>
                        S&amp;P500
                      </span>
                      {!showBenchmarkAsset ? (
                        <span
                          key={benchmarks.includes("SPY") ? "desk-spy-corr-on" : "desk-spy-corr-off"}
                          className={`text-right text-base sm:text-lg font-black leading-[1.15] transition-colors animate-header-switch ${benchmarks.includes("SPY") && summary?.rSpy !== undefined && summary?.rSpy !== null ? "text-purple-700" : "text-slate-300 font-normal"}`}
                        >
                          {benchmarks.includes("SPY") && summary?.rSpy !== undefined && summary?.rSpy !== null ? (
                            <AnimatedRollingNumber
                              value={summary?.rSpy}
                              decimals={2}
                              duration={550}
                              animateOnMount={true}
                            />
                          ) : "-"}
                        </span>
                      ) : benchmarks.includes("SPY") && lastChartPoint?.spy != null ? (
                        <div key="desk-spy-asset" className="text-right min-w-0 leading-[1.15] animate-header-switch">
                          <div className="text-xs sm:text-[13px] font-black text-purple-700 truncate">
                            <AnimatedRollingNumber
                              value={lastChartPoint.spy}
                              formatFn={(val) => formatExactWon(val)}
                              duration={550}
                              animateOnMount={true}
                            />
                          </div>
                          <div className={`text-[10px] font-extrabold ${(summary?.spyTotalReturn ?? 0) >= 0 ? "text-rose-500" : "text-blue-500"}`}>
                            (
                            <AnimatedRollingNumber
                              value={summary?.spyTotalReturn ?? 0}
                              decimals={1}
                              showSign={true}
                              suffix="%"
                              duration={550}
                              animateOnMount={true}
                            />
                            )
                          </div>
                        </div>
                      ) : (
                        <span key="desk-spy-asset-empty" className="text-base sm:text-lg font-normal text-slate-300 leading-[1.15] animate-header-switch">-</span>
                      )}
                    </div>

                    {/* 나스닥100 */}
                    <div className="h-[27px] flex items-start justify-between gap-2">
                      <span className={`text-xs sm:text-sm font-bold transition-colors shrink-0 ${benchmarks.includes("QQQ") ? "text-purple-950" : "text-slate-400"}`}>
                        나스닥100
                      </span>
                      {!showBenchmarkAsset ? (
                        <span
                          key={benchmarks.includes("QQQ") ? "desk-qqq-corr-on" : "desk-qqq-corr-off"}
                          className={`text-right text-base sm:text-lg font-black leading-[1.15] transition-colors animate-header-switch ${benchmarks.includes("QQQ") && summary?.rQqq !== undefined && summary?.rQqq !== null ? "text-purple-700" : "text-slate-300 font-normal"}`}
                        >
                          {benchmarks.includes("QQQ") && summary?.rQqq !== undefined && summary?.rQqq !== null ? (
                            <AnimatedRollingNumber
                              value={summary?.rQqq}
                              decimals={2}
                              duration={550}
                              animateOnMount={true}
                            />
                          ) : "-"}
                        </span>
                      ) : benchmarks.includes("QQQ") && lastChartPoint?.qqq != null ? (
                        <div key="desk-qqq-asset" className="text-right min-w-0 leading-[1.15] animate-header-switch">
                          <div className="text-xs sm:text-[13px] font-black text-purple-700 truncate">
                            <AnimatedRollingNumber
                              value={lastChartPoint.qqq}
                              formatFn={(val) => formatExactWon(val)}
                              duration={550}
                              animateOnMount={true}
                            />
                          </div>
                          <div className={`text-[10px] font-extrabold ${(summary?.qqqTotalReturn ?? 0) >= 0 ? "text-rose-500" : "text-blue-500"}`}>
                            (
                            <AnimatedRollingNumber
                              value={summary?.qqqTotalReturn ?? 0}
                              decimals={1}
                              showSign={true}
                              suffix="%"
                              duration={550}
                              animateOnMount={true}
                            />
                            )
                          </div>
                        </div>
                      ) : (
                        <span key="desk-qqq-asset-empty" className="text-base sm:text-lg font-normal text-slate-300 leading-[1.15] animate-header-switch">-</span>
                      )}
                    </div>
                  </div>

                  {/* 마우스 호버 시 나타나는 벤치마크 상관계수 다크 글래스모피즘 툴팁 */}
                  {!showBenchmarkAsset && (
                    <div className="absolute right-0 bottom-full mb-2 flex flex-col gap-1.5 p-3 rounded-xl bg-slate-900/95 text-white text-[11px] shadow-2xl backdrop-blur-md border border-slate-700/80 pointer-events-none z-50 whitespace-nowrap opacity-0 invisible translate-y-1.5 scale-95 group-hover:opacity-100 group-hover:visible group-hover:translate-y-0 group-hover:scale-100 transition-all duration-200 ease-out text-left">
                      <div className="flex items-center gap-1.5 font-bold text-purple-300">
                        <span>💡 벤치마크 상관계수 (Correlation, r)</span>
                      </div>
                      <p className="text-slate-200 font-medium text-xs">
                        지수(S&amp;P 500, 나스닥 100)와 얼마나 유사한가
                      </p>
                      <div className="text-[10.5px] text-slate-300 border-t border-slate-700/60 pt-2 mt-0.5 flex flex-col space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-purple-400 font-bold">•</span>
                          <span>0.80 ~ 1.00 (지수 밀착형) : 지수와 대부분 동일한 형태로 움직임</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-purple-400 font-bold">•</span>
                          <span>0.50 ~ 0.79 (지수 추종형) : 지수 상승,하락을 적절히 추종</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-purple-400 font-bold">•</span>
                          <span>0.50 미만 : 지수와 유사성이 낮음</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-purple-400 font-bold">•</span>
                          <span>0 이하 : 지수와 반대성향</span>
                        </div>
                      </div>
                      {/* 하단 툴팁 화살표 */}
                      <div className="absolute top-full right-6 -mt-[1px] w-0 h-0 border-x-4 border-x-transparent border-t-[5px] border-t-slate-900/95" />
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-1.5 pt-2 border-t border-slate-100 h-[46px] flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">분산 효과</span>
                <span 
                  key={`badge-${(summary?.rSpy ?? 1) >= 0.8 ? "tight" : (summary?.rSpy ?? 1) >= 0.5 ? "follow" : (summary?.rSpy ?? 1) > 0 ? "div" : "opp"}`}
                  className="font-bold text-purple-700 bg-purple-50/80 px-2.5 py-0.5 rounded-md text-xs border border-purple-200/60"
                >
                  {(summary?.rSpy ?? 1) >= 0.8 ? "지수 밀착형" : (summary?.rSpy ?? 1) >= 0.5 ? "지수 추종형" : (summary?.rSpy ?? 1) > 0 ? "우수한 리스크 분산" : "지수 반대 성향"}
                </span>
              </div>
            </div>

          </div>

          {/* ──────────────────────────────────────────────────────── */}
          {/* 중앙 메인 자산 성장 추이 & MDD 수중 차트                */}
          {/* ──────────────────────────────────────────────────────── */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 md:p-6 shadow-xs space-y-4 lg:h-[485px] flex flex-col justify-between animate-card-entrance stagger-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-black text-slate-900 tracking-tight flex items-center gap-2">
                  <TrendingUp size={18} className="text-emerald-600" />
                  자산 성장 추이
                  <span className="text-xs font-normal text-slate-400">
                    (초기 {(executedConfig?.initialAmount ?? 10000000).toLocaleString()}원 + 월 {(executedConfig?.monthlyContribution ?? 500000).toLocaleString()}원 적립)
                  </span>
                </h3>
              </div>

              {/* 범례 표시 */}
              <div className="flex items-center gap-3 text-xs font-semibold text-slate-500 flex-wrap">
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-1.5 bg-emerald-500 rounded-sm" /> 내 포트폴리오
                </span>
                {benchmarks.includes("SPY") && (
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-1.5 bg-red-500 rounded-sm" /> S&P 500
                  </span>
                )}
                {benchmarks.includes("QQQ") && (
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-1.5 bg-yellow-500 rounded-sm" /> 나스닥 100
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <span className="w-3.5 border-t-2 border-dashed border-slate-400" /> 총 투입원금
                </span>
              </div>
            </div>

            {/* 자산 성장 라인/영역 차트 */}
            <div className="h-[270px] lg:h-[285px] w-full relative">
              {loading && (
                <div className="absolute inset-0 bg-white/60 backdrop-blur-[1px] flex items-center justify-center z-10 rounded-xl">
                  <RefreshCw size={24} className="text-indigo-600 animate-spin" />
                </div>
              )}
              {isMounted && chartSeries.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartSeries} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorPort" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                    <XAxis dataKey="date" tick={<YearOnlyTick yearTickSet={yearTickSet} />} interval={0} axisLine={{ stroke: "#e2e8f0" }} tickLine={false} height={24} />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#94a3b8" }}
                      axisLine={{ stroke: "#e2e8f0" }}
                      tickLine={false}
                      tickFormatter={(v) => formatWon(v).replace("₩", "")}
                    />
                    <Tooltip
                      animationDuration={180}
                      wrapperStyle={{ transition: "transform 180ms ease-out, opacity 200ms ease-out, visibility 200ms ease-out" }}
                      content={({ active, payload }) => (
                        <SmoothRechartsTooltip
                          active={active}
                          payload={payload}
                          render={(pl) => {
                            const p = pl[0].payload;
                            return (
                              <div className="bg-white/95 backdrop-blur-md p-3 rounded-xl border border-slate-200 shadow-xl text-xs space-y-1">
                                <p className="font-bold text-slate-700 border-b border-slate-100 pb-1">{p.fullDate} (환율 {Number(p.fxRate).toFixed(1)}원)</p>
                                <p className="text-emerald-600 font-black text-sm">내 포트폴리오: {Math.round(p.portfolio).toLocaleString()}원</p>
                                {benchmarks.includes("SPY") && (
                                  <div className="flex text-red-600 font-bold">
                                    <span className="w-[62px] shrink-0">S&P 500</span>
                                    <span>: {Math.round(p.spy).toLocaleString()}원</span>
                                  </div>
                                )}
                                {benchmarks.includes("QQQ") && (
                                  <div className="flex text-yellow-600 font-bold">
                                    <span className="w-[62px] shrink-0">나스닥 100</span>
                                    <span>: {Math.round(p.qqq).toLocaleString()}원</span>
                                  </div>
                                )}
                                <p className="text-slate-400 font-semibold border-t border-slate-100 pt-1">
                                  총 투입원금: {Math.round(p.invested).toLocaleString()}원 (낙폭: {p.drawdown}%)
                                </p>
                              </div>
                            );
                          }}
                        />
                      )}
                    />
                    {/* S&P 500 (원화 환산) */}
                    {benchmarks.includes("SPY") && (
                      <Line
                        key={`spy-${executedConfig?.executedAt || 'init'}`}
                        type="monotone"
                        dataKey="spy"
                        stroke="#ef4444"
                        strokeWidth={2}
                        dot={false}
                        animationDuration={1000}
                        animationEasing="ease-out"
                      />
                    )}
                    {/* 나스닥 100 */}
                    {benchmarks.includes("QQQ") && (
                      <Line
                        key={`qqq-${executedConfig?.executedAt || 'init'}`}
                        type="monotone"
                        dataKey="qqq"
                        stroke="#eab308"
                        strokeWidth={2}
                        dot={false}
                        animationDuration={1000}
                        animationEasing="ease-out"
                      />
                    )}
                    {/* 내 포트폴리오 */}
                    <Area key={`port-${executedConfig?.executedAt || 'init'}`} type="monotone" dataKey="portfolio" stroke="#10b981" strokeWidth={2.5} fillOpacity={1} fill="url(#colorPort)" animationDuration={1000} animationEasing="ease-out" />
                    {/* 총 투입원금 선 (초기투자금 + 월적립금 누적, 차트 톤과 어울리는 부드러운 회색 점선) */}
                    <Line
                      key={`inv-${executedConfig?.executedAt || 'init'}`}
                      type="stepAfter"
                      dataKey="invested"
                      stroke="#94a3b8"
                      strokeWidth={1.75}
                      strokeDasharray="4 4"
                      dot={false}
                      animationDuration={900}
                      animationEasing="ease-out"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full w-full flex items-center justify-center text-slate-400 text-xs font-medium">
                  표시할 차트 데이터가 없습니다.
                </div>
              )}
            </div>

            {/* 하단 수중 낙폭 (MDD Underwater) 차트 */}
            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <TrendingDown size={14} className="text-rose-500" />
                  낙폭 차트 (Drawdown MDD %)
                </span>
                <span className="text-[10px] text-slate-400">역사적 고점 대비 하락 깊이 및 회복 궤적</span>
              </div>
              <div className="h-[55px] w-full relative">
                {loading && (
                  <div className="absolute inset-0 bg-white/60 backdrop-blur-[1px] flex items-center justify-center z-10 rounded-lg">
                    <RefreshCw size={18} className="text-rose-500 animate-spin" />
                  </div>
                )}
                {isMounted && chartSeries.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartSeries} margin={{ top: 5, right: 10, left: 10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f8fafc" vertical={false} />
                      <XAxis dataKey="date" hide />
                      <YAxis domain={["dataMin", 0]} tick={{ fontSize: 9, fill: "#94a3b8" }} tickFormatter={(v) => `${v}%`} axisLine={false} tickLine={false} />
                      <Tooltip
                        animationDuration={180}
                        wrapperStyle={{ transition: "transform 180ms ease-out, opacity 200ms ease-out, visibility 200ms ease-out" }}
                        formatter={(val) => [`${val}%`, "낙폭"]}
                        labelFormatter={(lbl) => `일자: ${lbl}`}
                        contentStyle={{ fontSize: 11, borderRadius: 8 }}
                      />
                      <Area key={`dd-${executedConfig?.executedAt || 'init'}`} type="monotone" dataKey="drawdown" stroke="#f43f5e" strokeWidth={1.2} fill="#ffe4e6" fillOpacity={0.6} dot={false} animationDuration={900} animationEasing="ease-out" />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : null}
              </div>
            </div>
          </div>

          {/* ──────────────────────────────────────────────────────── */}
          {/* 연도별 수익률 비교 바 차트 (메인 차트 너비와 동일하게 확장)*/}
          {/* ──────────────────────────────────────────────────────── */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 md:p-6 shadow-xs w-full lg:h-[264px] flex flex-col justify-between animate-card-entrance stagger-5">
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                <h4 className="text-sm md:text-base font-black text-slate-900 tracking-tight flex items-center gap-1.5">
                  <BarChart2 size={18} className="text-indigo-600" />
                  연도별 수익률 비교 (Annual Returns)
                </h4>
                <div className="flex items-center gap-3 text-xs font-bold">
                  <span className="flex items-center gap-1.5 text-emerald-600">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> 포트폴리오
                  </span>
                  {benchmarks.includes("SPY") && (
                    <span className="flex items-center gap-1.5 text-red-600">
                      <span className="w-2.5 h-2.5 rounded-xs bg-red-500" /> S&P 500
                    </span>
                  )}
                  {benchmarks.includes("QQQ") && (
                    <span className="flex items-center gap-1.5 text-yellow-600">
                      <span className="w-2.5 h-2.5 rounded-xs bg-yellow-500" /> 나스닥 100
                    </span>
                  )}
                </div>
              </div>

              <div className="h-[155px] lg:h-[165px] w-full mt-1">
                {isMounted && annualReturns.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%" minHeight={140}>
                    <BarChart
                      key={annualReturns.map(r => r.year).join("-")}
                      data={annualReturns}
                      margin={{ top: 10, right: 15, left: -10, bottom: 0 }}
                      maxBarSize={48}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                      <XAxis dataKey="year" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={{ stroke: "#e2e8f0" }} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} tickFormatter={(v) => `${v}%`} />
                      <Tooltip
                        animationDuration={180}
                        wrapperStyle={{ transition: "transform 180ms ease-out, opacity 200ms ease-out, visibility 200ms ease-out" }}
                        content={({ active, payload }) => (
                          <SmoothRechartsTooltip
                            active={active}
                            payload={payload}
                            render={(pl) => {
                              const d = pl[0].payload;
                              return (
                                <div className="bg-white/95 backdrop-blur-md p-2.5 rounded-xl border border-slate-200 shadow-xl text-xs space-y-1">
                                  <p className="font-bold text-slate-700">{d.year}년 연간 수익률</p>
                                  <p className="text-emerald-600 font-bold">내 포트폴리오: {d.portfolio > 0 ? `+${d.portfolio}%` : `${d.portfolio}%`}</p>
                                  {benchmarks.includes("SPY") && (
                                    <p className="text-red-600 font-medium">S&P 500: {d.spy > 0 ? `+${d.spy}%` : `${d.spy}%`}</p>
                                  )}
                                  {benchmarks.includes("QQQ") && (
                                    <p className="text-yellow-600 font-medium">나스닥 100: {d.qqq > 0 ? `+${d.qqq}%` : `${d.qqq}%`}</p>
                                  )}
                                </div>
                              );
                            }}
                          />
                        )}
                        cursor={{ fill: "#f1f5f9", radius: 4 }}
                      />
                      <Bar dataKey="portfolio" fill="#10b981" radius={[4, 4, 0, 0]} animationBegin={0} animationDuration={600} animationEasing="ease-out" />
                      {benchmarks.includes("SPY") && (
                        <Bar dataKey="spy" fill="#ef4444" radius={[4, 4, 0, 0]} animationBegin={100} animationDuration={600} animationEasing="ease-out" />
                      )}
                      {benchmarks.includes("QQQ") && (
                        <Bar dataKey="qqq" fill="#eab308" radius={[4, 4, 0, 0]} animationBegin={200} animationDuration={600} animationEasing="ease-out" />
                      )}
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full w-full flex items-center justify-center text-slate-400 text-xs">
                    연도별 데이터가 없습니다.
                  </div>
                )}
              </div>
            </div>

          </div>
        </>
      )}
    </div>
  );
});

export default BacktestDashboard;
