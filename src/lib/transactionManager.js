import { supabase } from './supabase';
import {
  GUEST_HOLDINGS,
  GUEST_DOMESTIC_TRANSACTIONS,
  GUEST_OVERSEAS_TRANSACTIONS,
  GUEST_DIVIDEND_TRANSACTIONS,
  GUEST_OTHER_TRANSACTIONS
} from './guestMockData';

// 통화 관련 상수
export const CURRENCIES = {
  KRW: { symbol: '₩', code: 'KRW', name: '한국 원' },
  USD: { symbol: '$', code: 'USD', name: '미국 달러' },
  EUR: { symbol: '€', code: 'EUR', name: '유로' },
  JPY: { symbol: '¥', code: 'JPY', name: '일본 엔' },
  GBP: { symbol: '£', code: 'GBP', name: '영국 파운드' },
  CNY: { symbol: '¥', code: 'CNY', name: '중국 위안' },
  HKD: { symbol: '$', code: 'HKD', name: '홍콩 달러' }
};

// 거래 유형 상수
export const TRANSACTION_TYPES = {
  DOMESTIC: 'domestic',
  OVERSEAS: 'overseas',
  DIVIDEND: 'dividend',
  OTHER: 'other'
};

// 매수/매도 구분 상수
export const TRADE_TYPES = {
  BUY: 'BUY',
  SELL: 'SELL',
  DIV: 'DIV'
};

// 통합 데이터 관리 클래스
export class TransactionManager {
  static _cachedUserId = null;
  static _guestStocksCache = null;

  // 현재 로그인한 사용자 ID 가져오기
  static async getCurrentUserId() {
    if (this._cachedUserId) {
      return this._cachedUserId;
    }
    try {
      if (supabase) {
        const { data: { session } } = await supabase.auth.getSession();
        if (session && session.user && session.user.id) {
          this._cachedUserId = session.user.id;
          return this._cachedUserId;
        }
      }
    } catch {
      // 세션 확인 중 발생하는 예외는 조용히 처리 (F5 등에서 발생 가능)
    }

    // 로컬 개발용 인증 우회 (로그인 세션이 없는 localhost 환경)
    if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
      this._cachedUserId = '00000000-0000-0000-0000-000000000000';
      return this._cachedUserId;
    }
    
