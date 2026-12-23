# Tính năng 05: Giao Bài tập Lớp, Quản lý Điểm & Xếp loại, Giờ Giải lao & Realtime

**Trạng thái:** Đã hoàn thành (đã dời **Quản lý điểm & Xếp loại / Chi tiết Lịch sử Nộp bài** lên **trên** khối Theo dõi Giải lao; tách 2 phần tạo nhiệm vụ `#1 Bộ đề mặc định` & `#2 Áp nhanh từ Bộ đề`; đồng bộ **Realtime Học sinh → Admin** + **Admin → Học sinh**; bộ lọc sắp xếp bảng điểm hỗ trợ **`Thứ tự ban đầu`**)  
**Cập nhật lần cuối:** 2026-12-18

---

## 1. Mã nguồn liên quan

| Lớp | File | Thành phần / Hàm chính |
|---|---|---|
| Frontend | `src/components/ClassTasksView.tsx` | Cấu hình chung lớp (`assignmentTitle`, `teacherName`, `breakRewardMinutes`), danh sách nhiệm vụ tự sắp xếp (**Ngày giao gần nhất → Nhóm kiến thức `OT1 → OT2` → Luyện tập trước Thi thử** qua `orderClassTasksForDisplay()`), Modal Thêm/Sửa Nhiệm vụ tách riêng 2 tab nguồn (**1. Bộ đề mặc định** [mặc định], **2. Áp nhanh từ Bộ đề**), Modal Xác nhận xóa nhiệm vụ & xóa đơn/hàng loạt lượt nộp, khối **Quản lý điểm & Xếp loại / Chi tiết Lịch sử Nộp bài** (đặt ở **vị trí trên**), khối **Theo dõi Hoàn thành & Trạng thái Giải lao của Học sinh** (đặt ở **vị trí dưới**, kèm Reset giải lao `0s`) |
| Frontend (App Shell) | `src/App.tsx` | Đăng ký `supabase_realtime` (`student_task_submissions`, `student_break_states`) / fallback SSE `/api/live-events` + `focus`/`visibilitychange`, cập nhật âm thầm `submissions` + `breakStates` + `serverNow` và hiện Toast khi có học sinh nộp bài mới |
| Logic thuần | `src/utils/ic3Rules.ts` & `src/utils/ic3Excel.ts` | Active-only (`getActiveKnowledgePartsForTasks`, `getActiveModulesForTasks`, `getActiveCategoriesForModuleInTasks`, `getActiveQuestionSetsForTasks`, `getCategoryAggregateQuestionsSorted`, `findInactiveTaskPartError`), Sắp xếp hiển thị nhiệm vụ (`extractTaskAssignedDateKey`, `orderClassTasksForDisplay`, giữ `orderClassTasksNewestFirst` cho gradebook), Modal tách 2 phần (`applyQuestionSetToTaskDraft`, `resolveDefaultBankPartForModal`, `buildAutoTaskTitle`), Quản lý điểm & Xếp loại (`getActiveModuleLevelOptions`, `getDefaultActiveLevelsForClassGrade`, `resolveClassPrimaryLevels`, `getClassPrimaryActivePartColumns`, `buildClassStudentGradebookReport`, `classifyStudentGradeRank`, `convertSubmissionToScale10`, `computeClassPersistedStudentRanks`, `buildGradebookClipboardText`), Xóa lượt nộp (`normalizeSubmissionDeleteIds`, `removeSubmissionsByIds`), Lịch sử & Điểm cao nhất (`filterClassTaskSubmissions`, `buildStudentTaskBestSubmissions`, `summarizeStudentTaskBestSubmissions`), Đồng hồ giải lao (`resolveBreakStateAtTime`, `computeBreakUnlockState`, `computeResetBreakState`), Realtime diff (`findNewlyArrivedSubmissions`, `formatNewSubmissionsToast`), và Excel export (`buildClassSubmissionHistoryExcelBuffer`, `buildStudentTaskBestExcelBuffer`) |
| Kiểm thử | `src/utils/ic3Rules.test.ts`, `src/utils/ic3Excel.test.ts`, `src/utils/supabaseMappers.test.ts`, `server/app.test.ts` | Toàn bộ unit test & API integration test cho gradebook A/B/C/D, primaryLevels, copy dọc Excel, tách 2 chế độ giao nhiệm vụ, xóa lượt nộp, reset giải lao, active-only, realtime diff & `GET /api/live-activity` / `GET /api/live-events` / `GET /api/supabase/realtime-config` |
| API Client | `src/utils/api.ts` | `saveClassTaskConfig()`, `updateClass()`, `updateStudent()`, `syncClassStudentRanks()`, `deleteSubmission()`, `batchDeleteSubmissions()`, `resetClassBreakTimes()`, `getSupabaseRealtimeConfig()`, `getLiveActivity()` |
| Backend & SQL | `server/app.ts`, `server/supabaseStore.ts`, `src/data/seedData.ts` | `PUT /api/class-tasks/:classId`, `POST /api/submissions`, `DELETE /api/submissions/:id`, `POST /api/submissions/batch-delete`, `POST /api/classes/:id/sync-student-ranks`, `POST /api/classes/:id/reset-break-times`, `GET /api/live-activity`, `GET /api/live-events`, `GET /api/supabase/realtime-config`, kèm **Section 8 SQL** bật `supabase_realtime` |

