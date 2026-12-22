import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpenCheck,
  Building2,
  ClipboardList,
  Database,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Swords,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { BattleControlView } from './components/BattleControlView';
import { ClassTasksView } from './components/ClassTasksView';
import { OverviewView } from './components/OverviewView';
import { QuestionBankView } from './components/QuestionBankView';
import { ReportsView } from './components/ReportsView';
import { SchoolsStudentsView } from './components/SchoolsStudentsView';
import { SupabaseView } from './components/SupabaseView';
import {
  CardGridSkeleton,
  ListSkeleton,
  TableSkeletonCard,
} from './components/TableSkeleton';
import { TeacherManagementView } from './components/TeacherManagementView';
import { ToastContainer, type ToastItem } from './components/ToastContainer';
import type { AdminDatabase } from './types/ic3';
import { ApiError, api, setAuthToken, type SafeTeacher } from './utils/api';
import {
  findNewlyArrivedSubmissions,
  formatNewSubmissionsToast,
  formatSupabaseLoadingStatus,
  getTeacherPermissions,
  mergeLiveActivityIntoDatabase,
  resolveToastVariant,
  type SupabasePendingTask,
  type ToastVariant,
} from './utils/ic3Rules';
import {
  createBrowserSupabaseClient,
  fetchQuestionBankFromSupabase,
  getActiveSupabaseTasks,
  getQuestionBankSupabaseEnabled,
  getSavedSupabaseSettings,
  subscribeSupabaseActivity,
} from './utils/supabaseClient';

type NavTab =
  | 'overview'
  | 'schools'
  | 'teachers'
  | 'questions'
  | 'tasks'
  | 'battle'
  | 'reports'
  | 'supabase';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { id: 'schools', label: 'Trường & Học sinh', icon: Building2 },
  { id: 'teachers', label: 'Quản lý Giáo viên', icon: ShieldCheck },
  { id: 'questions', label: 'Ngân hàng Câu hỏi', icon: BookOpenCheck },
  { id: 'tasks', label: 'Giao Bài tập Lớp', icon: ClipboardList },
  { id: 'battle', label: 'Thi đấu Realtime', icon: Swords },
  { id: 'reports', label: 'Thống kê & Báo cáo', icon: BarChart3 },
  { id: 'supabase', label: 'Kết nối Supabase', icon: Database },
];

const THEME_KEY = 'ic3_admin_theme';
const ACTIVE_TAB_KEY = 'ic3_admin_active_tab';

