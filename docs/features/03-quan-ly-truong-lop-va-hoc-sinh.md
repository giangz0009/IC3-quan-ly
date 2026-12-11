# Tính năng 03: Quản lý Trường học, Lớp học, Học sinh & Phân quyền Giáo viên

**Trạng thái:** Đã hoàn thành  
**Cập nhật lần cuối:** 2026-11-30

---

## 1. Mã nguồn liên quan

| Lớp | File | Thành phần / Hàm chính |
|---|---|---|
| Frontend | `src/components/SchoolsStudentsView.tsx` | Giao diện phân cấp 3 bước (Trường học → Lớp học → Học sinh) kèm Breadcrumb + Quay lại, bảng học sinh 7 cột (cột checkbox chọn 1/nhiều + tách riêng `Họ` và `Tên`), nút **Chọn tất cả / Bỏ chọn**, nút Reset mật khẩu thích ứng theo số lượng đã chọn, skeleton loading (`CardGridSkeleton` / `TableSkeletonRows` 7 cột), Modal Thêm/Sửa Trường/Lớp/Học sinh (2 ô `Họ (và tên đệm)` & `Tên`), Modal Nhập/Xuất Excel & CSV Lớp học (Bước 2) và Học sinh (Bước 3), Confirm Modal Xóa & Reset mật khẩu (cả lớp hoặc học sinh đã chọn) |
| Frontend | `src/components/TeacherManagementView.tsx` | Tab Quản lý Giáo viên riêng cho `master` (tìm kiếm, lọc 3 cấp quyền, skeleton loading bảng giáo viên, Modal Cấp/Sửa tài khoản, Confirm Modal Xóa, nút icon Chi tiết quyền, đồng bộ 2 chiều với Supabase `public.admin_teachers`) |
| Logic thuần | `src/utils/ic3Rules.ts` & `src/utils/ic3Excel.ts` | `splitVietnameseFullName()`, `joinStudentFullName()`, `resolveStudentNameParts()`, `toggleStudentSelection()`, `toggleSelectAllVisibleStudents()`, `getVisibleSelectionState()`, `pruneSelectedStudentIds()`, `normalizeVietnamesePassword()`, `generateNextStudentCode()`, `normalizeSchoolClassGrade()`, `parseClassesCsv()`, `parseClassesTabularRows()`, `formatClassesToCsv()`, `parseStudentsCsv()`, `parseStudentsTabularRows()`, `formatStudentsToCsv()`, `readTabularExcelWorkbookBuffer()`, `buildClassesExcelBuffer()`, `buildClassesSampleExcelBuffer()`, `parseClassesExcelSheet()`, `buildStudentsExcelBuffer()`, `buildStudentsSampleExcelBuffer()`, `parseStudentsExcelSheet()`, cùng các hàm lọc/tổng hợp phân cấp & phân quyền |
| Kiểm thử | `src/utils/ic3Rules.test.ts`, `src/utils/ic3Excel.test.ts`, `src/utils/supabaseMappers.test.ts`, `server/app.test.ts` | Unit test tách/ghép họ tên VN, helper chọn 1/nhiều/tất cả học sinh, chuẩn hóa mật khẩu & khối lớp, parse/export CSV & Excel `.xlsx` Lớp học & Học sinh (`Họ` / `Tên` + tương thích file cũ `Họ và tên`), mapper `last_name`/`first_name`, test tích hợp `POST /api/classes/batch`, CRUD/nhập hàng loạt `/api/students*` & `POST /api/classes/:id/reset-passwords` (cả lớp và theo `studentIds`) |
| API Client | `src/utils/api.ts` | `createSchool`, `updateSchool`, `deleteSchool`, `createClass`, `batchImportClasses`, `updateClass`, `deleteClass`, `createStudent`, `batchImportStudents`, `updateStudent`, `deleteStudent`, `resetStudentPassword`, `resetClassPasswords(classId, studentIds?)`, `createTeacher`, `updateTeacher`, `deleteTeacher`, `syncTeachersToSupabase`, `pullTeachersFromSupabase` |
| Backend | `server/app.ts` & `server/supabaseStore.ts` | Các route `/api/schools*`, `/api/classes*` (bao gồm `POST /api/classes/batch` và `POST /api/classes/:id/reset-passwords`), `/api/students*` (mọi thao tác ghi chỉ cho phép `teacher_lv2` & `master`), `/api/teachers*` (`master`) ghi trực tiếp xuống bảng `schools`, `classes`, `students`, `admin_teachers` trên Supabase (fallback Local DB nếu chưa cấu hình Supabase) |

