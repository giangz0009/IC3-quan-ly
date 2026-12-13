# Tính năng 05: Giao Bài tập Lớp & Mở khóa Giờ Giải lao

**Trạng thái:** Đã hoàn thành  
**Cập nhật lần cuối:** 2026-12-13

---

## 1. Mã nguồn liên quan

| Lớp | File | Thành phần / Hàm chính |
|---|---|---|
| Frontend | `src/components/ClassTasksView.tsx` | Thẻ tóm tắt cấu hình đợt bài tập & danh sách nhiệm vụ, Modal Box Sửa Thông tin chung, Modal Box Thêm/Sửa Nhiệm vụ (chỉ chọn phần kiến thức đang active + option **Tổng hợp**), Modal Box Xác nhận xóa nhiệm vụ (lưu ngay xuống server & giữ nguyên lịch sử làm bài của học sinh), bảng theo dõi tiến độ & trạng thái giải lao từng học sinh (kèm checkbox chọn học sinh và Modal Xác nhận reset thời gian giải lao về 0 theo học sinh đã chọn hoặc cả lớp), bảng **Chi tiết Lịch sử Nộp bài** / **Điểm cao nhất theo Nhiệm vụ** của lớp (chuyển đổi giữa **Tất cả lượt nộp** và **Điểm cao nhất theo nhiệm vụ** hiển thị cả học sinh **Chưa làm**; lọc theo trạng thái gồm `Đạt điểm sàn` / `Chưa đạt` / `Chưa làm`, học sinh, nhiệm vụ kể cả nhiệm vụ đã xóa, khoảng ngày nộp / Hôm nay, từ khóa, sắp xếp, hiển thị cột **Ngày nộp** từ server, dải thống kê nhanh & nút **Xuất Excel**) |
| Logic thuần | `src/utils/ic3Rules.ts` & `src/utils/ic3Excel.ts` | `getActiveKnowledgePartsForTasks()`, `getActiveModulesForTasks()`, `getActiveCategoriesForModuleInTasks()`, `getActiveQuestionSetsForTasks()`, `getCategoryAggregateQuestionsSorted()`, `findInactiveTaskPartError()`, `removeClassTaskAtIndex()`, `moveClassTaskInList()`, `resolveSchoolAndClassSelection()`, `resolveBreakStateAtTime()`, `computeBreakUnlockState()`, `computeBattleBreakRewardState()`, `computeResetBreakState()`, `selectStudentsForBreakReset()`, `computeAuthoritativeNowMs()`, `getStudentBreakDisplayInfo()`, `compareVietnameseStudentNames()`, `sortStudentsVietnameseAlpha()`, `filterClassTaskSubmissions()`, `summarizeClassTaskSubmissions()`, `buildStudentTaskBestSubmissions()`, `summarizeStudentTaskBestSubmissions()`, `getSubmissionTaskFilterOptions()`, `calculateIC3Score()`, `suggestDefaultMinScore()`, `evaluateTaskCompletion()`, `isStudentBreakUnlocked()`, `formatDuration()`, `formatSubmissionDateTime()`, `getSubmissionDateKey()`, `buildClassSubmissionExportRows()`, `buildClassSubmissionHistoryExcelBuffer()`, `buildStudentTaskBestExcelBuffer()` |
| Kiểm thử | `src/utils/ic3Rules.test.ts`, `src/utils/ic3Excel.test.ts`, `src/utils/supabaseMappers.test.ts` & `server/app.test.ts` | Unit test lọc phần kiến thức 3 tầng active-only, gom câu hỏi `Tổng hợp`, `removeClassTaskAtIndex()`/`moveClassTaskInList()`, đồng hồ giải lao `expiredAt` + chống chỉnh đồng hồ PC (`performance.now()`), reset giờ giải lao về 0 (`computeResetBreakState()`, `selectStudentsForBreakReset()`), lọc/sắp xếp `filterClassTaskSubmissions()` (gồm lọc theo `dateFrom`/`dateTo`), `summarizeClassTaskSubmissions()`, tổng hợp điểm cao nhất theo từng nhiệm vụ `buildStudentTaskBestSubmissions()` & `summarizeStudentTaskBestSubmissions()` (gồm học sinh `Chưa làm`), `formatSubmissionDateTime()`, xuất Excel (`buildClassSubmissionHistoryExcelBuffer()`, `buildStudentTaskBestExcelBuffer()`), kiểm tra backend chặn nhiệm vụ mới dùng phần đang tắt, giữ nguyên lịch sử nộp bài + `taskTitle` khi xóa nhiệm vụ, ghi `completedAt` theo giờ máy chủ, API `POST /api/classes/:id/reset-break-times`, tính điểm `số câu đúng × 10`, `suggestDefaultMinScore()`, mở khóa giải lao & mapper Supabase |
| API Client | `src/utils/api.ts` | `saveClassTaskConfig()`, `resetClassBreakTimes()` |
| Backend | `server/app.ts` & `server/supabaseStore.ts` | `GET /api/bootstrap` (trả `serverNow` và tự chuẩn hóa `breakStates` theo `expiredAt`), `PUT /api/class-tasks/:classId` (kiểm tra `findInactiveTaskPartError()` cho nhiệm vụ mới/đổi phần; xóa các `class_tasks` không còn trong danh sách nhưng giữ nguyên `student_task_submissions` + lưu snapshot `task_title`), `POST /api/submissions` (ghi `completed_at` theo `now()` của server/PostgreSQL và `unlockedAt` + `expiredAt` 1 lần khi mở khóa), `POST /api/classes/:id/reset-break-times` (reset giờ giải lao về 0 theo `studentIds` chỉ định hoặc cả lớp) |

