# Tính năng 06: Điều phối Thi đấu Realtime (Battle Arena)

**Trạng thái:** Đã hoàn thành (lưu trực tiếp Supabase `class_battle_configs`, `battle_rooms`, `battle_participants`, `battle_events`; chỉ dành cho `master`)  
**Cập nhật lần cuối:** 2026-12-16

---

## 1. Mã nguồn liên quan

| Lớp | File | Thành phần / Hàm chính |
|---|---|---|
| Frontend | `src/components/BattleControlView.tsx` | Chọn lớp, công tắc bật/tắt nút Thi đấu, thẻ tóm tắt & Modal Box chỉnh sửa cấu hình luật, bảng xếp hạng Live & Nhật ký Sự kiện Realtime |
| Logic thuần | `src/utils/ic3Rules.ts` | `calculateIC3Score()`, `rankBattleParticipants()`, `computeBattleBreakRewardState()`, `formatDuration()` |
| Kiểm thử | `src/utils/ic3Rules.test.ts` & `src/utils/supabaseMappers.test.ts` | Unit test xếp hạng ưu tiên Điểm giảm dần → Thời gian tăng dần, trao thưởng Top X, cộng dồn `expiredAt` giải lao & mapper 4 bảng thi đấu |
| API Client | `src/utils/api.ts` | `saveBattleConfig`, `createBattleRoom`, `joinBattleRoom`, `startBattleRoom`, `simulateBattleStep`, `finishBattleRoom`, `resetBattleRoom` |
| Backend | `server/app.ts` & `server/supabaseStore.ts` | Các route `/api/battle-configs/:classId` và `/api/battle-rooms*` (`requireRoles('master')`) ghi trực tiếp xuống 4 bảng thi đấu + `student_break_states` trên Supabase |

---

## 2. Mô tả Nghiệp vụ & Giao diện

Tab **Thi đấu Realtime** là phòng điều khiển chỉ dành cho **Giáo viên Master (`master`)** tổ chức giải đấu tốc độ cho **bất kỳ lớp nào trên tất cả các trường** trong hệ thống *(tài khoản **GV Giảng dạy `teacher_lv1`** và **GV Chuyên môn `teacher_lv2`** không thấy tab này và bị chặn `403` trên toàn bộ API `/api/battle-*`)*:

### 2.1. Công tắc Tổng & Cấu hình Luật (`ClassBattleConfig`)
- **Nút Thi đấu Học sinh (ĐANG BẬT / ĐANG KHÓA):** Lưu nhanh cờ `isEnabled` để mở hoặc khóa nút vào đấu trường bên ứng dụng học sinh.
- **Cấu hình giải đấu (Modal Box qua nút *Chỉnh sửa Cấu hình*):**
  - **Tên giải đấu lớp (`title`)**, **Giáo viên tổ chức (`teacherName`)**, **Bộ đề thi đấu (`questionSetId` → nạp `questionIds`)**.
  - **Thời gian trận (`timeLimitSeconds`):** tối thiểu 30 giây (mặc định 300s).
  - **Ngưỡng Combo 2 câu (`fastComboWindowSeconds`):** tối thiểu 5 giây (mặc định 15s).
  - **Số hạng Top X nhận thưởng (`topRewardCount`):** tối thiểu 1 (mặc định Top 3).
  - **Thưởng giải lao Top X (`breakRewardMinutes`):** số phút giải lao cộng thêm cho người chiến thắng.

### 2.2. Vòng đời Phòng Thi đấu (`lobby` → `playing` → `finished`)
1. **Tạo phòng (`POST /api/battle-rooms`):** Tạo phòng mới ở trạng thái `lobby` kèm `configSnapshot` tại thời điểm mở phòng.
2. **Phòng chờ (`lobby`):** Thêm học sinh của lớp vào phòng (`joinBattleRoom`), sau đó bấm **"Bắt đầu Trận đấu"** (`startBattleRoom`, thiết lập `startedAt` và `endsAt`).
3. **Đang thi đấu (`playing`):** Hiển thị bảng xếp hạng live, Nhật ký Sự kiện Realtime (tối đa 40 sự kiện), nút **"Mô phỏng lượt trả lời"** (`simulateBattleStep`) và nút **"Kết thúc & Trao giải"** (`finishBattleRoom`).
4. **Đã kết thúc (`finished`):** Hiển thị **Bảng Vinh Danh Kết Quả Chung Cuộc** (Top X) và cho phép bấm **Reset** (`resetBattleRoom`) về `lobby`.

---

## 3. Quy tắc & Ràng buộc Xử lý

1. **Phân quyền tổ chức (`requireRoles('master')`):** Tài khoản `teacher_lv1` và `teacher_lv2` bị ẩn tab trên giao diện và bị chặn `403 Forbidden` ở mọi route `/api/battle-configs/:classId` và `/api/battle-rooms*`.
2. **Quy tắc xếp hạng (`rankBattleParticipants`):** Sắp xếp theo `score` giảm dần → `durationSeconds` tăng dần → `correctCount` giảm dần; Top X (`rank <= topRewardCount`) nhận `rewardedBreakMinutes = config.breakRewardMinutes`.
3. **Cộng dồn Giờ Giải lao theo `expiredAt` khi kết thúc (`finishBattleRoom`):** Với mỗi thí sinh có `rewardedBreakMinutes > 0`, server cộng thêm `rewardedBreakMinutes * 60` giây vào mốc `expiredAt` thực tế (`computeBattleBreakRewardState()`) trong `student_break_states` (đồng thời kích hoạt đồng bộ Realtime cập nhật trạng thái giải lao ở Admin).
4. **Cơ chế Thẻ Kỹ năng (trong `simulate-step`):** Combo 2 câu nhanh mở Khiên (`+2`) hoặc tung 4 Debuff (`blur`, `frost`, `reverse`, `shake` hiệu lực 6 giây).

---

## 4. Hạn chế hiện tại & Hướng phát triển

- Bảng `class_battle_configs`, `battle_rooms`, `battle_participants`, `battle_events` hiện cập nhật sau mỗi thao tác API của Master (chưa đăng ký `supabase_realtime` riêng cho 4 bảng battle như 4 bảng bài tập/giải lao).

---

## 5. Nhật ký thay đổi

- **2026-12-16:** Cập nhật liên thông với cơ chế cộng dồn `expiredAt` và đồng bộ `student_break_states` realtime.
- **2026-12-12:** Giới hạn quyền tổ chức Thi đấu Realtime chỉ còn dành cho **Giáo viên Master (`master`)**; ẩn tab và chặn `403` đối với cả `teacher_lv1` và `teacher_lv2`.
- **2026-12-09 / 2026-12-02:** Cộng thưởng giải lao theo `expiredAt` máy chủ và tính điểm `số câu đúng × 10`.
- **2026-11-24 – 2026-11-20:** Lưu trực tiếp 4 bảng Supabase & tài liệu hóa đầy đủ vòng đời phòng thi đấu.
