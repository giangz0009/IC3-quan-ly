# Kiến trúc Hệ thống, Mô hình Dữ liệu & API

**Cập nhật lần cuối:** 2026-12-09  
**File nguồn liên quan:** `api/index.ts`, `vercel.json`, `.env.example`, `server.ts`, `server/app.ts`, `server/supabaseStore.ts`, `server/localStore.ts`, `server/security.ts`, `src/utils/supabaseMappers.ts`, `src/utils/ic3Rules.ts`, `src/utils/ic3Excel.ts`, `src/types/ic3.ts`, `src/data/seedData.ts`, `src/utils/api.ts`, `src/utils/supabaseClient.ts`, `src/components/TableSkeleton.tsx`  
**Bản lưu chi tiết tương ứng:** [App.md](./App.md) · [server-app.md](./server-app.md) · [types-ic3.md](./types-ic3.md)

---

## 1. Kiến trúc Vercel Serverless & Lưu trữ Trực tiếp 17 bảng Supabase

Ứng dụng sử dụng chung 1 Express app factory (`createApp()` trong `server/app.ts`) cho cả **Vercel Serverless Function** (`api/index.ts` + `vercel.json`) và **máy chủ Express + Vite cục bộ** (`server.ts`):

1. **Chế độ Đám mây Trực tiếp (Khuyến nghị & mặc định trên Vercel)**:
   - Backend tự nhận cấu hình Supabase theo thứ tự ưu tiên: request body → header `X-Supabase-Url` / `X-Supabase-Anon-Key` → biến môi trường server `SUPABASE_URL` + `SUPABASE_ANON_KEY` (hoặc `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`).
   - Toàn bộ **17 bảng vận hành** (`schools`, `classes`, `students`, `admin_teachers`, `ic3_modules`, `knowledge_categories`, `knowledge_parts`, `questions`, `question_sets`, `class_task_configs`, `class_tasks`, `student_task_submissions`, `student_break_states`, `class_battle_configs`, `battle_rooms`, `battle_participants`, `battle_events`) và bucket ảnh `hotspot-images` trên **Supabase Storage** được đọc/ghi **trực tiếp** thông qua `server/supabaseStore.ts` + bộ chuyển đổi chuẩn UUID RFC4122 (`src/utils/supabaseMappers.ts`).
   - Xác thực stateless bằng token **HMAC-SHA256** ký qua `SESSION_SECRET` (`server/security.ts`, payload chứa `userId`, `email`, `exp`) nên tương thích 100% với môi trường Serverless nhiều instance trên Vercel mà không cần session lưu RAM.
   - `findAdminTeacherInSupabaseByEmail()` và `getTeacherFromSupabaseById()` hỗ trợ fallback truy vấn `select('*')` khi DB Supabase cũ chưa kịp chạy migration thêm cột (`42703` / `PGRST204`), tránh lỗi `500` khi đăng nhập.
   - Nếu Supabase mới tạo chưa chạy `SUPABASE_SCHEMA_SQL` (`42P01` / `PGRST205`), `/api/bootstrap` tự fallback về cấu trúc rỗng/seed an toàn để Master vào ngay mục **Kết nối Supabase** sao chép SQL và nạp dữ liệu mẫu.

2. **Định tuyến Vercel (`vercel.json` + `api/index.ts`)**:
   - `vercel.json` cấu hình build `npm run build` → `dist`, giới hạn thời gian chạy Serverless function `api/index.ts` là `30s`, và rewrite:
     - `/api` → `/api/index`
     - `/api/(.*)` → `/api/index?__path=$1`
     - `/((?!api/).*)` → `/index.html` (SPA fallback)
   - Hàm `normalizeApiUrl()` trong `api/index.ts` khôi phục chính xác đường dẫn `/api/<subpath>` từ query `__path` (đồng thời giữ nguyên các query params khác) trước khi chuyển tiếp cho Express app, giải quyết triệt để lỗi `404` trên Vercel.

3. **Lớp Dự phòng Cục bộ (`server/localStore.ts` + `data/ic3_admin_db.json`)**:
   - Chỉ kích hoạt khi chưa cấu hình Supabase trên cả biến môi trường server lẫn trình duyệt (chạy thử offline trên máy cá nhân).
   - Khi chạy trong môi trường Serverless (`VERCEL` / `AWS_LAMBDA_FUNCTION_NAME`), fallback an toàn sang `os.tmpdir()` tránh lỗi hệ thống tệp chỉ đọc (`EROFS`).