---

## 2. Mô tả Nghiệp vụ & Giao diện

Tab **Giao Bài tập Lớp** cho phép giáo viên thiết kế lộ trình bài tập bắt buộc cho từng lớp (lọc theo quyền `scopedClasses`) và gắn phần thưởng giờ giải lao:

### 2.1. Cấu hình Chung của Đợt Bài tập (`ClassTaskConfig`)
- Bộ chọn phân cấp **Chọn trường › Chọn lớp** (`#task-school-select` → `#task-class-select`, xử lý qua `resolveSchoolAndClassSelection()`): chọn trường trước để tự động lọc danh sách lớp thuộc trường đó.
- Hiển thị thẻ tóm tắt và bấm **Sửa Thông tin chung** để mở Modal Box chỉnh sửa:
  - **Tiêu đề đợt bài tập** (`assignmentTitle`, hiển thị trên trang chủ học sinh).
  - **Giáo viên giao bài** (`teacherName`).
  - **Thưởng Giải lao khi đạt 100%** (`breakRewardMinutes`, từ `0` đến `120` phút).

### 2.2. Danh sách Nhiệm vụ (`ClassTaskItem[]`) — Chỉ cho phép Phần kiến thức đang Active
- Bấm **Thêm Nhiệm vụ** hoặc bấm **Sửa** trên từng thẻ nhiệm vụ để mở Modal Box nhập/chỉnh sửa cấu hình; bấm mũi tên lên/xuống (`ArrowUp` / `ArrowDown`) để đổi thứ tự (`moveClassTaskInList`) hoặc bấm nút **Xóa** (`Trash2`) để mở Modal xác nhận xóa (`data-testid="delete-task-modal"`). Cả thao tác **Xóa nhiệm vụ** lẫn **Đổi thứ tự nhiệm vụ** đều tự động gọi `PUT /api/class-tasks/:classId`, đồng bộ lại `draft` + `onRefresh()` và hiển thị thông báo Toast nên thay đổi được giữ nguyên ngay cả khi tải lại trang (F5). Nếu nhiệm vụ sắp xóa đã có lượt nộp bài của học sinh, Modal xác nhận thông báo rõ lịch sử làm bài và điểm số của học sinh vẫn được giữ nguyên.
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
  - `Đang mở (<thời gian còn lại>)` nếu thời điểm máy chủ hiện tại chưa vượt quá `expiredAt` — bộ đếm trên giao diện Admin tự cập nhật mỗi giây dựa theo `serverNow` + độ lệch đơn điệu `performance.now()` mà không gọi thêm API/Supabase.
  - `Đã hết giờ giải lao` khi mốc `expiredAt` đã trôi qua.
  - `Đang khóa` nếu chưa hoàn thành đủ nhiệm vụ.
