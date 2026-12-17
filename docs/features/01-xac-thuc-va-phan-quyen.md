# Tính năng 01: Xác thực & Phân quyền Giáo viên (3 cấp liên trường)

**Trạng thái:** Đã hoàn thành (đọc/ghi trực tiếp Supabase `public.admin_teachers` / Supabase Auth + **Cookie `HttpOnly` HMAC-SHA256 giữ phiên khi F5** & Bearer Token `scrypt`)  
**Cập nhật lần cuối:** 2026-12-17

---

## 1. Mã nguồn liên quan

| Lớp | File | Thành phần / Hàm chính |
|---|---|---|
| Kiểu dữ liệu | `src/types/ic3.ts` | `AdminRole = 'teacher_lv1' | 'teacher_lv2' | 'master'`, `TeacherAccountStatus = 'active' | 'locked'`, `AdminTeacher`, `SafeTeacher` |
| Logic thuần | `src/utils/ic3Rules.ts` | `ADMIN_ROLE_PERMISSIONS`, `ADMIN_ROLE_LIST`, `normalizeAdminRole()`, `normalizeTeacherStatus()`, `getTeacherPermissions()`, `getTeacherPermissionDetails()`, `canDeleteOrDemoteMaster()`, `filterTeachers()`, `summarizeTeachersByRole()`, `summarizeTeacherStatuses()`, `buildAdminTeachersSupabasePayload()`, `mapSupabaseRowToAdminTeacher()`, `mergeRemoteTeachersWithLocal()`, `isSafeRemoteSupabaseUrl()` |
| Kiểm thử | `src/utils/ic3Rules.test.ts` & `server/app.test.ts` | Unit test ma trận quyền 3 cấp, bảng chi tiết 7 quyền, trạng thái tài khoản, lọc/đếm giáo viên, chặn xóa/hạ quyền/khóa Master cuối cùng, đăng nhập/403/401, **duy trì phiên cookie `HttpOnly` qua F5**, CSRF & fallback schema |
| Frontend | `src/components/AuthScreen.tsx` | Form đăng nhập (truyền cấu hình Supabase tùy chọn hoặc dùng biến môi trường server), 3 nút truy cập nhanh theo từng cấp quyền, nút đổi giao diện Sáng/Tối |
| Frontend | `src/App.tsx` | Tự động khôi phục phiên đăng nhập khi tải lại trang (F5) qua `api.restoreSession()` và giữ tab đang mở (`ic3_admin_active_tab`), ẩn tab theo quyền (`teachers` chỉ hiện cho LV2/Master; `battle`, `supabase` chỉ hiện cho Master), hỗ trợ `?autostart=1` |
| Frontend | `src/components/TeacherManagementView.tsx` | Tab *"Quản lý Giáo viên"* (`canViewTeachers` cho LV2 & Master): LV2 **chỉ xem** danh sách + chi tiết quyền (`Eye`), ẩn hoàn toàn thao tác Cấp/Sửa/Khóa/Xóa/Đồng bộ; Master (`canManageTeachers`) có toàn quyền CRUD + đồng bộ 2 chiều với Supabase |
| API Client | `src/utils/api.ts` | `setAuthToken()`, gửi `credentials: 'same-origin'` & header `X-Requested-With`, gắn `Authorization: Bearer <token>` (khi có) & `X-Supabase-*`, `restoreSession()`, `login()`, `logout()`, `createTeacher()`, `updateTeacher()`, `deleteTeacher()`, `syncTeachersToSupabase()`, `pullTeachersFromSupabase()` |
| Backend & Serverless | `server/app.ts`, `server/supabaseStore.ts`, `server/security.ts`, `api/index.ts` | `hashTeacherPassword()`, `verifyTeacherPassword()`, `signSessionToken()` (24 giờ, kèm `userId` & `email`), `verifySessionPayload()`, `buildSessionCookieHeader()`, `buildClearSessionCookieHeader()`, `GET /api/auth/session`, `POST /api/auth/login`, `POST /api/auth/logout`, `requireAuth` (chấp nhận cả `HttpOnly` cookie lẫn Bearer token + kiểm tra CSRF cho mutation cookie), `requireRoles()` |
| Dữ liệu | `src/data/seedData.ts` | 3 tài khoản giáo viên mẫu (`status: 'active'`, không gắn `schoolId`) + bảng `public.admin_teachers` (`user_id text primary key`, `password_hash`, RLS) trong SQL DDL |