```text
[React SPA (dist/)] ──/api/*──▶ [vercel.json → api/index.ts (normalizeApiUrl)] (Vercel)
                          └────▶ [Express + Vite server.ts] (Local Dev/Node)
                                        │
                                        ▼
                                 [server/app.ts]
                           ┌────────────┴────────────┐
               (Có Supabase config)          (Chưa cấu hình)
                           ▼                         ▼
             [server/supabaseStore.ts]     [server/localStore.ts]
             (17 bảng PostgreSQL +         (data/ic3_admin_db.json
              Storage hotspot-images)       hoặc os.tmpdir())
```

---

## 2. Biến môi trường (`.env.example`)

| Biến | Nơi cấu hình | Bắt buộc | Mô tả |
|---|---|---|---|
| `SUPABASE_URL` | Server / Vercel Env | Có (nếu dùng DB đám mây mặc định) | Project URL của dự án Supabase |
| `SUPABASE_ANON_KEY` | Server / Vercel Env | Có (nếu dùng DB đám mây mặc định) | Anon Key của dự án Supabase |
| `SESSION_SECRET` | Server / Vercel Env | **Bắt buộc ở Production** | Chuỗi bí mật dài ngẫu nhiên để ký token phiên HMAC-SHA256 stateless |
| `GEMINI_API_KEY` | Runtime AI Studio | Tùy chọn | Key mặc định môi trường (nếu app sử dụng Gemini) |
| `APP_URL` | Runtime AI Studio | Tùy chọn | URL công khai của ứng dụng |

---

## 3. Mô hình Dữ liệu TypeScript (`src/types/ic3.ts`)

### 3.1. Tổ chức & Tài khoản
- **`School`**: `{ id, name, district, createdAt }`
- **`SchoolClass`**: `{ id, schoolId, name, grade, createdAt }`
- **`StudentProfile`**: `{ id, classId, lastName, firstName, fullName, studentCode, passwordHash, isCustomPassword, alwaysBreakReady, createdAt }` *(tách riêng `lastName` [Họ & tên đệm] và `firstName` [Tên], đồng thời đồng bộ `fullName = [lastName, firstName].join(' ')` cho báo cáo & thi đấu)*
- **`AdminTeacher`**: `{ userId, fullName, email, password, role: 'teacher_lv1' | 'teacher_lv2' | 'master', status: 'active' | 'locked', createdAt }` *(giáo viên không gắn cố định với một trường mà quản lý liên trường; `password` được băm `scrypt$<salt>$<hash>` ở server; kiểu `SafeTeacher` ở frontend lược bỏ `password`)*.

### 3.2. Ngân hàng Câu hỏi 4 tầng & Bộ đề
- **`IC3ModuleRecord`**: `{ id, code, level, title, description, orderIndex, isEnabled }` *(mặc định có `computing_fundamentals` [LV1], `key_applications` [LV2], `living_online` [LV3]; `isEnabled: boolean` mặc định `true` đánh dấu mô-đun đã sẵn sàng mở cho học sinh làm bài hay đang tạm tắt; cho phép thêm tùy biến)*.
- **`KnowledgeCategoryRecord`**: `{ id, module, code, title, description, orderIndex, isEnabled }` *(mặc định `GM`, `OT` theo từng mô-đun; `isEnabled: boolean` mặc định `true` đánh dấu nhóm kiến thức đã sẵn sàng mở cho học sinh làm bài hay đang tạm tắt; cho phép thêm tùy biến)*.
- **`KnowledgePart`**: `{ id, module, level, category, code, title, description, orderIndex, isEnabled }` *(VD: `GM1`, `GM2`, `OT1`, `OT2`, `OT3`...; `isEnabled: boolean` mặc định `true` đánh dấu phần kiến thức đã sẵn sàng mở cho học sinh làm bài hay đang tạm tắt)*.
- **`Question`**: `{ id, module, level, category, contentCode, topicOrder, topic, type, prompt, instruction?, payload, explanation, tips?, createdAt, updatedAt }`
  - `type`: `'single' | 'multiple' | 'true_false' | 'matching' | 'hotspot' | 'matrix_choice'`
  - `topic`: tự động lấy theo `title` của `KnowledgePart` tương ứng (`module`, `category`, `contentCode`) trong CSDL.
  - `instruction`: tự động gán mặc định theo `type` qua `getDefaultInstructionForQuestionType(type)`.
  - `payload`: Union type theo 6 dạng câu hỏi (`options/correctOptionId`, `options/correctOptionIds`, `statements`, `matchingLeft/matchingRight/correctPairs`, `{ templateText, options, slots }` cho `matrix_choice`, hoặc `{ imageUrl?, hotspotType?, hotspotTarget, hotspotTargets?, imageAlt }` cho `hotspot` hỗ trợ 1 hoặc nhiều vùng đáp án đúng). Cả 5 dạng không phải Hotspot đều hỗ trợ thêm trường tùy chọn `imageUrl?: string` và `imageAlt?: string` ngay trong `payload` JSONB.