- **Reset thời gian giải lao về 0 giây:**
  - Cột checkbox đầu bảng cho phép tích chọn từng học sinh hoặc chọn tất cả học sinh thường trong lớp (tài khoản Demo `alwaysBreakReady` được bỏ qua tự động).
  - Thanh thao tác phía trên bảng có nút **Reset giải lao đã chọn (N)** khi đang chọn học sinh, nút **Reset giải lao cả lớp** để reset nhanh toàn bộ lớp, và nút **Reset 0s** ngay trên từng dòng đang mở giờ giải lao.
  - Mọi thao tác đều qua Modal xác nhận (`data-testid="reset-break-confirm-modal"`) hiển thị số học sinh đang còn giờ giải lao hoạt động trước khi gọi `POST /api/classes/:id/reset-break-times`.
- Hỗ trợ nút **Thu gọn / Mở rộng** (`data-testid="toggle-completion-section-btn"`) kèm tóm tắt sĩ số & số HS đã mở giải lao ngay trên tiêu đề, và khung cuộn giới hạn chiều cao `max-h-[440px]` với `<thead>` cố định (`sticky top-0`) để tiết kiệm không gian khi lớp đông học sinh.

### 2.4. Bảng Chi tiết Lịch sử Nộp bài & Điểm cao nhất theo Nhiệm vụ (theo lớp đang chọn)
- Được chuyển từ tab **Thống kê & Báo cáo** sang **Giao Bài tập Lớp** (`data-testid="class-tasks-submissions-section"`) để giáo viên đối chiếu ngay tiến độ lớp và lịch sử làm bài chi tiết trong cùng màn hình.
- Hỗ trợ 2 chế độ xem qua thanh chuyển đổi (`submissions-view-mode-attempts` / `submissions-view-mode-best`):
  - **Tất cả lượt nộp:** liệt kê từng lượt nộp của lớp qua `filterClassTaskSubmissions()`.
  - **Điểm cao nhất theo nhiệm vụ (`buildStudentTaskBestSubmissions()`):** gom mỗi học sinh với từng nhiệm vụ cụ thể thành 1 dòng mang **điểm cao nhất** học sinh đạt được trên nhiệm vụ đó (cùng số lượt đã làm và thời gian làm tương ứng của lượt cao điểm nhất); học sinh chưa làm nhiệm vụ đó lần nào vẫn được hiển thị với nhãn **`Chưa làm`** (`data-testid="submission-unattempted-badge"`). Bộ lọc ngày được áp dụng trước khi chọn điểm cao nhất, còn bộ lọc trạng thái (`Đạt điểm sàn` / `Chưa đạt` / `Chưa làm`) áp dụng sau khi chọn điểm cao nhất.