function isNavTab(value: string | null): value is NavTab {
  return Boolean(value && NAV_ITEMS.some((item) => item.id === value));
}

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(THEME_KEY) === 'dark';
  });

  const [teacher, setTeacher] = useState<SafeTeacher | null>(null);
  const [restoringSession, setRestoringSession] = useState(true);

  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    if (typeof window === 'undefined') return 'overview';
    try {
      const saved = window.sessionStorage.getItem(ACTIVE_TAB_KEY);
      return isNavTab(saved) ? saved : 'overview';
    } catch {
      return 'overview';
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [db, setDb] = useState<
    (Omit<AdminDatabase, 'teachers'> & { teachers: SafeTeacher[] }) | null
  >(null);
  const [serverSyncedPerfMs, setServerSyncedPerfMs] = useState<number>(() =>
    typeof performance !== 'undefined' ? performance.now() : 0
  );
  const [loadingDb, setLoadingDb] = useState(false);
  const [syncingStartupSupabase, setSyncingStartupSupabase] = useState(false);
  const [activeSupabaseTasks, setActiveSupabaseTasks] = useState<
    SupabasePendingTask[]
  >(() => getActiveSupabaseTasks());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(ACTIVE_TAB_KEY, activeTab);
    } catch {
      // Bỏ qua nếu sessionStorage bị hạn chế
    }
  }, [activeTab]);

  useEffect(() => {
    return subscribeSupabaseActivity(setActiveSupabaseTasks);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      window.localStorage.setItem(THEME_KEY, 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem(THEME_KEY, 'light');
    }
  }, [isDark]);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (msg: string, variantOrIsError: boolean | ToastVariant = false) => {
      const variant = resolveToastVariant(msg, variantOrIsError);
      const id = Date.now() + Math.floor(Math.random() * 10000);
      setToasts((prev) => [...prev.slice(-3), { id, msg, variant }]);
      const durationMs =
        variant === 'error' || variant === 'warning' ? 6500 : 4500;
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, durationMs);
    },
    []
  );

  const knownSubmissionIdsRef = useRef<Set<string>>(new Set());
  const hasInitializedSubmissionsRef = useRef(false);
  const liveSyncInFlightRef = useRef(false);
  const liveSyncPendingRef = useRef(false);
  const liveSyncPendingNotifyRef = useRef(false);
  const lastFocusSyncPerfRef = useRef(0);
  const [realtimeConfigRev, setRealtimeConfigRev] = useState(0);
  const [realtimeConfig, setRealtimeConfig] = useState<{
    configured: boolean;
    url: string;
    anonKey: string;
  } | null>(null);

  const refreshData = useCallback(async () => {
    setLoadingDb(true);
    setLoadError(null);
    try {
      const data = await api.bootstrap();
      knownSubmissionIdsRef.current = new Set(data.submissions.map((s) => s.id));
      hasInitializedSubmissionsRef.current = true;
      setServerSyncedPerfMs(
        typeof performance !== 'undefined' ? performance.now() : 0
      );
      setDb(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthToken(null);
        setTeacher(null);
        setDb(null);
        return;
      }
      setLoadError(
        err instanceof Error ? err.message : 'Không thể tải dữ liệu từ máy chủ.'
      );
    } finally {
      setLoadingDb(false);
    }
  }, []);

  const syncLiveActivity = useCallback(
    async (options?: { notifyNewSubmission?: boolean }) => {
      if (!teacher) return;
      if (liveSyncInFlightRef.current) {
        liveSyncPendingRef.current = true;
        if (options?.notifyNewSubmission) {
          liveSyncPendingNotifyRef.current = true;
        }
        return;
      }
      liveSyncInFlightRef.current = true;
      try {
        const live = await api.getLiveActivity();
        const newlyArrived = hasInitializedSubmissionsRef.current
          ? findNewlyArrivedSubmissions(
              knownSubmissionIdsRef.current,
              live.submissions
            )
          : [];
        knownSubmissionIdsRef.current = new Set(
          live.submissions.map((s) => s.id)
        );
        hasInitializedSubmissionsRef.current = true;

        setServerSyncedPerfMs(
          typeof performance !== 'undefined' ? performance.now() : 0
        );
        setDb((prev) => mergeLiveActivityIntoDatabase(prev, live));

        if (options?.notifyNewSubmission && newlyArrived.length > 0) {
          notify(formatNewSubmissionsToast(newlyArrived), 'success');
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setAuthToken(null);
          setTeacher(null);
          setDb(null);
        }
      } finally {
        liveSyncInFlightRef.current = false;
        if (liveSyncPendingRef.current) {
          const shouldNotifyNext = liveSyncPendingNotifyRef.current;
          liveSyncPendingRef.current = false;
          liveSyncPendingNotifyRef.current = false;
          void syncLiveActivity({ notifyNewSubmission: shouldNotifyNext });
        }
      }
    },
    [teacher, notify]
  );

  const silentSyncLiveActivity = useCallback(
    () => syncLiveActivity({ notifyNewSubmission: false }),
    [syncLiveActivity]
  );

  useEffect(() => {
    const onConfigChanged = () => {
      setRealtimeConfigRev((prev) => prev + 1);
    };
    window.addEventListener('ic3-supabase-config-changed', onConfigChanged);
    return () => {
      window.removeEventListener('ic3-supabase-config-changed', onConfigChanged);
    };
  }, []);

  useEffect(() => {
    if (!teacher) return;
    let cancelled = false;
    let debounceTimer: number | null = null;
    let activeChannel: { unsubscribe?: () => void } | null = null;
    let activeSbClient: ReturnType<typeof createBrowserSupabaseClient> = null;
    let eventSource: EventSource | null = null;
    let pendingNotify = false;

    const scheduleLiveSync = (shouldNotify: boolean) => {
      if (shouldNotify) {
        pendingNotify = true;
      }
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        const notifyFlag = pendingNotify;
        pendingNotify = false;
        void syncLiveActivity({ notifyNewSubmission: notifyFlag });
      }, 350);
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') return;
      const nowPerf =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (nowPerf - lastFocusSyncPerfRef.current < 3000) return;
      lastFocusSyncPerfRef.current = nowPerf;
      void syncLiveActivity({ notifyNewSubmission: true });
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    (async () => {
      const rtConfig = await api.getSupabaseRealtimeConfig().catch(() => null);
      if (cancelled) return;
      setRealtimeConfig(rtConfig);

      if (rtConfig?.configured && rtConfig.url && rtConfig.anonKey) {
        const sbClient = createBrowserSupabaseClient({
          url: rtConfig.url,
          anonKey: rtConfig.anonKey,
        });
        if (sbClient) {
          activeSbClient = sbClient;
          let hasSubscribedOnce = false;
          let channel = sbClient
            .channel(`ic3-admin-live-${Date.now()}`)
            .on(
              'postgres_changes',
              {
                event: '*',
                schema: 'public',
                table: 'student_task_submissions',
              },
              () => scheduleLiveSync(true)
            )
            .on(
              'postgres_changes',
              {
                event: '*',
                schema: 'public',
                table: 'student_break_states',
              },
              () => scheduleLiveSync(false)
            );
          if (teacher.role === 'master') {
            for (const battleTable of [
              'class_battle_configs',
              'battle_rooms',
              'battle_participants',
              'battle_events',
            ]) {
              channel = channel.on(
                'postgres_changes',
                {
                  event: '*',
                  schema: 'public',
                  table: battleTable,
                },
                () => scheduleLiveSync(false)
              );
            }
          }
          channel.subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              if (hasSubscribedOnce) {
                scheduleLiveSync(true);
              }
              hasSubscribedOnce = true;
            }
          });
          activeChannel = channel;
          return;
        }
      }

      if (typeof EventSource !== 'undefined') {
        try {
          eventSource = new EventSource('/api/live-events');
          eventSource.addEventListener('activity', () => {
            scheduleLiveSync(true);
          });
          eventSource.addEventListener('battle', () => {
            scheduleLiveSync(false);
          });
        } catch {
          // Fallback to focus/visibility sync
        }
      }
    })();

    return () => {
      cancelled = true;
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      if (activeChannel) {
        if (activeSbClient) {
          void activeSbClient.removeChannel(
            activeChannel as Parameters<typeof activeSbClient.removeChannel>[0]
          );
        } else {
          activeChannel.unsubscribe?.();
        }
      }
      if (eventSource) {
        eventSource.close();
      }
    };
  }, [teacher, realtimeConfigRev, syncLiveActivity]);

  // Restore HttpOnly cookie session on F5/reload, or ?autostart=1 for automated inspection
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const session = await api.restoreSession();
        if (!cancelled && session.authenticated && session.teacher) {
          setTeacher(session.teacher);
          return;
        }
      } catch {
        // Bỏ qua lỗi mạng khi kiểm tra phiên ban đầu
      }
      const params = new URLSearchParams(window.location.search);
      if (!cancelled && params.get('autostart') === '1') {
        try {
          const { teacher: autoTeacher } = await api.login(
            'admin@ic3master.edu.vn',
            'admin123',
            getSavedSupabaseSettings()
          );
          if (!cancelled) {
            setTeacher(autoTeacher);
          }
        } catch {
          // Bỏ qua nếu autostart không thành công
        }
      }
    })().finally(() => {
      if (!cancelled) {
        setRestoringSession(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load initial data whenever teacher session becomes active
  useEffect(() => {
    if (!teacher) return;
    let cancelled = false;
    (async () => {
      const health = await api.health().catch(() => null);
      if (!cancelled && !health?.supabaseConfigured && getQuestionBankSupabaseEnabled()) {
        setSyncingStartupSupabase(true);
        try {
          const pulled = await fetchQuestionBankFromSupabase();
          if (
            !cancelled &&
            pulled.ok &&
            (pulled.modules.length > 0 ||
              pulled.knowledgeCategories.length > 0 ||
              pulled.knowledgeParts.length > 0 ||
              pulled.questions.length > 0 ||
              pulled.questionSets.length > 0)
          ) {
            await api.importQuestionBankFromRemote({
              modules: pulled.modules,
              knowledgeCategories: pulled.knowledgeCategories,
              knowledgeParts: pulled.knowledgeParts,
              questions: pulled.questions,
              questionSets: pulled.questionSets,
            });
          }
        } catch {
          // Giữ dữ liệu cục bộ nếu Supabase tạm thời không khả dụng
        } finally {
          if (!cancelled) {
            setSyncingStartupSupabase(false);
          }
        }
      }
      if (!cancelled) {
        await refreshData();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [teacher, refreshData]);

  function handleAuthenticated(
    loggedTeacher: SafeTeacher,
    authSource?: 'supabase' | 'local'
  ) {
    setActiveTab('overview');
    setTeacher(loggedTeacher);
    setRestoringSession(false);
    if (authSource === 'supabase') {
      notify('Đã đăng nhập và đồng bộ thông tin tài khoản từ Supabase.');
    }
  }

  function handleLogout() {
    void api.logout();
    setAuthToken(null);
    setTeacher(null);
    setDb(null);
    knownSubmissionIdsRef.current = new Set();
    hasInitializedSubmissionsRef.current = false;
    liveSyncPendingRef.current = false;
    liveSyncPendingNotifyRef.current = false;
    setRealtimeConfig(null);
    setActiveTab('overview');
    try {
      window.sessionStorage.removeItem(ACTIVE_TAB_KEY);
    } catch {
      // ignore
    }
  }

  if (!teacher && restoringSession) {
    return (
      <div
        data-testid="session-restoring-screen"
        className="h-dvh overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-6"
      >
        <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg p-6 text-center space-y-3">
          <div className="w-11 h-11 mx-auto rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900 flex items-center justify-center">
            <Loader2 className="w-5 h-5 text-blue-600 dark:text-blue-400 animate-spin" />
          </div>
          <div className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            IC3 Master Admin
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Đang khôi phục phiên đăng nhập...
          </p>
        </div>
      </div>
    );
  }

  if (!teacher) {
    return (
      <AuthScreen
        isDark={isDark}
        onToggleTheme={() => setIsDark((v) => !v)}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const permissions = getTeacherPermissions(teacher.role);
  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (item.id === 'teachers') return permissions.canViewTeachers;
    if (item.id === 'battle') return permissions.canHostBattle;
    if (item.id === 'supabase') return permissions.canManageSupabase;
    return true;
  });
  const effectiveTab: NavTab = visibleNavItems.some((n) => n.id === activeTab)
    ? activeTab
    : 'overview';
  const currentNav = visibleNavItems.find((n) => n.id === effectiveTab)!;
  const scopedSchoolId: string | null = null;
  const supabaseStatusText = formatSupabaseLoadingStatus(activeSupabaseTasks);
  const isFetchingData = loadingDb || syncingStartupSupabase;

  return (
    <div className="h-dvh overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar (260px) */}
      <aside className="hidden lg:flex lg:w-[260px] lg:shrink-0 lg:flex-col h-full overflow-hidden border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="h-16 shrink-0 px-5 flex items-center border-b border-slate-200 dark:border-slate-800">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            IC3 Master Admin
          </span>
        </div>

        <nav aria-label="Điều hướng chính" className="flex-1 min-h-0 overflow-y-auto p-3 space-y-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = effectiveTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div>
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {teacher.fullName}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {permissions.shortLabel} · Liên trường
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] h-full overflow-hidden bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col z-10">
            <div className="h-14 shrink-0 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="font-display text-base font-bold">
                IC3 Master Admin
              </span>
              <button
                type="button"
                aria-label="Đóng menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Điều hướng di động" className="flex-1 min-h-0 overflow-y-auto p-3 space-y-1">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = effectiveTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg ${
                      active
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full overflow-hidden">
        <header className="h-16 shrink-0 px-4 sm:px-8 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Mở menu điều hướng"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Quản trị Học vụ / {currentNav.label}
              </div>
              <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                {currentNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={refreshData}
              disabled={isFetchingData}
              aria-label="Làm mới dữ liệu từ máy chủ"
              title="Làm mới dữ liệu từ máy chủ"
              data-testid="header-refresh-btn"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-55 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  isFetchingData
                    ? 'animate-spin text-blue-600 dark:text-blue-400'
                    : ''
                }`}
              />
              <span className="hidden sm:inline">
                {isFetchingData ? 'Đang tải...' : 'Làm mới'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setIsDark((v) => !v)}
              aria-label={isDark ? 'Chuyển sang nền sáng' : 'Chuyển sang nền tối'}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-3.5 h-3.5" />
              ) : (
                <Moon className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {isDark ? 'Nền sáng' : 'Nền tối'}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 min-h-0 overflow-y-auto w-full">
          <div className="p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {loadError && (
            <div
              role="alert"
              className="mb-6 p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-4"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={refreshData}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-600 text-white cursor-pointer"
              >
                Thử lại
              </button>
            </div>
          )}

          {!db && isFetchingData ? (
            <div className="space-y-6" data-testid="bootstrap-skeleton">
              <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-600 dark:text-slate-300">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
                <span>
                  {syncingStartupSupabase
                    ? 'Đang tải và đồng bộ Ngân hàng Câu hỏi từ Supabase...'
                    : 'Đang tải dữ liệu hệ thống...'}
                </span>
              </div>
              {effectiveTab === 'teachers' ? (
                <TableSkeletonCard
                  title="Danh sách Tài khoản Giáo viên"
                  subtitle="Đang tải danh sách tài khoản và phân quyền..."
                  rows={6}
                  rowHeightClass=""
                  ariaLabel="Đang tải danh sách giáo viên..."
                  columns={[
                    { header: 'Giáo viên', variant: 'twoLine', widths: ['w-36', 'w-44'], cellClassName: 'py-3 pr-4' },
                    { header: 'Vai trò (Quyền)', variant: 'text', widths: ['w-32', 'w-28'], cellClassName: 'py-3 pr-4' },
                    { header: 'Trạng thái tài khoản', variant: 'iconBox', align: 'center', cellClassName: 'py-3 px-4 text-center' },
                    { header: 'Thao tác', variant: 'actions', align: 'right', cellClassName: 'py-3 text-right' },
                  ]}
                />
              ) : effectiveTab === 'reports' ? (
                <TableSkeletonCard
                  title="Tổng hợp Thành tích Học sinh"
                  subtitle="Đang tải thống kê kết quả học tập..."
                  rows={6}
                  ariaLabel="Đang tải bảng báo cáo thành tích..."
                  columns={[
                    { header: 'Mã HS', variant: 'mono', widths: ['w-16', 'w-20'] },
                    { header: 'Họ và tên', variant: 'text', widths: ['w-32', 'w-40'] },
                    { header: 'Lớp', variant: 'text', widths: ['w-14', 'w-16'] },
                    { header: 'Số lượt', variant: 'mono', align: 'right', widths: ['w-8'] },
                    { header: 'Đạt chuẩn', variant: 'mono', align: 'right', widths: ['w-10'] },
                    { header: 'Điểm cao nhất', variant: 'mono', align: 'right', widths: ['w-10'] },
                    { header: 'Điểm TB', variant: 'mono', align: 'right', widths: ['w-10'] },
                    { header: 'Thời gian TB', variant: 'mono', align: 'right', widths: ['w-14'], cellClassName: 'py-2.5' },
                  ]}
                />
              ) : effectiveTab === 'tasks' || effectiveTab === 'battle' || effectiveTab === 'supabase' ? (
                <TableSkeletonCard
                  title="Đang tải dữ liệu bảng"
                  subtitle="Vui lòng đợi phản hồi từ API..."
                  rows={6}
                  ariaLabel="Đang tải bảng dữ liệu..."
                  columns={[
                    { header: 'Mã', variant: 'mono', widths: ['w-20', 'w-24'] },
                    { header: 'Thông tin', variant: 'text', widths: ['w-40', 'w-48'] },
                    { header: 'Tiến độ', variant: 'mono', widths: ['w-24', 'w-28'] },
                    { header: 'Chỉ số', variant: 'mono', align: 'right', widths: ['w-14', 'w-16'] },
                    { header: 'Trạng thái', variant: 'text', align: 'right', widths: ['w-24', 'w-28'], cellClassName: 'py-2.5 text-right' },
                  ]}
                />
              ) : effectiveTab === 'schools' || effectiveTab === 'questions' ? (
                <CardGridSkeleton
                  count={effectiveTab === 'questions' ? 3 : 6}
                  columnsClassName={
                    effectiveTab === 'questions'
                      ? 'grid-cols-1 md:grid-cols-3 gap-4'
                      : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'
                  }
                  ariaLabel="Đang tải danh sách dữ liệu..."
                />
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {[1, 2, 3, 4].map((i) => (
                      <div
                        key={i}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                      >
                        <div className="h-3 w-28 rounded bg-slate-200 dark:bg-slate-800 motion-safe:animate-pulse" />
                        <div className="h-8 w-20 rounded bg-slate-200 dark:bg-slate-800 motion-safe:animate-pulse" />
                        <div className="h-3 w-32 rounded bg-slate-100 dark:bg-slate-800/70 motion-safe:animate-pulse" />
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                      <ListSkeleton variant="detailed" rows={4} />
                    </div>
                    <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                      <ListSkeleton variant="compact" rows={5} />
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : db ? (
            <>
              {effectiveTab === 'overview' && (
                <OverviewView
                  db={db}
                  scopedSchoolId={scopedSchoolId}
                  loading={isFetchingData}
                  onNavigate={setActiveTab}
                />
              )}
              {effectiveTab === 'schools' && (
                <SchoolsStudentsView
                  db={db}
                  currentTeacher={teacher}
                  loading={isFetchingData}
                  onRefresh={refreshData}
                  onNotify={notify}
                  onOpenTeachersTab={
                    permissions.canViewTeachers
                      ? () => setActiveTab('teachers')
                      : undefined
                  }
                />
              )}
              {effectiveTab === 'teachers' && permissions.canViewTeachers && (
                <TeacherManagementView
                  db={db}
                  currentTeacher={teacher}
                  loading={isFetchingData}
                  onRefresh={refreshData}
                  onNotify={notify}
                  onOpenSupabase={
                    permissions.canManageSupabase
                      ? () => setActiveTab('supabase')
                      : undefined
                  }
                />
              )}
              {effectiveTab === 'questions' && (
                <QuestionBankView
                  db={db}
                  canEdit={permissions.canEditQuestionBank}
                  loading={isFetchingData}
                  onRefresh={refreshData}
                  onNotify={notify}
                />
              )}
              {effectiveTab === 'tasks' && (
                <ClassTasksView
                  db={db}
                  currentTeacher={teacher}
                  serverSyncedPerfMs={serverSyncedPerfMs}
                  loading={isFetchingData}
                  onRefresh={refreshData}
                  onNotify={notify}
                />
              )}
              {effectiveTab === 'battle' && permissions.canHostBattle && (
                <BattleControlView
                  db={db}
                  currentTeacher={teacher}
                  loading={isFetchingData}
                  realtimeConfig={realtimeConfig}
                  onRefresh={refreshData}
                  onSilentRefresh={silentSyncLiveActivity}
                  onNotify={notify}
                />
              )}
              {effectiveTab === 'reports' && (
                <ReportsView
                  db={db}
                  scopedSchoolId={scopedSchoolId}
                  loading={isFetchingData}
                />
              )}
              {effectiveTab === 'supabase' && permissions.canManageSupabase && (
                <SupabaseView
                  db={db}
                  canManageTeachers={permissions.canManageTeachers}
                  loading={isFetchingData}
                  onRefresh={refreshData}
                  onNotify={notify}
                />
              )}
            </>
          ) : null}
          </div>
        </main>
      </div>

      {(supabaseStatusText || syncingStartupSupabase) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-busy="true"
          aria-labelledby="supabase-loading-modal-title"
          data-testid="supabase-loading-modal"
          className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900 flex items-center justify-center">
              <Loader2 className="w-6 h-6 text-blue-600 dark:text-blue-400 animate-spin" />
            </div>
            <div className="space-y-1.5">
              <h2
                id="supabase-loading-modal-title"
                className="font-display text-base font-bold text-slate-900 dark:text-white"
              >
                Đang chờ phản hồi từ Supabase
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {supabaseStatusText ||
                  'Đang tải và đồng bộ Ngân hàng Câu hỏi từ Supabase...'}
              </p>
            </div>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              Vui lòng đợi trong giây lát, không đóng hoặc tải lại trang.
            </p>
          </div>
        </div>
      )}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