---

## 2. Mô tả Nghiệp vụ & Giao diện

### 2.1. Quản lý Phân cấp 3 bước: Trường học → Lớp học → Học sinh
Tổ chức theo mô hình đi sâu từ tổng quát đến chi tiết (tương đồng với **Ngân hàng Câu hỏi**), kết hợp thanh đường dẫn Breadcrumb (`Tất cả Trường học > [Trường] > Lớp [Tên lớp]`) và nút **Quay lại**:
- **Bước 1 — Danh sách Trường học (Tổng quát nhất):**
  - Hiển thị lưới thẻ các trường kèm quận/huyện, tổng số lớp, tổng sĩ số học sinh và danh sách tên các lớp trực thuộc; hỗ trợ tìm kiếm trường theo tên/quận huyện.
  - **Mọi tài khoản giáo viên (LV1, LV2, Master)** đều xem được danh sách trường, lớp, học sinh và xuất CSV/Excel. **LV1** ở chế độ chỉ xem; **LV2 và Master** (`permissions.canManageSchools` / `permissions.canManageClassesAndStudents`) có toàn quyền **Thêm / Sửa / Xóa** Trường học, Lớp học, Học sinh, nhập hàng loạt và reset mật khẩu.
  - **Xóa trường (Cascade trên `server.ts`):** Tự động xóa toàn bộ lớp thuộc trường, học sinh thuộc các lớp đó, `classTaskConfigs`, `submissions`, `breakStates`, `battleConfigs`, `battleRooms` liên quan.
- **Bước 2 — Danh sách Lớp học của Trường đang chọn (Cấp trung gian):**
  - Khi bấm vào một thẻ Trường ở Bước 1, hệ thống chuyển sang lưới thẻ các lớp của trường đó kèm khối lớp, sĩ số học sinh, số học sinh đã tự đổi mật khẩu và số tài khoản bật giải lao demo.
  - Hỗ trợ tìm kiếm theo tên lớp và thanh lọc theo **Khối lớp** (`Tất cả`, `Khối 6`, `Khối 7`, `Khối 8`, `Khối 9`).
  - **LV2 và Master** có thể **Thêm / Sửa Lớp học** qua Modal Box (Tên lớp + Khối 6/7/8/9) và **Xóa lớp** qua Confirm Modal Box (xóa kéo theo học sinh và các cấu hình của lớp). **LV1** chỉ xem danh sách lớp và **Xuất DS lớp**.
  - **Nhập & Xuất danh sách Lớp học (`Nhập DS lớp` / `Xuất DS lớp`):**
    - **Nhập DS lớp (Modal Box):** Hỗ trợ tải tệp `.xlsx`/`.xls`/`.csv` (kéo thả hoặc chọn tệp), chọn sheet nếu workbook nhiều sheet, tải file Excel mẫu (`mau-nhap-danh-sach-lop.xlsx` gồm sheet `DanhSachLop` + `HuongDan`), hoặc dán trực tiếp CSV/Excel; tự chuẩn hóa khối lớp (`6` → `Khối 6`, suy luận từ tên lớp như `7A3` → `Khối 7`), hiển thị bảng xem trước gắn trạng thái `Hợp lệ` / `Đã tồn tại (bỏ qua)` và lưu hàng loạt qua `POST /api/classes/batch`.
    - **Xuất DS lớp (Modal Box):** Cho phép chọn phạm vi (*Toàn bộ lớp của trường* hoặc *Theo bộ lọc hiện tại*) và định dạng **Excel (`.xlsx`)** (kèm sheet `HuongDan` + thống kê sĩ số, tự đổi MK, giải lao demo) hoặc **CSV (`.csv` UTF-8 BOM)**.

