# Lưu trữ Kiến trúc Backend API: `server/app.ts`

**Nguồn gốc:** `server/app.ts`  
**Cập nhật bản lưu:** 2026-12-24

---

## 1. Tổng quan Kiến trúc Express Factory (`createApp`)
`server/app.ts` xuất hàm `createApp(options?: CreateAppOptions): express.Express` (hỗ trợ inject `parseQuestionFromImage` khi chạy kiểm thử tích hợp) dùng chung cho hai môi trường:
1. **Vercel Serverless Function (`api/index.ts` + `vercel.json`)** — chạy stateless không cần session lưu RAM.
2. **Node.js / Vite Dev Server (`server.ts`)** — chạy cổng `3000` kèm phục vụ SPA.

Mọi thao tác dữ liệu đều **ưu tiên đọc/ghi trực tiếp 17 bảng Supabase PostgreSQL** (qua `server/supabaseStore.ts`) nếu có cấu hình Supabase từ request body, header `X-Supabase-*`, hoặc biến môi trường `SUPABASE_URL`/`SUPABASE_ANON_KEY`; chỉ fallback về `server/localStore.ts` (`data/ic3_admin_db.json` hoặc `os.tmpdir()`) khi chưa cấu hình Supabase.

---

## 2. Cơ chế Phân giải Supabase, Bảo mật Cookie/Bearer & SSE Cục bộ

### 2.1. Phân giải Supabase Client (`resolveSupabaseFromRequest`)
- Thứ tự ưu tiên cấu hình: `req.body` (`supabaseUrl`, `supabaseAnonKey`) → header `x-supabase-url` / `x-supabase-anon-key` → biến môi trường `SUPABASE_URL` / `SUPABASE_ANON_KEY` (hoặc `VITE_SUPABASE_*`).
- Kiểm tra `isSafeRemoteSupabaseUrl(url)` chống SSRF; trả `{ client, envConfigured, url, anonKey }`.

### 2.2. Middleware Xác thực & Phân quyền (`requireAuth`, `requireRoles`)
- Hỗ trợ xác thực bằng **Cookie `HttpOnly` (`ic3_admin_session`)** (ưu tiên giữ phiên qua F5) hoặc header `Authorization: Bearer <token>`, đối chiếu danh sách token bị thu hồi và xác thực chữ ký **HMAC-SHA256 stateless** (`verifySessionPayload`).
- Các mutation (`POST`, `PUT`, `PATCH`, `DELETE`) dùng cookie bắt buộc vượt qua kiểm tra CSRF (`X-Requested-With` hoặc khớp `Origin` với `Host`/`X-Forwarded-Host`).
- Middleware `requireRoles(...allowedRoles)` kiểm tra `req.authTeacher.role` (`teacher_lv1`, `teacher_lv2`, `master`), trả `403` nếu không đủ quyền.

### 2.3. Chuẩn hóa URL Serverless trên Vercel & SSE Local Events
- Middleware đầu app parse query `?__path=...` do `vercel.json` rewrite để khôi phục `/api/<subpath>`.
- Quản lý tập `localLiveClients` cho endpoint `GET /api/live-events` (`text/event-stream`) và phát `broadcastLocalLiveEvent()` mỗi khi có thay đổi lượt nộp bài / trạng thái giải lao ở chế độ Local DB.

---

## 3. Luồng Đăng nhập, Khôi phục Phiên & Khởi tạo / Đồng bộ Sống