---

## 2. Mô tả Nghiệp vụ & Giao diện (Thứ tự hiển thị từ trên xuống dưới)

### 2.1. Chọn Trường › Lớp, Thông tin Chung & Danh sách Nhiệm vụ (`ClassTaskConfig` & `ClassTaskItem[]`)
- Bộ chọn phân cấp **Chọn trường › Chọn lớp** (`#task-school-select` → `#task-class-select`).
- Danh sách nhiệm vụ hiển thị tự động theo thứ tự ưu tiên **`orderClassTasksForDisplay()`** (không cần đổi lược đồ CSDL): (1) **Ngày giao bài tập gần nhất** (trích từ ngày `dd/MM/yyyy` / `yyyy-MM-dd` trong tiêu đề qua `extractTaskAssignedDateKey()`, bài có ngày trước bài không ngày); (2) cùng ngày → **Nhóm kiến thức tăng dần tự nhiên** (`level` → `category` → phần đơn trước phần tổng hợp → `contentCode`, ví dụ `OT1` trước `OT2`, `OT2` trước `OT10`); (3) cùng nhóm kiến thức → **Chế độ làm bài** (ưu tiên `Luyện tập / practice` trước `Thi thử / exam`); (4) trùng cả 3 tiêu chí → `orderIndex` giảm dần. Tự động sinh tên gợi ý kèm ngày hiện tại (`buildAutoTaskTitle()`). (Giữ nguyên `orderClassTasksNewestFirst()` cho bộ lấy 5 bài Thi thử gần nhất trong `Quản lý điểm & Xếp loại`; bỏ 2 nút Di chuyển lên/xuống thủ công khỏi giao diện vì xung đột với thứ tự tự động).
- **Modal Thêm / Sửa Nhiệm vụ — Tách rõ 2 phần riêng biệt (`role="tablist"`):**
  - **Phần 1 (Mặc định được chọn lên số 1): `1. Bộ đề mặc định`** (`data-testid="task-source-tab-default"`) — Chọn trực tiếp theo **Cấp độ → Nhóm kiến thức → Phần kiến thức** đang active (kèm lựa chọn **`Tổng hợp`** gom toàn bộ các phần active trong nhóm).
  - **Phần 2: `2. Áp nhanh từ Bộ đề`** (`data-testid="task-source-tab-set"`) — Chọn từ các `QuestionSet` đã tạo sẵn trong Ngân hàng Câu hỏi đang active (`applyQuestionSetToTaskDraft()`). Nếu chưa có Bộ đề active nào, hiển thị nút chuyển nhanh về *Bộ đề mặc định*.
