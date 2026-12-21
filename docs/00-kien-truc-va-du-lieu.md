# Kiến trúc Hệ thống, Mô hình Dữ liệu & API

**Cập nhật lần cuối:** 2026-12-17  
**File nguồn liên quan:** `api/index.ts`, `vercel.json`, `.env.example`, `server.ts`, `server/app.ts`, `server/geminiQuestionParser.ts`, `server/supabaseStore.ts`, `server/localStore.ts`, `server/security.ts`, `src/utils/supabaseMappers.ts`, `src/utils/ic3Rules.ts`, `src/utils/ic3Excel.ts`, `src/types/ic3.ts`, `src/data/seedData.ts`, `src/utils/api.ts`, `src/utils/supabaseClient.ts`, `src/components/TableSkeleton.tsx`  
**Bản lưu chi tiết tương ứng:** [App.md](./App.md) · [server-app.md](./server-app.md) · [types-ic3.md](./types-ic3.md)

---

## 1. Kiến trúc Vercel Serverless, Lưu trữ Trực tiếp 17 bảng Supabase & Đồng bộ Realtime

Ứng dụng sử dụng chung 1 Express app factory (`createApp()` trong `server/app.ts`) cho cả **Vercel Serverless Function** (`api/index.ts` + `vercel.json`) và **máy chủ Express + Vite cục bộ** (`server.ts`):

1. **Chế độ Đám mây Trực tiếp (Khuyến nghị & mặc định trên Vercel)**:
   - Backend tự nhận cấu hình Supabase theo thứ tự ưu tiên: request body → header `X-Supabase-Url` / `X-Supabase-Anon-Key` → biến môi trường server `SUPABASE_URL` + `SUPABASE_ANON_KEY` (hoặc `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`).
   - Toàn bộ **17 bảng vận hành** (`schools`, `classes`, `students`, `admin_teachers`, `ic3_modules`, `knowledge_categories`, `knowledge_parts`, `questions`, `question_sets`, `class_task_configs`, `class_tasks`, `student_task_submissions`, `student_break_states`, `class_battle_configs`, `battle_rooms`, `battle_participants`, `battle_events`) và bucket ảnh `hotspot-images` trên **Supabase Storage** được đọc/ghi **trực tiếp** thông qua `server/supabaseStore.ts` + bộ chuyển đổi chuẩn UUID RFC4122 (`src/utils/supabaseMappers.ts`).
   - Xác thực stateless bằng **Cookie `HttpOnly` (`ic3_admin_session`)** hoặc **Bearer token HMAC-SHA256** ký qua `SESSION_SECRET` (`server/security.ts`, payload chứa `userId`, `email`, `exp`) nên tương thích 100% với môi trường Serverless nhiều instance trên Vercel mà không cần session lưu RAM.
   - `findAdminTeacherInSupabaseByEmail()` và `getTeacherFromSupabaseById()` hỗ trợ fallback truy vấn `select('*')` khi DB Supabase cũ chưa kịp chạy migration thêm cột (`42703` / `PGRST204`), tránh lỗi `500` khi đăng nhập.
   - Nếu Supabase mới tạo chưa chạy `SUPABASE_SCHEMA_SQL` (`42P01` / `PGRST205`), `/api/bootstrap` tự fallback về cấu trúc rỗng/seed an toàn để Master vào ngay mục **Kết nối Supabase** sao chép SQL và nạp dữ liệu mẫu.