### 2.2. Quản lý Học sinh trong Lớp (Bước 3 — Chi tiết nhất)
- Mở toàn chiều rộng bảng học sinh khi chọn một thẻ Lớp ở Bước 2, gồm thẻ tóm tắt lớp (nút **Chọn tất cả / Bỏ chọn tất cả**, nút **Bỏ chọn (N)** khi chọn một phần và nút Reset mật khẩu thích ứng theo lựa chọn kèm Confirm Modal xác nhận), thanh tìm kiếm theo **Họ**, **Tên**, họ tên đầy đủ hoặc **Mã HS** và bộ lọc trạng thái (*Tất cả học sinh*, *Dùng mật khẩu mặc định*, *Đã tự đổi mật khẩu*, *Đang bật giải lao demo*).
- Bảng danh sách học sinh hiển thị 7 cột gồm cột checkbox chọn 1 hoặc nhiều học sinh (kèm checkbox đầu bảng hỗ trợ trạng thái `indeterminate`) và 6 cột thông tin tách riêng **`Mã HS` | `Họ` | `Tên` | `Mật khẩu hiện hành` | `Giải lao demo` | `Thao tác`**.
- **Thêm / Sửa 1 học sinh (qua Modal Box):** Nhập hoặc cập nhật riêng **`Họ (và tên đệm)`** và **`Tên`**, Mã HS (duy nhất trong lớp, tự viết hoa) và cờ `alwaysBreakReady` (*tài khoản kiểm thử giải lao*); khi thêm mới tự động xem trước mật khẩu mặc định sinh từ `Họ + Tên`.
- **Nhập hàng loạt từ Excel / CSV (`Nhập DS học sinh`):**
  - Hỗ trợ 2 chế độ: **Tải tệp `.xlsx`/`.xls`/`.csv`** (kéo thả hoặc chọn file, hỗ trợ chọn sheet) và **Dán văn bản CSV** (mỗi học sinh một dòng), kèm nút **Tải file Excel mẫu** (`mau-nhap-hoc-sinh-lop-*.xlsx`).
  - File mẫu và luồng nhập sử dụng 2 cột **`Họ`** (họ và tên đệm) và **`Tên`** (đồng thời vẫn tự động tách nếu tệp cũ chỉ có 1 cột `Họ và tên`; các cột `STT`, `Mã HS` hoặc `Giải lao demo` cũ đều được tự động bỏ qua).
  - **Tự động đánh Mã HS & mặc định Giải lao demo:** Hệ thống tự động sinh **Mã HS** nối tiếp theo tên lớp (`generateNextStudentCode`, VD: lớp `6A1` đang có tới `6A1-05` thì các học sinh mới tự nhận `6A1-06`, `6A1-07`...), tự sinh mật khẩu mặc định không dấu, và luôn đặt `alwaysBreakReady = false` (chế độ mặc định *Theo nhiệm vụ*). Bảng xem trước hiển thị 5 cột `Mã HS (Tự sinh)`, `Họ`, `Tên`, `Mật khẩu mặc định`, `Ghi chú` (*Sẵn sàng* hoặc cảnh báo nhẹ *Trùng tên (vẫn nhập)*).
  - Server (`POST /api/students/batch`) tự động đánh mã nối tiếp khi nhận danh sách `{ lastName, firstName, fullName }`, ép `alwaysBreakReady = false` và trả về `{ created, skipped }`.
- **Xuất danh sách Học sinh (`Xuất DS học sinh`):**
  - Cho phép xuất *Toàn bộ học sinh của lớp* hoặc *Theo bộ lọc hiện tại* ra **Excel (`.xlsx`)** hoặc **CSV (`.csv` UTF-8 BOM)** đầy đủ 8 cột tách riêng Họ & Tên: `Mã HS`, `Họ`, `Tên`, `Mật khẩu hiện hành`, `Trạng thái mật khẩu`, `Giải lao demo`, `Lớp`, `Trường học`.
- **Chọn nhiều học sinh & Quản lý mật khẩu / Xóa an toàn:**
  - Hiển thị rõ học sinh đang dùng mật khẩu mặc định hay `Đã tự đổi (...)`.
  - Hỗ trợ tích chọn 1 hoặc nhiều học sinh qua checkbox từng dòng, checkbox đầu bảng hoặc nút **Chọn tất cả** / **Bỏ chọn tất cả** (chọn theo danh sách đang hiển thị của lớp, tự làm sạch khi đổi lớp hoặc xóa học sinh).
  - Nút Reset mật khẩu tự động đổi ngữ cảnh: hiển thị **Reset mật khẩu cả lớp** khi chưa chọn học sinh nào, và chuyển sang **Reset mật khẩu (N đã chọn)** (kèm Confirm Modal liệt kê học sinh sẽ reset, gọi `POST /api/classes/:id/reset-passwords` với `{ studentIds }`) khi đã chọn ít nhất 1 học sinh; đồng thời vẫn giữ nút **Reset MK** lẻ từng dòng và **Xóa** qua Confirm Modal Box.