- Mọi phần thêm mới hoặc đổi nguồn đều bị kiểm tra **active-only** (cả 3 tầng `ic3_modules`, `knowledge_categories`, `knowledge_parts` phải bật) ở cả Frontend và `PUT /api/class-tasks/:classId`. Xóa nhiệm vụ lưu ngay và **giữ nguyên lịch sử nộp bài** (`task_title` snapshot).

### 2.2. Khối Phía Trên: Quản lý Điểm & Xếp loại / Chi tiết Lịch sử Nộp bài (`data-testid="class-tasks-submissions-section"`)
> **Vị trí bố cục (cập nhật 2026-12-16):** Khối này được đặt **NGAY PHÍA TRÊN** khối *Theo dõi Hoàn thành & Trạng thái Giải lao của Học sinh* để giáo viên xem nhanh điểm số, xếp loại và lịch sử nộp bài của lớp.

Bao gồm 3 chế độ chuyển đổi (`SubmissionViewMode`):
1. **`Tất cả lượt nộp` (`attempts`):**
   - Lọc theo trạng thái (`Tất cả` / `Đạt điểm sàn` / `Chưa đạt`), học sinh (xếp A→Z tiếng Việt), nhiệm vụ (kèm nhiệm vụ `Đã xóa`), khoảng ngày nộp (`Hôm nay`), từ khóa và sắp xếp.
   - Hỗ trợ tích chọn và **xóa 1 hoặc nhiều lượt nộp** (`DELETE /api/submissions/:id`, `POST /api/submissions/batch-delete` kèm Confirm Modal, ẩn với `teacher_lv1`) và **Xuất Excel (`.xlsx`)** 3 sheet.
2. **`Điểm cao nhất theo nhiệm vụ` (`best_per_task`):**
   - Gom mỗi cặp học sinh × nhiệm vụ lấy điểm cao nhất; học sinh chưa làm hiển thị nhãn `Chưa làm`; hỗ trợ lọc `Chưa làm` và xuất Excel `.xlsx`.
3. **`Quản lý điểm & Xếp loại` (`exam_average`):**
   - **Chọn Level học chính của lớp:** Mặc định lấy từ các Mô-đun đang **active** tương ứng theo khối của lớp (**Khối 6 → LV1**, **Khối 7 → LV2**, **Khối 8 → LV3**, **Khối 9 → LV3 tạm thời** qua `getDefaultActiveLevelsForClassGrade()`). Giáo viên (`teacher_lv2`/`master`) có thể bật/tắt tùy chỉnh chọn 1, 2 hoặc nhiều Level active cùng lúc (`primaryLevels` lưu vào `classes.primary_levels` qua `PUT /api/classes/:id`).
   - **Cơ chế tính các cột điểm chính & Điểm Tổng:**
     - Tự động tạo các cột điểm chính là các **Phần kiến thức đang active** thuộc các Level học chính đã chọn của lớp (nếu chọn nhiều Level sẽ gộp nối tiếp, VD: `LV1-OT1`, `LV1-OT2`, `LV2-OT1`, `LV2-OT2`).
     - Giá trị mỗi cột điểm chính là **số câu đúng trung bình** của các lượt nộp thuộc **chế độ Thi thử (`quizMode === 'exam'`)** (lấy **tối đa 5 nhiệm vụ Thi thử gần nhất** khớp từng phần, làm tròn gọn).
     - Cột **`Điểm Tổng`** quy đổi trên **thang điểm 10** (`convertSubmissionToScale10()`).
   - **Cơ chế Xếp loại 4 mức (`A`, `B`, `C`, `D`) & Lưu về CSDL Supabase:**
     - **Loại A:** `Điểm Tổng ≥ 9`.
     - **Loại B:** `3 ≤ Điểm Tổng < 9`.
     - **Loại C:** `Điểm Tổng < 3`.
     - **Loại D (Học sinh hòa nhập):** Giáo viên (`teacher_lv2`/`master`) chỉnh sửa thủ công trực tiếp trên dòng của học sinh; học sinh hòa nhập không tính xếp loại tự động theo Điểm Tổng.
     - Nút **`Lưu xếp loại về CSDL`** (`data-testid="sync-student-ranks-btn"`) gọi `POST /api/classes/:id/sync-student-ranks` để ghi trường `student_rank` (`A/B/C/D`) vào bảng `public.students` trên Supabase.
   - **Copy dọc sang Excel (cho mọi cấp GV kể cả LV1) & Sắp xếp giữ nguyên thứ tự nhập (`#exam-sort-select`):**
     - Bộ lọc sắp xếp (`GradebookSortBy`) hỗ trợ 5 chế độ: **`Thứ tự ban đầu`** (`original` — **mặc định**, giữ nguyên chính xác thứ tự danh sách học sinh khi nhập vào lớp, đồng bộ mốc `createdAt` tăng dần khi nhập hàng loạt), `Tên A → Z` (`name_asc`), `Tên Z → A` (`name_desc`), `Điểm Tổng cao → thấp` (`score_desc`), `Điểm Tổng thấp → cao` (`score_asc`).
     - Bấm nút **Copy** trên đầu bất kỳ cột điểm thành phần nào (`LV1-OT1`, ...), cột **`Điểm Tổng`**, cột **`Xếp loại`**, hoặc nút **`Copy điểm & Xếp loại`** để sao chép danh sách giá trị theo **chiều từ trên xuống dưới** (phân tách dòng `\n` hoặc TSV `\t`) đúng thứ tự danh sách học sinh đang chọn (kể cả khi đang chọn `Thứ tự ban đầu`), dán trực tiếp vào Excel.

