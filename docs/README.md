# IC3 Master Admin — Tài liệu Dự án & Theo dõi Tiến triển

> **QUY TẮC BẮT BUỘC CỦA DỰ ÁN (AI & TÀI LIỆU SỐNG — Xem thêm `/AGENTS.md`):**
> 1. **AI không cần xem lại lịch sử chat cũ:** Mọi ngữ cảnh về kiến trúc, nghiệp vụ, CSDL 17 bảng, API, giao diện và hợp đồng với App Học sinh đều được lưu chuẩn hóa trong `/docs/`. Bất cứ khi nào chưa rõ về một phần của hệ thống, **chỉ cần đọc lại `/docs/`** (`README.md`, `00-kien-truc-va-du-lieu.md`, `types-ic3.md`, `App.md`, `server-app.md` và `features/01..08.md`).
> 2. **Bắt buộc cập nhật `/docs/` sau mọi thay đổi:** Sau mỗi lần thêm/sửa/xóa tính năng, điều chỉnh giao diện, đổi endpoint, đổi lược đồ SQL hay cấu hình, **phải cập nhật lại ngay các file liên quan trong `/docs/`** trước khi kết thúc công việc, bảo đảm `/docs/` luôn đồng bộ 100% với mã nguồn thực tế.

**Cập nhật lần cuối:** 2026-12-24

---

## 1. Tổng quan Dự án

**IC3 Master Admin** là cổng quản trị học vụ dành cho giáo viên tin học và quản trị viên trường học trong hệ sinh thái luyện thi tin học chuẩn quốc tế **IC3** (chấm điểm lượt nộp theo cơ chế **số câu làm đúng × 10 điểm**; kết hợp quản lý điểm & xếp loại học sinh theo Level học chính).