2. **Đồng bộ Realtime Hai chiều (Bài tập Giao ↔ Lịch sử Nộp bài, Giải lao & Thi đấu Realtime)**:
   - **Mục 8 trong `SUPABASE_SCHEMA_SQL`** bật `REPLICA IDENTITY FULL` và đăng ký **8 bảng** (`class_task_configs`, `class_tasks`, `student_task_submissions`, `student_break_states`, `class_battle_configs`, `battle_rooms`, `battle_participants`, `battle_events`) vào publication `supabase_realtime`.
   - **Admin → Học sinh:** Khi GV lưu `PUT /api/class-tasks/:classId` hoặc thao tác cấu hình/phòng thi đấu, dữ liệu thay đổi phát sự kiện Realtime qua `supabase_realtime` để App Học sinh tự cập nhật ngay không cần F5.
   - **Học sinh → Admin:** `src/App.tsx` lấy cấu hình công khai an toàn qua `GET /api/supabase/realtime-config` (hoặc `ic3-supabase-config-changed`), đăng ký kênh `supabase_realtime` theo dõi `INSERT/UPDATE/DELETE` trên `student_task_submissions`, `student_break_states` và (riêng `master`) **4 bảng thi đấu** (fallback SSE `/api/live-events` với `event: activity` và `event: battle` khi chạy Local DB + đồng bộ nhẹ khi quay lại tab `focus`/`visibilitychange`), sau đó gọi `GET /api/live-activity` hợp nhất âm thầm qua `mergeLiveActivityIntoDatabase()` mà không làm giật/mất thao tác đang nhập và bật Toast thông báo khi có bài nộp mới.

3. **Định tuyến Vercel (`vercel.json` + `api/index.ts`)**:
   - `vercel.json` cấu hình build `npm run build` → `dist`, giới hạn thời gian chạy Serverless function `api/index.ts` là `30s`, và rewrite:
     - `/api` → `/api/index`
     - `/api/(.*)` → `/api/index?__path=$1`
     - `/((?!api/).*)` → `/index.html` (SPA fallback)
   - Hàm `normalizeApiUrl()` trong `api/index.ts` khôi phục chính xác đường dẫn `/api/<subpath>` từ query `__path` (đồng thời giữ nguyên các query params khác) trước khi chuyển tiếp cho Express app.

4. **Lớp Dự phòng Cục bộ (`server/localStore.ts` + `data/ic3_admin_db.json`)**:
   - Chỉ kích hoạt khi chưa cấu hình Supabase trên cả biến môi trường server lẫn trình duyệt (chạy thử offline trên máy cá nhân).
   - Khi chạy trong môi trường Serverless (`VERCEL` / `AWS_LAMBDA_FUNCTION_NAME`), fallback an toàn sang `os.tmpdir()` tránh lỗi hệ thống tệp chỉ đọc (`EROFS`).

```text
[React SPA (dist/)] ──/api/*──▶ [vercel.json → api/index.ts (normalizeApiUrl)] (Vercel)
       ▲                  └────▶ [Express + Vite server.ts] (Local Dev/Node)
       │                                │
  (Realtime WS / SSE)                   ▼
       │                         [server/app.ts]
       │                   ┌────────────┴────────────┐
       │       (Có Supabase config)          (Chưa cấu hình)
       │                   ▼                         ▼
       └───── [server/supabaseStore.ts]     [server/localStore.ts + SSE]
              (17 bảng PostgreSQL +         (data/ic3_admin_db.json
               Storage + supabase_realtime)  hoặc os.tmpdir())
```

---

## 2. Biến môi trường (`.env.example`)

| Biến | Nơi cấu hình | Bắt buộc | Mô tả |
|---|---|---|---|
| `SUPABASE_URL` | Server / Vercel Env | Có (nếu dùng DB đám mây mặc định) | Project URL của dự án Supabase |
| `SUPABASE_ANON_KEY` | Server / Vercel Env | Có (nếu dùng DB đám mây mặc định) | Anon Key của dự án Supabase |
| `SESSION_SECRET` | Server / Vercel Env | **Bắt buộc ở Production** | Chuỗi bí mật dài ngẫu nhiên để ký token phiên HMAC-SHA256 stateless |
| `GROQ_API_KEY` | Server / Studio Secrets / Vercel | Khi dùng AI đọc ảnh mặc định | Khóa Groq API miễn phí bảo mật phía máy chủ cho **Lựa chọn 1 (Mặc định · Nhanh)** trên `server/geminiQuestionParser.ts` |
| `GEMINI_API_KEY` | Server / Vercel Env | Khi dùng AI Gemini | Khóa Gemini API bảo mật phía máy chủ cho **Lựa chọn 2 (Phân tích sâu)** (`POST /api/questions/parse-from-image`), không bao giờ lộ ra trình duyệt |
| `GEMINI_CUSTOM_API_KEY` | Server / Studio Secrets | Tùy chọn | Khóa Gemini API ưu tiên dùng thay cho `GEMINI_API_KEY` ở phía máy chủ khi dán key từ tài khoản `@gmail.com` khác vào Secrets |
| `APP_URL` | Runtime / Server | Tùy chọn | URL gốc của ứng dụng |