### 2.3. Khối Phía Dưới: Theo dõi Hoàn thành & Trạng thái Giải lao (`data-testid="class-tasks-completion-section"`)
- Đặt ở **bên dưới** khối Chi tiết Lịch sử Nộp bài / Quản lý điểm & Xếp loại.
- Hiển thị tiến độ hoàn thành (`completedTasks/totalTasks`), điểm cao nhất, trạng thái giải lao theo thời gian thực (`serverNow` + `performance.now()` so với `expiredAt`: `Luôn mở (Demo)`, `Đang mở (...)`, `Đã hết giờ giải lao`, `Đang khóa`).
- Hỗ trợ chọn nhiều hoặc cả lớp để **Reset thời gian giải lao về 0s** (`POST /api/classes/:id/reset-break-times`), nút Thu gọn/Mở rộng.

### 2.4. Đồng bộ Realtime Hai Chiều (Admin ↔ Học sinh)
- **Admin → Học sinh:** Lưu `PUT /api/class-tasks/:classId` kích hoạt sự kiện `supabase_realtime` trên `class_task_configs` & `class_tasks` để App Học sinh cập nhật ngay bài tập mới.
- **Học sinh → Admin:** Khi học sinh nộp bài xong vào `student_task_submissions` / `student_break_states`, `App.tsx` tự nhận sự kiện `postgres_changes` (hoặc SSE `/api/live-events` ở chế độ Local) và cập nhật ngay lập tức bảng **Quản lý điểm & Xếp loại**, **Chi tiết Lịch sử Nộp bài** và **Trạng thái Giải lao** kèm Toast thông báo mà không cần F5.

---

## 3. Nhật ký thay đổi