Hệ thống đảm nhiệm:
- **Triển khai chuẩn Vercel Serverless + Local Node.js:** Dùng chung Express app (`server/app.ts`) cho cả Vercel Serverless Function (`api/index.ts` + `vercel.json`) và dev server cục bộ (`server.ts`).
- **Lưu trữ trực tiếp & Realtime trên 17 bảng Supabase PostgreSQL:** Toàn bộ nghiệp vụ đọc/ghi trực tiếp vào Supabase thông qua `server/supabaseStore.ts` + `src/utils/supabaseMappers.ts` (chỉ fallback về `server/localStore.ts` khi chưa cấu hình Supabase). Hỗ trợ **cập nhật Realtime hai chiều** (bảng `class_task_configs`, `class_tasks`, `student_task_submissions`, `student_break_states` qua `supabase_realtime` + SSE `/api/live-events` ở chế độ cục bộ + `/api/live-activity`).
- **Quản lý phân cấp Trường học → Lớp học → Học sinh** theo mô hình đi sâu 3 bước trên toàn bộ các trường, kèm **xóa nhiều học sinh**, phân quyền Giáo viên 3 cấp liên trường (**GV Giảng dạy (LV1)** chỉ xem / **GV Chuyên môn (LV2)** toàn quyền học vụ / **Giáo viên Master** toàn quyền hệ thống).
- **Quản lý Ngân hàng Câu hỏi 4 tầng** (`Mô-đun/Level` → `Nhóm kiến thức` → `Phần kiến thức` → `Câu hỏi có thứ tự`) với **6 dạng câu hỏi tương tác** (gồm `matrix_choice` và `hotspot` nhiều vùng đúng), **Nhập nhanh câu hỏi từ ảnh chụp bằng AI Gemini** (tải ảnh, kéo thả, hoặc `Ctrl + V` để nhận diện tự động cả 6 dạng câu hỏi và gợi ý đáp án/giải thích/mẹo), nội dung câu hỏi hỗ trợ gạch dưới `<u>`, **giải thích đáp án kiểu Word** (`B/I/U`, `<ul>`/`<ol>`, giữ định dạng khi dán, ảnh xen kẽ tại con trỏ lưu bucket `hotspot-images`), **tạo Bộ đề ngẫu nhiên** và **Gộp Bộ đề trong cùng Level** (`CombineQuestionSetsModal.tsx`). *(Engine nhập/xuất JSON/CSV/Excel trong `ic3Excel.ts`/`ic3Rules.ts` tạm ẩn UI qua cờ `SHOW_QUESTION_BANK_IMPORT_EXPORT = false`).*
- **Giao bài tập theo lớp, Giờ giải lao & Quản lý điểm / Xếp loại:**
  - Modal Thêm/Sửa nhiệm vụ tách rõ 2 phần riêng biệt: **1. Bộ đề mặc định** (ưu tiên mặc định ở vị trí #1) và **2. Áp nhanh từ Bộ đề**.
  - Hiển thị **Quản lý điểm & Xếp loại / Chi tiết Lịch sử Nộp bài** ở phía **trên** khối **Theo dõi Hoàn thành & Trạng thái Giải lao của Học sinh**.
  - Cơ chế **Quản lý điểm & Xếp loại**: gán **Level học chính** cho lớp (mặc định theo Khối 6→LV1, Khối 7→LV2, Khối 8/9→LV3 từ các Mô-đun active, GV chỉnh sửa được nhiều Level), tính điểm TB câu đúng các phần active (tối đa 5 NV Thi thử gần nhất), quy đổi **Điểm Tổng (thang 10)**, xếp loại **A (≥9), B (3–<9), C (<3), D (Học sinh hòa nhập — GV chỉnh sửa thủ công)** lưu xuống CSDL Supabase, hỗ trợ **copy dọc theo từng cột hoặc cả bảng điểm & xếp loại sang Excel**.
  - Cập nhật **Realtime** ngay khi học sinh nộp bài kèm thông báo Toast và nút xóa đơn/hàng loạt lượt nộp.
- **Điều phối Phòng Thi đấu Realtime** (chỉ Master) với Combo 15 giây, Khiên (`+2`) và 4 Debuff (`blur`, `frost`, `reverse`, `shake`).
- **Thống kê điểm số, báo cáo chi tiết** và xuất báo cáo CSV chuẩn UTF-8 BOM cho Excel.
- **Kết nối, kiểm tra lược đồ 17 bảng, SQL Realtime Publication, đọc thử và nạp dữ liệu mẫu Supabase** dành cho Giáo viên Master.

---

## 2. Công nghệ & Lệnh Vận hành

| Thành phần | Công nghệ / Phiên bản |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`, `motion`, `xlsx` (`^0.18.x`) |
| Backend & Serverless | Express 4.21 (`server/app.ts`) dùng chung cho `api/index.ts` + `vercel.json` (Vercel) và `tsx server.ts` cổng `3000` (Local/Node) |
| Lưu trữ chính (Cloud DB) | **Supabase PostgreSQL** (17 bảng + `supabase_realtime` publication + Storage bucket `hotspot-images`) qua `@supabase/supabase-js` & `server/supabaseStore.ts` |
| Lưu trữ dự phòng (Offline) | File JSON atomic write tại `data/ic3_admin_db.json` (hoặc `os.tmpdir()` khi `VERCEL` / `AWS_LAMBDA_FUNCTION_NAME`) qua `server/localStore.ts` + SSE `/api/live-events` |
| Xác thực & Phiên | Cookie **`HttpOnly` (`ic3_admin_session`)** + Bearer token **HMAC-SHA256 stateless** (`SESSION_SECRET`) + mật khẩu băm `scrypt` (`server/security.ts`) |
| Kiểm thử tự động | Node built-in test runner (`node:test`) + `tsx` trên 4 bộ test (132 test cases: Unit + Excel + Mapper + API/Serverless integration) |

### Biến môi trường cần thiết (`.env.example`)

| Biến môi trường | Bắt buộc trên Vercel | Mục đích |
|---|---|---|
| `SUPABASE_URL` | Khuyến nghị | Project URL của Supabase cho `server/supabaseStore.ts` và Realtime client (`GET /api/supabase/realtime-config`) |
| `SUPABASE_ANON_KEY` | Khuyến nghị | Public Anon Key (hoặc key có quyền phù hợp RLS) cho backend Serverless & Realtime client |
| `SESSION_SECRET` | Bắt buộc ở Production | Khóa ký token phiên HMAC-SHA256 stateless (giữ phiên đăng nhập ổn định giữa các Serverless instance) |
| `GROQ_API_KEY` | Khi dùng AI đọc ảnh mặc định | Khóa Groq API chạy **chỉ phía máy chủ** cho **Lựa chọn 1 (Mặc định · Nhanh)** (`qwen/qwen3.8-27b`) |
| `GEMINI_API_KEY` | Khi dùng AI Gemini | Khóa Gemini API chạy **chỉ phía máy chủ** cho **Lựa chọn 2 (Phân tích sâu)** (`gemini-3.5-flash-lite`) |
| `GEMINI_CUSTOM_API_KEY` | Tùy chọn | Khóa Gemini API ưu tiên ghi đè `GEMINI_API_KEY` phía máy chủ (dùng khi cần dán thủ công key từ tài khoản Google khác vào Secrets của Studio) |
| `APP_URL` | Tùy môi trường | Biến runtime URL ứng dụng |

### Các lệnh phát triển & kiểm tra

```bash
# Chạy môi trường phát triển (Express API + Vite SPA trên cổng 3000)
npm run dev

# Kiểm tra TypeScript (lint)
npm run lint

# Build bản production (Vite → dist/)
npm run build

# Chạy toàn bộ 4 bộ kiểm thử tự động (132 test cases)
./node_modules/.bin/tsx --test src/utils/ic3Rules.test.ts src/utils/ic3Excel.test.ts src/utils/supabaseMappers.test.ts server/app.test.ts
```

---

## 3. Bản đồ Cấu trúc Mã nguồn

```text
/
├── AGENTS.md                          # Quy tắc bắt buộc cho AI: đọc /docs/ thay vì lịch sử chat & cập nhật /docs/ sau mọi thay đổi
├── api/
│   └── index.ts                       # Entry point Vercel Serverless Function + normalizeApiUrl()
├── vercel.json                        # Cấu hình build Vite, function maxDuration=30s và rewrite /api/* → /api/index?__path=$1
├── .env.example                       # Mẫu biến môi trường (SUPABASE_URL, SUPABASE_ANON_KEY, SESSION_SECRET...)
├── server.ts                          # Máy chủ Express + Vite dev/static chạy trên cổng 3000 (gọi createApp())
├── server/
│   ├── app.ts                         # Express app factory (createApp) với toàn bộ route /api/*, SSE /api/live-events, requireAuth, requireRoles
│   ├── geminiQuestionParser.ts        # Module AI đọc ảnh phía server: Lựa chọn 1 mặc định Groq Vision (`qwen/qwen3.8-27b`) & Lựa chọn 2 Gemini (`gemini-3.5-flash-lite`)
│   ├── supabaseStore.ts               # Đọc/ghi trực tiếp toàn bộ 17 bảng Supabase + Storage + Realtime config + chẩn đoán lược đồ
│   ├── localStore.ts                  # CSDL JSON dự phòng (data/ic3_admin_db.json hoặc os.tmpdir()) khi chưa cấu hình Supabase
│   ├── security.ts                    # Hash/verify scrypt, ký & xác thực HMAC-SHA256 stateless token, cookie HttpOnly, UUID helper
│   └── app.test.ts                    # Kiểm thử tích hợp Express API, phân quyền, auth, gradebook/ranks, batch-delete, AI parse ảnh, realtime & Vercel rewrite
├── data/ic3_admin_db.json             # CSDL JSON cục bộ (dự phòng offline)
├── docs/                              # Bộ tài liệu sống cập nhật sau mọi thay đổi
│   ├── README.md                      # Mục lục chính, quy tắc AI, cấu trúc mã nguồn & changelog
│   ├── 00-kien-truc-va-du-lieu.md     # Kiến trúc Vercel Serverless, 17 bảng Supabase, Realtime & Hợp đồng App Học sinh
│   ├── App.md                         # Kiến trúc điều phối gốc & đồng bộ Realtime Admin (từ src/App.tsx)
│   ├── server-app.md                  # Kiến trúc backend Express API đầy đủ (từ server/app.ts)
│   ├── types-ic3.md                   # Toàn bộ TypeScript interfaces & nhãn hiển thị (từ src/types/ic3.ts)
│   └── features/                      # Tài liệu chi tiết theo từng phân hệ (01 → 08)
└── src/
    ├── App.tsx                        # Khung ứng dụng chính, điều hướng 8 tab theo phân quyền, Cookie session guard, Realtime submission sync & Modal loading
    ├── types/ic3.ts                   # Toàn bộ TypeScript interfaces (gồm StudentRank, primaryLevels, studentRank, serverNow) & labels
    ├── data/seedData.ts               # SUPABASE_SCHEMA_SQL (17 bảng + Storage + RPC get_server_now + Section 8 Realtime publication) & createSeedDatabase()
    ├── utils/
    │   ├── api.ts                     # HTTP client gọi /api/*, cookie same-origin, Bearer token, X-Supabase-* & API realtime/gradebook/batch-delete
    │   ├── ic3Rules.ts                # Pure domain logic (chấm điểm, xếp loại & điểm TB thang 10, copy dọc Excel, tìm kiếm, rich text, active-only, realtime diff...)
    │   ├── ic3Rules.test.ts           # Unit tests nghiệp vụ thuần (ic3Rules.ts)
    │   ├── ic3Excel.ts                # Đọc/xuất Workbook Excel (.xlsx/.xls) cho Ngân hàng Câu hỏi, Lớp học, Học sinh & Lịch sử nộp/Điểm cao nhất
    │   ├── ic3Excel.test.ts           # Unit tests xử lý Excel (ic3Excel.ts)
    │   ├── supabaseMappers.ts         # Ánh xạ 2 chiều Domain ↔ PostgreSQL snake_case & chuẩn hóa UUID RFC4122
    │   ├── supabaseMappers.test.ts    # Unit tests mapper 17 bảng & UUID xác định
    │   └── supabaseClient.ts          # Cấu hình trình duyệt, createBrowserSupabaseClient (Realtime), pub/sub loading Modal & thông báo đổi config
    └── components/
        ├── AuthScreen.tsx             # Màn hình đăng nhập giáo viên (email / mật khẩu) & nút đổi giao diện Sáng/Tối
        ├── TableSkeleton.tsx          # Hệ thống Skeleton Loading (TableSkeletonRows, TableSkeletonCard, CardGridSkeleton, ListSkeleton)
        ├── ToastContainer.tsx         # Hệ thống thông báo Toast nổi góc dưới bên phải (Success / Warning / Error / Info)
        ├── OverviewView.tsx           # Tab Tổng quan (KPI + tiến độ lớp + lượt nộp gần nhất, cập nhật realtime)
        ├── SchoolsStudentsView.tsx    # Tab Trường & Học sinh (3 bước Trường → Lớp → HS, tách Họ/Tên, chọn nhiều HS, Xóa nhiều HS & Reset MK, Excel/CSV)
        ├── TeacherManagementView.tsx  # Tab Quản lý Giáo viên (LV2 chỉ xem, Master toàn quyền): thống kê 3 nhóm quyền, tìm kiếm, lọc và CRUD tài khoản
        ├── QuestionBankView.tsx       # Tab Ngân hàng Câu hỏi (4 bước) & Bộ đề (lọc active-only khi tạo bộ đề, tìm từ khóa, gộp bộ đề)
        ├── QuestionSearchResults.tsx  # Hiển thị kết quả tìm kiếm câu hỏi theo từ khóa trong nội dung câu hỏi hoặc đáp án
        ├── RandomQuestionSetModal.tsx # Modal tạo Bộ đề ngẫu nhiên từ Mô-đun, Nhóm và phần đang bật (enable)
        ├── CombineQuestionSetsModal.tsx # Modal Gộp nhiều Phần kiến thức đang active trong cùng một Level thành Bộ đề mới
        ├── QuestionEditorModal.tsx    # Modal soạn/sửa 6 dạng câu hỏi IC3, Nhập nhanh từ ảnh chụp (AI), gạch dưới Prompt, Giải thích kiểu Word & ảnh Storage
        ├── PromptUnderlineEditor.tsx  # Trình soạn thảo gạch dưới từ/dòng nhấn mạnh trong Nội dung câu hỏi (`<u>...</u>`)
        ├── PromptContent.tsx          # Component render JSX an toàn cho Nội dung câu hỏi có thẻ gạch dưới
        ├── ExplanationRichEditor.tsx  # Trình soạn thảo Giải thích đáp án kiểu Word (`B/I/U`, `<ul>/<ol>`, paste giữ định dạng, ảnh xen kẽ)
        ├── ExplanationContent.tsx     # Component render JSX an toàn cho Giải thích đáp án (có Thu gọn/Xem thêm khi dài)
        ├── HotspotCanvas.tsx          # Hiển thị ảnh theo đúng tỷ lệ & nhấp/kéo chọn 1 hoặc nhiều vùng đáp án đúng Hotspot
        ├── ClassTasksView.tsx         # Tab Giao Bài tập Lớp: Modal 2 chế độ (#1 Bộ đề mặc định, #2 Áp nhanh từ Bộ đề), Quản lý điểm & Xếp loại / Chi tiết Lịch sử Nộp bài (trên) & Theo dõi Hoàn thành / Giải lao (dưới)
        ├── BattleControlView.tsx      # Tab Điều phối Thi đấu Realtime theo lớp (chỉ Master)
        ├── ReportsView.tsx            # Tab Thống kê tổng hợp thành tích, lịch sử thi đấu & xuất CSV Excel
        └── SupabaseView.tsx           # Tab Kết nối Supabase (chỉ Master): cấu hình, kiểm tra 15/17 bảng, SQL DDL + Realtime & nạp dữ liệu
```

---

## 4. Mục lục Tính năng & Bảng Theo dõi Tiến triển

| Mã | Tính năng | File mô tả chi tiết | Trạng thái hiện tại | Phạm vi lưu trữ Supabase hiện tại |
|---|---|---|---|---|
| **00** | Kiến trúc Vercel Serverless, Mô hình Dữ liệu, SQL Schema, Realtime & **Hợp đồng App Học sinh** | [00-kien-truc-va-du-lieu.md](./00-kien-truc-va-du-lieu.md) | Hoàn thiện (cập nhật 2026-12-17) | Kiến trúc Serverless `api/index.ts` + **17 bảng Supabase**, **Section 8 `supabase_realtime`**, `get_server_now()`, `hotspot-images` & Hợp đồng App Học sinh |
| **Lưu trữ lõi** | Bản chụp cấu trúc `App.tsx`, `server/app.ts`, `types/ic3.ts` | [App.md](./App.md), [server-app.md](./server-app.md), [types-ic3.md](./types-ic3.md) | Cập nhật 2026-12-17 | Tra cứu nhanh code điều phối Frontend (kèm Realtime sync), Express API routes & Domain TypeScript types |
| **01** | Xác thực & Phân quyền 3 cấp liên trường (`LV1` / `LV2` / `Master`) | [features/01-xac-thuc-va-phan-quyen.md](./features/01-xac-thuc-va-phan-quyen.md) | Hoàn thành (`LV1` chỉ xem, `LV2` toàn quyền học vụ + xem GV, `Master` toàn quyền) | Đọc/ghi trực tiếp `public.admin_teachers` & `supabase.auth`; Cookie `HttpOnly` + HMAC stateless |
| **02** | Tổng quan Dashboard | [features/02-tong-quan-dashboard.md](./features/02-tong-quan-dashboard.md) | Hoàn thành (cập nhật live khi HS nộp bài) | Đọc live toàn hệ thống từ 17 bảng Supabase + tự đồng bộ lượt nộp mới |
| **03** | Quản lý Phân cấp Trường → Lớp → Học sinh & GV | [features/03-quan-ly-truong-lop-va-hoc-sinh.md](./features/03-quan-ly-truong-lop-va-hoc-sinh.md) | Hoàn thành (3 bước + tách Họ/Tên + chọn nhiều + **Xóa nhiều HS** + `primaryLevels`/`studentRank` + Excel/CSV) | Đọc/ghi trực tiếp `schools`, `classes` (`primary_levels`), `students` (`last_name`, `first_name`, `student_rank`), `admin_teachers` |
| **04** | Ngân hàng Câu hỏi 4 tầng & Bộ đề | [features/04-ngan-hang-cau-hoi-va-bo-de.md](./features/04-ngan-hang-cau-hoi-va-bo-de.md) | Hoàn thành (6 dạng, **Nhập nhanh từ ảnh chụp AI Gemini**, gạch dưới Prompt, giải thích Word + danh sách + dán, **Gộp Bộ đề cùng Level**, tạo bộ đề ngẫu nhiên active-only) | Đọc/ghi trực tiếp `ic3_modules`, `knowledge_categories`, `knowledge_parts`, `questions`, `question_sets` + `hotspot-images` |
| **05** | Giao Bài tập Lớp, Quản lý điểm & Xếp loại, Giải lao & Realtime | [features/05-giao-bai-tap-lop-va-gio-giai-lao.md](./features/05-giao-bai-tap-lop-va-gio-giai-lao.md) | Hoàn thành (**đổi thứ tự UI**, **Quản lý điểm & Xếp loại A/B/C/D + copy dọc Excel**, Modal tách 2 phần, **Realtime HS → Admin**) | Đọc/ghi `class_task_configs`, `class_tasks`, `student_task_submissions` (kèm `task_title`), `student_break_states`, `classes.primary_levels`, `students.student_rank` + Realtime |
| **06** | Điều phối Thi đấu Realtime | [features/06-thi-dau-realtime.md](./features/06-thi-dau-realtime.md) | Hoàn thành (chỉ Master) | Đọc/ghi trực tiếp `class_battle_configs`, `battle_rooms`, `battle_participants`, `battle_events` |
| **07** | Thống kê & Báo cáo Excel CSV | [features/07-thong-ke-va-bao-cao.md](./features/07-thong-ke-va-bao-cao.md) | Hoàn thành (đọc live lượt nộp cập nhật từ Realtime) | Đọc live `student_task_submissions` & `battle_rooms` |
| **08** | Kết nối, Chẩn đoán, Realtime & Modal Loading Supabase | [features/08-ket-noi-dong-bo-va-loading-supabase.md](./features/08-ket-noi-dong-bo-va-loading-supabase.md) | Hoàn thành (chỉ Master) | Chẩn đoán 15/17 bảng, nạp dữ liệu mẫu, **Section 8 Realtime SQL**, `/api/supabase/realtime-config`, thông báo đổi config |

---

## 5. Nhật ký Tiến triển gần đây (Changelog)

- **2026-12-24 (Thi đấu Realtime: Thưởng sớm khi đạt điểm tối đa Top X & Tự động công bố khi HS cuối hoàn thành):** Bổ sung `earlyAwarded?: boolean` vào `BattleSubmissionSnapshot`, các hàm thuần `areAllBattleParticipantsFinished()`, `resolveBattleEarlyAwardEligibility()`, `findEarlyAwardEligibleParticipants()`, `buildEarlyBattleSubmissionRecord()` (`src/utils/ic3Rules.ts`), khóa `.insert()` nguyên tử mã `23505` chống cộng trùng thưởng, endpoint `POST /api/battle-rooms/:roomId/evaluate` (`requireRoles('master')`), tự đánh giá trong `simulate-step` / `cleanup` / `bootstrap` / quét nền 60s và trong `BattleControlView.tsx` (kèm nhãn **`Đã xong · Đạt tối đa (+Xp)`** / **`Đã xong · Chờ xét thưởng`**). Không cần migration SQL mới.
- **2026-12-23 (Sắp xếp hiển thị danh sách bài tập của lớp):** Bổ sung `extractTaskAssignedDateKey()` & `orderClassTasksForDisplay()` (`src/utils/ic3Rules.ts`) và áp dụng trong `ClassTasksView.tsx`: ưu tiên **Ngày giao bài tập gần nhất** (giảm dần theo ngày tháng năm) → **Nhóm kiến thức tăng dần tự nhiên** (`OT1 → OT2 → OT10`, phần đơn trước `Tổng hợp`) → **Chế độ làm bài** (`Luyện tập` trước `Thi thử`); gỡ 2 nút di chuyển thủ công lên/xuống khỏi thẻ nhiệm vụ để tránh xung đột với thứ tự tự động.
- **2026-12-21 (Bật đồng bộ Realtime cho 4 bảng Thi đấu — mục 3):**
  - Cập nhật Section 8 trong `SUPABASE_SCHEMA_SQL` (`src/data/seedData.ts`) bật `REPLICA IDENTITY FULL` và đăng ký thêm 4 bảng (`class_battle_configs`, `battle_rooms`, `battle_participants`, `battle_events`) vào `supabase_realtime`.
  - Mở rộng `/api/live-activity` trả `battleConfigs` + `battleRooms` riêng cho `master`, phát SSE `event: battle` ở chế độ Local DB (`server/app.ts`), bổ sung `mergeLiveActivityIntoDatabase()` (`ic3Rules.ts`), đăng ký listener trong `src/App.tsx` và bảo vệ bản nháp khi đang mở Modal chỉnh sửa cấu hình Thi đấu (`BattleControlView.tsx`).
- **2026-12-20 (Hủy phòng chờ, hộp thoại xác nhận Reset & chống ghi đè lịch sử khi dùng lại phòng đã kết thúc):**
  - Bổ sung `DELETE /api/battle-rooms/:roomId` (chỉ xóa được phòng `lobby`, chặn `409` nếu phòng đang đấu/đã xong), nút **Hủy phòng chờ** + hộp thoại xác nhận trong `BattleControlView.tsx`.
  - Bổ sung hộp thoại xác nhận **Reset** cảnh báo theo trạng thái (`lobby` / `playing` / `finished`) và cơ chế `matchRound` (`getNextBattleMatchRoundOnReset()`, `buildBattleTaskId()`) để lượt đấu mới sau khi Reset phòng `finished` không ghi đè lịch sử lượt trước.
- **2026-12-20 (Đặt tự xóa phòng không dùng là 1 ngày & hiển thị Lịch sử Kết quả ngay trong tab Thi đấu Realtime):**
  - Tăng thời hạn tự xóa phòng `lobby` bỏ trống và phòng `finished` lên **`1 ngày (24 giờ)`** (`BATTLE_LOBBY_IDLE_CLEANUP_MS`, `BATTLE_FINISHED_CLEANUP_GRACE_MS`).
  - Bổ sung `groupBattleSubmissionHistory()` và khối **Lịch sử Kết quả Thi đấu** (thu gọn/mở rộng, mặc định mở trận mới nhất) ngay trong `BattleControlView.tsx`, đọc trực tiếp từ `student_task_submissions`.
- **2026-12-20 (Chặn tạo trùng phòng chờ chưa bắt đầu & cho phép mở thêm phòng khi phòng cũ đang thi đấu):**
  - Bổ sung `findBlockingLobbyBattleRoom()` (`ic3Rules.ts`), trả `409 Conflict` ở `POST /api/battle-rooms` và `reset` (Local & Supabase) khi cùng lớp đang có phòng `lobby` chưa bắt đầu; vẫn cho tạo thêm khi phòng cũ đang `playing` hoặc `finished`.
  - Cập nhật `BattleControlView.tsx` khóa nút **Tạo Phòng mới** / **Reset** kèm ghi chú khi có phòng chờ, tự chọn phòng vừa tạo và hiển thị thanh chuyển đổi **Phòng trong lớp** khi lớp có từ 2 phòng trở lên.
- **2026-12-20 (Thống nhất Thi đấu Realtime dùng chế độ `Thi thử`, lưu chung vào Chi tiết Lịch sử Nộp bài & tính `Điểm & Xếp loại` với Bộ đề chuẩn):**
  - Ánh xạ thêm cột sẵn có `answers_snapshot` (`BattleSubmissionSnapshot`) trên `student_task_submissions` (không cần migration SQL); tự động lưu kết quả thi đấu (chống trùng lặp theo `roomId + studentId`) khi kết thúc trận và **trước khi** tự xóa phòng `playing`/`finished` hết hạn.
  - Gắn nhãn **`Thi đấu · Thi thử`** (kèm hạng `#X`) trong **Chi tiết Lịch sử Nộp bài** (`ClassTasksView.tsx`); các trận dùng **Bộ đề chuẩn** (từng mã chuyên đề, trừ `TỔNG HỢP`) tự động được tính vào **Quản lý điểm & Xếp loại** (`extractBattleExamTasksForGradebook()`).
- **2026-12-20 (Nâng cấp Thi đấu Realtime: Bộ đề chuẩn, đơn vị phút, bỏ tự nạp 3 HS & tự động xóa phòng hết hạn):**
  - Bổ sung 2 lựa chọn nguồn câu hỏi trong Modal cấu hình Thi đấu (`BattleControlView.tsx`): **`1. Bộ đề chuẩn`** (từ Ngân hàng câu hỏi đang active) và **`2. Bộ đề GV tự tạo`**.
  - Chuyển **Thời gian trận** trên giao diện và nhật ký sự kiện sang đơn vị **phút** (giữ nguyên cột `time_limit_seconds` trong CSDL).
  - Gỡ bỏ đoạn mã mẫu tự nạp 3 học sinh đầu lớp khi tạo phòng mới (`server/app.ts` & `server/supabaseStore.ts`) để phòng mới luôn bắt đầu rỗng.
  - Bổ sung cơ chế tự động xóa phòng đã dùng xong / hết hạn (`POST /api/battle-rooms/cleanup`, chạy kèm `GET /api/bootstrap`, `POST /api/battle-rooms`, quét nền 60s trong `server.ts`, và đồng hồ đếm ngược tự dọn khi về `0:00` trên `BattleControlView.tsx`).
- **2026-12-20 (Ẩn tài khoản truy cập nhanh & đồng bộ bộ lọc Trường › Lớp):**
  - Gỡ bỏ khối 3 nút **Truy cập nhanh 3 nhóm phân quyền mẫu** và hàm `quickLogin` trong `src/components/AuthScreen.tsx`.
  - Đồng bộ bộ chọn phân cấp **`Trường › Lớp`** cho `src/components/BattleControlView.tsx` (`#battle-school-select` › `#battle-class-select`) và `src/components/ReportsView.tsx` (`#report-school-select` › `#report-class-select`) giống `ClassTasksView.tsx`.
- **2026-12-18 (Thêm và đặt mặc định tùy chọn sắp xếp `Thứ tự ban đầu` trong Quản lý điểm & Xếp loại):**
  - Bổ sung `GradebookSortBy` (`'original'`) làm mặc định trong `src/utils/ic3Rules.ts` (`buildClassStudentGradebookReport()`) và đặt `<option value="original">Thứ tự ban đầu</option>` làm giá trị mặc định cho `#exam-sort-select` (kể cả khi bấm đặt lại bộ lọc) trong `src/components/ClassTasksView.tsx`, giữ nguyên chính xác thứ tự danh sách học sinh như lúc nhập (kể cả khi copy dọc sang Excel).
  - Bảo toàn thứ tự nhập hàng loạt bằng timestamp `createdAt` tăng dần từng mili-giây (`server/supabaseStore.ts`, `server/app.ts`) và bổ sung `order('student_code')` làm tie-breaker khi đọc `students` từ Supabase.
- **2026-12-17 (Nhập nhanh câu hỏi từ ảnh chụp với 2 lựa chọn AI Groq Vision mặc định & Gemini Flash-Lite):**
  - Nâng cấp `server/geminiQuestionParser.ts` và route `POST /api/questions/parse-from-image` (bảo vệ cho `teacher_lv2` & `master`) hỗ trợ **2 chế độ AI**: **Lựa chọn 1 (Mặc định · Nhanh)** dùng Groq Vision (`qwen/qwen3.8-27b` với `reasoning_effort: 'none'` qua `GROQ_API_KEY`) cho câu đơn giản và **Lựa chọn 2 (Phân tích sâu)** dùng Gemini (`gemini-3.5-flash-lite` tối ưu tốc độ với `thinking_level: 'minimal'`, ảnh `resolution: 'medium'` và JSON mode gọn không schema nặng qua `GEMINI_CUSTOM_API_KEY` / `GEMINI_API_KEY`) cho câu phức tạp.
  - Bổ sung hàm thuần `extractBase64ImageParts()`, `parseRawJsonFromModelText()`, `normalizeParsedQuestionFromAiOutput()`, `resolveQuestionAiProvider()`, `mapGeminiErrorToVietnameseMessage()`, `mapGroqErrorToVietnameseMessage()` trong `src/utils/ic3Rules.ts`.
  - Nâng cấp `QuestionEditorModal.tsx` thêm khung **Nhập nhanh từ ảnh chụp câu hỏi (AI)** kèm bộ chọn 2 mô hình AI, chọn file, kéo thả, `Ctrl + V` dán trực tiếp, nút **Dán từ Clipboard**, tùy chọn tự gợi ý đáp án/giải thích, và nút chuyển ảnh quét sang ảnh Minh họa / Hotspot.
- **2026-12-16 (Điều chỉnh bố cục Giao Bài tập Lớp, đồng bộ toàn bộ `/docs/` & thêm quy tắc `/AGENTS.md`):**
  - Đổi thứ tự hiển thị trong `ClassTasksView.tsx`: đưa khối **Chi tiết Lịch sử Nộp bài / Quản lý điểm & Xếp loại** lên **trên** khối **Theo dõi Hoàn thành & Trạng thái Giải lao của Học sinh**.
  - Ban hành `/AGENTS.md` và cập nhật toàn bộ `/docs/` (kiến trúc, API, types, và 8 file tính năng) làm nguồn sự thật duy nhất để AI đọc thay cho lịch sử chat và tự động bảo trì sau mọi thay đổi.
- **2026-12-16 (Cập nhật Realtime phía Admin khi học sinh làm xong bài tập):**
  - Bổ sung Section 8 trong `SUPABASE_SCHEMA_SQL` (`src/data/seedData.ts`) bật `REPLICA IDENTITY FULL` và publication `supabase_realtime` cho 4 bảng (`class_task_configs`, `class_tasks`, `student_task_submissions`, `student_break_states`).
  - Backend `server/app.ts` & `server/supabaseStore.ts` thêm `GET /api/supabase/realtime-config`, `GET /api/live-activity`, và SSE `GET /api/live-events` cho chế độ Local DB.
  - `src/App.tsx` đăng ký Supabase Realtime `postgres_changes` (kèm fallback SSE + đồng bộ khi quay lại tab `focus`/`visibilitychange`), hợp nhất âm thầm `submissions` + `breakStates` + `serverNow` mà không làm mất vị trí cuộn/chỉnh sửa và bật Toast thông báo học sinh vừa nộp bài mới.
- **2026-12-16 (Tách rõ 2 chế độ giao nhiệm vụ & ưu tiên "Bộ đề mặc định" làm số 1):** Tách Modal Thêm/Sửa Nhiệm vụ trong `ClassTasksView.tsx` thành 2 thẻ tab độc lập rõ ràng (**1. Bộ đề mặc định** mặc định được chọn làm số 1 và **2. Áp nhanh từ Bộ đề** làm số 2), kèm logic thuần `resolveDefaultBankPartForModal()` và `applyQuestionSetToTaskDraft()` trong `ic3Rules.ts`.
- **2026-12-15 (Xóa nhiều học sinh trong Quản lý Lớp học):** Bổ sung nút **Xóa đã chọn (N)** và Modal xác nhận xóa nhiều học sinh trong `SchoolsStudentsView.tsx`, endpoint `POST /api/students/batch-delete` (xóa dây chuyền `submissions` và `breakStates`), ẩn với GV `teacher_lv1`.
- **2026-12-15 (Quản lý điểm & Xếp loại theo Level học chính + Copy dọc Excel):**
  - Thêm cột `classes.primary_levels` (mặc định tự suy luận theo khối 6→LV1, 7→LV2, 8/9→LV3 dựa trên các Mô-đun đang active; GV chỉnh được nhiều Level cho 1 lớp) và cột `students.student_rank` (`'A' | 'B' | 'C' | 'D'`).
  - Thay thế bảng điểm trung bình thi thử cũ thành **Quản lý điểm & Xếp loại**: cột điểm chính là số câu đúng TB của từng phần active (tối đa 5 NV Thi thử gần nhất), **Điểm Tổng** quy đổi thang 10, tự động xếp loại **A (≥9), B (3–<9), C (<3)** và **D (Học sinh hòa nhập — GV chỉnh sửa thủ công & lưu về Supabase qua `PUT /api/classes/:id/sync-student-ranks`)**.
  - Cho phép **copy theo chiều dọc từng cột điểm/xếp loại hoặc copy trọn bộ cột điểm & xếp loại** dán thẳng vào Excel cho mọi cấp GV (kể cả LV1).
- **2026-12-14 (Gộp Bộ đề trong cùng Level & Bộ lọc active-only cho Bộ đề):** Bổ sung `CombineQuestionSetsModal.tsx` cho phép gộp nhiều Phần kiến thức đang active trong cùng 1 Level (VD: `OT1 + OT2`), cập nhật `QuestionBankView.tsx` chỉ lọc phần đang active khi tạo Bộ đề (thêm/sửa/xóa lượt nộp bài trong `ClassTasksView.tsx` và đặt tiêu đề nhiệm vụ tự động kèm ngày).
- **2026-12-13 (Lọc Điểm cao nhất theo nhiệm vụ, Lọc ngày nộp, Giữ lịch sử khi xóa nhiệm vụ & Xuất Excel):** Bổ sung chế độ *Điểm cao nhất theo nhiệm vụ* (gồm học sinh `Chưa làm`), lọc ngày nộp theo giờ máy chủ, giữ `student_task_submissions` + snapshot `task_title` khi xóa nhiệm vụ và xuất `.xlsx`.
- **2026-12-12 – 2026-12-09 (Rich Text Word, Phân quyền, Bộ lọc & Đồng hồ `expiredAt`):** Nâng cấp Giải thích đáp án kiểu Word (`<ul>`/`<ol>`, giữ B/I/U khi dán, dọn Storage tức thì), gạch dưới `<u>` Prompt, thu gọn LV1 chỉ xem & LV2 học vụ, đồng hồ giải lao `expiredAt` theo `get_server_now()`, và reset giải lao về `0s`.
- **2026-12-02 – 2026-11-20:** Điểm `số câu đúng × 10`, giữ phiên Cookie `HttpOnly`, Hotspot nhiều vùng đúng, `matrix_choice`, bật/tắt 3 tầng `is_enabled`, tách Họ/Tên, Nhập/Xuất Excel Lớp & HS, Skeleton loading, kiến trúc Vercel Serverless 17 bảng Supabase.

---

## 6. Quy ước Bảo trì Tài liệu (BẮT BUỘC SAU MỖI THAY ĐỔI)

1. **Đọc `/docs/` thay vì tìm lại lịch sử chat:** Khi bắt đầu phiên mới hoặc khi cần hiểu bất kỳ quy tắc nghiệp vụ, schema hay API nào, đọc ngay `AGENTS.md`, `docs/README.md`, `docs/00-kien-truc-va-du-lieu.md` và file `docs/features/0X-*.md` liên quan.
2. **Bắt buộc cập nhật `/docs/` ngay khi code/UI/cấu hình thay đổi:** Trước khi kết thúc phản hồi có chỉnh sửa dự án, rà soát và cập nhật đồng bộ `docs/README.md`, `docs/00-kien-truc-va-du-lieu.md`, `docs/App.md` / `docs/server-app.md` / `docs/types-ic3.md` và các file `docs/features/0X-*.md` chịu ảnh hưởng.
3. **Nếu thay đổi Schema, biến môi trường hoặc Endpoint:** Cập nhật song song `src/types/ic3.ts`, `src/data/seedData.ts`, `server/app.ts`, `server/supabaseStore.ts`, `.env.example`, `docs/00-kien-truc-va-du-lieu.md` và `docs/server-app.md`.
