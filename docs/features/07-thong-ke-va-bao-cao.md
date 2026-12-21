# Tính năng 07: Thống kê & Báo cáo Xuất Excel (CSV)

**Trạng thái:** Đã hoàn thành (tự động nhận lượt nộp mới qua Realtime từ `App.tsx`)  
**Cập nhật lần cuối:** 2026-12-20

---

## 1. Mã nguồn liên quan

| Lớp | File | Thành phần / Hàm chính |
|---|---|---|
| Frontend | `src/components/ReportsView.tsx` | Bộ lọc **Trường › Lớp** (`#report-school-select` › `#report-class-select`) & Trạng thái, bảng **Tổng hợp Thành tích Học sinh** (`TableSkeletonRows`), danh sách **Lịch sử Các trận Thi đấu đã Kết thúc** (`ListSkeleton`), nút Xuất CSV *(Chi tiết Lịch sử Nộp bài và Quản lý điểm & Xếp loại nằm trong `ClassTasksView.tsx`)* |
| Logic thuần | `src/utils/ic3Rules.ts` | `formatSubmissionsToCsv()`, `formatDuration()` |
| Kiểm thử | `src/utils/ic3Rules.test.ts` | Unit test xuất CSV kiểm tra UTF-8 BOM (`\uFEFF`) và xử lý ký tự đặc biệt/dấu phẩy tiếng Việt |

---

## 2. Mô tả Nghiệp vụ & Giao diện

Tab **Thống kê & Báo cáo** cung cấp góc nhìn tổng hợp về kết quả luyện thi và thi đấu trên toàn hệ thống (`scopedSchoolId = null` cho mọi cấp giáo viên):

### 2.1. Thanh Lọc & Xuất Báo cáo
- **Lọc theo Trường › Lớp:** Chọn `Tất cả các trường` hoặc 1 trường cụ thể để thu hẹp danh sách lớp (`Tất cả các lớp` / `Tất cả lớp trong trường` hoặc 1 lớp cụ thể). Khi đổi trường, bộ lọc lớp tự đặt lại về tất cả lớp thuộc trường đó.
- **Lọc theo Trạng thái đạt chuẩn:** `Tất cả lượt` / `Đạt điểm sàn` (`metMinScore === true`) / `Chưa đạt` (`metMinScore === false`).
- **Nút "Xuất CSV (Excel)":** Tải xuống file `ic3-bao-cao-diem-YYYY-MM-DD.csv` chứa đúng danh sách lượt nộp đang được lọc (`filteredSubmissions`). Nút tự động khóa nếu không có dữ liệu lọc.

### 2.2. Hai Khối Dữ liệu Chính
1. **Tổng hợp Thành tích Học sinh:** Gom nhóm theo từng `studentId`, sắp xếp theo **Điểm cao nhất giảm dần**, hiển thị: Mã HS, Họ tên, Lớp, Số lượt làm, Số lượt đạt chuẩn (`qualifying/attempts`), Điểm cao nhất, Điểm trung bình (`Math.round(totalScore / attempts)`), Thời gian trung bình (`formatDuration`).
2. **Lịch sử Các trận Thi đấu đã Kết thúc:** Lọc các `battleRooms` có `status === 'finished'` theo lớp, hiển thị thời điểm kết thúc và Top 3 xếp hạng kèm phút giải lao đã thưởng.

> *Lưu ý:* Bảng **Chi tiết Lịch sử Nộp bài**, chế độ **Điểm cao nhất theo nhiệm vụ**, và **Quản lý điểm & Xếp loại (A/B/C/D + copy dọc Excel)** nằm ở đầu tab **[Giao Bài tập Lớp](./05-giao-bai-tap-lop-va-gio-giai-lao.md)**. Dữ liệu `submissions` tại đây vẫn được tự động cập nhật trực tiếp qua đồng bộ Realtime trong `App.tsx`.

---

## 3. Quy tắc & Ràng buộc Xử lý

1. **Định dạng CSV chuẩn Excel (`formatSubmissionsToCsv`):**
   - Bắt đầu chuỗi bằng ký tự **UTF-8 BOM (`\uFEFF`)** và phân tách dòng `\r\n` để Microsoft Excel mở trực tiếp không bị lỗi font tiếng Việt.
   - Bọc dấu ngoặc kép và escape `""` cho các ô chứa dấu phẩy, ngoặc kép hoặc xuống dòng (`escapeCsvCell`).
   - Gồm 12 cột: `Mã học sinh`, `Họ và tên`, `Lớp`, `Nhiệm vụ`, `Lần làm`, `Điểm`, `Số câu đúng`, `Tổng số câu`, `Điểm sàn`, `Đạt chuẩn`, `Thời gian (giây)`, `Thời điểm nộp`.
2. **Phân quyền xem:** Cả 3 cấp giáo viên (`teacher_lv1`, `teacher_lv2`, `master`) đều xem, lọc và xuất báo cáo trên toàn bộ các lớp/trường (`scopedSchoolId = null`).

---

## 4. Nhật ký thay đổi

- **2026-12-20:** Chuyển bộ lọc lớp đơn lẻ sang lọc phân cấp **`Trường › Lớp`** (`#report-school-select` › `#report-class-select`) áp dụng đồng bộ cho bảng tổng hợp thành tích, danh sách trận thi đấu đã kết thúc và file CSV xuất ra.
- **2026-12-16:** Dữ liệu `submissions` trên tab Báo cáo tự động nhận cập nhật Realtime từ `App.tsx` ngay khi học sinh nộp bài xong mà không cần bấm Làm mới.
- **2026-12-02 (Đổi cột điểm CSV & chuyển bảng chi tiết sang Giao Bài tập Lớp):** Đổi tiêu đề cột xuất CSV từ `Điểm (1000)` sang `Điểm`; chuyển bảng *Chi tiết Lịch sử Nộp bài* sang `ClassTasksView.tsx`.
- **2026-11-24 – 2026-11-20:** Skeleton loading, đọc trực tiếp từ Supabase qua `server/supabaseStore.ts`, tài liệu hóa ban đầu.
