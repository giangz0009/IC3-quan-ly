# Lưu trữ Kiến trúc Frontend: `src/App.tsx`

**Nguồn gốc:** `src/App.tsx` (923 dòng)  
**Cập nhật bản lưu:** 2026-12-16

---

## 1. Tổng quan Vai trò
`src/App.tsx` là khung điều phối gốc của toàn bộ ứng dụng React **IC3 Master Admin**:
- Quản lý chế độ giao diện Sáng/Tối (`ic3_admin_theme` trong `localStorage`).
- **Khôi phục phiên đăng nhập qua F5 (`restoringSession` + `api.restoreSession()`):** Khi tải lại trang, hiển thị màn hình chờ `data-testid="session-restoring-screen"`, gọi `GET /api/auth/session` khôi phục phiên từ Cookie `HttpOnly` và giữ nguyên tab đang mở (`ic3_admin_active_tab` trong `sessionStorage`), hỗ trợ `?autostart=1`.
- Tự đồng bộ dữ liệu khởi động từ Supabase khi server chạy chế độ cục bộ (`!health?.supabaseConfigured && getQuestionBankSupabaseEnabled()`), sau đó gọi `api.bootstrap()` và lưu `serverSyncedPerfMs = performance.now()` để đồng bộ bộ đếm giải lao.
- **Đồng bộ Realtime khi Học sinh nộp bài xong (`syncLiveActivity`):**
  - Lấy cấu hình an toàn từ `GET /api/supabase/realtime-config` (tự làm mới khi nhận sự kiện `ic3-supabase-config-changed`).
  - Khi có Supabase: đăng ký `supabase.channel(...)` lắng nghe `postgres_changes` (`event: '*'`) trên bảng `student_task_submissions` và `student_break_states` (debounce 350ms).
  - Khi chưa có Supabase (chế độ Local DB): mở `EventSource('/api/live-events')` lắng nghe sự kiện `activity`.
  - Bổ sung đồng bộ nhẹ khi quay lại tab (`focus` / `visibilitychange`, cooldown 3s).
  - Gọi `GET /api/live-activity`, hợp nhất âm thầm `serverNow`, `submissions`, `breakStates` vào state `db` (không reset scroll/form đang thao tác) và thông báo Toast (`formatNewSubmissionsToast`) khi có bài nộp mới (`findNewlyArrivedSubmissions`).
- Tính quyền truy cập 8 tab (`overview`, `schools`, `teachers`, `questions`, `tasks`, `battle`, `reports`, `supabase`) theo `getTeacherPermissions(teacher.role)` (`canViewTeachers`, `canHostBattle`, `canManageSupabase`).
- Render bố cục cố định (`h-dvh overflow-hidden`), thanh bên Desktop (`260px`), Mobile drawer, Header (nút **Làm mới** `data-testid="header-refresh-btn"` và nút đổi giao diện Sáng/Tối), **Skeleton Loading theo ngữ cảnh tab**, **Modal Loading Supabase toàn màn hình (`z-[100]`)** và hệ thống **ToastContainer**.

---

## 2. Cấu hình Điều hướng & Phân quyền Tab

```tsx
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
```

Quy tắc lọc tab theo quyền:
```tsx
const permissions = getTeacherPermissions(teacher.role);
const visibleNavItems = NAV_ITEMS.filter((item) => {
  if (item.id === 'teachers') return permissions.canViewTeachers; // LV2 (chỉ xem) & Master
  if (item.id === 'battle') return permissions.canHostBattle;     // Chỉ Master
  if (item.id === 'supabase') return permissions.canManageSupabase; // Chỉ Master
  return true;
});
```

---

## 3. Khởi tạo, Bootstrap, Realtime Live Sync & Đăng xuất

```tsx
const refreshData = useCallback(async () => {
  setLoadingDb(true);
  setLoadError(null);
  try {
    const data = await api.bootstrap();
    knownSubmissionIdsRef.current = new Set(data.submissions.map((s) => s.id));
    hasInitializedSubmissionsRef.current = true;
    setServerSyncedPerfMs(typeof performance !== 'undefined' ? performance.now() : 0);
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
    if (!teacher || liveSyncInFlightRef.current) return;
    liveSyncInFlightRef.current = true;
    try {
      const live = await api.getLiveActivity();
      const newlyArrived = hasInitializedSubmissionsRef.current
        ? findNewlyArrivedSubmissions(knownSubmissionIdsRef.current, live.submissions)
        : [];
      knownSubmissionIdsRef.current = new Set(live.submissions.map((s) => s.id));
      hasInitializedSubmissionsRef.current = true;

      setServerSyncedPerfMs(typeof performance !== 'undefined' ? performance.now() : 0);
      setDb((prev) =>
        prev
          ? {
              ...prev,
              serverNow: live.serverNow,
              submissions: live.submissions,
              breakStates: live.breakStates,
            }
          : prev
      );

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
    }
  },
  [teacher, notify]
);
```

---

## 4. Ánh xạ Component theo Tab & Global Overlays

- `overview` → `<OverviewView db={db} scopedSchoolId={scopedSchoolId} loading={isFetchingData} onNavigate={setActiveTab} />`
- `schools` → `<SchoolsStudentsView db={db} currentTeacher={teacher} loading={isFetchingData} onRefresh={refreshData} onNotify={notify} onOpenTeachersTab={...} />`
- `teachers` (`permissions.canViewTeachers`) → `<TeacherManagementView db={db} currentTeacher={teacher} loading={isFetchingData} onRefresh={refreshData} onNotify={notify} onOpenSupabase={...} />`
- `questions` → `<QuestionBankView db={db} canEdit={permissions.canEditQuestionBank} loading={isFetchingData} onRefresh={refreshData} onNotify={notify} />`
- `tasks` → `<ClassTasksView db={db} currentTeacher={teacher} serverSyncedPerfMs={serverSyncedPerfMs} loading={isFetchingData} onRefresh={refreshData} onNotify={notify} />`
- `battle` (`permissions.canHostBattle`) → `<BattleControlView db={db} currentTeacher={teacher} loading={isFetchingData} onRefresh={refreshData} onNotify={notify} />`
- `reports` → `<ReportsView db={db} scopedSchoolId={scopedSchoolId} loading={isFetchingData} />`
- `supabase` (`permissions.canManageSupabase`) → `<SupabaseView db={db} canManageTeachers={permissions.canManageTeachers} loading={isFetchingData} onRefresh={refreshData} onNotify={notify} />`

### Skeleton Loading, Modal Loading Supabase & Toast
- Khi `!db && isFetchingData`: hiển thị `data-testid="bootstrap-skeleton"` tương ứng theo từng tab.
- Khi `db` đã có và người dùng bấm **Làm mới**: truyền `loading={isFetchingData}` xuống từng view con để hiển thị `TableSkeletonRows` / `CardGridSkeleton` / `ListSkeleton`.
- Modal `data-testid="supabase-loading-modal"` (`fixed inset-0 z-[100]`) hiển thị khi `supabaseStatusText || syncingStartupSupabase` khác rỗng.
- `<ToastContainer toasts={toasts} onDismiss={dismissToast} />` tự phân loại thông báo (`success`, `warning`, `error`, `info`).