---

## 2. Mô tả Nghiệp vụ & Giao diện

### 2.1. Đăng nhập (`AuthScreen.tsx` + `POST /api/auth/login`) & Quản lý Phiên
- Khi có cấu hình Supabase (ưu tiên biến môi trường `SUPABASE_URL` / `SUPABASE_ANON_KEY` trên Vercel/server hoặc cấu hình `X-Supabase-*` từ trình duyệt), `POST /api/auth/login` kiểm tra URL hợp lệ rồi truy vấn `public.admin_teachers` thông qua `findAdminTeacherInSupabaseByEmail()` (có cơ chế fallback sang `select('*')` nếu bảng Supabase cũ chưa bổ sung đủ cột như `password_hash` hay `status`):
  1. Đối chiếu mật khẩu qua `password_hash` (`scrypt` hoặc so khớp giá trị plaintext khi giáo viên tạo trực tiếp dòng mẫu trong Supabase Table Editor rồi tự băm nâng cấp), hoặc fallback `supabase.auth.signInWithPassword({ email, password })` (hỗ trợ trường hợp tài khoản tạo qua Supabase Auth).
  2. Kiểm tra trạng thái `status === 'locked'` (trả `403`).
  3. Cấp **Cookie phiên `HttpOnly` (`ic3_admin_session`, hạn 24 giờ)** ký **HMAC-SHA256 stateless** (gắn `Secure; SameSite=None; Partitioned` trên HTTPS/iframe hoặc `SameSite=Lax` trên HTTP localhost) đồng thời trả về Bearer Token cho API client (gắn cả `userId` và `email` trong payload để `requireAuth` tra cứu lại chính xác trên mọi Serverless instance qua `getTeacherFromSupabaseById()` / `findAdminTeacherInSupabaseByEmail()`).
  4. Khi chưa cấu hình Supabase hoặc bảng `admin_teachers` đang trống, tự động fallback xác thực qua `server/localStore.ts`.
- **Duy trì đăng nhập khi nhấn F5 / tải lại trang:** Phiên đăng nhập được lưu an toàn trong **Cookie `HttpOnly` ký HMAC-SHA256** (trình duyệt tự động giữ qua F5, JavaScript không đọc được token, tuyệt đối không lưu mật khẩu hay token vào `localStorage`/`sessionStorage`, và không bao giờ trả `password_hash` về trình duyệt). Khi tải lại trang (`App.tsx`), ứng dụng gọi `GET /api/auth/session` (`api.restoreSession()`) để xác thực lại tài khoản giáo viên từ server, giữ nguyên tab đang làm việc (`ic3_admin_active_tab` trong `sessionStorage`) mà không phải đăng nhập lại.
- Hỗ trợ **3 nút Truy cập nhanh tài khoản mẫu** đại diện cho 3 cấp quyền liên trường:
  - **Giáo viên Master:** `admin@ic3master.edu.vn` / `admin123` (`role: 'master'`).
  - **GV Chuyên môn (LV2):** `chuyenmon.lv2@ic3master.edu.vn` / `teacher123` (`role: 'teacher_lv2'`).
  - **GV Giảng dạy (LV1):** `giangday.lv1@ic3master.edu.vn` / `teacher123` (`role: 'teacher_lv1'`).
- Hỗ trợ tham số URL `?autostart=1` (`App.tsx`) để tự động đăng nhập tài khoản Master khi kiểm thử tự động.
- Khi bấm **Đăng xuất**, gọi `POST /api/auth/logout` để thu hồi token trên server, xóa cookie phiên `ic3_admin_session` (`Max-Age=0`), xóa token khỏi bộ nhớ trình duyệt và đưa `activeTab` về mặc định.

### 2.2. Mô hình 3 Nhóm Quyền Liên trường (Quản lý tất cả các trường trong hệ thống)