---

## 3. Mô hình Dữ liệu TypeScript (`src/types/ic3.ts`)

### 3.1. Tổ chức & Tài khoản
- **`School`**: `{ id, name, district, createdAt }`
- **`SchoolClass`**: `{ id, schoolId, name, grade, primaryLevels?: IC3Level[], createdAt }` *(lưu mảng Level học chính do GV tùy biến hoặc tự gợi ý theo khối; mặc định Khối 6→`['LV1']`, Khối 7→`['LV2']`, Khối 8/9→`['LV3']`)*
- **`StudentRank`**: `'A' | 'B' | 'C' | 'D'` *(A: Điểm Tổng ≥ 9; B: 3 ≤ Điểm Tổng < 9; C: Điểm Tổng < 3; D: Học sinh hòa nhập — GV chỉnh thủ công)*
- **`StudentProfile`**: `{ id, classId, lastName, firstName, fullName, studentCode, passwordHash, isCustomPassword, alwaysBreakReady, studentRank?: StudentRank | null, createdAt }` *(tách riêng `lastName` [Họ & tên đệm] và `firstName` [Tên], đồng bộ `fullName`)*
- **`AdminTeacher`**: `{ userId, fullName, email, password, role: 'teacher_lv1' | 'teacher_lv2' | 'master', status: 'active' | 'locked', createdAt }` *(quản lý liên trường; `password` được băm `scrypt$<salt>$<hash>`; `SafeTeacher` ở frontend lược bỏ `password`)*.

### 3.2. Ngân hàng Câu hỏi 4 tầng & Bộ đề
- **`IC3ModuleRecord`**: `{ id, code, level, title, description, orderIndex, isEnabled }`
- **`KnowledgeCategoryRecord`**: `{ id, module, code, title, description, orderIndex, isEnabled }`
- **`KnowledgePart`**: `{ id, module, level, category, code, title, description, orderIndex, isEnabled }`
- **`Question`**: `{ id, module, level, category, contentCode, topicOrder, topic, type, prompt, instruction?, payload, explanation, tips?, createdAt, updatedAt }`
  - `type`: `'single' | 'multiple' | 'true_false' | 'matching' | 'hotspot' | 'matrix_choice'`
  - `prompt`: lưu `<u>...</u>` cho phần gạch dưới nhấn mạnh.
  - `explanation`: hỗ trợ `<b>`, `<i>`, `<u>`, `<ul>`/`<ol>`/`<li>`, ảnh xen kẽ lưu ở `hotspot-images`.
  - `payload`: Union type 6 dạng (`hotspotTargets?` nhiều vùng, `imageUrl?`/`imageAlt?` tùy chọn cho 5 dạng còn lại).
- **`QuestionSet`**: `{ id, title, description, level?, category?, contentCode?, questionIds: string[], createdAt, updatedAt }`

### 3.3. Giao bài tập, Giải lao & Báo cáo
- **`ClassTaskConfig`**: `{ classId, assignmentTitle, teacherName, breakRewardMinutes, updatedAt, tasks: ClassTaskItem[] }`
- **`ClassTaskItem`**: `{ id, classId, orderIndex, title, description, level, category, contentCode, moduleFilter, quizMode: 'practice' | 'exam', questionIds, estimatedMinutes, requiredAttempts, minScore }`
- **`AdminTaskStatRecord`**: `{ id, studentId, studentName, studentCode, schoolId, classId, taskId, taskTitle, score, correctCount, totalCount, durationSeconds, completedAt, attemptNumber, requiredAttempts, minScore, metMinScore }`
- **`StudentBreakState`**: `{ studentId, status: 'locked' | 'active' | 'expired', totalGrantedSeconds, remainingSeconds, unlockedAt?, expiredAt?, updatedAt }`  
  *(Mốc `expiredAt` lưu hạn kết thúc theo đồng hồ máy chủ = `unlockedAt + grantedSeconds`; không dùng đồng hồ máy client).*