- Bộ lọc đa tiêu chí và thống kê trực tiếp:
  - **Trạng thái đạt chuẩn:** `Tất cả` / `Đạt điểm sàn` / `Chưa đạt` (có thêm tab `Chưa làm` khi đang ở chế độ **Điểm cao nhất theo nhiệm vụ**).
  - **Tìm kiếm nhanh:** theo tên học sinh, mã HS, tên nhiệm vụ (hoặc từ khóa `chưa làm` ở chế độ điểm cao nhất).
  - **Học sinh:** dropdown chọn từng học sinh trong lớp (tự động sắp xếp tên A→Z theo chuẩn tiếng Việt qua `sortStudentsVietnameseAlpha()`).
  - **Nhiệm vụ:** dropdown chọn nhiệm vụ (`getSubmissionTaskFilterOptions()`, gắn nhãn `(đã xóa)` nếu nhiệm vụ không còn trong cấu hình hiện tại).
  - **Khoảng ngày nộp:** chọn **Từ ngày** / **Đến ngày** (`#submissions-date-from`, `#submissions-date-to`), nút chọn nhanh **Hôm nay** (theo ngày máy chủ) và **Xóa ngày** — đối chiếu theo ngày máy chủ (`getSubmissionDateKey()`).
  - **Sắp xếp:** `Mới nhất`, `Tên A → Z`, `Tên Z → A`, `Điểm cao → thấp`, `Điểm thấp → cao`, `Nhanh nhất`, kèm nút **Xóa bộ lọc** khi đang lọc.
  - **Xuất Excel (`.xlsx`):** nút **Xuất Excel** (`data-testid="export-submissions-excel-btn"`):
    - Ở chế độ **Tất cả lượt nộp** (`buildClassSubmissionHistoryExcelBuffer()`): xuất theo danh sách học sinh của lớp, gồm 3 sheet (`LichSuNopBai`, `TongHopHocSinh`, `ThongTinLoc`). Học sinh chưa làm bài lần nào vẫn được xuất đủ dòng với trạng thái `Chưa làm bài`.
    - Ở chế độ **Điểm cao nhất theo nhiệm vụ** (`buildStudentTaskBestExcelBuffer()`): xuất 2 sheet (`DiemCaoNhatTheoNV`, `ThongTinLoc`) theo đúng danh sách đang lọc (bao gồm cả dòng `Chưa làm`).
  - **Dải thống kê nhanh:** hiển thị tức thì theo kết quả đang lọc qua `summarizeClassTaskSubmissions()` (ở chế độ tất cả lượt) hoặc `summarizeStudentTaskBestSubmissions()` (*Mức độ tham gia*, *Đạt điểm sàn (trên tổng sĩ số)*, *Điểm cao nhất TB / Đỉnh*, *Thời gian làm TB*).
- Hỗ trợ nút **Thu gọn / Mở rộng** (`data-testid="toggle-submissions-section-btn"`), khung cuộn giới hạn chiều cao `max-h-[440px]` với `<thead>` cố định, và hiệu ứng `TableSkeletonRows` khi tải dữ liệu.
- Hiển thị 8 cột: `Học sinh` (tên + mã HS), `Nhiệm vụ` (kèm nhãn `Đã xóa` nếu nhiệm vụ cũ đã bị xóa), `Lần` / `Số lượt`, `Đúng/Tổng`, `Điểm` / `Điểm cao nhất`, `Thời gian` (`formatDuration`), `Ngày nộp` (`formatSubmissionDateTime(completedAt)` lấy từ giờ server/PostgreSQL), `Kết quả` (`Đạt (≥minScore)`, `Chưa đạt (minScore)` hoặc `Chưa làm`).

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
4. **Cập nhật tự động khi học sinh nộp bài (`POST /api/submissions`) — Cơ chế Wall-clock (`expiredAt`):**
   - Server tự tính điểm theo công thức **số câu làm đúng × 10**: `Math.min(correct, total) * 10`, gán `attemptNumber` và `metMinScore = score >= task.minScore`.
   - Khi học sinh chuyển trạng thái sang đạt 100% nhiệm vụ (`!wasAlreadyUnlocked || !existingBreak`), server ghi **1 lần** xuống `student_break_states` với `status = 'active'`, `unlockedAt = serverNow`, `expiredAt = serverNow + breakRewardMinutes * 60s`, `totalGrantedSeconds = remainingSeconds = grantedSeconds`. Việc nộp lại bài đã hoàn thành trước đó không tự động reset lại `expiredAt`.
   - Khi `GET /api/bootstrap` đọc dữ liệu, backend đính kèm `serverNow` và chuẩn hóa sẵn `remainingSeconds` / `status` (`'active'` → `'expired'` khi quá `expiredAt`) trong bộ nhớ mà không tốn thêm thao tác ghi CSDL.

