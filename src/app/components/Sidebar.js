"use client";

import { useState, useEffect } from "react";
import { useAppNavigation } from "@/contexts/NavigationContext";
import { LayoutDashboard, List, TrendingUp, X, ChevronDown, ChevronRight, Sprout, ArrowLeftRight, Coins, Briefcase, Activity, LineChart, Layers, Compass } from "lucide-react";

export default function Sidebar({ isOpen, onClose }) {
  const { activePath: pathname, navigate } = useAppNavigation();
  const [isTransactionsOpen, setIsTransactionsOpen] = useState(false);
  const [isSettlementOpen, setIsSettlementOpen] = useState(false);
  const [isAnalysisOpen, setIsAnalysisOpen] = useState(false);

  useEffect(() => {
    if (pathname.startsWith('/transactions')) {
      setTimeout(() => setIsTransactionsOpen(true), 0);
    }
    if (pathname === '/dividends' || pathname.startsWith('/trades') || pathname.startsWith('/settlement')) {
      setTimeout(() => setIsSettlementOpen(true), 0);
    }
    if (pathname.startsWith('/volatility') || pathname.startsWith('/analysis') || pathname.startsWith('/backtest') || pathname.startsWith('/risk-return')) {
      setTimeout(() => setIsAnalysisOpen(true), 0);
    }
  }, [pathname]);

  const links = [
    { name: "대시보드", href: "/holdings", icon: <LayoutDashboard size={20} /> },
    { 
      name: "거래내역", 
      icon: <List size={20} />,
      key: "transactions",
      isOpen: isTransactionsOpen,
      toggle: () => setIsTransactionsOpen(!isTransactionsOpen),
      sublinks: [
        { name: "매매", href: "/transactions/trading", icon: <ArrowLeftRight size={14} /> },
        { name: "배당", href: "/transactions/dividends", icon: <Coins size={14} /> }
      ]
    },
    { 
      name: "수익결산", 
      icon: <TrendingUp size={20} />,
      key: "settlement",
      isOpen: isSettlementOpen,
      toggle: () => setIsSettlementOpen(!isSettlementOpen),
      sublinks: [
        { name: "배당금 현황", href: "/dividends", icon: <Sprout size={14} /> },
        { name: "매매손익 현황", href: "/trades", icon: <Briefcase size={14} /> }
      ]
    },
    { 
      name: "투자분석", 
      icon: <LineChart size={20} />,
      key: "analysis",
      isOpen: isAnalysisOpen,
      toggle: () => setIsAnalysisOpen(!isAnalysisOpen),
      sublinks: [
        { name: "백테스트", href: "/backtest", icon: <Layers size={14} /> },
        { name: "변동성 분석", href: "/volatility", icon: <Activity size={14} /> },
        { name: "리스크 · 리턴", href: "/risk-return", icon: <Compass size={14} /> }
      ]
    },
  ];

  return (
    <>
      {/* Overlay for mobile/tablet */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-40 transition-opacity"
          onClick={onClose}
        />
      )}

      {/* Sidebar Panel */}
      <div
        className={`fixed top-0 left-0 h-full w-60 bg-white shadow-2xl z-50 transform transition-transform duration-300 ease-in-out ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <div className="flex items-center gap-2 text-emerald-600 font-bold text-lg tracking-tight whitespace-nowrap">
            <TrendingUp size={20} />
            FINANCE BOARD
          </div>
          <button onClick={onClose} className="p-1 rounded-md hover:bg-slate-100 text-slate-500 transition-colors cursor-pointer">
            <X size={20} />
          </button>
        </div>

        <nav className="p-4 flex flex-col gap-2">
          {links.map((link) => {
            if (link.sublinks) {
              const isAnySubActive = link.sublinks.some(sl => pathname === sl.href);
              const isMenuOpen = link.isOpen;
              return (
                <div key={link.name} className="flex flex-col gap-1">
                  <button
                    onClick={link.toggle}
                    className={`flex items-center justify-between px-4 py-3 rounded-xl transition-all duration-200 cursor-pointer ${
                      isAnySubActive && !isMenuOpen
                        ? "bg-brand/10 text-brand"
                        : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      {link.icon}
                      <span className="font-medium">{link.name}</span>
                    </div>
                    {isMenuOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </button>
                  
                  {isMenuOpen && (
                    <div className="flex flex-col gap-1 ml-9 mt-1 border-l-2 border-slate-100 pl-4 animate-fade-in">
                      {link.sublinks.map((sub) => {
                        const isSubActive = pathname === sub.href;
                        return (
                          <button
                            type="button"
                            key={sub.name}
                            onClick={() => {
                              navigate(sub.href);
                              onClose?.();
                            }}
                            className={`w-full text-left flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-all duration-200 cursor-pointer ${
                              isSubActive
                                ? "text-brand font-bold bg-brand/5"
                                : "text-slate-500 hover:text-brand"
                            }`}
                          >
                            {sub.icon}
                            {sub.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }

            const isActive = pathname === link.href;
            return (
              <button
                type="button"
                key={link.name}
                onClick={() => {
                  navigate(link.href);
                  onClose?.();
                }}
                className={`w-full text-left flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 cursor-pointer ${
                  isActive
                    ? "bg-brand text-white shadow-md shadow-brand/30"
                    : "text-slate-600 hover:bg-slate-50 hover:text-brand-dark"
                }`}
              >
                {link.icon}
                <span className="font-medium">{link.name}</span>
              </button>
            );
          })}
        </nav>

        <div className="absolute bottom-6 px-6 w-full text-sm text-slate-400 text-center">
          &copy; 2026 Pension Tree
        </div>
      </div>
    </>
  );
}