- **`QuestionSet`**: `{ id, title, description, level?, category?, contentCode?, questionIds: string[], createdAt, updatedAt }`

### 3.3. Giao bài tập, Giải lao & Báo cáo
- **`ClassTaskConfig`**: `{ classId, assignmentTitle, teacherName, breakRewardMinutes, updatedAt, tasks: ClassTaskItem[] }`
- **`ClassTaskItem`**: `{ id, classId, orderIndex, title, description, level, category, contentCode, moduleFilter, quizMode: 'practice' | 'exam', questionIds, estimatedMinutes, requiredAttempts, minScore }`
- **`AdminTaskStatRecord`**: `{ id, studentId, studentName, studentCode, schoolId, classId, taskId, taskTitle, score, correctCount, totalCount, durationSeconds, completedAt, attemptNumber, requiredAttempts, minScore, metMinScore }`
- **`StudentBreakState`**: `{ studentId, status: 'locked' | 'active' | 'expired', totalGrantedSeconds, remainingSeconds, unlockedAt?, expiredAt?, updatedAt }`  
  *(Mốc `expiredAt` lưu hạn kết thúc theo đồng hồ máy chủ = `unlockedAt + grantedSeconds`; không dùng đồng hồ máy client để tính hết hạn).*

### 3.4. Thi đấu Realtime
- **`ClassBattleConfig`**: `{ classId, isEnabled, title, questionSetId, questionSetName, teacherName, moduleFilter, questionIds, fastComboWindowSeconds, topRewardCount, breakRewardMinutes, timeLimitSeconds, updatedAt }`
- **`BattleRoomState`**: `{ id, classId, status: 'lobby' | 'playing' | 'finished', questionIds, configSnapshot, startedAt?, endsAt?, finishedAt?, rankedResults?, participants: BattleParticipant[], events: BattleEvent[], createdAt }`
- **`BattleDebuffType`**: `'blur' | 'frost' | 'reverse' | 'shake'`

---

## 4. Danh mục REST API (`server/app.ts` ↔ `api/index.ts` ↔ `src/utils/api.ts`)

> Toàn bộ các route nghiệp vụ bên dưới yêu cầu **Cookie phiên `HttpOnly` (`ic3_admin_session`)** hoặc header `Authorization: Bearer <token>` (trừ `GET /api/health`, `POST /api/auth/login` và `GET /api/auth/session`) và kiểm tra phân quyền trên server qua middleware `requireAuth` / `requireRoles` (kèm xác thực `X-Requested-With` / `Origin` cho các mutation dùng cookie). Khi triển khai Vercel, `vercel.json` định tuyến mọi `/api/*` vào hàm Serverless `api/index.ts`.