- **`AdminDatabase`**: có thêm `serverNow?: string`.

### 3.4. Thi đấu Realtime
- **`ClassBattleConfig`**, **`BattleRoomState`**, **`BattleParticipant`**, **`BattleEvent`**, **`BattleDebuffType`**: `'blur' | 'frost' | 'reverse' | 'shake'`.

---

## 4. Danh mục REST API (`server/app.ts` ↔ `api/index.ts` ↔ `src/utils/api.ts`)

> Toàn bộ route nghiệp vụ yêu cầu **Cookie phiên `HttpOnly` (`ic3_admin_session`)** hoặc header `Authorization: Bearer <token>` (trừ `GET /api/health`, `POST /api/auth/login`, `GET /api/auth/session`, `POST /api/auth/logout`) và kiểm tra phân quyền trên server qua `requireAuth` / `requireRoles` (kèm CSRF check `X-Requested-With` / `Origin` với Cookie).

| Nhóm | Method & Route | Quyền tối thiểu | Chức năng |
|---|---|---|---|
| Hệ thống & Realtime | `GET /api/health`, `GET /api/bootstrap`, `GET /api/supabase/realtime-config`, `GET /api/live-activity`, `GET /api/live-events` | Công khai / `Auth` (`LV1+`) | Health check, nạp toàn hệ thống (kèm `serverNow`), cấu hình Realtime an toàn cho trình duyệt, snapshot `submissions + breakStates + serverNow` và SSE local mode |
| Quản trị Supabase | `POST /api/supabase/test`, `POST /api/supabase/sample`, `POST /api/supabase/seed` | `Master` | Kiểm tra lược đồ 15/17 bảng, đọc thử 8 câu mẫu, nạp/đồng bộ dữ liệu mẫu 17 bảng |
| Xác thực | `POST /api/auth/login`, `GET /api/auth/session`, `POST /api/auth/logout` | Công khai / Phiên | Đăng nhập qua `public.admin_teachers` / Supabase Auth / Local `scrypt`, chặn `locked`, cấp Cookie `HttpOnly` + Bearer token 24h & thu hồi khi logout |
| Phân quyền GV | `POST/PUT/DELETE /api/teachers*`, `POST /api/teachers/sync-supabase`, `POST /api/teachers/pull-supabase` | `Master` | CRUD trực tiếp `public.admin_teachers` + đồng bộ 2 chiều, bảo vệ Master cuối cùng |
| Trường học | `POST /api/schools`, `PUT /api/schools/:id`, `DELETE /api/schools/:id` | `LV2 / Master` (tạo/sửa/xóa theo phân quyền) | CRUD trực tiếp `schools` (xóa cascade toàn bộ dữ liệu con) |
| Lớp học & Xếp loại | `POST /api/classes`, `POST /api/classes/batch`, `PUT /api/classes/:id`, `POST /api/classes/:id/sync-student-ranks`, `DELETE /api/classes/:id` | `LV2 / Master` | CRUD lớp (bao gồm `primaryLevels`), nhập hàng loạt, tính & lưu hàng loạt `student_rank` (A/B/C/D) của cả lớp về Supabase, xóa cascade |
| Học sinh & Mật khẩu | `POST /api/students`, `POST /api/students/batch`, `PUT /api/students/:id`, `DELETE /api/students/:id`, `POST /api/students/batch-delete`, `POST /api/students/:id/reset-password`, `POST /api/classes/:id/reset-passwords`, `POST /api/classes/:id/reset-break-times` | `LV2 / Master` | CRUD HS (`lastName`, `firstName`, `studentRank`), nhập hàng loạt tự đánh Mã HS nối tiếp, **xóa nhiều HS** (kèm `submissions`/`breakStates`), reset mật khẩu & reset giải lao `0s` |
| Ngân hàng 4 tầng & Ảnh | `POST/PUT/DELETE` cho `/api/modules`, `/api/knowledge-categories`, `/api/knowledge-parts` (+ `batch-readiness`), `/api/questions` (+ `reorder`, `batch-delete`, `parse-from-image`), `/api/question-sets`, `POST /api/storage/hotspot-upload`, `POST /api/storage/hotspot-delete`, `POST /api/question-bank/import-remote` | `LV2 / Master` | CRUD trực tiếp 5 bảng Ngân hàng Câu hỏi, bật/tắt `is_enabled`, **phân tích ảnh chụp câu hỏi bằng Gemini AI**, upload & **xóa tức thì** ảnh bucket `hotspot-images`, nhập hàng loạt |
| Bài tập & Lượt nộp | `PUT /api/class-tasks/:classId`, `POST /api/submissions`, `DELETE /api/submissions/:id`, `POST /api/submissions/batch-delete` | `LV2 / Master` | Lưu `class_task_configs` + `class_tasks` (active-only, giữ lịch sử + `task_title`); ghi nhận lượt nộp + mở khóa giải lao 1 lần; xóa đơn/nhiều lượt nộp |
| Thi đấu | `PUT /api/battle-configs/:classId`, `POST /api/battle-rooms*` (`join`, `start`, `simulate-step`, `finish`, `reset`) | `Master` | Lưu cấu hình & điều phối phòng thi đấu trên 4 bảng thi đấu |