- **Cờ `alwaysBreakReady`:** Cho phép bật/tắt nhanh ngay trên từng dòng (`Luôn mở khóa` ↔ `Theo nhiệm vụ`) để phục vụ kiểm thử khu vực giải lao.

### 2.3. Tab Quản lý Giáo viên (`TeacherManagementView.tsx` — LV2 chỉ xem, Master toàn quyền)
- Truy cập trực tiếp từ mục **Quản lý Giáo viên** trên thanh điều hướng chính hoặc bấm nút trên thanh công cụ tab **Trường & Học sinh** khi đăng nhập bằng tài khoản `teacher_lv2` (chế độ chỉ xem) hoặc `master` (toàn quyền quản lý).
- Tập trung hoàn toàn vào quản trị tài khoản giáo viên (không còn giao diện điều phối trường học cũ):
  - **Khu vực Quản lý Tài khoản & Phân quyền Giáo viên (phía trên):** Hiển thị tổng hợp số lượng tài khoản theo trạng thái (*Tổng số*, *Hoạt động*, *Tạm khóa*) và lưới tóm tắt 3 nhóm quyền (*GV Giảng dạy LV1*, *GV Chuyên môn LV2*, *Giáo viên Master*). Cạnh tên mỗi nhóm quyền có nút **chỉ hiển thị icon (`Eye`)** (hiện tooltip *"Xem chi tiết quyền cụ thể"* khi hover) để mở Modal Box liệt kê đầy đủ 7 quyền cụ thể của nhóm quyền đó (*Được phép* / *Không được phép* kèm giải thích).
  - **Bảng Danh sách Giáo viên (phía dưới):**
    - Thanh tiêu đề bảng hiển thị sĩ số lọc hiện tại và nút **Cấp tài khoản** để mở Modal Box cấp tài khoản giáo viên mới.
    - **Tìm kiếm & lọc đa chiều:** Tìm tức thời theo họ tên/email, lọc theo nhóm quyền và lọc theo trạng thái tài khoản (`Tất cả trạng thái`, `Đang hoạt động`, `Tạm khóa`).
    - **Cột Vai trò (Quyền) chỉ đọc:** Không cho phép đổi vai trò trực tiếp trên bảng; mọi chỉnh sửa vai trò/quyền phải thực hiện thông qua nút **Sửa** → Modal Box *Chỉnh sửa Tài khoản Giáo viên*.
    - **Cột Trạng thái tài khoản dạng Icon:** Hiển thị biểu tượng trực quan tiết kiệm không gian (`CheckCircle2` xanh ngọc = *Đang hoạt động*, `Lock` đỏ = *Tạm khóa*), kèm thao tác **Khóa / Mở khóa** nhanh trên từng dòng.
    - **Sửa (Modal) / Xóa (Confirm Modal) & Đồng bộ Supabase:** Bấm **Sửa** mở Modal Box chỉnh sửa Họ tên, Email, Mật khẩu mới, Vai trò và Trạng thái; bấm **Xóa** mở Confirm Modal Box xác nhận trước khi xóa vĩnh viễn. Tự động bảo vệ tài khoản đang đăng nhập và tài khoản `master` đang hoạt động cuối cùng (*Được bảo vệ*). Khi đã kết nối Supabase, mọi thao tác thêm/sửa/khóa/xóa tự động đồng bộ lên `public.admin_teachers`, kèm nút **Đẩy lên Supabase** và **Kéo từ Supabase** ngay trên thanh tiêu đề bảng.

---

## 3. Quy tắc & Ràng buộc Xử lý

1. **Chuẩn hóa mật khẩu mặc định (`normalizeVietnamesePassword`):**
   - Chuyển `đ/Đ` → `d/D`, tách dấu Unicode (`NFD`) và xóa ký tự dấu, viết thường toàn bộ, loại bỏ mọi ký tự ngoài `[a-z0-9]` (kể cả khoảng trắng).
   - Ví dụ: `"Đỗ Gia Huy"` → `"dogiahuy"`.