| Nhóm | Method & Route | Quyền tối thiểu | Chức năng |
|---|---|---|---|
| Hệ thống & Chẩn đoán | `GET /api/health`, `POST /api/supabase/test`, `POST /api/supabase/sample`, `POST /api/supabase/seed` | Công khai / `Master` | Kiểm tra biến môi trường (`envConfigured`, `persistence`), kiểm tra lược đồ 17 bảng, đọc thử 8 câu hỏi mẫu, và đồng bộ/nạp dữ liệu mẫu 17 bảng lên Supabase |
| Hệ thống | `GET /api/bootstrap` | `LV1 / LV2 / Master` | Đọc `AdminDatabase` trực tiếp từ 17 bảng Supabase (hoặc fallback Local DB), lọc `teachers` chỉ trả cho `master` và ẩn `password` |
| Xác thực | `POST /api/auth/login`, `GET /api/auth/session`, `POST /api/auth/logout` | Công khai / Đã đăng nhập | Đăng nhập qua `public.admin_teachers` / `auth.signInWithPassword` trên Supabase (fallback Local DB `scrypt`), chặn `locked` (`403`), cấp Cookie `HttpOnly` + Bearer token HMAC-SHA256 (24h) giữ phiên khi F5 và khôi phục/xóa phiên an toàn |
| Phân quyền GV | `POST /api/teachers`, `PUT /api/teachers/:userId`, `DELETE /api/teachers/:userId`, `POST /api/teachers/sync-supabase`, `POST /api/teachers/pull-supabase` | `Master` | CRUD trực tiếp trên `public.admin_teachers` + đồng bộ 2 chiều, chặn tự hạ quyền/tự khóa & bảo vệ Master hoạt động cuối cùng |
| Trường học | `POST /api/schools`, `PUT /api/schools/:id`, `DELETE /api/schools/:id` | `Master` | CRUD trực tiếp trên `schools` (xóa kéo theo lớp, học sinh, bài tập, thi đấu qua FK cascade) |
| Lớp học | `POST /api/classes`, `POST /api/classes/batch`, `PUT /api/classes/:id`, `DELETE /api/classes/:id` | `LV1 / LV2 / Master` | CRUD & nhập hàng loạt lớp học (Excel/CSV, chuẩn hóa khối & bỏ qua trùng tên) trực tiếp trên `classes` liên trường |
| Học sinh & Mật khẩu | `POST /api/students`, `POST /api/students/batch`, `PUT /api/students/:id`, `DELETE /api/students/:id`, `POST /api/students/:id/reset-password`, `POST /api/classes/:id/reset-passwords` | `LV1 / LV2 / Master` | CRUD & nhập Excel/CSV trực tiếp trên `students` (hỗ trợ tách riêng `lastName` & `firstName`, tự đồng bộ `fullName`, nhập hàng loạt tự đánh `Mã HS` nối tiếp `<TênLớp>-NN` và mặc định `alwaysBreakReady = false`) + reset mật khẩu không dấu 1 HS / cả lớp |
| Ngân hàng 4 tầng & Ảnh | `POST/PUT/DELETE` cho `/api/modules`, `/api/knowledge-categories`, `/api/knowledge-parts` (kèm `POST /api/knowledge-parts/batch-readiness`), `/api/questions`, `/api/questions/reorder`, `/api/questions/batch-delete`, `/api/question-sets`, `/api/storage/hotspot-upload`, `/api/question-bank/import-remote` | `LV2 / Master` | CRUD trực tiếp trên 5 bảng Ngân hàng Câu hỏi + bật/tắt hàng loạt trạng thái sẵn sàng các phần theo nhóm + upload/dọn ảnh `hotspot-images` + nhập hàng loạt (`mode: 'merge' | 'replace'`) *(UI nhập/xuất tạm ẩn qua cờ frontend)* |
| Bài tập & Nộp bài | `PUT /api/class-tasks/:classId`, `POST /api/submissions` | `LV1 / LV2 / Master` | Lưu `class_task_configs` + `class_tasks`; ghi nhận `student_task_submissions` & tự mở khóa `student_break_states` khi đủ 100% |
| Thi đấu | `PUT /api/battle-configs/:classId`, `POST /api/battle-rooms`, `join`, `start`, `simulate-step`, `finish`, `reset` | `LV2 / Master` | Lưu `class_battle_configs` & điều phối `battle_rooms`, `battle_participants`, `battle_events` trực tiếp trên Supabase |

---

## 5. Lược đồ Supabase PostgreSQL (`SUPABASE_SCHEMA_SQL` — 17 bảng)

Kịch bản SQL tại `src/data/seedData.ts` định nghĩa **17 bảng** trong schema `public`:

1. **Tổ chức & Tài khoản (4 bảng):**
   - `schools` → `classes` (`school_id` FK `ON DELETE CASCADE`) → `students` (`class_id` FK `ON DELETE CASCADE`, tách riêng `last_name text`, `first_name text` và đồng bộ `full_name text`, `UNIQUE(class_id, student_code)`)
   - `admin_teachers` (`user_id text primary key`, `email unique`, `password_hash text`, `role in ('teacher_lv1', 'teacher_lv2', 'master')`, `status in ('active', 'locked')`, không gắn `school_id` cố định)