    return null;
  }

  static async addAccount(accountData) {
    const userId = await this.getCurrentUserId();
    if (!userId) throw new Error('로그인이 필요합니다.');
    const payload = {
      ...accountData,
      user_id: userId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    const { data, error } = await supabase
      .from('accounts')
      .insert(payload)
      .select()
      .single();
    if (error) throw error;
    return data;
  }
  // 사용자 인증 상태 확인
  static async isAuthenticated() {
    const { data: { session } } = await supabase.auth.getSession();
    return !!session?.user;
  }

  // 거래내역 조회 (필터링 지원)
  static async getTransactions(filters = {}) {
    const userId = await this.getCurrentUserId();
    if (!userId) return []; // 에러 대신 빈 데이터

    let query = supabase
      .from('transactions')
      .select('*, security(*)')
      .eq('user_id', userId)
      .eq('mate_stat', '01');

    // 필터링 적용
    if (filters.transaction_type) {
      query = query.eq('transaction_type', filters.transaction_type);
    }
    if (filters.currency) {
      query = query.eq('currency', filters.currency);
    }
    if (filters.security_id) {
      query = query.eq('security_id', filters.security_id);
    }
    if (filters.start_date) {
      query = query.gte('date', filters.start_date);
    }
    if (filters.end_date) {
      query = query.lte('date', filters.end_date);
    }

    // 정렬
    query = query.order('date', { ascending: false });

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }

  // 국내 매매내역 조회
  static async getDomesticTransactions(filters = {}) {
    return this.getTransactions({ ...filters, transaction_type: TRANSACTION_TYPES.DOMESTIC });
  }

  // 해외 매매내역 조회
  static async getOverseasTransactions(filters = {}) {
    return this.getTransactions({ ...filters, transaction_type: TRANSACTION_TYPES.OVERSEAS });
  }

  // 배당내역 조회
  static async getDividendTransactions(filters = {}) {
    return this.getTransactions({ ...filters, transaction_type: TRANSACTION_TYPES.DIVIDEND });
  }

  // 기타 매매내역 조회
  static async getOtherTransactions(filters = {}) {
    return this.getTransactions({ ...filters, transaction_type: TRANSACTION_TYPES.OTHER });
  }

  // 계좌 목록 조회
  static async getAccounts() {
    const userId = await this.getCurrentUserId();
    if (!userId) return [];
    const { data, error } = await supabase
      .from('accounts')
      .select('account_id, account_nm, financial_institution, type')
      .eq('user_id', userId)
      .order('account_nm', { ascending: true });
    if (error) throw error;
    return data || [];
  }

  static async isAccountNameExists(accountNm) {
    const userId = await this.getCurrentUserId();
    if (!userId) throw new Error('로그인이 필요합니다.');
    const { data, error } = await supabase
      .from('accounts')
      .select('account_id')
      .eq('user_id', userId)
      .eq('account_nm', accountNm)
      .limit(1);
    if (error) throw error;
    return (data && data.length > 0);
  }

  static async deleteAccountByName(accountNm) {
    const userId = await this.getCurrentUserId();
    if (!userId) throw new Error('로그인이 필요합니다.');
    const { error } = await supabase
      .from('accounts')
      .delete()
      .eq('user_id', userId)
      .eq('account_nm', accountNm);
    if (error) throw error;
    return true;
  }

  // 거래내역 추가
  static async addTransaction(transactionData) {
    const userId = await this.getCurrentUserId();
    if (!userId) throw new Error('로그인이 필요합니다.');

    // 1. 게스트 모드 (localhost 인증 우회 환경)
    if (userId === '00000000-0000-0000-0000-000000000000') {
      const newTx = {
        id: `guest-tx-${Date.now()}`,
        ...transactionData,
        mate_stat: '01',
        alt_sync: true,
        user_id: userId,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      if (typeof window !== 'undefined') {
        try {
          const list = JSON.parse(localStorage.getItem('guest_custom_transactions') || '[]');
          list.push(newTx);
          localStorage.setItem('guest_custom_transactions', JSON.stringify(list));
        } catch (e) {
          console.error('[TransactionManager] 거래 로컬 저장 오류:', e);
        }
      }
      return newTx;
    }

    // 2. 실제 로그인 사용자 (DB 전용 컬럼만 전송하여 PGRST204 스키마 캐시 에러 방지)
    const dbInsertData = { ...transactionData };
    delete dbInsertData.security;
    delete dbInsertData.stock;
    delete dbInsertData.stock_name;
    delete dbInsertData.stock_code;

    const { data, error } = await supabase
      .from('transactions')
      .insert({
        ...dbInsertData,
        mate_stat: '01',
        alt_sync: true,
        user_id: userId,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .select();

    if (error) throw error;
    return data?.[0] ?? null;
  }

  // 거래내역 수정
  static async updateTransaction(transactionId, updateData) {
    const userId = await this.getCurrentUserId();
    if (!userId) throw new Error('로그인이 필요합니다.');

    // 1. 게스트 모드
    if (userId === '00000000-0000-0000-0000-000000000000') {
      if (typeof window !== 'undefined') {
        try {
          const list = JSON.parse(localStorage.getItem('guest_custom_transactions') || '[]');
          const idx = list.findIndex(t => t.id === transactionId);
          if (idx !== -1) {
            list[idx] = { ...list[idx], ...updateData, updated_at: new Date().toISOString() };
            localStorage.setItem('guest_custom_transactions', JSON.stringify(list));
            return list[idx];
          }
        } catch (e) {
          console.error(e);
        }
      }
      return { id: transactionId, ...updateData };
    }

    // 2. 실제 로그인 사용자 (DB 전용 컬럼만 전송하여 PGRST204 스키마 캐시 에러 방지)
    const dbUpdateData = { ...updateData };
    delete dbUpdateData.security;
    delete dbUpdateData.stock;
    delete dbUpdateData.stock_name;
    delete dbUpdateData.stock_code;

    const { data, error } = await supabase
      .from('transactions')
      .update({
        ...dbUpdateData,
        alt_sync: true,
        updated_at: new Date().toISOString()
      })
      .eq('id', transactionId)
      .eq('user_id', userId)
      .select();

    if (error) throw error;
    return data?.[0] ?? null;
  }

  // 거래내역 삭제
  static async deleteTransaction(transactionId) {
    const userId = await this.getCurrentUserId();
    if (!userId) throw new Error('로그인이 필요합니다.');

    // 1. 게스트 모드
    if (userId === '00000000-0000-0000-0000-000000000000') {
      if (typeof window !== 'undefined') {
        try {
          const list = JSON.parse(localStorage.getItem('guest_custom_transactions') || '[]');
          const filtered = list.filter(t => t.id !== transactionId);
          localStorage.setItem('guest_custom_transactions', JSON.stringify(filtered));
        } catch (e) {
          console.error(e);
        }
      }
      return true;
    }

    // 2. 실제 로그인 사용자
    const { error } = await supabase
      .from('transactions')
      .delete()
      .eq('id', transactionId)
      .eq('user_id', userId);

    if (error) throw error;
    return true;
  }

  // 거래내역 삭제 (상태값 변경 - Soft Delete)
  static async softDeleteTransaction(transactionId) {
    const userId = await this.getCurrentUserId();
    if (!userId) throw new Error('로그인이 필요합니다.');

    const { error } = await supabase
      .from('transactions')
      .update({
        mate_stat: '03',
        updated_at: new Date().toISOString()
      })
      .eq('id', transactionId)
      .eq('user_id', userId);

    if (error) throw error;
    return true;
  }

  // 통화별 포맷팅
  static formatCurrency(amount, currency = 'KRW') {
    if (amount === null || amount === undefined) return '-';
    const currencySymbolMap = {
      'KRW': '₩', 'USD': '$', 'EUR': '€', 'JPY': '¥', 'CNY': '¥', 'GBP': '£', 'HKD': 'HK$'
    };
    const symbol = currencySymbolMap[currency] || currency;
    return `${symbol} ${amount.toLocaleString()}`;
  }

  // 환율 적용 금액 계산
  static calculateLocalAmount(amount, currency, exchangeRate) {
    if (currency === 'KRW' || !exchangeRate) return amount;
    return Math.round(amount * exchangeRate);
  }



  // 종목 중복 체크
  static async checkStockDuplicate(name, code) {
    const userId = await this.getCurrentUserId();
    if (!userId) return false;

    // 게스트 모드 (localhost 인증 우회 환경)
    if (userId === '00000000-0000-0000-0000-000000000000') {
      if (typeof window !== 'undefined') {
        try {
          const custom = JSON.parse(localStorage.getItem('guest_custom_securities') || '[]');
          if (custom.some(s => s.name?.toUpperCase() === name.toUpperCase() || s.code?.toUpperCase() === code.toUpperCase())) {
            return true;
          }
        } catch {
          // ignore
        }
      }
      return false;
    }

    const { data: nameData } = await supabase
      .from('security')
      .select('security_id')
      .eq('user_id', userId)
      .eq('name', name)
      .limit(1);
      
    if (nameData && nameData.length > 0) return true;

    const { data: codeData } = await supabase
      .from('security')
      .select('security_id')
      .eq('user_id', userId)
      .eq('code', code)
      .limit(1);
      
    return codeData && codeData.length > 0;
  }

  // 신규 종목 등록
  static async addStock(stockData) {
    const userId = await this.getCurrentUserId();
    if (!userId) throw new Error('로그인이 필요합니다.');

    // 1. 게스트 모드 (localhost 인증 우회 환경): 브라우저 로컬 저장소에 안전하게 유지
    if (userId === '00000000-0000-0000-0000-000000000000') {
      const isOther = stockData.market_type === 'OTHER' || stockData.exchange_code === 'OTHER' || (stockData.name || '').includes('금현물') || (stockData.code || '').toUpperCase() === 'GOLD';
      const newSec = {
        security_id: `guest-sec-${Date.now()}`,
        ...stockData,
        exchange_code: stockData.exchange_code || (isOther ? 'OTHER' : ''),
        market_type: isOther ? 'OTHER' : (stockData.currency === 'KRW' ? 'DOMESTIC' : 'OVERSEAS'),
        user_id: userId,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      if (typeof window !== 'undefined') {
        try {
          const custom = JSON.parse(localStorage.getItem('guest_custom_securities') || '[]');
          custom.push(newSec);
          localStorage.setItem('guest_custom_securities', JSON.stringify(custom));
          this._guestStocksCache = null;
        } catch (e) {
          console.error('[TransactionManager] 로컬 저장 오류:', e);
        }
      }

      return newSec;
    }

    // 2. 실제 로그인 사용자: Supabase Cloud DB의 security 테이블에 저장
    const isOtherMarket = stockData.market_type === 'OTHER' || stockData.exchange_code === 'OTHER' || (stockData.name || '').includes('금현물') || (stockData.code || '').toUpperCase() === 'GOLD';
    const insertPayload = {
      name: stockData.name,
      code: stockData.code,
      sector: stockData.sector,
      currency: stockData.currency,
      exchange_code: stockData.exchange_code || (isOtherMarket ? 'OTHER' : ''),
      user_id: userId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    const { data, error } = await supabase
      .from('security')
      .insert(insertPayload)
      .select();

    if (error) {
      console.error('[TransactionManager.addStock] Supabase error:', error);
      throw new Error(error.message || error.details || '종목 저장 중 DB 오류가 발생했습니다.');
    }
    const saved = data?.[0] ?? null;
    if (saved) {
      saved.market_type = isOtherMarket ? 'OTHER' : (saved.currency === 'KRW' ? 'DOMESTIC' : 'OVERSEAS');
    }
    return saved;
  }

  // 종목 삭제
  static async deleteStock(securityId) {
    const userId = await this.getCurrentUserId();
    if (!userId) throw new Error('로그인이 필요합니다.');

    // 게스트 모드
    if (userId === '00000000-0000-0000-0000-000000000000') {
      if (typeof window !== 'undefined') {
        try {
          const custom = JSON.parse(localStorage.getItem('guest_custom_securities') || '[]');
          const filtered = custom.filter(s => s.security_id !== securityId);
          localStorage.setItem('guest_custom_securities', JSON.stringify(filtered));
          this._guestStocksCache = null;
        } catch {
          // ignore
        }
      }
      return true;
    }

    // 실제 로그인 사용자
    const { error } = await supabase
      .from('security')
      .delete()
      .eq('security_id', securityId)
      .eq('user_id', userId);

    if (error) throw error;
    return true;
  }

  // 게스트 종목 목록 (인메모리 캐시)
  static getGuestSecurities() {
    if (this._guestStocksCache) return this._guestStocksCache;
    const map = new Map();
    const addSec = (s) => {
      if (!s || !s.name) return;
      const key = `${s.name}_${s.code || ''}`;
      if (!map.has(key)) {
        const isOther = s.market_type === 'OTHER' || 
                        s.exchange_code === 'OTHER' || 
                        (s.name || '').includes('금현물') || 
                        (s.code || '').toUpperCase() === 'GOLD';
        map.set(key, {
          security_id: s.security_id || `guest-sec-${map.size + 1}`,
          name: s.name,
          code: s.code || '',
          sector: s.sector || '기타',
          currency: s.currency || 'KRW',
          exchange_code: s.exchange_code || (isOther ? 'OTHER' : (s.currency === 'KRW' ? 'KRX' : 'NASDAQ')),
          market_type: isOther ? 'OTHER' : (s.currency === 'KRW' ? 'DOMESTIC' : 'OVERSEAS')
        });
      }
    };

    // 게스트 모드에서 사용자가 직접 추가한 종목도 검색 결과에 포함
    if (typeof window !== 'undefined') {
      try {
        const custom = JSON.parse(localStorage.getItem('guest_custom_securities') || '[]');
        custom.forEach(addSec);
      } catch {
        // ignore
      }
    }

    GUEST_HOLDINGS.forEach(h => addSec({ name: h.stock, code: h.stockCode, currency: h.currency, sector: h.sector, security_id: h.security_id }));
    GUEST_DOMESTIC_TRANSACTIONS.forEach(t => addSec(t.security || { name: t.stock_name, code: t.stock_code, currency: 'KRW', security_id: t.security_id }));
    GUEST_OVERSEAS_TRANSACTIONS.forEach(t => addSec(t.security || { name: t.stock_name, code: t.stock_code, currency: 'USD', security_id: t.security_id }));
    GUEST_DIVIDEND_TRANSACTIONS.forEach(t => addSec(t.security || { name: t.stock_name, code: t.stock_code, currency: t.currency, security_id: t.security_id }));
    GUEST_OTHER_TRANSACTIONS.forEach(t => addSec(t.security || { name: t.stock_name, code: t.stock_code, currency: 'KRW', security_id: t.security_id, exchange_code: 'OTHER', market_type: 'OTHER' }));

    this._guestStocksCache = Array.from(map.values());
    return this._guestStocksCache;
  }

  // 이름으로 종목 검색
  static async searchStocksByName(name, currency = 'KRW') {
    const userId = await this.getCurrentUserId();
    if (!userId) return [];

    // 게스트 모드 (로컬 개발 및 샘플 데이터 환경) 지원
    if (userId === '00000000-0000-0000-0000-000000000000') {
      let list = this.getGuestSecurities();

      if (name && name.trim()) {
        const queryTerm = name.trim().toUpperCase();
        list = list.filter(s => s.name?.toUpperCase().includes(queryTerm) || s.code?.toUpperCase().includes(queryTerm));
      }

      if (currency === 'OVERSEAS') {
        list = list.filter(s => s.currency !== 'KRW');
      } else if (currency) {
        list = list.filter(s => s.currency === currency);
      }

      return list;
    }

    let query = supabase
      .from('security')
      .select('security_id, name, code, sector, currency, exchange_code')
      .eq('user_id', userId);
    if (name && name.trim()) {
      query = query.or(`name.ilike.%${name.trim()}%,code.ilike.%${name.trim()}%`);
    }
    if (currency === 'OVERSEAS') {
      query = query.neq('currency', 'KRW');
    } else if (currency) {
      query = query.eq('currency', currency);
    }
    const { data: secData, error: secError } = await query;
    if (secError) throw secError;
    return (secData || []).map(s => {
      const isOther = s.exchange_code === 'OTHER' || 
                      (s.name || '').includes('금현물') || 
                      (s.code || '').toUpperCase() === 'GOLD';
      return {
        ...s,
        market_type: isOther ? 'OTHER' : (s.currency === 'KRW' ? 'DOMESTIC' : 'OVERSEAS')
      };
    });
  }

  static async getLatestExchangeRates() {
    const { data, error } = await supabase
      .from('exchange_rates')
      .select('currency, rate, exchange_date')
      .order('exchange_date', { ascending: false })
      .limit(50);
    if (error) return { 'KRW': 1 };
    const rates = { 'KRW': 1 };
    if (data) {
      data.forEach(item => {
        const cur = (item.currency || '').toUpperCase();
        if (!rates[cur]) rates[cur] = Number(item.rate) || 1;
      });
    }
    return rates;
  }

  // 자산 트렌드 (일별) 데이터 조회
  static async getDailyTrendData(startDate = null) {
    const userId = await this.getCurrentUserId();
    if (!userId) return [];

    let allData = [];
    let from = 0;
    const pageSize = 1000;
    let hasMore = true;

    while (hasMore) {
      let query = supabase
        .from('v_daily_asset_trends')
        .select('*')
        .eq('user_id', userId)
        .order('record_date', { ascending: true })
        .range(from, from + pageSize - 1);

      if (startDate) {
        query = query.gte('record_date', startDate);
      }

      const { data, error } = await query;

      if (error) {
        console.error("v_daily_asset_trends 조회 실패:", error);
        break;
      }
      if (!data || data.length === 0) hasMore = false;
      else {
        allData = [...allData, ...data];
        from += pageSize;
        if (data.length < pageSize) hasMore = false;
      }
      if (allData.length >= 10000) break;
    }

    return allData.map(item => {
      const invest = Number(item.total_invest_amount) || 0;
      const evalAmt = Number(item.total_eval_amount) || 0;
      return {
        date: (item.record_date || '').toString().split(' ')[0].replace(/\./g, '-'),
        invest,
        eval: evalAmt,
        dividend: Number(item.total_dividend_amount) || 0,
        combinedProfit: Number(item.total_combined_profit) || 0,
        profitRate: invest > 0 ? Number((((evalAmt - invest) / invest) * 100).toFixed(2)) : 0
      };
    });
  }

  static async getHoldingsFromView() {
    const userId = await this.getCurrentUserId();
    if (!userId) return [];

    const { data, error } = await supabase
      .from('view_transactions')
      .select('*')
      .eq('user_id', userId);

    if (error) {
      console.error('뷰 데이터 조회 실패:', error);
      return [];
    }
    return data || [];
  }

  static async getMonthlyDividendSummary() {
    const userId = await this.getCurrentUserId();
    if (!userId) return [];

    const { data, error } = await supabase
      .from('v_monthly_dividend_summary')
      .select('*')
      .eq('user_id', userId)
      .order('record_month', { ascending: false });

    if (error) return [];
    return data || [];
  }

  static async getClosedTradesPnL() {
    const userId = await this.getCurrentUserId();
    if (!userId) return [];

    const { data, error } = await supabase
      .from('view_closed_trades_pnl')
      .select('*')
      .eq('user_id', userId);

    if (error) {
      console.error('view_closed_trades_pnl 조회 실패:', error);
      return [];
    }
    return data || [];
  }

  static async getExchangeRate(date, fromCurrency = 'USD', toCurrency = 'KRW') {
    if (fromCurrency === toCurrency) return 1;
    
    try {
      // 1. 미래 날짜 판정 (KST 기준 문자열 비교로 자정~09시 오차 방지)
      const kstNow = new Date(Date.now() + 9 * 60 * 60 * 1000);
      const todayStr = kstNow.toISOString().split('T')[0];
      if (date > todayStr) {
        return await this.getLatestRateOnly(fromCurrency);
      }

      // 2. DB 조회 (정확한 일자)
      if (toCurrency === 'KRW') {
        const { data: dbData } = await supabase
          .from('exchange_rates')
          .select('rate')
          .eq('exchange_date', date)
          .eq('currency', fromCurrency.toUpperCase())
          .maybeSingle();

        if (dbData && dbData.rate) return dbData.rate;
      }

      // 3. 외부 API 시도 (Frankfurter API)
      try {
        const resp = await fetch(`https://api.frankfurter.app/${date}?from=${fromCurrency}&to=${toCurrency}`);
        if (resp.ok) {
          const data = await resp.json();
          if (data.rates && data.rates[toCurrency]) return data.rates[toCurrency];
        }
      } catch {}
      
      // 4. 최종 Fallback: 데이터가 없으면 DB의 가장 최신 환율이라도 가져옴
      return await this.getLatestRateOnly(fromCurrency);

    } catch (error) {
      console.error('환율 조회 실패:', error);
      return 1350; // 최후의 보루
    }
  }

  static async getLatestRateOnly(currency) {
    try {
      const { data } = await supabase
        .from('exchange_rates')
        .select('rate')
        .eq('currency', currency.toUpperCase())
        .order('exchange_date', { ascending: false })
        .limit(1)
        .maybeSingle();
      return data?.rate || 1350;
    } catch {
      return 1350;
    }
  }
}