---

## 5. Lược đồ Supabase PostgreSQL (`SUPABASE_SCHEMA_SQL` — 17 bảng + 8 nhóm SQL)

Kịch bản SQL tại `src/data/seedData.ts` định nghĩa **17 bảng** trong schema `public` và cấu hình **8 phần** (đều viết theo chuẩn **idempotent** có thể chạy lại an toàn):

1. **Tổ chức & Tài khoản (4 bảng):**
   - `schools` → `classes` (có `primary_levels text[]`) → `students` (có `last_name text`, `first_name text`, `full_name text`, `student_rank text check (student_rank is null or student_rank in ('A','B','C','D'))`, `UNIQUE(class_id, student_code)`)
   - `admin_teachers` (`user_id text primary key`, `email unique`, `password_hash`, `role in ('teacher_lv1', 'teacher_lv2', 'master')`, `status in ('active', 'locked')`)
2. **Ngân hàng Câu hỏi & Bộ đề (5 bảng — Khóa ngoại 4 tầng):**
   - `ic3_modules` (`is_enabled`) → `knowledge_categories` (`is_enabled`) → `knowledge_parts` (`is_enabled`) → `questions` (`type` gồm 6 dạng `matrix_choice`, bỏ `difficulty`)
   - `question_sets` (`question_ids text[]`)
3. **Bài tập, Nộp bài & Giải lao (4 bảng):**
   - `class_task_configs` → `class_tasks` (`min_score >= 0`)
   - `student_task_submissions` (**gỡ FK tới `class_tasks`** và thêm cột `task_title text` để giữ nguyên lịch sử làm bài khi GV xóa nhiệm vụ; `score >= 0`)
   - `student_break_states` (`unlocked_at`, `expired_at timestamptz`)
4. **Thi đấu Realtime (4 bảng):**
   - `class_battle_configs`, `battle_rooms`, `battle_participants`, `battle_events`
5. **RLS & Hàm giờ máy chủ:** Bật RLS cho 17 bảng + hàm `public.get_server_now()` trả `now()`.
6. **Storage `hotspot-images`:** Bucket công khai + 4 policy RLS trên `storage.objects`.
7. **Section 8 — Đồng bộ Realtime (Supabase Realtime):**
   - Bật `REPLICA IDENTITY FULL` cho **8 bảng**: `class_task_configs`, `class_tasks`, `student_task_submissions`, `student_break_states`, `class_battle_configs`, `battle_rooms`, `battle_participants`, `battle_events`.
   - Thêm cả 8 bảng trên vào publication `supabase_realtime` một cách idempotent (`pg_publication_tables`).