2. **Ngân hàng Câu hỏi & Bộ đề (5 bảng — Khóa ngoại 4 tầng):**
   - `ic3_modules` (`code UNIQUE`, `is_enabled boolean not null default true`)
   - `knowledge_categories` (`UNIQUE(module, code)`, `is_enabled boolean not null default true`, FK `module` → `ic3_modules(code)` `ON UPDATE CASCADE ON DELETE RESTRICT`)
   - `knowledge_parts` (`UNIQUE(module, category, code)`, `is_enabled boolean not null default true`, composite FK `(module, category)` → `knowledge_categories(module, code)` `ON UPDATE CASCADE ON DELETE RESTRICT`)
   - `questions` (index `idx_questions_part_order(module, category, content_code, topic_order)`, composite FK `(module, category, content_code)` → `knowledge_parts(module, category, code)` `ON UPDATE CASCADE ON DELETE RESTRICT`)
   - `question_sets` (`question_ids text[]`)
3. **Bài tập, Nộp bài & Giải lao (4 bảng):**
   - `class_task_configs` (`class_id PK` → `classes(id) ON DELETE CASCADE`) → `class_tasks` (`class_id` → `class_task_configs(class_id) ON DELETE CASCADE`)
   - `student_task_submissions` (FK tới `schools`, `classes`, `students`, `class_tasks` đều `ON DELETE CASCADE`)
   - `student_break_states` (`student_id PK` → `students(id) ON DELETE CASCADE`, lưu `unlocked_at` và `expired_at timestamptz`) — kèm hàm SQL nhẹ `public.get_server_now()` trả về `now()` cho phép App Học sinh đồng bộ giờ máy chủ 1 lần lúc tải trang mà không phát sinh lượt ghi thừa.
4. **Thi đấu Realtime (4 bảng):**
   - `class_battle_configs` (`class_id PK` → `classes(id) ON DELETE CASCADE`, `question_set_id` → `question_sets(id) ON DELETE SET NULL`)
   - `battle_rooms` (`class_id` → `classes(id) ON DELETE CASCADE`) → `battle_participants` (`PK(room_id, student_id)`) & `battle_events` (`room_id` FK)
5. **Lưu trữ ảnh Hotspot (Supabase Storage):**
   - Bucket công khai `hotspot-images` trên `storage.buckets` cùng 4 policy RLS trên `storage.objects` (`select`, `insert`, `update`, `delete` cho `anon, authenticated`). Đường dẫn ảnh (`imageUrl`) và tọa độ 1 hoặc nhiều vùng đáp án đúng (`hotspotTarget`, `hotspotTargets?`) được lưu trực tiếp trong cột `questions.payload` (`jsonb`) nên không cần thay đổi lược đồ SQL.

> **Lưu ý khi nâng cấp DB cũ trên Supabase:** `SUPABASE_SCHEMA_SQL` có sẵn đoạn nâng cấp bảng `students` (bổ sung `last_name text not null default ''`, `first_name text not null default ''` và câu lệnh `UPDATE public.students` tự động tách ngược từ `full_name` cho dữ liệu cũ), nâng cấp bảng `admin_teachers` (gỡ FK `admin_teachers_user_id_fkey` để chuyển `user_id` sang `text`, bổ sung `password_hash`, ánh xạ `super_admin` → `master`, `teacher` → `teacher_lv1`, cập nhật `CHECK` constraint sang 3 vai trò mới, `DROP COLUMN IF EXISTS school_id` và bật RLS trên `admin_teachers`), gỡ bỏ các ràng buộc `CHECK` cứng cũ trên `module/level/category`, tự động `DROP COLUMN IF EXISTS difficulty` trên bảng `questions`, **cập nhật ràng buộc `questions_type_check` bổ sung `'matrix_choice'`** (trong khi ảnh minh họa tùy chọn lưu ngay trong `payload` `jsonb` nên không cần thêm cột), **bổ sung cột `is_enabled boolean not null default true` trên cả 3 bảng `ic3_modules`, `knowledge_categories` và `knowledge_parts`**, khởi tạo bucket `hotspot-images` trên Storage, và tự động `INSERT ... ON CONFLICT DO NOTHING` để tạo dữ liệu cha còn thiếu từ `questions`/`knowledge_parts` trước khi gắn 3 ràng buộc khóa ngoại `fk_knowledge_categories_module`, `fk_knowledge_parts_category`, `fk_questions_part`.

