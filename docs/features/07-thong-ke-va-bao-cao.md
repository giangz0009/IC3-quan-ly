# Tính năng 07: Thống kê & Báo cáo Xuất Excel (CSV)

**Trạng thái:** Đã hoàn thành  
**Cập nhật lần cuối:** 2026-12-02

---

## 1. Mã nguồn liên quan

| Lớp | File | Thành phần / Hàm chính |
|---|---|---|
| Frontend | `src/components/ReportsView.tsx` | Bộ lọc Lớp & Trạng thái, bảng **Tổng hợp Thành tích Học sinh** (`TableSkeletonRows`), danh sách **Lịch sử Các trận Thi đấu đã Kết thúc** (`ListSkeleton`), nút Xuất CSV *(bảng Chi tiết Lịch sử Nộp bài đã chuyển sang `ClassTasksView.tsx`)* |
| Logic thuần | `src/utils/ic3Rules.ts` | `formatSubmissionsToCsv()`, `formatDuration()` |
| Kiểm thử | `src/utils/ic3Rules.test.ts` | Unit test xuất CSV kiểm tra UTF-8 BOM (`\uFEFF`) và xử lý ký tự đặc biệt/dấu phẩy tiếng Việt |

---

## 2. Mô tả Nghiệp vụ & Giao diện

Tab **Thống kê & Báo cáo** cung cấp góc nhìn tổng hợp và chi tiết về kết quả luyện thi và thi đấu theo phạm vi trường của tài khoản (`scopedSchoolId`):

### 2.1. Thanh Lọc & Xuất Báo cáo
- **Lọc theo Lớp:** `Tất cả các lớp` (trong phạm vi quản lý) hoặc chọn 1 lớp cụ thể.
- **Lọc theo Trạng thái đạt chuẩn:** `Tất cả lượt` / `Đạt điểm sàn` (`metMinScore === true`) / `Chưa đạt` (`metMinScore === false`).
- **Nút "Xuất CSV (Excel)":** Tải xuống file `ic3-bao-cao-diem-YYYY-MM-DD.csv` chứa đúng danh sách lượt nộp đang được lọc (`filteredSubmissions`). Nút tự động khóa nếu không có dữ liệu lọc.

### 2.2. Hai Khối Dữ liệu Chính
1. **Tổng hợp Thành tích Học sinh:** Gom nhóm theo từng `studentId`, sắp xếp theo **Điểm cao nhất giảm dần**, hiển thị: Mã HS, Họ tên, Lớp, Số lượt làm, Số lượt đạt chuẩn (`qualifying/attempts`), Điểm cao nhất, Điểm trung bình (`Math.round(totalScore / attempts)`), Thời gian trung bình (`formatDuration`).
2. **Lịch sử Các trận Thi đấu đã Kết thúc:** Lọc các `battleRooms` có `status === 'finished'` theo lớp và phạm vi trường, hiển thị thời điểm kết thúc và Top 3 xếp hạng kèm phút giải lao đã thưởng.

> *Lưu ý:* Bảng **Chi tiết Lịch sử Nộp bài** đã được chuyển sang tab **[Giao Bài tập Lớp](./05-giao-bai-tap-lop-va-gio-giai-lao.md)** để theo dõi trực tiếp theo từng lớp, trong khi nút **Xuất CSV (Excel)** tại đây vẫn xuất đầy đủ chi tiết các lượt nộp khớp bộ lọc (`filteredSubmissions`).

---

## 3. Quy tắc & Ràng buộc Xử lý

1. **Định dạng CSV chuẩn Excel (`formatSubmissionsToCsv`):**
   - Bắt đầu chuỗi bằng ký tự **UTF-8 BOM (`\uFEFF`)** và phân tách dòng `\r\n` để Microsoft Excel mở trực tiếp không bị lỗi font tiếng Việt.
   - Bọc dấu ngoặc kép và escape `""` cho các ô chứa dấu phẩy, ngoặc kép hoặc xuống dòng (`escapeCsvCell`).
   - Gồm 12 cột: `Mã học sinh`, `Họ và tên`, `Lớp`, `Nhiệm vụ`, `Lần làm`, `Điểm`, `Số câu đúng`, `Tổng số câu`, `Điểm sàn`, `Đạt chuẩn`, `Thời gian (giây)`, `Thời điểm nộp`.
2. **Phân quyền xem:** Cả 3 cấp giáo viên (LV1, LV2, Master) đều lọc và xuất báo cáo trên toàn bộ các lớp/trường (`scopedSchoolId = null`).

---

## 4. Hạn chế hiện tại & Hướng phát triển

- Chưa có bộ lọc theo khoảng thời gian (từ ngày – đến ngày) hoặc tìm kiếm theo tên/mã một học sinh cụ thể ngay trong bảng báo cáo.
- Dữ liệu `submissions` và `battleRooms` được tải trực tiếp từ Supabase (`student_task_submissions`, `battle_rooms`, `battle_participants`) thông qua `GET /api/bootstrap`.

---

## 5. Nhật ký thay đổi

- **2026-12-02 (Đổi cột điểm CSV theo cơ chế 10đ/câu đúng):** Đổi tiêu đề cột xuất CSV từ `Điểm (1000)` sang `Điểm` trong `formatSubmissionsToCsv()`.
- **2026-12-02 (Chuyển bảng Chi tiết Lịch sử Nộp bài sang Giao Bài tập Lớp):** Gỡ bỏ section *Chi tiết Lịch sử Nộp bài* khỏi `ReportsView.tsx` theo yêu cầu chuyển sang `ClassTasksView.tsx`, giữ nguyên *Tổng hợp Thành tích Học sinh*, *Lịch sử Các trận Thi đấu đã Kết thúc* và nút *Xuất CSV (Excel)*.
- **2026-11-24 (Skeleton loading):** Bổ sung `TableSkeletonRows` cho bảng *Tổng hợp Thành tích Học sinh* (8 cột) & *Chi tiết Lịch sử Nộp bài* (7 cột) cùng `ListSkeleton` cho *Lịch sử Các trận Thi đấu* khi đang đợi API.
- **2026-11-24:** Cập nhật tài liệu phản ánh dữ liệu báo cáo đọc trực tiếp từ Supabase qua `server/supabaseStore.ts` và phạm vi liên trường thống nhất.
- **2026-11-20:** Rà soát và tài liệu hóa đầy đủ tính năng Thống kê & Xuất CSV.
