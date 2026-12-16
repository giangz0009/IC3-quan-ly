# Tính năng 08: Kết nối, Chẩn đoán, Realtime & Modal Loading Supabase

**Trạng thái:** Đã hoàn thành (Serverless 17-bảng trực tiếp + **Section 8 SQL `supabase_realtime`** + Modal Loading toàn màn hình, chỉ Master)  
**Cập nhật lần cuối:** 2026-12-16

---

## 1. Mã nguồn liên quan

| Lớp | File | Thành phần / Hàm chính |
|---|---|---|
| Frontend (Tab) | `src/components/SupabaseView.tsx` | Form cấu hình URL/Anon Key (tùy chọn bổ sung ngoài biến môi trường Vercel; phát sự kiện `ic3-supabase-config-changed` khi lưu/xóa), hiển thị trạng thái kết nối backend (`/api/health`), bảng kiểm tra lược đồ 15/17 bảng (`TableSkeletonRows`) & đọc thử 8 dòng (`ListSkeleton`), SQL DDL đầy đủ (gồm Section 8 Realtime) |
| Frontend (Global Modal & Realtime) | `src/App.tsx` | Lắng nghe `subscribeSupabaseActivity`, quản lý `syncingStartupSupabase`, render Modal Loading toàn màn hình `z-[100]` (`[data-testid="supabase-loading-modal"]`); gọi `GET /api/supabase/realtime-config` để kết nối `supabase_realtime` theo dõi `student_task_submissions` & `student_break_states` |
| Backend Store | `server/app.ts`, `server/supabaseStore.ts` & `src/utils/supabaseMappers.ts` | Đọc/ghi trực tiếp 17 bảng Supabase, kiểm tra lược đồ, đọc thử 8 câu, nạp toàn bộ database lên Supabase theo thứ tự khóa ngoại chuẩn UUID, `GET /api/supabase/realtime-config`, `GET /api/live-activity`, `fetchLiveActivityFromSupabase()` |
| Supabase Client | `src/utils/supabaseClient.ts` | Quản lý cấu hình `localStorage` (`X-Supabase-*`), `createBrowserSupabaseClient()` dùng cho Realtime client (không lưu session vào Auth Storage), pub/sub `trackSupabaseCall` / `runTrackedSupabaseActivity`, và hàm pull dự phòng khi server chạy Local DB |
| Logic thuần | `src/utils/ic3Rules.ts` | `formatSupabaseLoadingStatus()`, `buildQuestionBankSupabasePayload()`, `buildAdminTeachersSupabasePayload()`, `mergeRemoteTeachersWithLocal()`, `findNewlyArrivedSubmissions()`, `formatNewSubmissionsToast()` |
| SQL DDL | `src/data/seedData.ts` | Hằng số `SUPABASE_SCHEMA_SQL` (17 bảng + FK + Migration nâng cấp `primary_levels`/`student_rank`/`task_title` + RLS + `get_server_now()` + Storage `hotspot-images` + **Section 8 `REPLICA IDENTITY FULL` & publication `supabase_realtime`**) |

---

## 2. Mô tả Nghiệp vụ & Giao diện

### 2.1. Cơ chế Kết nối 2 lớp (Vercel Env + Trình duyệt) & Realtime Config
- **Mặc định ở Production / Vercel:** Backend đọc trực tiếp biến môi trường `SUPABASE_URL` và `SUPABASE_ANON_KEY`; toàn bộ mọi tab đọc/ghi trực tiếp lên Supabase ngay cả khi trình duyệt chưa nhập gì ở `SupabaseView`.
- **Cấu hình bổ sung trên trình duyệt (`localStorage`):** `SupabaseView` cho phép Giáo viên Master lưu/xóa `ic3_admin_supabase_url` & `ic3_admin_supabase_anon_key` để truyền qua header `X-Supabase-Url` / `X-Supabase-Anon-Key`. Khi lưu hoặc xóa cấu hình, component phát sự kiện `window.dispatchEvent(new Event('ic3-supabase-config-changed'))` để `App.tsx` tự động kết nối lại kênh Realtime mà không cần tải lại trang.
- **Realtime Config Endpoint (`GET /api/supabase/realtime-config`):** Trả về `{ configured, url, anonKey }` cho phiên giáo viên đã xác thực (`requireAuth`) nhằm phục vụ kết nối WebSocket `supabase_realtime` phía trình duyệt ngay cả khi key chỉ khai báo ở biến môi trường Vercel/server.