---

## 6. Hợp đồng Dữ liệu Đồng bộ với App Làm bài Học sinh

> Mục này tổng hợp các thay đổi và quy ước mới nhất từ **IC3 Master Admin** để áp dụng sang **ứng dụng làm bài của học sinh** khi dùng chung cơ sở dữ liệu Supabase (17 bảng + bucket `hotspot-images`).

### 6.1. Học sinh & Đăng nhập (`public.students`)
- **Các cột hiện có:** `id`, `class_id`, `last_name` *(Họ và tên đệm)*, `first_name` *(Tên)*, `full_name` *(được đồng bộ tự động từ `last_name + ' ' + first_name`)*, `student_code`, `password_hash`, `is_custom_password`, `always_break_ready`, `created_at`.
- **Hiển thị tên:** Có thể đọc `full_name` trực tiếp hoặc ghép `last_name` / `first_name` khi cần sắp xếp theo Tên.
- **Mật khẩu mặc định:** Chuẩn hóa từ `full_name` bằng `normalizeVietnamesePassword()` (`đ/Đ` → `d/D`, bỏ dấu NFD, viết thường, chỉ giữ `[a-z0-9]`, VD: `"Đỗ Gia Huy"` → `"dogiahuy"`). Khi giáo viên reset mật khẩu (lẻ từng em, theo danh sách chọn `studentIds`, hoặc cả lớp), `password_hash` được đặt lại về mật khẩu mặc định này và `is_custom_password = false`.

### 6.2. Trạng thái Bật/Tắt Sẵn sàng 3 tầng (`is_enabled`)
Cả 3 bảng phân cấp đều có cột `is_enabled boolean not null default true`:
- `public.ic3_modules.is_enabled`
- `public.knowledge_categories.is_enabled`
- `public.knowledge_parts.is_enabled`

**Quy tắc lọc hiển thị ở chế độ Luyện tập tự do của Học sinh:**
- Một **Mô-đun** chỉ mở khi `module.is_enabled !== false`.
- Một **Nhóm kiến thức** chỉ mở khi `module.is_enabled !== false && category.is_enabled !== false`.
- Một **Phần kiến thức** (`GM1`, `OT1`, `OT2`...) chỉ mở cho học sinh làm bài khi **cả 3 tầng đều bật**:
  `module.is_enabled !== false && category.is_enabled !== false && part.is_enabled !== false`.
- *Lưu ý:* Nhiệm vụ giao theo lớp (`class_tasks`) và Phòng thi đấu (`class_battle_configs`) chạy theo danh sách `question_ids` giáo viên đã giao.

