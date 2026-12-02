# Tính năng 05: Giao Bài tập Lớp & Mở khóa Giờ Giải lao

**Trạng thái:** Đã hoàn thành  
**Cập nhật lần cuối:** 2026-12-02

---

## 1. Mã nguồn liên quan

| Lớp | File | Thành phần / Hàm chính |
|---|---|---|
| Frontend | `src/components/ClassTasksView.tsx` | Thẻ tóm tắt cấu hình đợt bài tập & danh sách nhiệm vụ, Modal Box Sửa Thông tin chung, Modal Box Thêm/Sửa Nhiệm vụ (chỉ chọn phần kiến thức đang active + option **Tổng hợp**), bảng theo dõi tiến độ & trạng thái giải lao từng học sinh, bảng **Chi tiết Lịch sử Nộp bài** theo lớp (lọc `Tất cả lượt` / `Đạt điểm sàn` / `Chưa đạt`) |
| Logic thuần | `src/utils/ic3Rules.ts` | `getActiveKnowledgePartsForTasks()`, `getActiveModulesForTasks()`, `getActiveCategoriesForModuleInTasks()`, `getActiveQuestionSetsForTasks()`, `getCategoryAggregateQuestionsSorted()`, `findInactiveTaskPartError()`, `filterClassTaskSubmissions()`, `calculateIC3Score()`, `suggestDefaultMinScore()`, `evaluateTaskCompletion()`, `isStudentBreakUnlocked()`, `formatDuration()` |
| Kiểm thử | `src/utils/ic3Rules.test.ts`, `src/utils/supabaseMappers.test.ts` & `server/app.test.ts` | Unit test lọc phần kiến thức 3 tầng active-only, gom câu hỏi `Tổng hợp`, lọc/sắp xếp `filterClassTaskSubmissions()`, kiểm tra backend chặn nhiệm vụ mới dùng phần đang tắt, tính điểm `số câu đúng × 10`, `suggestDefaultMinScore()`, mở khóa giải lao & mapper 4 bảng Supabase |
| API Client | `src/utils/api.ts` | `saveClassTaskConfig()` |
| Backend | `server/app.ts` & `server/supabaseStore.ts` | `PUT /api/class-tasks/:classId` (kiểm tra `findInactiveTaskPartError()` cho nhiệm vụ mới/đổi phần), `POST /api/submissions` (ghi trực tiếp xuống 4 bảng `class_task_configs`, `class_tasks`, `student_task_submissions`, `student_break_states` trên Supabase) |

---

## 2. Mô tả Nghiệp vụ & Giao diện

Tab **Giao Bài tập Lớp** cho phép giáo viên thiết kế lộ trình bài tập bắt buộc cho từng lớp (lọc theo quyền `scopedClasses`) và gắn phần thưởng giờ giải lao:

### 2.1. Cấu hình Chung của Đợt Bài tập (`ClassTaskConfig`)
- Chọn **Lớp giao bài** từ dropdown (tên lớp + tên trường).
- Hiển thị thẻ tóm tắt và bấm **Sửa Thông tin chung** để mở Modal Box chỉnh sửa:
  - **Tiêu đề đợt bài tập** (`assignmentTitle`, hiển thị trên trang chủ học sinh).
  - **Giáo viên giao bài** (`teacherName`).
  - **Thưởng Giải lao khi đạt 100%** (`breakRewardMinutes`, từ `0` đến `120` phút).

