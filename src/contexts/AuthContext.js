"use client";

import { createContext, useContext, useEffect, useState, useRef } from 'react';
import { supabase } from '@/lib/supabase';

const AuthContext = createContext({
  user: null,
  profile: null,
  loading: true,
  profileError: null,
  signInWithGoogle: async () => {},
  signOut: async () => {},
  clearProfileError: () => {},
});

// 로컬 개발 시 로그인 없이 확인하려면 true로 설정
const AUTH_BYPASS = typeof window !== 'undefined' && window.location.hostname === 'localhost';
const MOCK_USER = {
  id: '00000000-0000-0000-0000-000000000000',
  email: 'guest@example.com',
  user_metadata: { full_name: 'Guest User' }
};
const MOCK_PROFILE = {
  user_id: MOCK_USER.id,
  email: MOCK_USER.email,
  display_name: 'Guest User',
  is_approved: true,
  is_admin: true
};

const INACTIVITY_TIMEOUT = 30 * 60 * 1000; 

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState(null);
  const isCheckingProfile = useRef(false);

  const checkProfile = async (userId, sessionUser) => {
    if (isCheckingProfile.current) return 'checking';
    isCheckingProfile.current = true;

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', userId)
        .single();

      if (error && error.code === 'PGRST116') {
        const isPending = localStorage.getItem('pendingRegistration');
        if (isPending === 'true' && sessionUser) {
          const displayName = sessionUser.user_metadata?.full_name || 
                              sessionUser.user_metadata?.name || 
                              sessionUser.email.split('@')[0];

          const { data: newData } = await supabase.from('profiles').upsert({
            user_id: userId,
            email: sessionUser.email,
            display_name: displayName,
            is_approved: false,
            is_admin: false
          }, { onConflict: 'user_id' }).select().single();
          if (newData) setProfile(newData);
          localStorage.removeItem('pendingRegistration');
          const msg = '사용자 등록 신청이 완료되었습니다. 관리자 승인 후 이용 가능합니다.';
          setProfileError(msg);
          if (typeof window !== 'undefined') sessionStorage.setItem('auth_profile_error', msg);
        } else {
          const msg = "미등록 계정입니다. '등록 신청'을 먼저 진행해 주세요.";
          setProfileError(msg);
          if (typeof window !== 'undefined') sessionStorage.setItem('auth_profile_error', msg);
        }
        return false;
      }

      if (data) {
        setProfile(data);
        localStorage.removeItem('pendingRegistration');
        if (data.is_approved === false) {
          const msg = '관리자 승인을 대기 중입니다. 승인 완료 후 이용 가능합니다.';
          setProfileError(msg);
          if (typeof window !== 'undefined') sessionStorage.setItem('auth_profile_error', msg);
          return false;
        }
        if (typeof window !== 'undefined') sessionStorage.removeItem('auth_profile_error');
        setProfileError(null);
        return true;
      }
      return false;
    } catch (err) {
      console.error('[Auth] 프로필 확인 중 오류:', err);
      return false;
    } finally {
      isCheckingProfile.current = false;
    }
  };

  useEffect(() => {
    let mounted = true;

    if (AUTH_BYPASS) {
      // 로컬 테스트 시에도 진입 시 초기화 적용
      localStorage.removeItem('stockViewMode');
      localStorage.removeItem('dividendViewMode');
      
      setUser(MOCK_USER);
      setProfile(MOCK_PROFILE);
      setLoading(false);
      return;
    }

    // 동일 사용자면 기존 user 객체 참조를 유지해 불필요한 자산 재조회 방지
    const setUserIfChanged = (nextUser) => {
      setUser((prev) => {
        if (prev && nextUser && prev.id === nextUser.id && prev.email === nextUser.email) {
          return prev;
        }
        return nextUser;
      });
    };

    // 인증 세션 처리 로직 통합
    const handleSession = async (session, eventType) => {
      if (!mounted) return;

      try {
        if (!session?.user) {
          setUser(null);
          setProfile(null);
          setLoading(false);
          return;
        }

        const isManualLogin = typeof window !== 'undefined' && 
                              sessionStorage.getItem('is_manual_login') === 'true';
        
        // 수동 로그인 클릭 상태가 아니라면 절대 유저 상태를 업데이트하지 않음 (F5 시 Flash 방지)
        if (eventType !== 'INITIAL' && !isManualLogin) {
          console.log('[Auth] 자동 로그인 이벤트 무시 (Purge 진행 중)');
          return; 
        }

        console.log(`[Auth] 세션 처리 (${eventType}):`, session.user.email);
        setUserIfChanged(session.user);
        
        const isAllowed = await checkProfile(session.user.id, session.user);
        
        if (mounted) {
          if (isAllowed === true) {
            setUserIfChanged(session.user);
            setProfileError(null);
            if (typeof window !== 'undefined') sessionStorage.removeItem('auth_profile_error');
          } else if (isAllowed === false) {
            // 명시적으로 거절된 경우(비승인/미등록) 에러 메시지를 보존하며 세션 정리
            await signOut(true);
          }
          // 'checking'인 경우는 이미 다른 루프에서 처리 중이므로 무시
        }
      } catch (err) {
        console.error('[Auth] handleSession error:', err);
      } finally {
        // [최종 최적화] 수동 로그인 완료 또는 초기 확인 완료 시에만 로딩을 해제합니다.
        // F5 강제 로그아웃 중에는 여기서 로딩이 해제되지 않도록 필터링합니다.
        if (mounted) {
          const isManualLogin = typeof window !== 'undefined' && sessionStorage.getItem('is_manual_login') === 'true';
          if (!session?.user || isManualLogin || eventType === 'INITIAL') {
            setLoading(false);
          }
        }
      }
    };

    const initAuth = async () => {
      try {
        setLoading(true); // 시작 즉시 로딩 고정

        // 보존된 프로필 에러 메시지 복원
        const storedError = typeof window !== 'undefined' ? sessionStorage.getItem('auth_profile_error') : null;
        if (storedError) {
          setProfileError(storedError);
        }

        const { data: { session } } = await supabase.auth.getSession();

        if (typeof window !== 'undefined') {
          const hasAuthHash =
            window.location.hash &&
            (window.location.hash.includes('access_token') ||
              window.location.hash.includes('refresh_token') ||
              window.location.hash.includes('error'));
          const hasAuthQuery =
            window.location.search &&
            (window.location.search.includes('code=') ||
              window.location.search.includes('error='));
          if (hasAuthHash || hasAuthQuery) {
            window.history.replaceState(null, '', '/');
          }
        }
        
        const isManualLogin = typeof window !== 'undefined' && 
                              sessionStorage.getItem('is_manual_login') === 'true';

        // 수동 로그인이 아닌 세션 발견 시, 즉시 로그아웃을 수행하고 완료될 때까지 로딩 유지
        if (session && !isManualLogin) {
          console.log('[Auth] 요구사항에 따라 세션 정밀 초기화 중...');
          await signOut(true); 
          if (mounted) setLoading(false);
          return;
        }

        if (session) {
          await handleSession(session, 'INITIAL');
          // [수정] 초기화가 끝난 후 깃발을 제거하여 race condition 방지
          if (typeof window !== 'undefined' && isManualLogin) {
            sessionStorage.removeItem('is_manual_login');
          }
        } else {
          setLoading(false);
        }
      } catch {
        if (mounted) setLoading(false);
      }
    };

    initAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (!mounted) return;
        console.log('[Auth] 인증 이벤트 발생:', event);

        // SIGNED_OUT 이벤트는 항상 수용
        if (event === 'SIGNED_OUT') {
          setUser(null);
          setProfile(null);
          const storedError = typeof window !== 'undefined' ? sessionStorage.getItem('auth_profile_error') : null;
          if (storedError) {
            setProfileError(storedError);
          } else {
            setProfileError(null);
          }
          setLoading(false);
          return;
        }

        // 로그인 관련 이벤트는 handleSession에서 걸러짐
        if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          await handleSession(session, event);
          if (typeof window !== 'undefined') {
            const hasAuthHash =
              window.location.hash &&
              (window.location.hash.includes('access_token') ||
                window.location.hash.includes('refresh_token') ||
                window.location.hash.includes('error'));
            const hasAuthQuery =
              window.location.search &&
              (window.location.search.includes('code=') ||
                window.location.search.includes('error='));
            if (hasAuthHash || hasAuthQuery) {
              window.history.replaceState(null, '', '/');
            }
          }
        }
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // 미활동 자동 로그아웃 (기존 유지)
  useEffect(() => {
    if (!user) return;
    let inactivityTimer;
    const resetTimer = () => localStorage.setItem('lastActivity', Date.now().toString());
    const checkInactivity = async () => {
      const lastActivity = localStorage.getItem('lastActivity');
      if (lastActivity && (Date.now() - parseInt(lastActivity) >= INACTIVITY_TIMEOUT)) {
        await signOut();
      }
    };
    const events = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart'];
    events.forEach(e => window.addEventListener(e, resetTimer));
    inactivityTimer = setInterval(checkInactivity, 60 * 1000);
    resetTimer();
    return () => {
      events.forEach(e => window.removeEventListener(e, resetTimer));
      if (inactivityTimer) clearInterval(inactivityTimer);
    };
  }, [user]);

  const signInWithGoogle = async () => {
    clearProfileError();
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('is_manual_login', 'true');
    }

    // [사용자 요청] 로그인 시작 시 뷰 모드 초기화 (최초 로그인 시 카드형 기본을 위해)
    localStorage.removeItem('stockViewMode');
    localStorage.removeItem('dividendViewMode');

    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin
      }
    });
  };

  const signOut = async (keepProfileError = false) => {
    try {
      console.log('[Auth] 로그아웃 프로세스 시작 (keepProfileError:', keepProfileError, ')');
      
      // [사용자 요청] 로그아웃 시 뷰 모드 초기화
      localStorage.removeItem('stockViewMode');
      localStorage.removeItem('dividendViewMode');
      
      // 로컬 상태만 먼저 비워서 UI 차단 시각화
      setUser(null);
      setProfile(null);
      localStorage.removeItem('pendingRegistration');
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('is_manual_login');
        if (!keepProfileError) {
          sessionStorage.removeItem('auth_profile_error');
          setProfileError(null);
        }
      }
      
      if (!AUTH_BYPASS) {
        await supabase.auth.signOut();
      }
      console.log('[Auth] 로그아웃 프로세스 종료');
    } catch (err) {
      console.error('[Auth] 로그아웃 중 오류:', err);
    }
  };

  const clearProfileError = () => {
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('auth_profile_error');
    }
    setProfileError(null);
  };

  return (
    <AuthContext.Provider value={{ user, profile, loading, profileError, signInWithGoogle, signOut, clearProfileError }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