### 6.3. Lược đồ 6 Dạng Câu hỏi (`public.questions`) & Quy tắc Chấm điểm
- Bảng `public.questions` gồm: `id`, `module`, `level`, `category`, `content_code`, `topic_order`, `topic`, `type`, `prompt`, `instruction`, `payload (jsonb)`, `explanation`, `tips`, `created_at`, `updated_at`. *(Trường `difficulty` đã bị loại bỏ hoàn toàn).*
- **Hình ảnh minh họa tùy chọn cho 5 dạng không phải Hotspot:** Mọi dạng `single`, `multiple`, `true_false`, `matching`, `matrix_choice` đều có thể chứa `payload.imageUrl?: string` và `payload.imageAlt?: string`. Nếu `payload.imageUrl` khác rỗng, App học sinh cần hiển thị ảnh minh họa kèm theo nội dung câu hỏi.
- **Chi tiết từng `type` & `payload`:**
  1. **`single`:** `{ options: { id, text }[], correctOptionId, imageUrl?, imageAlt? }` → Đúng khi `answer === payload.correctOptionId`.
  2. **`multiple`:** `{ options: { id, text }[], correctOptionIds: string[], imageUrl?, imageAlt? }` → Đúng khi tập `answer` trùng khớp 100% số lượng & ID với `correctOptionIds`.
  3. **`true_false`:** `{ statements: { id, text, isTrue, explanation? }[], imageUrl?, imageAlt? }` → `answer` là `Record<statementId, boolean>`; đúng khi tất cả ý đều khớp `stmt.isTrue`.
  4. **`matching`:** `{ matchingLeft: { id, text }[], matchingRight: { id, text }[], correctPairs: { leftId, rightId }[], imageUrl?, imageAlt? }` → `answer` là `Record<leftId, rightId>`; đúng khi tất cả cặp khớp `correctPairs`.
  5. **`matrix_choice` *(dạng mới)*:** `{ templateText: string, options: { id, text }[], slots: { id, label, correctOptionId }[], imageUrl?, imageAlt? }`.
     - Hiển thị đoạn văn `templateText` (chứa các chỗ trống `_(1)_`, `_(2)_`...) cùng bảng lựa chọn nhiều cột (`options`) và nhiều dòng (`slots`).
     - **Quan trọng:** Nhiều dòng `slots` **có thể dùng chung cùng một cột `correctOptionId`**.
     - `answer` là `Record<slotId, optionId>`; đúng khi `slots.every(s => answer[s.id] === s.correctOptionId)`.
  6. **`hotspot` *(nâng cấp 1 hoặc nhiều vùng đúng)*:** `{ imageUrl?: string, hotspotType?: 'word_ribbon' | 'excel_ribbon' | 'pc_hardware_ports' | 'browser_security', hotspotTarget: HotspotTarget, hotspotTargets?: HotspotTarget[], imageAlt: string }` với `HotspotTarget = { label, minX, minY, maxX, maxY }` (đơn vị `%` từ `0..100`).
     - **Đọc danh sách vùng đúng (`getHotspotTargets(payload)`):** Nếu `Array.isArray(payload.hotspotTargets)` có phần tử hợp lệ thì dùng `payload.hotspotTargets`; ngược lại fallback `[payload.hotspotTarget]` để tương thích ngược dữ liệu cũ.
     - **Giao diện làm bài học sinh:** Hiển thị ảnh `imageUrl` (hoặc giao diện mẫu theo `hotspotType`), **ẩn các khung đáp án đúng** khi học sinh đang làm bài, ghi nhận tọa độ `{ x, y }` theo `%` (`0..100`) nơi học sinh nhấp chuột. Khi xem đáp án / giải thích sau khi nộp bài, vẽ toàn bộ các vùng trong `getHotspotTargets(payload)`.
     - **Chấm điểm (`gradeQuestion`):** Với dung sai `tolerance = 1.5` (`%`), học sinh được tính **Đúng** nếu điểm `{ x, y }` rơi vào **bất kỳ vùng nào** trong `targets`:
       `targets.some(t => x >= t.minX - 1.5 && x <= t.maxX + 1.5 && y >= t.minY - 1.5 && y <= t.maxY + 1.5)`.

