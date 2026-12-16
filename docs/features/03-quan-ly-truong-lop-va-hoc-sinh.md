# Tính năng 03: Quản lý Trường học, Lớp học, Học sinh & Phân quyền Giáo viên

**Trạng thái:** Đã hoàn thành  
**Cập nhật lần cuối:** 2026-12-16

---

## 1. Mã nguồn liên quan

| Lớp | File | Thành phần / Hàm chính |
|---|---|---|
| Frontend | `src/components/SchoolsStudentsView.tsx` | Giao diện phân cấp 3 bước (Trường học → Lớp học → Học sinh) kèm Breadcrumb + Quay lại, bảng học sinh 7 cột (checkbox chọn 1/nhiều + tách riêng `Họ` và `Tên`), nút **Chọn tất cả / Bỏ chọn**, nút Reset mật khẩu thích ứng theo lựa chọn, nút **Xóa đã chọn (`N`)** (`data-testid="batch-delete-students-btn"`) + Confirm Modal xóa nhiều học sinh, skeleton loading (`CardGridSkeleton` / `TableSkeletonRows`), Modal Thêm/Sửa Trường/Lớp/Học sinh, Modal Nhập/Xuất Excel & CSV Lớp học và Học sinh |
| Frontend | `src/components/TeacherManagementView.tsx` | Tab Quản lý Giáo viên (`teacher_lv2` chỉ xem, `master` toàn quyền: tìm kiếm, lọc 3 cấp quyền, skeleton loading bảng, Modal Cấp/Sửa tài khoản, Confirm Modal Xóa, nút icon Chi tiết quyền, đồng bộ 2 chiều với Supabase `public.admin_teachers`) |
| Logic thuần | `src/utils/ic3Rules.ts` & `src/utils/ic3Excel.ts` | `splitVietnameseFullName()`, `joinStudentFullName()`, `resolveStudentNameParts()`, `toggleStudentSelection()`, `toggleSelectAllVisibleStudents()`, `getVisibleSelectionState()`, `pruneSelectedStudentIds()`, `normalizeStudentDeleteIds()`, `removeStudentsAndRelatedRecords()`, `normalizeVietnamesePassword()`, `generateNextStudentCode()`, `normalizeSchoolClassGrade()`, `getDefaultLevelsForClassGrade()`, `normalizeClassPrimaryLevels()`, `normalizeStudentRank()`, `parseClassesCsv()`, `parseClassesTabularRows()`, `formatClassesToCsv()`, `parseStudentsCsv()`, `parseStudentsTabularRows()`, `formatStudentsToCsv()`, `readTabularExcelWorkbookBuffer()`, `buildClassesExcelBuffer()`, `buildClassesSampleExcelBuffer()`, `parseClassesExcelSheet()`, `buildStudentsExcelBuffer()`, `buildStudentsSampleExcelBuffer()`, `parseStudentsExcelSheet()` |
| Kiểm thử | `src/utils/ic3Rules.test.ts`, `src/utils/ic3Excel.test.ts`, `src/utils/supabaseMappers.test.ts`, `server/app.test.ts` | Unit test tách/ghép họ tên VN, chọn nhiều & xóa nhiều học sinh (`removeStudentsAndRelatedRecords`), `primaryLevels`/`studentRank` round-trip, chuẩn hóa mật khẩu & khối lớp, parse/export CSV & Excel `.xlsx`, test tích hợp `POST /api/classes/batch`, `POST /api/students/batch`, `POST /api/students/batch-delete` & `POST /api/classes/:id/reset-passwords` |
| API Client | `src/utils/api.ts` | `createSchool`, `updateSchool`, `deleteSchool`, `createClass`, `batchImportClasses`, `updateClass`, `deleteClass`, `syncClassStudentRanks`, `createStudent`, `batchImportStudents`, `updateStudent`, `deleteStudent`, `batchDeleteStudents`, `resetStudentPassword`, `resetClassPasswords(classId, studentIds?)`, `createTeacher`, `updateTeacher`, `deleteTeacher`, `syncTeachersToSupabase`, `pullTeachersFromSupabase` |
| Backend | `server/app.ts` & `server/supabaseStore.ts` | Các route `/api/schools*`, `/api/classes*` (gồm `POST /api/classes/batch`, `POST /api/classes/:id/sync-student-ranks`, `POST /api/classes/:id/reset-passwords`), `/api/students*` (gồm `POST /api/students/batch-delete` xóa kéo theo `submissions` & `breakStates`; mọi thao tác ghi chỉ cho phép `teacher_lv2` & `master`), `/api/teachers*` (`master`) |

---

## 2. Mô tả Nghiệp vụ & Giao diện

### 2.1. Quản lý Phân cấp 3 bước: Trường học → Lớp học → Học sinh
Tổ chức theo mô hình đi sâu từ tổng quát đến chi tiết kết hợp Breadcrumb (`Tất cả Trường học > [Trường] > Lớp [Tên lớp]`) và nút **Quay lại**:
- **Bước 1 — Danh sách Trường học:** Hiển thị lưới thẻ trường học kèm quận/huyện, tổng số lớp, tổng sĩ số, tìm kiếm trường. **LV1** chỉ xem; **LV2 & Master** có toàn quyền Thêm/Sửa/Xóa (xóa trường kéo theo cascade lớp, học sinh, bài tập, bài nộp, giải lao, thi đấu).
- **Bước 2 — Danh sách Lớp học:** Lọc theo **Khối lớp** (`Tất cả`, `Khối 6`, `Khối 7`, `Khối 8`, `Khối 9`) và tìm kiếm tên lớp. **LV2 & Master** có thể Thêm/Sửa/Xóa lớp và **Nhập DS lớp / Xuất DS lớp** (`.xlsx`/`.xls`/`.csv`, kèm file mẫu `mau-nhap-danh-sach-lop.xlsx`). Mỗi lớp còn lưu `primaryLevels` (mảng Level học chính IC3 dùng cho bảng **Quản lý điểm & Xếp loại** ở tab **Giao Bài tập Lớp**, mặc định Khối 6→`LV1`, Khối 7→`LV2`, Khối 8/9→`LV3`).