### 2.2. Danh sách Nhiệm vụ (`ClassTaskItem[]`) — Chỉ cho phép Phần kiến thức đang Active
- Bấm **Thêm Nhiệm vụ** hoặc bấm **Sửa** trên từng thẻ nhiệm vụ để mở Modal Box nhập/chỉnh sửa cấu hình, kèm sắp xếp thứ tự (`ArrowUp` / `ArrowDown` để cập nhật `orderIndex`) hoặc xóa nhiệm vụ.
- Một **Phần kiến thức (`KnowledgePart`)** chỉ được coi là **active** khi đồng thời thỏa mãn cả 3 tầng trong Ngân hàng Câu hỏi: **Mô-đun cha bật** (`isEnabled !== false`) **và Nhóm kiến thức cha bật** (`isEnabled !== false`) **và chính Phần kiến thức đó đang bật** (`isEnabled !== false`).
- Khi thêm nhiệm vụ mới trong Modal:
  - Dropdown **Áp nhanh từ Bộ đề (đang active)** chỉ liệt kê các bộ đề (`QuestionSet`) mà toàn bộ câu hỏi/phần tham chiếu đều thuộc phần kiến thức đang active.
  - Các dropdown **Cấp độ** → **Nhóm kiến thức** → **Phần kiến thức (active)** (`#task-modal-code`) liên kết phân tầng theo thời gian thực và chỉ hiển thị những mô-đun, nhóm, phần đang bật (kèm số câu hỏi của từng phần). Khi thay đổi Cấp độ, Nhóm hoặc Phần, `questionIds` tự động cập nhật theo danh sách câu hỏi đã sắp xếp của phần đó.
  - Ngoài các phần kiến thức đơn lẻ đang active, ô chọn **Phần kiến thức (`#task-modal-code`)** luôn có thêm lựa chọn **`Tổng hợp`** (hiển thị khi nhóm đang chọn có ít nhất 1 phần active). Khi chọn **`Tổng hợp`**, hệ thống gọi `getCategoryAggregateQuestionsSorted()` để gom toàn bộ câu hỏi của tất cả các phần kiến thức **đang active** trong **Nhóm kiến thức** đó (ví dụ: ở nhóm `OT` có `OT1`, `OT2` đang active và `OT3` tạm tắt thì nhiệm vụ sẽ chứa toàn bộ câu hỏi của `OT1` và `OT2`, loại trừ `OT3`), gán `contentCode = 'Tổng hợp'`, và hiển thị danh sách các phần được gom ngay dưới số câu hỏi gắn nhiệm vụ.
  - Dropdown **Bộ lọc Mô-đun** chỉ liệt kê *Tất cả mô-đun đang active* và các mô-đun active.
  - Nếu toàn bộ Ngân hàng Câu hỏi chưa có phần kiến thức nào active, Modal hiển thị cảnh báo rõ ràng (`data-testid="task-no-active-parts-warning"`) và vô hiệu hóa nút **Thêm & Lưu Nhiệm vụ**.
  - Khi **chỉnh sửa** một nhiệm vụ cũ có phần kiến thức về sau bị tạm tắt, giáo viên vẫn giữ được các thiết lập như điểm sàn/số lượt hoặc chuyển sang một phần active khác; không cho phép thêm mới hoặc chuyển sang phần đang tắt.
- Các thông số khác của nhiệm vụ:
  - **Chế độ làm bài (`quizMode`):** `Luyện tập (practice)` hoặc `Thi thử (exam)`.
  - **Số lượt yêu cầu (`requiredAttempts`, 1–20):** Số lượt nộp phải đạt chuẩn.
  - **Điểm sàn (`minScore`, tối thiểu `0`, bước nhảy `10`, không giới hạn trần `1000`):** Điểm tối thiểu để một lượt nộp được tính là đạt yêu cầu (hệ thống gợi ý tự động ~70% điểm tối đa qua `suggestDefaultMinScore(questionCount)` theo bội số `10`, và hiển thị tổng điểm tối đa = `questionCount × 10`).
  - **Thời gian dự kiến (`estimatedMinutes`)** & **Mô tả hướng dẫn (`description`)**.

### 2.3. Bảng Theo dõi Hoàn thành & Trạng thái Giải lao
- Liệt kê toàn bộ học sinh của lớp đang chọn với các cột: `Mã HS`, `Họ và tên`, `Tiến độ nhiệm vụ` (`completedTasks/totalTasks`), `Điểm cao nhất`, và `Khu vực Giải lao`:
  - `Luôn mở (Demo)` nếu học sinh bật cờ `alwaysBreakReady`.
  - `Đang mở (<thời gian còn lại>)` nếu đã đạt 100% nhiệm vụ (`isStudentBreakUnlocked`).
  - `Đang khóa` nếu chưa hoàn thành đủ nhiệm vụ.
- Hỗ trợ nút **Thu gọn / Mở rộng** (`data-testid="toggle-completion-section-btn"`) kèm tóm tắt sĩ số & số HS đã mở giải lao ngay trên tiêu đề, và khung cuộn giới hạn chiều cao `max-h-[440px]` với `<thead>` cố định (`sticky top-0`) để tiết kiệm không gian khi lớp đông học sinh.