2. **Phân tích nhập học sinh (`parseStudentsTabularRows` / `parseStudentsCsv`):**
   - Giáo viên ưu tiên cung cấp 2 cột **`Họ`** và **`Tên`** (đồng thời vẫn tương thích ngược với tệp chỉ có 1 cột `Họ và tên` bằng `splitVietnameseFullName()`; nếu file có cột `Mã HS` / `Giải lao demo` cũ sẽ bị bỏ qua).
   - **Mã HS** luôn được hệ thống tự động đánh nối tiếp (`<TênLớp>-01`, `<TênLớp>-02`... kế tiếp mã lớn nhất hiện có trong lớp via `generateNextStudentCode()`).
   - **Giải lao demo (`alwaysBreakReady`)** không có trong luồng nhập danh sách và luôn mặc định là `false` (*Theo nhiệm vụ*); giáo viên vẫn có thể bật/tắt nhanh từng học sinh ngay trên bảng danh sách hoặc khi Sửa 1 học sinh.
3. **Tính duy nhất Mã HS & đồng bộ CSDL (`public.students`):**
   - Server kiểm tra trùng `studentCode` (không phân biệt hoa/thường) trong phạm vi cùng lớp (`409 Conflict` khi thêm/sửa lẻ, tự sinh mã nối tiếp không trùng khi nhập hàng loạt).
   - CSDL `public.students` lưu tách riêng `last_name` và `first_name` đồng bộ cùng `full_name` (kèm fallback tương thích nếu Supabase chưa chạy migration `ALTER TABLE` thêm cột).

---

## 4. Hạn chế hiện tại & Hướng phát triển

- Toàn bộ luồng Nhập/Xuất Excel (`.xlsx`/`.xls`) & CSV cho cả **Danh sách Lớp học** lẫn **Danh sách Học sinh** đã hoàn thiện đầu-cuối (có file mẫu, chọn sheet, xem trước trùng lặp, xuất theo bộ lọc).
- Thao tác Thêm/Sửa/Xóa/Nhập hàng loạt Trường, Lớp, Học sinh và Giáo viên đã đọc/ghi **trực tiếp** lên 4 bảng `schools`, `classes`, `students`, `admin_teachers` trên Supabase ngay khi thao tác (thông qua `server/supabaseStore.ts` + UUID chuẩn RFC4122).

---

## 5. Nhật ký thay đổi

