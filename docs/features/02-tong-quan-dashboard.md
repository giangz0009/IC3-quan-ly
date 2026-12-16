# Tính năng 02: Tổng quan Dashboard

**Trạng thái:** Đã hoàn thành (cập nhật Realtime khi học sinh nộp bài)  
**Cập nhật lần cuối:** 2026-12-16

---

## 1. Mã nguồn liên quan

| Lớp | File | Thành phần / Hàm chính |
|---|---|---|
| Frontend | `src/components/OverviewView.tsx` | Component `OverviewView` |
| Logic thuần | `src/utils/ic3Rules.ts` | `isStudentBreakUnlocked()`, `formatDuration()` |
| Điều phối | `src/App.tsx` | Truyền `db`, `scopedSchoolId`, `loading`, `onNavigate`; tự đồng bộ `submissions` & `breakStates` Realtime để Dashboard cập nhật trực tiếp không cần F5 |

---

## 2. Mô tả Nghiệp vụ & Giao diện

Tab **Tổng quan** là màn hình mặc định ngay sau khi đăng nhập, cung cấp bức tranh nhanh về tình hình học tập của **toàn bộ các trường và lớp** trong hệ thống (`scopedSchoolId = null` đối với mọi cấp giáo viên LV1, LV2 và Master):

### 2.1. Dải 4 Thẻ Chỉ số (KPI Strip)
1. **Học sinh đang quản lý:** Tổng số học sinh thuộc các lớp trong hệ thống (`visibleStudents.length`), kèm tổng số lớp và tổng số trường.
2. **Ngân hàng câu hỏi IC3:** Tổng số câu hỏi (`db.questions.length`) và số bộ đề (`db.questionSets.length`).
3. **Điểm trung bình lượt nộp:** Trung bình cộng điểm (`10đ/câu đúng`) của tất cả lượt nộp trong phạm vi (`visibleSubmissions`), kèm tỷ lệ đạt điểm sàn (`metMinScore === true`, số lượt đạt / tổng số lượt).
4. **Phòng Thi đấu Realtime:** Số lớp trong hệ thống đang bật nút Thi đấu (`battleConfigs` có `isEnabled === true`).

### 2.2. Khu vực Theo dõi Chi tiết (Split 7/5)
- **Tiến độ Bài tập & Mở khóa Giải lao theo Lớp (7 cột):**
  - Liệt kê từng lớp kèm tên trường, sĩ số, số nhiệm vụ đã giao, số phút thưởng giải lao và trạng thái nút Thi đấu (`Đang bật` / `Tắt`).
  - Tính tỷ lệ `%` học sinh đã mở khóa giờ giải lao (`isStudentBreakUnlocked(taskCfg.tasks, db.submissions, st.id)`) và hiển thị thanh tiến độ trực quan.
  - Có nút chuyển nhanh sang tab **Giao Bài tập Lớp**.
- **Lượt nộp bài gần nhất (5 cột):**
  - Hiển thị tối đa **6 lượt nộp mới nhất** (`visibleSubmissions.slice(0, 6)`), gồm tên học sinh, tên lớp, tên nhiệm vụ, lần làm (`attemptNumber/requiredAttempts`), thời lượng làm bài (`formatDuration`), điểm và trạng thái `Đạt chuẩn` / `Dưới sàn {minScore}`.
  - Tự động cập nhật ngay khi học sinh hoàn thành bài tập qua kênh Realtime (`App.tsx` + `GET /api/live-activity`).
  - Có nút chuyển nhanh sang tab **Thống kê & Báo cáo**.

---

## 3. Quy tắc & Ràng buộc Xử lý

- Cả 3 cấp giáo viên (LV1, LV2, Master) đều theo dõi được dữ liệu toàn hệ thống trên tất cả các trường (`scopedSchoolId = null`).
- Thẻ KPI *Điểm trung bình* và danh sách *Lượt nộp bài gần nhất* đều dùng `sub.metMinScore` (so với `minScore` cấu hình riêng của từng nhiệm vụ) để tính tỷ lệ đạt điểm sàn.

---

## 4. Nhật ký thay đổi

- **2026-12-16:** Hỗ trợ tự động cập nhật **Realtime** (qua Supabase Realtime `postgres_changes`, SSE `/api/live-events` và `focus`/`visibilitychange`) cho thẻ KPI điểm trung bình, tiến độ lớp và danh sách 6 lượt nộp gần nhất ngay khi học sinh làm xong bài tập.
- **2026-12-02:** Cập nhật thẻ KPI *Điểm trung bình lượt nộp* theo cơ chế tính điểm `số câu đúng × 10` (`điểm` thay cho `/1000`) và tính tỷ lệ đạt điểm sàn theo `sub.metMinScore`.
- **2026-11-24:** Cập nhật tài liệu phản ánh dữ liệu Tổng quan được đọc trực tiếp từ 17 bảng Supabase qua `server/supabaseStore.ts` (`GET /api/bootstrap`).
- **2026-11-21 – 2026-11-20:** Mô hình liên trường thống nhất & tách tài liệu riêng cho tab Tổng quan.