Mọi tài khoản giáo viên đều **không bị khóa vào một trường cố định** (`schoolId` đã được loại bỏ). Tất cả 3 cấp đều quản lý lớp học, học sinh, bài tập và báo cáo trên **toàn bộ các trường có trong dữ liệu hệ thống**, chỉ khác nhau về quyền can thiệp hệ thống:

| Nhóm quyền | Mã `role` | Phạm vi Trường/Lớp/HS | Ngân hàng Câu hỏi & Bộ đề | Giao Bài tập Lớp & Giải lao | Thi đấu Realtime | Kết nối Supabase | Quản lý Giáo viên |
|---|---|---|---|---|---|---|---|
| **Giáo viên Giảng dạy (LV1)** | `teacher_lv1` | **Chỉ xem** Trường, Lớp, Học sinh & xuất CSV/Excel | **Chỉ xem** (duyệt 4 tầng, xem câu hỏi, Hotspot & bộ đề) | **Chỉ xem** (xem bài tập & đồng hồ giải lao; không sửa/reset) | **Không** (ẩn tab & chặn API `403`) | **Không** (ẩn tab & chặn API `403`) | **Không** (ẩn tab & `teachers: []`) |
| **Giáo viên Chuyên môn (LV2)** | `teacher_lv2` | **Toàn quyền** (thêm/sửa/xóa Trường, Lớp, HS, nhập/xuất, reset MK) | **Toàn quyền** (thêm/sửa/xóa/sắp xếp 4 tầng + Bộ đề) | **Toàn quyền** (giao/sắp xếp/xóa bài tập, reset giải lao) | **Không** (ẩn tab & chặn API `403`) | **Không** (ẩn tab & chặn API `403`) | **Chỉ xem** (xem danh sách & chi tiết quyền; không thêm/sửa/khóa/xóa/đồng bộ `admin_teachers`) |
| **Giáo viên Master (LV3)** | `master` | **Toàn quyền** | **Toàn quyền** | **Toàn quyền** | **Có** | **Toàn quyền** (bao gồm `admin_teachers`) | **Toàn quyền** (CRUD cấp tài khoản, đổi quyền, khóa/mở khóa, xóa, đồng bộ Supabase) |

---

## 3. Quy tắc & Ràng buộc Xử lý (Frontend & Backend)

1. **Xác thực & Bảo mật Mật khẩu:**
   - Mật khẩu giáo viên lưu trong `data/ic3_admin_db.json` được băm bằng `crypto.scryptSync` ngẫu nhiên 16-byte salt (`scrypt$<salt>$<hash>`) và đối chiếu qua `crypto.timingSafeEqual`.
   - Khi khởi động (`ensureDb()`), `server.ts` tự động migrate dữ liệu cũ (`super_admin` → `master`, `teacher` → `teacher_lv1`), loại bỏ `schoolId`, băm toàn bộ mật khẩu plaintext còn sót, và bổ sung tài khoản mẫu LV2 nếu DB cũ chưa có.