- **`POST /api/auth/login`:** Xác thực qua `public.admin_teachers` (`password_hash` `scrypt` hoặc nâng cấp từ plaintext, fallback `supabase.auth.signInWithPassword`, fallback Local DB), chặn `status === 'locked'` (`403`), cấp Cookie `HttpOnly` + Bearer token (hạn 24 giờ).
- **`GET /api/auth/session`:** Khôi phục thông tin giáo viên an toàn từ Cookie hoặc Bearer token cho `App.tsx` khi tải lại trang (F5).
- **`POST /api/auth/logout`:** Thu hồi token hiện tại và gửi header xóa cookie `ic3_admin_session`.
- **`GET /api/bootstrap` (`requireAuth`):** Trả toàn bộ `AdminDatabase` kèm `serverNow`, chuẩn hóa `breakStates` theo mốc `expiredAt` (`resolveBreakStateAtTime()`), ẩn `teachers` với `teacher_lv1` và loại bỏ `password` ở mọi vai trò.
- **`GET /api/supabase/realtime-config` (`requireAuth`):** Trả `{ configured, url, anonKey }` an toàn để trình duyệt đăng ký kênh `supabase_realtime` ngay cả khi cấu hình chỉ đặt ở biến môi trường Vercel/server.
- **`GET /api/live-activity` (`requireAuth`):** Trả nhẹ `{ serverNow, submissions, breakStates }` (kèm `battleConfigs`, `battleRooms` **chỉ với tài khoản `master`**; đã chuẩn hóa `breakStates` theo `serverNow`) phục vụ cập nhật Realtime phía Admin khi học sinh nộp bài hoặc tham gia/trả lời thi đấu.
- **`GET /api/live-events` (`requireAuth`):** Kết nối SSE đẩy sự kiện `activity` (bài nộp / kết thúc trận) và `battle` (cấu hình, tạo/hủy/tham gia/bắt đầu/mô phỏng/reset phòng thi đấu) trong chế độ Local DB (`keepalive` ping mỗi 25s).

---

## 4. Bảng Toàn bộ Endpoint & Quyền truy cập trong `server/app.ts`

### 4.1. Hệ thống, Realtime, Chẩn đoán Supabase & Storage
- `GET /api/health` *(Public)* — trạng thái server, `persistence: 'supabase' | 'local'`, `supabaseConfigured`, `envConfigured`.
- `GET /api/bootstrap` *(Auth)* — nạp dữ liệu khởi tạo toàn hệ thống kèm `serverNow`.
- `GET /api/supabase/realtime-config` *(Auth)* — cấu hình URL/AnonKey cho kênh Supabase Realtime của trình duyệt.
- `GET /api/live-activity` *(Auth)* — snapshot nhẹ `serverNow`, `submissions`, `breakStates` (và `battleConfigs`, `battleRooms` riêng cho `master`).
- `GET /api/live-events` *(Auth)* — SSE stream phát tín hiệu `activity` / `battle` ở chế độ Local DB.
- `POST /api/supabase/test` *(Master)* — kiểm tra kết nối & đếm số dòng 15 bảng cốt lõi.
- `POST /api/supabase/sample` *(Master)* — đọc thử 8 câu hỏi & phần kiến thức từ Supabase.
- `POST /api/supabase/seed` *(Master)* — đồng bộ toàn bộ CSDL (hoặc `useSeedSample: true`) lên 17 bảng Supabase.
- `POST /api/storage/hotspot-upload` *(`teacher_lv2`, `master`)* — tải ảnh base64 lên Supabase Storage bucket `hotspot-images`.
- `POST /api/storage/hotspot-delete` *(`teacher_lv2`, `master`)* — xóa tức thì danh sách path ảnh không còn được câu hỏi nào tham chiếu khỏi bucket `hotspot-images`.

### 4.2. Xác thực & Quản lý Giáo viên
- `POST /api/auth/login` *(Public)*, `GET /api/auth/session` *(Public/Cookie/Token)*, `POST /api/auth/logout` *(Public/Cookie/Token)*.
- `POST /api/teachers/sync-supabase`, `POST /api/teachers/pull-supabase` *(Master)*.
- `POST /api/teachers`, `PUT /api/teachers/:userId`, `DELETE /api/teachers/:userId` *(Master)* — kiểm tra trùng email, bảo vệ Master hoạt động cuối cùng và chặn tự hạ quyền/khóa/xóa chính mình.

### 4.3. Phân cấp Trường học, Lớp học, Xếp loại & Học sinh
- **Trường học:** `POST /api/schools`, `PUT /api/schools/:id`, `DELETE /api/schools/:id` *(`teacher_lv2`, `master` / xóa cascade lớp, học sinh, bài tập, bài nộp, giải lao, thi đấu)*.
- **Lớp học & Xếp loại:**
  - `POST /api/classes`, `POST /api/classes/batch`, `PUT /api/classes/:id`, `DELETE /api/classes/:id` *(`teacher_lv2`, `master`)* — hỗ trợ lưu `primaryLevels` (mảng cấp độ học chính của lớp, tự suy luận mặc định theo khối nếu chưa gán), nhập hàng loạt lớp & xóa cascade.
  - `POST /api/classes/:id/sync-student-ranks` *(`teacher_lv2`, `master`)* — nhận hoặc tự tính lại danh sách `{ studentId, studentRank: 'A' | 'B' | 'C' | 'D' }` dựa trên `computeClassPersistedStudentRanks()`, bảo toàn/cập nhật học sinh hòa nhập (`'D'`) và lưu hàng loạt vào cột `students.student_rank`.