### 2.4. Bảng Chi tiết Lịch sử Nộp bài (theo lớp đang chọn)
- Được chuyển từ tab **Thống kê & Báo cáo** sang **Giao Bài tập Lớp** (`data-testid="class-tasks-submissions-section"`) để giáo viên đối chiếu ngay tiến độ lớp và lịch sử làm bài chi tiết trong cùng màn hình.
- Tự động lọc theo lớp đang chọn (`effectiveClassId`) qua `filterClassTaskSubmissions()` và sắp xếp lượt nộp mới nhất lên đầu.
- Hỗ trợ bộ lọc nhanh theo trạng thái đạt chuẩn (`Tất cả lượt` / `Đạt điểm sàn` / `Chưa đạt`), nút **Thu gọn / Mở rộng** (`data-testid="toggle-submissions-section-btn"`), khung cuộn giới hạn chiều cao `max-h-[440px]` với `<thead>` cố định, và hiệu ứng `TableSkeletonRows` khi tải dữ liệu.
- Hiển thị 7 cột: `Học sinh` (tên + mã HS), `Nhiệm vụ`, `Lần` (`attemptNumber/requiredAttempts`), `Đúng/Tổng`, `Điểm`, `Thời gian` (`formatDuration`), `Kết quả` (`Đạt (≥minScore)` hoặc `Chưa đạt (minScore)`).

---

## 3. Quy tắc & Ràng buộc Xử lý

1. **Ràng buộc Active-Only khi Thêm Nhiệm vụ (Frontend + Backend):**
   - Frontend (`ClassTasksView.tsx`) lọc sạch Mô-đun, Nhóm, Phần kiến thức và Bộ đề qua `getActiveKnowledgePartsForTasks()`, `getActiveModulesForTasks()`, `getActiveCategoriesForModuleInTasks()`, `getActiveQuestionSetsForTasks()`.
   - Backend (`PUT /api/class-tasks/:classId` ở cả `server/app.ts` và `saveClassTaskConfigOnSupabase()` trong `server/supabaseStore.ts`) kiểm tra mọi nhiệm vụ mới thêm hoặc bị thay đổi `(level, category, contentCode)` bằng `findInactiveTaskPartError()`, trả về `400 Bad Request` nếu phần kiến thức/nhóm/mô-đun đang tạm tắt, đồng thời vẫn cho phép chỉnh sửa điểm sàn/số lượt hoặc xóa/sắp xếp lại các nhiệm vụ cũ đã lưu trước đó.
2. **Đánh giá hoàn thành nhiệm vụ (`evaluateTaskCompletion`):**
   - Lọc các bản ghi trong `db.submissions` khớp `(studentId, taskId)`.
   - Chỉ các lượt có `score >= task.minScore` mới được tính vào `qualifyingAttempts`.
   - Nhiệm vụ hoàn thành khi `qualifyingAttempts >= task.requiredAttempts`.
3. **Điều kiện mở khóa Giải lao (`isStudentBreakUnlocked`):**
   - Nếu lớp chưa có nhiệm vụ nào (`tasks.length === 0`) → trả về `false`.
   - Phải hoàn thành **tất cả 100%** nhiệm vụ của lớp (`tasks.every(...completed)`).
4. **Cập nhật tự động khi học sinh nộp bài (`POST /api/submissions`):**
   - Server tự tính điểm theo công thức **số câu làm đúng × 10**: `Math.min(correct, total) * 10`, gán `attemptNumber` và `metMinScore = score >= task.minScore`.
   - Ngay khi `isStudentBreakUnlocked` chuyển sang `true`, server tự cập nhật/tạo bản ghi `breakStates` với `status = 'active'`, `totalGrantedSeconds = breakRewardMinutes * 60`, `remainingSeconds = grantedSeconds`.

---

## 4. Hạn chế hiện tại & Hướng phát triển

- Giao diện chưa có modal chỉnh sửa danh sách `questionIds` lẻ trực tiếp bên trong từng nhiệm vụ nếu không chọn theo Phần kiến thức hoặc Bộ đề active.
- Lưu cấu hình bài tập lớp (`PUT /api/class-tasks/:classId`) và nộp bài (`POST /api/submissions`) đã ghi **trực tiếp** xuống Supabase PostgreSQL qua `server/supabaseStore.ts`.