### 6.4. Cơ chế tính điểm, Giao bài tập, Giải lao & Thi đấu Realtime
- **Cơ chế tính điểm (`calculateIC3Score`):** `Math.min(correctCount, totalCount) * 10` (**10 điểm cho mỗi câu trả lời đúng**; tối đa = `totalCount * 10`, không giới hạn trần `1000`). Hàm gợi ý điểm sàn mặc định: `suggestDefaultMinScore(questionCount) = Math.ceil(questionCount * 0.7) * 10` (~70% số câu đúng × 10); kiểm tra đạt chuẩn theo từng nhiệm vụ dựa vào `score >= task.min_score` (`met_min_score`).
- **Bài tập lớp & Giải lao (Wall-clock theo giờ máy chủ, chống chỉnh đồng hồ PC):**
  - Đọc từ `class_task_configs` và `class_tasks` (sắp theo `order_index`, `min_score >= 0`). Khi học sinh nộp bài ghi vào `student_task_submissions` (`score = correct_count * 10`, `attempt_number`, `met_min_score = score >= min_score`).
  - Khi chuyển trạng thái hoàn thành 100% nhiệm vụ (mỗi task có số lượt `score >= min_score` đạt `required_attempts`), ghi **1 lần** vào `student_break_states`: `status = 'active'`, `unlocked_at = serverNow`, `expired_at = serverNow + break_reward_minutes * 60s`, `total_granted_seconds = remaining_seconds = break_reward_minutes * 60` (không reset lại `expired_at` nếu học sinh nộp lặp lại bài tập đã hoàn thành trước đó). Khi kết thúc Thi đấu, Top X được cộng thêm giây dựa trên thời gian thực còn lại so với `expired_at` hiện tại. Khi giáo viên reset thời gian giải lao về 0 (`POST /api/classes/:id/reset-break-times`), bản ghi `student_break_states` được cập nhật về `status = 'expired'`, `total_granted_seconds = 0`, `remaining_seconds = 0`, `expired_at = serverNow` (với lớp hoặc từng học sinh chỉ định).
  - **Phạm vi ảnh hưởng phía App Học sinh:**
    - *Không ảnh hưởng:* Màn hình làm câu hỏi (hiển thị 6 dạng câu hỏi, chọn đáp án, chấm điểm `correctCount * 10`, xem giải thích).
    - *Cần cập nhật ở App Học sinh:*
      1. **Luồng sau khi nộp bài xong** (nếu App Học sinh ghi trực tiếp xuống Supabase `student_break_states` thay vì gọi `POST /api/submissions`): phải lấy giờ máy chủ qua `supabase.rpc('get_server_now')` để tính `unlocked_at` và `expired_at` (không dùng giờ hệ thống `new Date()` của máy học sinh lúc ghi), và **chỉ mở khóa 1 lần** khi chuyển từ chưa hoàn thành sang đạt 100% nhiệm vụ (không ghi đè reset `expired_at` khi nộp lại bài cũ).
      2. **Màn hình Trang chủ / Khu vực Giải lao & Đồng hồ đếm ngược:** đọc `expired_at` từ `student_break_states` kèm `get_server_now()` lúc mở trang/F5, tính `remainingSeconds`, chạy bộ đếm trên RAM bằng `performance.now()` (bỏ hẳn thao tác ghi lùi `remaining_seconds` định kỳ lên Supabase), và khóa khu giải lao / báo hết giờ ngay khi `remainingSeconds === 0`.
  - **Quy tắc đồng bộ App Học sinh (tốn ít tài nguyên Supabase & chống gian lận giờ máy tính):**
    1. Không ghi đếm ngược lên Supabase định kỳ mỗi vài giây; thời gian giải lao vẫn tiếp tục trôi theo đồng hồ thực ngay cả khi học sinh đóng hoặc rời khỏi trang web.
    2. Khi học sinh mở trang hoặc F5, đọc `student_break_states.expired_at` cùng giờ máy chủ (qua API `serverNow` hoặc gọi 1 lần `supabase.rpc('get_server_now')`), tính `remaining = Math.max(0, Math.ceil((expiredAt - serverNow) / 1000))`. Nếu `remaining === 0` thì coi là `'expired'` và khóa khu giải lao.
    3. Trên trình duyệt, đếm lùi từng giây bằng bộ đếm đơn điệu (`performance.now() - syncedPerfMs`) để đồng bộ độ lệch mà **không đọc `Date.now()` của máy tính** — học sinh tự chỉnh lùi đồng hồ Windows/macOS sẽ không thể kéo dài giờ giải lao.
  - Tài khoản có `students.always_break_ready = true` luôn được vào khu giải lao.
  - **Các file tham chiếu đã cập nhật ở IC3 Master Admin cho cơ chế giải lao mới:**
    - `src/types/ic3.ts` (`StudentBreakState.expiredAt`, `AdminDatabase.serverNow`)
    - `src/utils/ic3Rules.ts` (`resolveBreakStateAtTime()`, `computeBreakUnlockState()`, `computeBattleBreakRewardState()`, `computeAuthoritativeNowMs()`, `getStudentBreakDisplayInfo()`)
    - `src/data/seedData.ts` (`SUPABASE_SCHEMA_SQL` bổ sung hàm `public.get_server_now()`)
    - `server/app.ts` & `server/supabaseStore.ts` (`GET /api/bootstrap` trả `serverNow` & chuẩn hóa `breakStates`; `POST /api/submissions` & `POST /api/battle-rooms/:roomId/finish` ghi `expiredAt`)
    - `src/App.tsx` & `src/components/ClassTasksView.tsx` (ghi nhận `serverSyncedPerfMs` & hiển thị bộ đếm đơn điệu / trạng thái `Đã hết giờ giải lao`)
    - `src/utils/ic3Rules.test.ts` & `server/app.test.ts` (bộ test đơn vị & tích hợp)
- **Thi đấu Realtime:** Kiểm tra `class_battle_configs.is_enabled` của lớp; đồng bộ phòng đấu qua `battle_rooms` (`lobby` → `playing` → `finished`), `battle_participants` (`score = correct_count * 10`, kèm `shield_charges`, `active_debuffs`) và `battle_events` (`blur`, `frost`, `reverse`, `shake` hiệu lực 6 giây).