### 2.2. Các Tác vụ Quản trị & Chẩn đoán tại `SupabaseView` (Chỉ dành cho Master)
1. **Kiểm tra kết nối & Lược đồ (`POST /api/supabase/test`):** Đo độ trễ (ms) và kiểm tra 15 bảng cốt lõi (`schools`, `classes`, `students`, `admin_teachers`, `ic3_modules`, `knowledge_categories`, `knowledge_parts`, `questions`, `question_sets`, `class_task_configs`, `class_tasks`, `student_task_submissions`, `student_break_states`, `class_battle_configs`, `battle_rooms`).
2. **Đồng bộ / Nạp dữ liệu mẫu 17 bảng lên Supabase (`POST /api/supabase/seed`):** Upsert theo thứ tự phụ thuộc khóa ngoại với UUID chuẩn RFC4122.
3. **Đọc thử 8 dòng (`POST /api/supabase/sample`):** Truy vấn trực tiếp 8 dòng từ `knowledge_parts` và 8 dòng từ `questions`.
4. **Sao chép SQL DDL (`SUPABASE_SCHEMA_SQL`):** Bao gồm đầy đủ 17 bảng, migration cột mới (`primary_levels`, `student_rank`, `last_name`, `first_name`, `task_title`, `is_enabled`), RLS, `public.get_server_now()`, Storage `hotspot-images`, và **Mục 8 bật `REPLICA IDENTITY FULL` + `supabase_realtime` publication cho 4 bảng** (`class_task_configs`, `class_tasks`, `student_task_submissions`, `student_break_states`).

### 2.3. Hệ thống Modal Loading Toàn màn hình (`App.tsx` + `supabaseClient.ts`)
- Mọi lời gọi bọc qua `trackSupabaseCall` / `runTrackedSupabaseActivity` đều hiển thị Modal `[data-testid="supabase-loading-modal"]` (`fixed inset-0 z-[100]`, `aria-busy="true"`). *(Riêng `GET /api/live-activity` chạy âm thầm cho Realtime để không làm gián đoạn thao tác giáo viên).*

---

## 3. Quy tắc & Ràng buộc Xử lý

1. **Giới hạn quyền truy cập:** Tab **Kết nối Supabase** chỉ hiển thị cho **Master** (`permissions.canManageSupabase`), và `/api/supabase/test`, `/sample`, `/seed` khóa bởi `requireRoles('master')` (`403` cho `teacher_lv1` và `teacher_lv2`). Riêng `GET /api/supabase/realtime-config` mở cho mọi giáo viên đã đăng nhập (`requireAuth`) vì chỉ cung cấp URL/Anon Key công khai để nhận sự kiện Realtime.
2. **Cảnh báo bảo mật Production:** Khi siết RLS trên Supabase trong tương lai, cần giữ quyền `SELECT` hoặc Realtime phù hợp cho 4 bảng trong publication `supabase_realtime`.

---

## 4. Nhật ký thay đổi

- **2026-12-16 (Đồng bộ Realtime 4 bảng & SQL Section 8):** Bổ sung Section 8 trong `SUPABASE_SCHEMA_SQL` (`REPLICA IDENTITY FULL` + `supabase_realtime` cho `class_task_configs`, `class_tasks`, `student_task_submissions`, `student_break_states`), route `GET /api/supabase/realtime-config`, `GET /api/live-activity`, `createBrowserSupabaseClient()` và sự kiện `ic3-supabase-config-changed` trong `SupabaseView.tsx`.
- **2026-11-24 – 2026-11-20:** Skeleton loading, gỡ đồng bộ thủ công khỏi Ngân hàng Câu hỏi, chuyển chẩn đoán & seed 17 bảng lên Backend Serverless, Storage `hotspot-images` & Modal Loading `z-[100]`.