---

## 5. Nhật ký thay đổi

- **2026-12-02 (Đổi cơ chế tính điểm sang Số câu đúng × 10):** Bỏ trần `1000` trên `#task-modal-score` và backend `PUT /api/class-tasks/:classId` (`minScore >= 0`, bước nhảy `10`), bổ sung `suggestDefaultMinScore()` tự gợi ý điểm sàn khi tạo nhiệm vụ hoặc đổi phần/bộ đề/Tổng hợp, hiển thị `minScore/(số câu × 10)` trên thẻ nhiệm vụ và `điểm` trên bảng theo dõi học sinh; `POST /api/submissions` tính điểm bằng `correctCount * 10`.
- **2026-12-02 (Thu gọn / Mở rộng hai bảng dưới trong Giao Bài tập Lớp):** Bổ sung nút **Thu gọn / Mở rộng** (`aria-expanded`) kèm tóm tắt số lượng trên tiêu đề và khung cuộn giới hạn chiều cao (`max-h-[440px]`, `thead` cố định `sticky top-0`) cho cả bảng **Theo dõi Hoàn thành & Trạng thái Giải lao của Học sinh** và **Chi tiết Lịch sử Nộp bài** trong `ClassTasksView.tsx`.
- **2026-12-02 (Đưa bảng Chi tiết Lịch sử Nộp bài từ Thống kê & Báo cáo sang Giao Bài tập Lớp):** Chuyển toàn bộ bảng **Chi tiết Lịch sử Nộp bài** sang `ClassTasksView.tsx` (lọc theo lớp đang chọn thông qua hàm thuần `filterClassTaskSubmissions()`, sắp xếp mới nhất lên đầu, kèm bộ lọc `Tất cả lượt` / `Đạt điểm sàn` / `Chưa đạt` và skeleton loading).
- **2026-12-01 (Thêm option `Tổng hợp` theo Nhóm kiến thức trong Giao Bài tập):** Bổ sung hàm `getCategoryAggregateQuestionsSorted()` (`ic3Rules.ts`) và lựa chọn **`Tổng hợp`** trong `#task-modal-code` (`ClassTasksView.tsx`) để tự động gom toàn bộ câu hỏi từ tất cả các Phần kiến thức đang active thuộc Mô-đun + Nhóm kiến thức đang chọn (loại trừ phần đang tạm tắt), đồng thời cập nhật `findInactiveTaskPartError()` kiểm tra hợp lệ theo phạm vi nhóm ở cả Frontend lẫn `PUT /api/class-tasks/:classId`.
- **2026-12-01 (Chỉ cho phép giao Phần kiến thức đang Active khi Thêm Nhiệm vụ):** Bổ sung các hàm lọc 3 tầng `getActiveKnowledgePartsForTasks()`, `getActiveModulesForTasks()`, `getActiveCategoriesForModuleInTasks()`, `getActiveQuestionSetsForTasks()` và `findInactiveTaskPartError()` (`ic3Rules.ts`); chuyển ô nhập Mã nội dung trong Modal Thêm/Sửa Nhiệm vụ (`ClassTasksView.tsx`) thành `<select>` phân tầng liên kết theo Phần kiến thức đang active (kèm Bộ đề active, cảnh báo khi chưa có phần nào bật và chế độ tương thích ngược khi sửa nhiệm vụ cũ); thực thi chặn ở backend `PUT /api/class-tasks/:classId` (`server/app.ts` + `server/supabaseStore.ts`) đối với nhiệm vụ mới tham chiếu phần đang tạm tắt.
- **2026-11-24 / 2026-11-23:** Chuyển `saveClassTaskConfigOnSupabase` và `createSubmissionOnSupabase` sang lưu trực tiếp trên 4 bảng Supabase qua `server/app.ts` + `server/supabaseStore.ts`.
- **2026-11-21 (Modal Box Thêm/Sửa):** Chuyển phần chỉnh sửa Thông tin chung đợt bài tập và Thêm/Sửa từng Nhiệm vụ sang Modal Box đồng nhất, hiển thị thẻ tóm tắt gọn trên giao diện chính.
- **2026-11-20:** Rà soát và tài liệu hóa chi tiết cấu hình nhiệm vụ lớp và logic mở khóa giờ giải lao.