---

## 6. Hợp đồng Dữ liệu Đồng bộ với App Làm bài Học sinh

> Mục này tổng hợp các quy ước hiện hành từ **IC3 Master Admin** để áp dụng sang **ứng dụng làm bài của học sinh** khi dùng chung cơ sở dữ liệu Supabase.

### 6.1. Học sinh & Đăng nhập (`public.students`)
- `id`, `class_id`, `last_name`, `first_name`, `full_name`, `student_code`, `password_hash`, `is_custom_password`, `always_break_ready`, `student_rank` (`'A' | 'B' | 'C' | 'D' | null`), `created_at`.
- Mật khẩu mặc định sinh từ `normalizeVietnamesePassword(fullName)`.

### 6.2. Trạng thái Bật/Tắt Sẵn sàng 3 tầng (`is_enabled`)
- Phần kiến thức trong chế độ luyện tập tự do chỉ mở khi **cả 3 tầng đều bật**: `module.is_enabled !== false && category.is_enabled !== false && part.is_enabled !== false`.

### 6.3. Lược đồ 6 Dạng Câu hỏi (`public.questions`) & Định dạng Rich Text
- **`prompt`:** có thể chứa thẻ `<u>...</u>` để gạch dưới từ khóa nhấn mạnh — App học sinh cần parse/render an toàn `<u>` (không để thô `<u>KHÔNG</u>` trên giao diện).
- **`explanation`:** có thể chứa `<b>`, `<i>`, `<u>`, danh sách `<ul>`/`<ol>`/`<li>`, `\n` và đường dẫn ảnh (trên dòng riêng hoặc URL Supabase `hotspot-images`).
- **6 dạng `type`:** `single`, `multiple`, `true_false`, `matching`, `matrix_choice` (nhiều dòng có thể dùng chung 1 cột đáp án), `hotspot` (1 hoặc nhiều vùng đúng trong `hotspotTargets` / `hotspotTarget`, dung sai `±1.5%`). Cả 5 dạng không phải Hotspot đều hỗ trợ `payload.imageUrl` + `payload.imageAlt`.

### 6.4. Giao Bài tập, Giải lao (`expiredAt`) & Đồng bộ Realtime Hai Chiều
- **Điểm số (`calculateIC3Score`):** `Math.min(correctCount, totalCount) * 10` (10 điểm/câu đúng, không giới hạn trần 1000).
- **Giải lao theo giờ máy chủ:** Sử dụng `public.get_server_now()` để tính `expired_at = unlocked_at + break_reward_minutes * 60s` một lần khi hoàn thành 100% nhiệm vụ; bộ đếm client dùng `performance.now()` (không dùng `Date.now()`).
- **Đồng bộ Realtime Hai Chiều (qua `supabase_realtime` đã bật ở Section 8 SQL):**
  1. **App Học sinh nhận nhiệm vụ mới ngay lập tức (Admin → Học sinh):** Đăng ký `supabase.channel(...)` lắng nghe `postgres_changes` (`event: '*'`) trên `public.class_task_configs` (lọc `class_id=eq.${student.class_id}`) và `public.class_tasks` (lọc `class_id=eq.${student.class_id}`), debounce ~300ms để fetch lại danh sách nhiệm vụ & giữ lại tiến độ làm bài đang làm dở của học sinh.
  2. **App Admin nhận bài nộp ngay lập tức (Học sinh → Admin):** Khi học sinh nộp bài ghi vào `public.student_task_submissions` (kèm `task_title` snapshot, `completed_at` mặc định theo giờ DB) và cập nhật `public.student_break_states`, Supabase Realtime đẩy sự kiện trực tiếp lên màn hình **Admin** (Tổng quan, Giao Bài tập Lớp, Quản lý điểm & Xếp loại, Báo cáo) mà không cần giáo viên bấm F5/Làm mới.
- **Thi đấu Realtime:** Kiểm tra `class_battle_configs.is_enabled`; đồng bộ `battle_rooms`, `battle_participants`, `battle_events`.