---

## 4. Hạn chế hiện tại & Hướng phát triển

- Giao diện chưa có modal chỉnh sửa danh sách `questionIds` lẻ trực tiếp bên trong từng nhiệm vụ nếu không chọn theo Phần kiến thức hoặc Bộ đề active.
- Lưu cấu hình bài tập lớp (`PUT /api/class-tasks/:classId`) và nộp bài (`POST /api/submissions`) đã ghi **trực tiếp** xuống Supabase PostgreSQL qua `server/supabaseStore.ts`.

---

## 5. Nhật ký thay đổi

- **2026-12-13 (Lọc Điểm cao nhất theo từng nhiệm vụ & hiển thị học sinh Chưa làm):** Bổ sung hàm thuần `buildStudentTaskBestSubmissions()` & `summarizeStudentTaskBestSubmissions()` (`ic3Rules.ts`) và `buildStudentTaskBestExcelBuffer()` (`ic3Excel.ts`), cùng nút chuyển đổi chế độ **Tất cả lượt nộp / Điểm cao nhất theo nhiệm vụ** và tab lọc **`Chưa làm`** trong `ClassTasksView.tsx` để giáo viên lọc điểm cao nhất từng học sinh đạt được với từng nhiệm vụ cụ thể (vẫn liệt kê học sinh chưa làm nhiệm vụ đó lần nào là `Chưa làm` và xuất Excel theo chế độ đang xem).
- **2026-12-13 (Lọc theo ngày nộp & Xuất Excel theo danh sách học sinh của lớp):** Bổ sung hàm `getSubmissionDateKey()`, hỗ trợ `dateFrom`/`dateTo` trong `filterClassTaskSubmissions()`, cụm chọn **Từ ngày / Đến ngày / Hôm nay** trong thanh lọc **Chi tiết Lịch sử Nộp bài**, cùng hàm `buildClassSubmissionExportRows()` & `buildClassSubmissionHistoryExcelBuffer()` và nút **Xuất Excel** xuất 3 sheet (`LichSuNopBai`, `TongHopHocSinh`, `ThongTinLoc`) bao gồm cả học sinh chưa làm bài lần nào.
- **2026-12-13 (Giữ nguyên lịch sử nộp bài khi xóa nhiệm vụ & hiển thị cột Ngày nộp theo giờ máy chủ):** Gỡ bỏ ràng buộc `ON DELETE CASCADE` trên `student_task_submissions.task_id` và xóa dây chuyền ở Local JSON/`saveClassTaskConfigOnSupabase()`; bổ sung cột `task_title` trên `student_task_submissions` (kèm SQL migrate idempotent và backfill tự động) để giữ nguyên tên nhiệm vụ cũ; để server/PostgreSQL tự ghi nhận `completed_at` (`now()`) thay vì nhận thời gian từ máy học sinh; bổ sung hàm thuần `formatSubmissionDateTime()`, cột **Ngày nộp** và nhãn `Đã xóa` cho nhiệm vụ cũ trong bảng **Chi tiết Lịch sử Nộp bài** (`ClassTasksView.tsx`), đồng thời cập nhật thông báo trên Modal xác nhận xóa nhiệm vụ.
- **2026-12-09 (Tách bộ chọn Chọn trường › Chọn lớp trong Giao Bài tập Lớp):** Tách dropdown đơn trước đây thành 2 bước **Chọn trường › Chọn lớp** (`#task-school-select` → `#task-class-select`) thông qua hàm thuần `resolveSchoolAndClassSelection()` (`ic3Rules.ts`), tự động lọc lớp theo trường đang chọn.
- **2026-12-09 (Thêm tính năng Reset thời gian giải lao về 0 theo lớp hoặc học sinh chỉ định):** Bổ sung hàm thuần `computeResetBreakState()` và `selectStudentsForBreakReset()` (`ic3Rules.ts`), API `POST /api/classes/:id/reset-break-times` (`server/app.ts` + `resetClassBreakTimesOnSupabase()` trong `server/supabaseStore.ts`) đặt `status = 'expired'`, `totalGrantedSeconds = 0`, `remainingSeconds = 0`, `expiredAt = serverNow` (bỏ qua tài khoản Demo, giữ nguyên học sinh chưa mở khóa và chặn tự mở lại khi nộp lại bài cũ), cùng checkbox chọn học sinh, nút **Reset giải lao đã chọn**, **Reset giải lao cả lớp**, nút **Reset 0s** từng dòng và Modal xác nhận trên `ClassTasksView.tsx`.
- **2026-12-09 (Thêm bộ lọc đa tiêu chí & thống kê nhanh cho bảng Chi tiết Lịch sử Nộp bài):** Bổ sung thanh lọc theo **Tìm tên/mã HS/nhiệm vụ**, **Học sinh** (xếp tên A→Z), **Nhiệm vụ**, **Sắp xếp** (`Mới nhất`, `Tên A → Z`, `Tên Z → A`, `Điểm cao → thấp`, `Điểm thấp → cao`, `Nhanh nhất`), nút đặt lại bộ lọc và dải thẻ thống kê nhanh (`Lượt nộp phù hợp`, `Tỷ lệ đạt điểm sàn`, `Điểm TB / Cao nhất`, `Thời gian làm TB`) trong `ClassTasksView.tsx`, tách logic thuần `compareVietnameseStudentNames()`, `sortStudentsVietnameseAlpha()`, `filterClassTaskSubmissions()`, `summarizeClassTaskSubmissions()` và `getSubmissionTaskFilterOptions()` vào `ic3Rules.ts`.
- **2026-12-09 (Đổi đồng hồ giải lao sang cơ chế mốc hết hạn `expiredAt` theo giờ máy chủ):** Cập nhật `POST /api/submissions` và `POST /api/battle-rooms/:roomId/finish` (`server/app.ts`, `server/supabaseStore.ts`) ghi `expiredAt = unlockedAt + grantedSeconds` một lần khi mở khóa/cộng thưởng và chặn nộp lặp đặt lại đồng hồ; bổ sung `serverNow` + chuẩn hóa `breakStates` trong `GET /api/bootstrap`; thêm hàm thuần `resolveBreakStateAtTime()`, `computeBreakUnlockState()`, `computeBattleBreakRewardState()`, `computeAuthoritativeNowMs()`, `getStudentBreakDisplayInfo()` (`ic3Rules.ts`), hàm SQL `public.get_server_now()` (`seedData.ts`), và bộ đếm trực tiếp theo `performance.now()` trên `ClassTasksView.tsx` (không poll API, hiển thị rõ trạng thái `Đã hết giờ giải lao`).