- **2026-12-23 (Ưu tiên sắp xếp danh sách bài tập của lớp theo Ngày giao → Nhóm kiến thức → Chế độ làm bài):**
  - Bổ sung `extractTaskAssignedDateKey()` và `orderClassTasksForDisplay()` (`src/utils/ic3Rules.ts`) ưu tiên hiển thị: **ngày giao gần nhất** (ngày tháng năm giảm dần, trích từ tiêu đề không cần migration SQL) → **nhóm kiến thức tăng dần tự nhiên** (`level` → `category` → phần đơn trước `Tổng hợp` → `contentCode`, VD: `OT1` → `OT2` → `OT10`) → **chế độ làm bài** (`practice` / Luyện tập trước `exam` / Thi thử) → `orderIndex` giảm dần.
  - Cập nhật `ClassTasksView.tsx` dùng `orderClassTasksForDisplay()`, cập nhật chú thích thứ tự và ẩn 2 nút di chuyển thủ công lên/xuống (`ArrowUp`/`ArrowDown`) tránh thao tác không đổi vị trí khi khác tiêu chí tự động.
  - Giữ nguyên `orderClassTasksNewestFirst()` để không ảnh hưởng logic chọn 5 NV Thi thử gần nhất trong `Quản lý điểm & Xếp loại`.
- **2026-12-18 (Thêm và đặt mặc định tùy chọn sắp xếp `Thứ tự ban đầu` trong Quản lý điểm & Xếp loại):** Bổ sung và đặt **`Thứ tự ban đầu`** làm mặc định (`original` trong `GradebookSortBy` / `#exam-sort-select` / nút đặt lại bộ lọc của `ClassTasksView.tsx` & `buildClassStudentGradebookReport()` trong `ic3Rules.ts`) để giữ nguyên thứ tự danh sách học sinh như khi nhập (cả khi xem bảng lẫn khi copy dọc sang Excel), đồng thời chuẩn hóa `createdAt` tăng dần từng bước khi nhập hàng loạt và secondary sort `student_code` khi đọc bảng `students` từ Supabase.
- **2026-12-16 (Điều chỉnh bố cục UI, Tách 2 phần Modal giao nhiệm vụ & Realtime HS → Admin):**
  - Dời khối **Chi tiết Lịch sử Nộp bài / Quản lý điểm & Xếp loại** lên **trên** khối **Theo dõi Hoàn thành & Trạng thái Giải lao của Học sinh** trong `ClassTasksView.tsx`.
  - Bật đồng bộ **Realtime Học sinh → Admin** trong `App.tsx`, `server/app.ts` (`GET /api/supabase/realtime-config`, `GET /api/live-activity`, SSE `GET /api/live-events`), `server/supabaseStore.ts` và Section 8 `SUPABASE_SCHEMA_SQL` (`class_task_configs`, `class_tasks`, `student_task_submissions`, `student_break_states`).
  - Tách Modal Thêm/Sửa Nhiệm vụ thành 2 tab tách biệt hoàn toàn với **`1. Bộ đề mặc định`** ở vị trí số 1 và **`2. Áp nhanh từ Bộ đề`** ở vị trí số 2.
- **2026-12-15 (Quản lý điểm & Xếp loại theo Level học chính + Copy dọc Excel):** Làm lại hoàn toàn phần quản lý điểm và xếp loại (`primaryLevels` mặc định theo khối từ Mô-đun active và cho phép chọn nhiều Level; cột điểm chính theo số câu đúng TB của phần active; Điểm Tổng thang 10; Xếp loại `A/B/C/D` với `D` cho HS hòa nhập lưu vào `students.student_rank`; copy dọc cột điểm/xếp loại sang Excel).
- **2026-12-14 (Xóa lượt nộp bài & Sắp xếp nhiệm vụ mới nhất lên đầu):** Bổ sung xóa đơn/nhiều lượt nộp (`DELETE /api/submissions/:id`, `POST /api/submissions/batch-delete`), tự động đặt tên nhiệm vụ kèm ngày (`buildAutoTaskTitle`) và đưa nhiệm vụ mới nhất lên đầu.
- **2026-12-13 – 2026-11-20:** Lọc điểm cao nhất theo nhiệm vụ (gồm `Chưa làm`), lọc ngày nộp, giữ lịch sử khi xóa nhiệm vụ (`task_title`), đồng hồ giải lao `expiredAt` chống chỉnh đồng hồ PC, reset giải lao `0s`, tính điểm `10đ/câu`, `Tổng hợp` theo nhóm & active-only.
