"use client";

import dynamic from "next/dynamic";
import { useAppNavigation } from "@/contexts/NavigationContext";

const HoldingsPage = dynamic(() => import("./holdings/page"));
const TradingPage = dynamic(() => import("./transactions/trading/page"));
const DividendsTxPage = dynamic(() => import("./transactions/dividends/page"));
const DividendsPage = dynamic(() => import("./dividends/page"));
const TradesPage = dynamic(() => import("./trades/page"));
const BacktestPage = dynamic(() => import("./backtest/page"));
const VolatilityPage = dynamic(() => import("./volatility/page"));
const RiskReturnPage = dynamic(() => import("./risk-return/page"));

export default function Home() {
  const { activePath } = useAppNavigation();

  switch (activePath) {
    case "/transactions/trading":
      return <TradingPage />;
    case "/transactions/dividends":
      return <DividendsTxPage />;
    case "/dividends":
      return <DividendsPage />;
    case "/trades":
      return <TradesPage />;
    case "/backtest":
      return <BacktestPage />;
    case "/volatility":
      return <VolatilityPage />;
    case "/risk-return":
      return <RiskReturnPage />;
    case "/holdings":
    default:
      return <HoldingsPage />;
  }
}