- **Học sinh & Mật khẩu / Giải lao:**
  - `POST /api/students`, `POST /api/students/batch`, `PUT /api/students/:id`, `DELETE /api/students/:id` *(`teacher_lv2`, `master`)* — tách riêng `lastName` & `firstName`, hỗ trợ `studentRank` (`A/B/C/D/null`), tự sinh Mã HS nối tiếp và mật khẩu mặc định `normalizeVietnamesePassword(fullName)`.
  - `POST /api/students/batch-delete` *(`teacher_lv2`, `master`)* — xóa nhiều học sinh cùng lúc (`studentIds`) kèm dọn sạch `submissions` và `breakStates` liên quan trên cả Local DB và Supabase.
  - `POST /api/students/:id/reset-password`, `POST /api/classes/:id/reset-passwords` *(`teacher_lv2`, `master`)* — hỗ trợ `{ studentIds?: string[] }`.
  - `POST /api/classes/:id/reset-break-times` *(`teacher_lv2`, `master`)* — reset thời gian giải lao về `0s` (`status = 'expired'`, `expiredAt = serverNow`) cho cả lớp hoặc `{ studentIds }`, bỏ qua tài khoản Demo (`alwaysBreakReady`), phát `broadcastLocalLiveEvent`.

### 4.4. Ngân hàng Câu hỏi 4 tầng, Bộ đề & Nhập hàng loạt
- **Mô-đun:** `POST /api/modules`, `PUT /api/modules/:id`, `DELETE /api/modules/:id` *(`teacher_lv2`, `master`)*.
- **Nhóm kiến thức:** `POST /api/knowledge-categories`, `PUT /api/knowledge-categories/:id`, `DELETE /api/knowledge-categories/:id` *(`teacher_lv2`, `master`)*.
- **Phần kiến thức:** `POST /api/knowledge-parts`, `POST /api/knowledge-parts/batch-readiness`, `PUT /api/knowledge-parts/:id`, `DELETE /api/knowledge-parts/:id` *(`teacher_lv2`, `master`)*.
- **Câu hỏi:** `POST /api/questions`, `POST /api/questions/reorder`, `POST /api/questions/parse-from-image`, `PUT /api/questions/:id`, `DELETE /api/questions/:id`, `POST /api/questions/batch-delete` *(`teacher_lv2`, `master`)* — lọc an toàn `sanitizePromptContent` & `sanitizeExplanationContent`, hỗ trợ xóa/cập nhật trường `tips` (`resolveUpdatedQuestionTips`), tự dọn ảnh cũ không còn tham chiếu khỏi `hotspot-images`. Riêng `POST /api/questions/parse-from-image` nhận `provider?: 'groq' | 'gemini'` (mặc định `'groq'`) gọi `parseQuestionFromImageWithGemini()` (`server/geminiQuestionParser.ts`: **Lựa chọn 1** Groq `qwen/qwen3.8-27b` với `reasoning_effort: 'none'` cho câu đơn giản hoặc **Lựa chọn 2** Gemini `gemini-3.5-flash-lite` tối ưu tốc độ với `thinking_level: 'minimal'`, ảnh `resolution: 'medium'` & JSON mode gọn không kèm schema nặng) trích xuất JSON có cấu trúc cho 6 dạng câu hỏi và bắt `GeminiQuestionParseError` (`503` thiếu key, `400` ảnh/key lỗi, `403` bị thu hồi/chưa mở Free Tier, `429` hết quota, `502` lỗi JSON/mạng).
- **Bộ đề & Nhập dữ liệu:** `POST /api/question-sets`, `PUT /api/question-sets/:id`, `DELETE /api/question-sets/:id`, `POST /api/question-bank/import-remote` *(`teacher_lv2`, `master`)*.