- **2026-11-30 (Chọn 1/nhiều/tất cả học sinh & Reset mật khẩu theo lựa chọn):** Thêm cột checkbox chọn 1 hoặc nhiều học sinh trong bảng danh sách học sinh, checkbox đầu bảng (`indeterminate`), nút **Chọn tất cả / Bỏ chọn tất cả** và **Bỏ chọn (N)**; cập nhật nút Reset mật khẩu tự động chuyển đổi giữa **Reset mật khẩu cả lớp** và **Reset mật khẩu (N đã chọn)** kèm Confirm Modal & API `POST /api/classes/:id/reset-passwords` hỗ trợ tùy chọn `{ studentIds }`.
- **2026-11-29 (Tách riêng cột Họ và Tên trong Quản lý danh sách học sinh & CSDL):** Tách `Họ và tên` thành 2 trường/cột riêng **`Họ`** (`lastName` / `last_name`) và **`Tên`** (`firstName` / `first_name`) xuyên suốt `StudentProfile`, bảng PostgreSQL `public.students` (kèm script `ALTER TABLE` + backfill từ `full_name`), `supabaseMappers.ts`, `localStore.ts`, `server/app.ts`, `server/supabaseStore.ts`, bảng danh sách học sinh (6 cột + skeleton 6 cột), Modal Thêm/Sửa Học sinh, file mẫu/xuất Excel & CSV, bảng xem trước khi nhập và thanh tìm kiếm theo họ/tên/mã số.
- **2026-11-24 (Tự động đánh Mã HS & mặc định Giải lao demo khi nhập DS học sinh):** Bỏ cột `Mã HS` và `Giải lao demo` khỏi file Excel mẫu & luồng nhập danh sách học sinh (chỉ cần nhập `Họ và tên`), tự động đánh mã HS nối tiếp theo lớp (`generateNextStudentCode`, VD: `6A1-06`, `6A1-07`) ở cả preview lẫn server (`POST /api/students/batch`), và luôn đặt `alwaysBreakReady = false`.
- **2026-11-24 (Nhập/Xuất Excel & CSV Lớp học và Học sinh):** Thêm mới **Nhập DS lớp / Xuất DS lớp** (Bước 2) kèm API `POST /api/classes/batch`, và nâng cấp **Nhập DS học sinh / Xuất DS học sinh** (Bước 3) hỗ trợ tải tệp `.xlsx`/`.xls`/`.csv`, file mẫu `.xlsx`, chọn sheet, và xuất `.xlsx` / `.csv` UTF-8 BOM.
- **2026-11-24 (Skeleton loading bảng & thẻ):** Bổ sung `TableSkeletonRows` cho bảng học sinh (5 cột) và bảng giáo viên (4 cột) cùng `CardGridSkeleton` cho lưới trường học và lớp học khi chờ API `bootstrap` / làm mới dữ liệu.
- **2026-11-24 / 2026-11-23 (Lưu trực tiếp 17 bảng Supabase):** Chuyển toàn bộ CRUD `schools`, `classes`, `students` và `admin_teachers` sang đọc/ghi trực tiếp trên Supabase PostgreSQL qua `server/app.ts` & `server/supabaseStore.ts` (hỗ trợ chạy Vercel Serverless).
- **2026-11-23 (Phân cấp 3 bước Trường → Lớp → Học sinh & Đồng bộ Giáo viên):** Tái cấu trúc `SchoolsStudentsView.tsx` theo luồng phân cấp 3 bước kèm Breadcrumb + nút Quay lại; bổ sung đồng bộ 2 chiều cho `TeacherManagementView.tsx`.
- **2026-11-21 (Bố cục mới tab Quản lý Giáo viên):** Chuyển nút **Cấp tài khoản** xuống phần đầu bảng *Danh sách Giáo viên*; vô hiệu hóa thao tác đổi vai trò trực tiếp trên bảng (chỉ cho đổi vai trò trong Modal **Sửa**); chuyển nút icon **Chi tiết quyền (`Eye`)** lên phần *Quản lý Tài khoản & Phân quyền Giáo viên* phía trên gắn theo từng nhóm quyền.
- **2026-11-21 (Chuẩn hóa Modal Box & Nút Icon Chi tiết quyền):** Chuyển nút *Chi tiết quyền* tại bảng Giáo viên sang dạng chỉ hiển thị icon (`Eye`) kèm mô tả khi hover; chuyển form **Cấp Tài khoản Giáo viên mới** vào Modal Box; bổ sung Modal Box **Sửa Trường học / Sửa Lớp học / Sửa Học sinh** trong `SchoolsStudentsView.tsx`.
- **2026-11-21 (cập nhật Modal & Icon trạng thái):** Cập nhật cột *Trạng thái tài khoản* sang dạng icon, bỏ cột văn bản *Quyền thao tác* để thay bằng nút mở Modal Box chi tiết quyền, dùng Modal Box riêng khi bấm **Sửa** và Confirm Modal Box khi bấm **Xóa**.
- **2026-11-21 (cập nhật):** Loại bỏ cột và văn bản điều phối trường học khỏi `TeacherManagementView.tsx`, bổ sung đổi vai trò trực tiếp ngay trên bảng và hiển thị/bật tắt trạng thái tài khoản (`Đang hoạt động` / `Tạm khóa`).
- **2026-11-21 (bổ sung):** Chuyển phần quản lý giáo viên ra tab riêng `TeacherManagementView.tsx` cho Master với tìm kiếm và lọc theo 3 nhóm quyền, tiếp tục đảm bảo không có logic gán/điều phối trường cho từng giáo viên.
- **2026-11-21:** Bỏ ràng buộc giáo viên gắn cố định một trường; mở quyền xem & quản lý lớp/học sinh trên tất cả các trường cho mọi giáo viên; nâng cấp Panel Phân quyền Giáo viên thành 3 cấp liên trường hỗ trợ thêm/sửa vai trò & mật khẩu/xóa an toàn.
- **2026-11-20:** Tài liệu hóa đầy đủ tính năng Quản lý Trường, Lớp, Học sinh, CSV và Phân quyền GV.