### 2.2. Quản lý Học sinh trong Lớp (Bước 3 — Chi tiết nhất)
- Bảng danh sách học sinh 7 cột gồm cột checkbox chọn 1 hoặc nhiều học sinh (checkbox đầu bảng hỗ trợ `indeterminate`) và 6 cột thông tin tách riêng: **`Mã HS` | `Họ` | `Tên` | `Mật khẩu hiện hành` | `Giải lao demo` | `Thao tác`**.
- **Thêm / Sửa 1 học sinh (Modal Box):** Nhập riêng **`Họ (và tên đệm)`** và **`Tên`**, Mã HS (duy nhất trong lớp, tự viết hoa) và cờ `alwaysBreakReady`. Ngoài ra hồ sơ học sinh còn lưu trường **`studentRank`** (`'A' | 'B' | 'C' | 'D' | null`) để đồng bộ xếp loại với CSDL Supabase (`students.student_rank`).
- **Nhập hàng loạt từ Excel / CSV (`Nhập DS học sinh`):** Hỗ trợ `.xlsx`/`.xls`/`.csv`/dán CSV, file mẫu dùng 2 cột **`Họ`** và **`Tên`** (tương thích file cũ `Họ và tên`), tự động sinh **Mã HS** nối tiếp (`<TênLớp>-NN`) và mặc định `alwaysBreakReady = false`.
- **Xuất danh sách Học sinh (`Xuất DS học sinh`):** Xuất Excel `.xlsx` hoặc CSV UTF-8 BOM theo lớp hoặc theo bộ lọc hiện tại.
- **Chọn nhiều học sinh — Reset Mật khẩu & Xóa nhiều học sinh:**
  - Nút Reset mật khẩu tự đổi ngữ cảnh: **Reset mật khẩu cả lớp** (khi chưa chọn) → **Reset mật khẩu (N đã chọn)** (khi đã chọn `≥ 1` HS).
  - **Xóa nhiều học sinh (`Xóa đã chọn (N)`):** Hiển thị khi đã tích chọn ít nhất 1 học sinh (ẩn với `teacher_lv1`), mở Confirm Modal liệt kê học sinh sẽ bị xóa và cảnh báo xóa kéo theo lịch sử làm bài & trạng thái giải lao, sau đó gọi `POST /api/students/batch-delete`, cập nhật state & xóa sạch `selectedStudentIds`.

### 2.3. Tab Quản lý Giáo viên (`TeacherManagementView.tsx`)
- `teacher_lv2` ở chế độ **chỉ xem** (xem danh sách và bấm icon `Eye` xem chi tiết 7 quyền); `master` có toàn quyền Cấp/Sửa/Khóa/Mở khóa/Xóa và đồng bộ 2 chiều với `public.admin_teachers` (tự động bảo vệ tài khoản đang đăng nhập và Master cuối cùng).

---

## 3. Quy tắc & Ràng buộc Xử lý

1. **Chuẩn hóa mật khẩu mặc định (`normalizeVietnamesePassword`):** `đ/Đ` → `d/D`, bỏ dấu NFD, viết thường, chỉ giữ `[a-z0-9]` (VD: `"Đỗ Gia Huy"` → `"dogiahuy"`).
2. **Xóa nhiều học sinh (`POST /api/students/batch-delete`):** Chỉ cho phép `teacher_lv2` và `master` (`403` cho `teacher_lv1`); xóa bản ghi trong `public.students` và dọn sạch dữ liệu liên quan (`student_task_submissions`, `student_break_states`) trong cả Supabase và Local JSON (`removeStudentsAndRelatedRecords()`).
3. **Tính duy nhất Mã HS & đồng bộ CSDL:** Trùng `studentCode` trong cùng lớp trả `409 Conflict` khi thêm/sửa lẻ; lưu tách riêng `last_name` & `first_name` đồng bộ `full_name` và `student_rank`.

---

## 4. Nhật ký thay đổi

- **2026-12-15 (Xóa nhiều học sinh trong Lớp học & Lưu `primary_levels` / `student_rank`):** Bổ sung tính năng chọn nhiều và **Xóa nhiều học sinh** (`Xóa đã chọn (N)`, Confirm Modal + `POST /api/students/batch-delete` + `removeStudentsAndRelatedRecords()`) trong `SchoolsStudentsView.tsx`; bổ sung trường `primaryLevels` trên `classes` và `studentRank` (`A/B/C/D`) trên `students` phục vụ Quản lý điểm & Xếp loại.
- **2026-12-11 / 2026-12-12 (Phân quyền LV1/LV2/Master):** Thu hẹp `teacher_lv1` sang chỉ xem ở tab Trường & Học sinh; mở chế độ chỉ xem tab Quản lý Giáo viên cho `teacher_lv2`.
- **2026-11-30 – 2026-11-20:** Chọn nhiều HS & Reset mật khẩu theo lựa chọn, tách cột Họ/Tên, Nhập/Xuất Excel Lớp & Học sinh, Skeleton loading, lưu trực tiếp 17 bảng Supabase và phân cấp 3 bước.