### 4.5. Giao bài tập, Lịch sử Nộp bài & Thi đấu Realtime
- **Bài tập & Nộp bài:**
  - `PUT /api/class-tasks/:classId` *(`teacher_lv2`, `master`)* — kiểm tra active-only (`findInactiveTaskPartError()`), `minScore >= 0`, cập nhật `class_task_configs` + `class_tasks`, **giữ nguyên lịch sử `student_task_submissions` khi xóa nhiệm vụ** (lưu snapshot `task_title`).
  - `POST /api/submissions` *(`teacher_lv2`, `master`)* — tự tính điểm `correctCount * 10`, ghi `completedAt` theo giờ máy chủ, mở khóa `student_break_states` 1 lần (`expiredAt`), phát `broadcastLocalLiveEvent`.
  - `DELETE /api/submissions/:id`, `POST /api/submissions/batch-delete` *(`teacher_lv2`, `master`)* — xóa 1 hoặc nhiều lượt nộp bài trong lịch sử và phát `broadcastLocalLiveEvent`.
- **Thi đấu Realtime:** `PUT /api/battle-configs/:classId` *(cập nhật luôn phòng `lobby` đang mở và giữ nguyên `configSnapshot.matchRound` nếu phòng được Reset từ trận `finished`)*, `POST /api/battle-rooms/cleanup` *(tự động **kết thúc** + trao thưởng Top X + lưu lịch sử + giữ 1 ngày cho phòng `playing` hết giờ, **đánh giá thưởng sớm điểm tối đa Top X / tự công bố khi HS cuối hoàn thành** cho phòng `playing` còn hạn, và xóa phòng `lobby`/`finished` quá 1 ngày; trả thêm `autoFinishedIds`, `autoFinishedCount`)*, `POST /api/battle-rooms` *(tạo phòng `lobby` rỗng, không tự nạp 3 HS mẫu; trả `409` nếu lớp đang có phòng `lobby` chưa bắt đầu, nhưng cho tạo thêm khi phòng cũ đang `playing`/`finished`)*, `DELETE /api/battle-rooms/:roomId` *(hủy phòng chờ `lobby` chưa bắt đầu, trả `409` nếu phòng không ở `lobby`; chỉ `master`)*, `DELETE /api/battle-rooms/:roomId/participants/:studentId` *(loại học sinh khỏi phòng `lobby`, hỗ trợ `?reason=disconnected|manual`, idempotent trả `{ ok, roomId, studentId, removed }`, trả `409` nếu phòng không ở `lobby`, ghi `battle_events` với `type: 'join'`; chỉ `master`)*, `join`, `start` *(ghi sự kiện theo phút)*, `simulate-step` *(tự chạy `evaluateBattleRoomProgress*` sau mỗi bước để thưởng sớm HS đạt tối đa Top X hoặc tự kết thúc phòng khi tất cả đã xong)*, `POST /api/battle-rooms/:roomId/evaluate` *(chỉ `master`; đánh giá phòng `playing` để trao thưởng sớm 1 lần cho HS đạt điểm tối đa Top X hoặc tự động công bố kết quả cho cả phòng khi thí sinh cuối cùng hoàn thành)*, `finish` *(idempotent — chống cộng trùng giờ giải lao Top X, bỏ qua HS đã nhận thưởng sớm `earlyAwarded`, lưu kết quả chế độ `Thi thử` vào `student_task_submissions` kèm `answers_snapshot`)*, `reset` *(trả `409` nếu lớp đang có phòng `lobby` khác; tự tăng `configSnapshot.matchRound` khi Reset từ `finished`; xóa sạch `currentPairCount`, `currentPairElapsedSeconds`, và `answers: {}` trên Supabase; chỉ `master`)*. `GET /api/bootstrap` và `POST /api/battle-rooms` tự động chạy dọn/tự kết thúc/đánh giá thưởng sớm (và `server.ts` quét nền mỗi 60 giây).

---

## 5. Xử lý 404 & Lỗi Toàn cục (`server/app.ts` cuối file)
- `app.all('/api/*', ...)` trả JSON `404` chuẩn cho mọi API không tồn tại.
- Middleware lỗi cuối cùng bắt `SupabaseStoreError` (status tùy chỉnh), `SyntaxError` JSON (`400`) và các lỗi chưa xử lý (`500`).