2. **Kiểm tra quyền & Chống CSRF trên Backend (`requireAuth` + `requireRoles`):**
   - Tất cả endpoint `/api/*` (trừ `/api/health`, `/api/auth/login` và `/api/auth/session`) bắt buộc phải có **Cookie `ic3_admin_session` (`HttpOnly`)** hoặc header `Authorization: Bearer <token>` hợp lệ (nếu sai/hết hạn/thu hồi trả `401` và xóa cookie).
   - Với các request ghi (`POST`/`PUT`/`PATCH`/`DELETE`) xác thực bằng Cookie, server kiểm tra thêm header `X-Requested-With` hoặc đối khớp `Origin` với `X-Forwarded-Host`/`Host` để chống CSRF.
   - `GET /api/bootstrap`, `GET /api/supabase/realtime-config`, `GET /api/live-activity`, `GET /api/live-events`: yêu cầu `requireAuth` (`LV1`, `LV2`, `Master`). Riêng `/api/bootstrap` trả `teachers` (ẩn `password`) cho `teacher_lv2` (chỉ xem) & `master`, trả `teachers: []` với `teacher_lv1`.
   - Toàn bộ route ghi học vụ (`/api/schools*`, `/api/classes*` gồm `POST /api/classes/:id/sync-student-ranks`, `/api/students*` gồm `POST /api/students/batch-delete`, `/api/class-tasks/*`, `/api/submissions*` gồm `DELETE`/`batch-delete`, `/api/modules*`, `/api/knowledge-categories*`, `/api/knowledge-parts*`, `/api/questions*` gồm `POST /api/questions/parse-from-image`, `/api/question-sets*`, `/api/question-bank/import-remote`, `/api/storage/hotspot-*`): cho phép `teacher_lv2` và `master` (`403 Forbidden` nếu là `teacher_lv1`).
   - Nhóm `/api/teachers*` (thêm/sửa/xóa/kéo/đẩy giáo viên), `/api/battle-configs/*`, `/api/battle-rooms*`, và `/api/supabase/test|sample|seed`: chỉ cho phép `master` (`403 Forbidden` nếu là `teacher_lv1` hoặc `teacher_lv2`).
3. **Bảo vệ & Trạng thái Tài khoản (`active` / `locked`):**
   - Tài khoản có trạng thái `locked` bị chặn đăng nhập (`403`) và tự vô hiệu hóa phiên truy cập API (`401`).
   - Không cho phép xóa, hạ cấp hoặc tạm khóa tài khoản `master` đang hoạt động duy nhất còn lại (`canDeleteOrDemoteMaster()`).
   - Không cho phép tài khoản `master` tự xóa, tự hạ cấp hoặc tự tạm khóa chính mình khi đang đăng nhập.

---

## 4. Hạn chế hiện tại & Hướng phát triển

- Ở môi trường xem trước, policy RLS cho `public.admin_teachers` hiện mở cho `anon, authenticated` nhằm đồng bộ thuận tiện từ cấu hình Project URL + Anon Key; khi triển khai production nhiều giáo viên, nên chuyển sang xác thực Supabase Auth + siết policy RLS theo `auth.uid()` và đẩy `password_hash` về phía server/Auth hoàn toàn.

---

## 5. Nhật ký thay đổi