- **2026-12-09 (Sửa lỗi xóa nhiệm vụ không lưu xuống CSDL & bổ sung Modal xác nhận xóa):** Khắc phục triệt để lỗi bấm nút xóa nhiệm vụ chỉ cập nhật state tạm thời rồi mất khi reload trang; bổ sung Modal xác nhận xóa nhiệm vụ (kèm cảnh báo nếu đã có lượt nộp bài), tách helper thuần `removeClassTaskAtIndex()` và `moveClassTaskInList()` (`ic3Rules.ts`), tự động gọi `PUT /api/class-tasks/:classId` + `onRefresh()` ngay khi xác nhận xóa hoặc đổi thứ tự nhiệm vụ (`ClassTasksView.tsx`), đồng thời dọn sạch `submissions` mồ côi khi xóa nhiệm vụ trên cả Local JSON (`server/app.ts`) và Supabase (`server/supabaseStore.ts` giới hạn `.eq('class_id', classId)` kèm fallback lỗi khóa ngoại `23503`).
- **2026-12-02 (Đổi cơ chế tính điểm sang Số câu đúng × 10):** Bỏ trần `1000` trên `#task-modal-score` và backend `PUT /api/class-tasks/:classId` (`minScore >= 0`, bước nhảy `10`), bổ sung `suggestDefaultMinScore()` tự gợi ý điểm sàn khi tạo nhiệm vụ hoặc đổi phần/bộ đề/Tổng hợp, hiển thị `minScore/(số câu × 10)` trên thẻ nhiệm vụ và `điểm` trên bảng theo dõi học sinh; `POST /api/submissions` tính điểm bằng `correctCount * 10`.
- **2026-12-02 (Thu gọn / Mở rộng hai bảng dưới trong Giao Bài tập Lớp):** Bổ sung nút **Thu gọn / Mở rộng** (`aria-expanded`) kèm tóm tắt số lượng trên tiêu đề và khung cuộn giới hạn chiều cao (`max-h-[440px]`, `thead` cố định `sticky top-0`) cho cả bảng **Theo dõi Hoàn thành & Trạng thái Giải lao của Học sinh** và **Chi tiết Lịch sử Nộp bài** trong `ClassTasksView.tsx`.
- **2026-12-02 (Đưa bảng Chi tiết Lịch sử Nộp bài từ Thống kê & Báo cáo sang Giao Bài tập Lớp):** Chuyển toàn bộ bảng **Chi tiết Lịch sử Nộp bài** sang `ClassTasksView.tsx` (lọc theo lớp đang chọn thông qua hàm thuần `filterClassTaskSubmissions()`, sắp xếp mới nhất lên đầu, kèm bộ lọc `Tất cả lượt` / `Đạt điểm sàn` / `Chưa đạt` và skeleton loading).
- **2026-12-01 (Thêm option `Tổng hợp` theo Nhóm kiến thức trong Giao Bài tập):** Bổ sung hàm `getCategoryAggregateQuestionsSorted()` (`ic3Rules.ts`) và lựa chọn **`Tổng hợp`** trong `#task-modal-code` (`ClassTasksView.tsx`) để tự động gom toàn bộ câu hỏi từ tất cả các Phần kiến thức đang active thuộc Mô-đun + Nhóm kiến thức đang chọn (loại trừ phần đang tạm tắt), đồng thời cập nhật `findInactiveTaskPartError()` kiểm tra hợp lệ theo phạm vi nhóm ở cả Frontend lẫn `PUT /api/class-tasks/:classId`.
- **2026-12-01 (Chỉ cho phép giao Phần kiến thức đang Active khi Thêm Nhiệm vụ):** Bổ sung các hàm lọc 3 tầng `getActiveKnowledgePartsForTasks()`, `getActiveModulesForTasks()`, `getActiveCategoriesForModuleInTasks()`, `getActiveQuestionSetsForTasks()` và `findInactiveTaskPartError()` (`ic3Rules.ts`); chuyển ô nhập Mã nội dung trong Modal Thêm/Sửa Nhiệm vụ (`ClassTasksView.tsx`) thành `<select>` phân tầng liên kết theo Phần kiến thức đang active (kèm Bộ đề active, cảnh báo khi chưa có phần nào bật và chế độ tương thích ngược khi sửa nhiệm vụ cũ); thực thi chặn ở backend `PUT /api/class-tasks/:classId` (`server/app.ts` + `server/supabaseStore.ts`) đối với nhiệm vụ mới tham chiếu phần đang tạm tắt.
- **2026-11-24 / 2026-11-23:** Chuyển `saveClassTaskConfigOnSupabase` và `createSubmissionOnSupabase` sang lưu trực tiếp trên 4 bảng Supabase qua `server/app.ts` + `server/supabaseStore.ts`.
- **2026-11-21 (Modal Box Thêm/Sửa):** Chuyển phần chỉnh sửa Thông tin chung đợt bài tập và Thêm/Sửa từng Nhiệm vụ sang Modal Box đồng nhất, hiển thị thẻ tóm tắt gọn trên giao diện chính.
- **2026-11-20:** Rà soát và tài liệu hóa chi tiết cấu hình nhiệm vụ lớp và logic mở khóa giờ giải lao.