- **2026-12-17:** Áp dụng `requireRoles('teacher_lv2', 'master')` cho route `POST /api/questions/parse-from-image` (chặn `teacher_lv1` với `403`, chỉ cho phép giáo viên có quyền soạn câu hỏi sử dụng AI trích xuất ảnh).
- **2026-12-16:** Bổ sung `requireAuth` cho `GET /api/supabase/realtime-config`, `GET /api/live-activity`, `GET /api/live-events` và `requireRoles('teacher_lv2', 'master')` cho `POST /api/classes/:id/sync-student-ranks`, `POST /api/students/batch-delete`, `DELETE /api/submissions/:id`, `POST /api/submissions/batch-delete`.
- **2026-12-12 (Bỏ quyền Thi đấu Realtime và Kết nối Supabase ở LV2):** Thu hẹp quyền `teacher_lv2` chỉ còn toàn quyền học vụ (Trường/Lớp/HS, Ngân hàng Câu hỏi & Bộ đề, Giao Bài tập Lớp, Báo cáo) và chế độ chỉ xem Giáo viên; cả tab lẫn API `/api/battle-*` và `/api/supabase/*` đều khóa chỉ dành cho `master`.
- **2026-12-11 (Cập nhật lại phân quyền 3 cấp LV1 / LV2 / LV3 Master):** Chuyển **LV1** sang chế độ **chỉ xem hoàn toàn** (xem tổng quan, trường/lớp/học sinh, ngân hàng câu hỏi, bài tập lớp và báo cáo/xuất CSV-Excel; chặn toàn bộ thao tác thêm/sửa/xóa/reset trên cả UI lẫn API); giữ **LV3 (Master)** toàn quyền hệ thống.
- **2026-12-02 (Giữ phiên đăng nhập khi F5 / tải lại trang):** Bổ sung cookie phiên `HttpOnly` ký HMAC-SHA256 (`ic3_admin_session`, hạn 24 giờ, hỗ trợ `Secure; SameSite=None; Partitioned` cho HTTPS/iframe và `SameSite=Lax` cho HTTP localhost) khi đăng nhập; thêm endpoint `GET /api/auth/session` và `api.restoreSession()` để khôi phục phiên giáo viên tự động khi tải lại trang trong `App.tsx` (kèm giữ tab đang mở trong `sessionStorage`), kiểm tra nguồn gốc CSRF (`X-Requested-With` / `Origin`) cho mọi mutation xác thực bằng cookie và thu hồi/xóa sạch cookie khi bấm Đăng xuất.
- **2026-11-24 / 2026-11-23 (Vercel Serverless Auth & Sửa lỗi 500/404 đăng nhập):** Chuyển xử lý sang `server/app.ts` + `server/supabaseStore.ts` + `api/index.ts`; sửa lỗi `404` trên Vercel nhờ `normalizeApiUrl()` và `vercel.json`; sửa lỗi `500` khi đăng nhập tài khoản tạo trực tiếp trên Supabase bằng fallback `select('*')` khi thiếu cột (`42703`/`PGRST204`), xử lý trường hợp chưa băm mật khẩu hoặc xác thực qua Supabase Auth, và gắn thêm `email` vào payload token HMAC-SHA256 stateless.
- **2026-11-23 (Đồng bộ Supabase `admin_teachers` & Tích hợp Đăng nhập):** Mở rộng `public.admin_teachers` với `user_id text primary key`, cột `password_hash`, bỏ `school_id` và bật RLS; tích hợp xác thực đăng nhập (`POST /api/auth/login`) qua `public.admin_teachers` và `supabase.auth.signInWithPassword`; thêm đồng bộ live CRUD + API đẩy/kéo danh sách giáo viên (`/api/teachers/sync-supabase`, `/api/teachers/pull-supabase`) trong `TeacherManagementView` và `SupabaseView`.
- **2026-11-21 (cập nhật Modal & Icon trạng thái):** Nâng cấp `TeacherManagementView.tsx`: hiển thị cột *Trạng thái tài khoản* dạng icon gọn, bỏ cột văn bản *Quyền thao tác* thay bằng nút **Chi tiết quyền** mở Modal Box mô tả đầy đủ 7 quyền cụ thể của từng giáo viên, mở Modal Box riêng khi bấm **Sửa** và mở Confirm Modal Box xác nhận khi bấm **Xóa**.
- **2026-11-21 (cập nhật giao diện & trạng thái):** Cập nhật `TeacherManagementView.tsx` loại bỏ hoàn toàn phần hiển thị/điều phối trường học cũ, bổ sung chỉnh sửa vai trò trực tiếp trên từng dòng danh sách, thêm trạng thái tài khoản (`active` / `locked`), bộ lọc trạng thái và kiểm tra chặn đăng nhập/khóa tài khoản Master cuối cùng trên server.
- **2026-11-21 (bổ sung):** Tách màn hình quản lý & phân quyền giáo viên thành tab riêng `TeacherManagementView.tsx` (chỉ hiển thị với `master`), bổ sung tìm kiếm và bộ lọc theo 3 cấp quyền, giữ nguyên nguyên tắc mọi giáo viên tự do truy cập toàn bộ trường học mà không cần điều phối/gán trường.
- **2026-11-21:** Thiết kế lại hoàn toàn hệ thống phân quyền theo mô hình liên trường 3 cấp (**Giáo viên Giảng dạy - LV1**, **Giáo viên Chuyên môn - LV2**, **Giáo viên Master**); loại bỏ `schoolId` cố định của giáo viên; bổ sung băm mật khẩu `scrypt`, Bearer Token HMAC-SHA256 trong bộ nhớ JS, route guard trên toàn bộ REST API, API `PUT /api/teachers/:userId` sửa vai trò/mật khẩu, và chế độ Chỉ xem cho LV1 ở Ngân hàng Câu hỏi.
- **2026-11-20:** Rà soát và tài liệu hóa đầy đủ luồng đăng nhập, `?autostart=1` và phạm vi phân quyền cũ.
