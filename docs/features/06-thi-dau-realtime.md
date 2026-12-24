# Tính năng 06: Điều phối Thi đấu Realtime (Battle Arena)

**Trạng thái:** Đã hoàn thành (lưu trực tiếp Supabase `class_battle_configs`, `battle_rooms`, `battle_participants`, `battle_events`; chỉ dành cho `master`)  
**Cập nhật lần cuối:** 2026-12-24

---

## 1. Mã nguồn liên quan

| Lớp | File | Thành phần / Hàm chính |
|---|---|---|
| Frontend | `src/components/BattleControlView.tsx` | Chọn theo cấp **Trường › Lớp** (`#battle-school-select` › `#battle-class-select`), công tắc bật/tắt nút Thi đấu, thẻ tóm tắt & Modal Box chỉnh sửa cấu hình luật, bảng xếp hạng Live (kèm chấm **Trực tuyến / Mất kết nối**, nút **Loại** trong `lobby`, nhãn **`Đã xong · Đạt tối đa (+Xp)`** / **`Đã xong · Chờ xét thưởng`** khi `playing`), tự động gọi `api.evaluateBattleRoom()` và đăng ký Supabase Realtime Presence (`battle-presence:<roomId>`) & Nhật ký Sự kiện Realtime |
| Logic thuần | `src/utils/ic3Rules.ts` | `calculateIC3Score()`, `rankBattleParticipants()`, `computeBattleBreakRewardState()`, `formatDuration()`, `secondsToBattleMinutes()`, `battleMinutesToSeconds()`, `formatBattleTimeLimitMinutes()`, `buildBattleStandardBankLabel()`, `parseBattleStandardBankLabel()`, `isBattleRoomPlayingExpired()`, `findPlayingExpiredBattleRoomIds()`, `isBattleRoomExpiredForCleanup()`, `findExpiredBattleRoomIds()`, `findBlockingLobbyBattleRoom()`, `BATTLE_DISCONNECT_KICK_GRACE_MS`, `buildBattlePresenceChannelName()`, `extractOnlineStudentIdsFromPresenceState()`, `resolveBattleParticipantOnline()`, `findDisconnectedLobbyParticipants()`, `areAllBattleParticipantsFinished()`, `resolveBattleEarlyAwardEligibility()`, `findEarlyAwardEligibleParticipants()`, `buildEarlyBattleSubmissionRecord()`, `getNextBattleMatchRoundOnReset()`, `mergeBattleConfigPreservingMatchRound()`, `buildBattleTaskId()`, `buildBattleSubmissionRecordsForRoom()`, `extractBattleExamTasksForGradebook()`, `groupBattleSubmissionHistory()`, `mergeLiveActivityIntoDatabase()`, `isBattleSubmission()`, `isBattleTaskId()`, `getBattleSubmissionSnapshot()` |
| Kiểm thử | `src/utils/ic3Rules.test.ts` & `server/app.test.ts` & `src/utils/supabaseMappers.test.ts` | Unit test xếp hạng ưu tiên Điểm giảm dần → Thời gian tăng dần, trao thưởng Top X, chuyển đổi đơn vị phút, nhãn Bộ đề chuẩn, dọn phòng hết hạn, khóa phòng chờ trùng, hủy phòng chờ, chống ghi đè lịch sử `matchRound`, phát hiện/tự loại thí sinh mất kết nối ở `lobby` (Presence + `connected`), thưởng sớm điểm tối đa Top X chống cộng trùng + tự công bố khi HS cuối cùng hoàn thành, đồng bộ Realtime 4 bảng battle & tích hợp điểm/xếp loại riêng cho Bộ đề chuẩn |
| API Client | `src/utils/api.ts` | `saveBattleConfig`, `createBattleRoom`, `cleanupExpiredBattleRooms`, `joinBattleRoom`, `removeBattleParticipant`, `startBattleRoom`, `simulateBattleStep`, `evaluateBattleRoom`, `finishBattleRoom`, `resetBattleRoom`, `deleteBattleRoom` |
| Backend | `server/app.ts`, `server/supabaseStore.ts` & `server.ts` | Các route `/api/battle-configs/:classId` và `/api/battle-rooms*` (gồm `POST /api/battle-rooms/cleanup`, `POST /api/battle-rooms/:roomId/evaluate`, `DELETE /api/battle-rooms/:roomId`, `DELETE /api/battle-rooms/:roomId/participants/:studentId`, `requireRoles('master')`) ghi trực tiếp xuống 4 bảng thi đấu + `student_break_states` + `student_task_submissions` (cột `answers_snapshot` có sẵn gồm cờ `earlyAwarded`, không đổi lược đồ CSDL) và tự động đánh giá thưởng sớm / kết thúc khi HS cuối xong / dọn phòng hết hạn (kèm quét định kỳ 60 giây trên `server.ts`) |

---

## 2. Mô tả Nghiệp vụ & Giao diện

Tab **Thi đấu Realtime** là phòng điều khiển chỉ dành cho **Giáo viên Master (`master`)** tổ chức giải đấu tốc độ theo **chế độ làm bài `Thi thử (exam)`** cho **bất kỳ lớp nào trên tất cả các trường** trong hệ thống *(tài khoản **GV Giảng dạy `teacher_lv1`** và **GV Chuyên môn `teacher_lv2`** không thấy tab này và bị chặn `403` trên toàn bộ API `/api/battle-*`)*:

### 2.1. Công tắc Tổng & Cấu hình Luật (`ClassBattleConfig`)
- **Nút Thi đấu Học sinh (ĐANG BẬT / ĐANG KHÓA):** Lưu nhanh cờ `isEnabled` để mở hoặc khóa nút vào đấu trường bên ứng dụng học sinh.
- **Cấu hình giải đấu (Modal Box qua nút *Chỉnh sửa Cấu hình*):**
  - **Tên giải đấu lớp (`title`)**, **Giáo viên tổ chức (`teacherName`)**.
  - **Bộ đề thi đấu (2 lựa chọn dạng tab, không cần đổi lược đồ CSDL):**
    1. **`1. Bộ đề chuẩn`:** Chọn trực tiếp từ Ngân hàng câu hỏi đang bật (`active`) theo phân cấp **`Cấp độ › Nhóm kiến thức › Mã chuyên đề`** hoặc **`TỔNG HỢP`**. Lưu với `questionSetId: null`, `questionSetName: "Bộ đề chuẩn · LV1 › OT › OT1"`, `moduleFilter` và danh sách `questionIds` tương ứng. Khi chọn **mã chuyên đề cụ thể** (không phải `TỔNG HỢP`), kết quả trận đấu sẽ **tự động được tính vào bảng Quản lý điểm & Xếp loại** của lớp.
    2. **`2. Bộ đề GV tự tạo`:** Chọn từ danh sách `questionSets` do giáo viên tạo sẵn (vẫn lưu lịch sử nộp bài đầy đủ nhưng **không** tính vào Điểm & Xếp loại theo chuyên đề chuẩn).
  - **Thời gian trận (`phút`):** Giao diện nhập và hiển thị theo đơn vị **phút** (số nguyên `1` → `120` phút, mặc định `5 phút`); tầng lưu trữ CSDL (`time_limit_seconds`) vẫn giữ đơn vị giây (`battleMinutesToSeconds` / `secondsToBattleMinutes`).
  - **Ngưỡng Combo 2 câu (`fastComboWindowSeconds`):** tối thiểu 5 giây (mặc định 15s).
  - **Số hạng Top X nhận thưởng (`topRewardCount`):** tối thiểu 1 (mặc định Top 3).
  - **Thưởng giải lao Top X (`breakRewardMinutes`):** số phút giải lao cộng thêm cho người chiến thắng.

### 2.2. Vòng đời Phòng Thi đấu (`lobby` → `playing` → `finished`)
1. **Tạo phòng (`POST /api/battle-rooms`):** Dọn phòng hết hạn trước, sau đó tạo phòng mới ở trạng thái **`lobby` rỗng (`participants: []`, `events: []`)** kèm `configSnapshot` tại thời điểm mở phòng (không còn tự động nạp 3 học sinh mẫu như trước).
2. **Phòng chờ (`lobby`):** Học sinh của lớp tham gia vào phòng (`joinBattleRoom`), sau đó bấm **"Bắt đầu Trận đấu"** (`startBattleRoom`, thiết lập `startedAt` và `endsAt`, nhật ký ghi thời lượng theo phút).
3. **Đang thi đấu (`playing`):** Hiển thị **đồng hồ đếm ngược trực tiếp** (`data-testid="battle-room-countdown"`), bảng xếp hạng live, Nhật ký Sự kiện Realtime (tối đa 40 sự kiện), nút **"Mô phỏng lượt trả lời"** (`simulateBattleStep`) và nút **"Kết thúc & Trao giải"** (`finishBattleRoom`). Khi đếm ngược chạm `0:00`, client tự gọi `POST /api/battle-rooms/cleanup` và làm mới dữ liệu kèm thông báo Toast.
4. **Đã kết thúc (`finished`):** Lưu kết quả vào **`student_task_submissions`** (`task_id = "battle:<roomId>"`, `answers_snapshot.quizMode = 'exam'`), hiển thị **Bảng Vinh Danh Kết Quả Chung Cuộc** (Top X) và cho phép bấm **Reset** (`resetBattleRoom`) về `lobby`.

---

## 3. Quy tắc & Ràng buộc Xử lý

1. **Phân quyền tổ chức (`requireRoles('master')`):** Tài khoản `teacher_lv1` và `teacher_lv2` bị ẩn tab trên giao diện và bị chặn `403 Forbidden` ở mọi route `/api/battle-configs/:classId` và `/api/battle-rooms*`.
2. **Chế độ làm bài chuẩn hóa `Thi thử (exam)` & Lưu chung vào `Chi tiết Lịch sử Nộp bài`:**
   - Khi bấm **Kết thúc & Trao giải** (`finishBattleRoom`) **và** trước khi tự xóa phòng `playing`/`finished` hết hạn có thí sinh (`cleanupExpiredBattleRooms`), máy chủ ghi kết quả từng học sinh vào bảng `student_task_submissions` bằng **ID xác định theo `(roomId, studentId)`** (`buildBattleSubmissionId()` → `ensureSupabaseUuid()` + `onConflict: 'id'`) để **không bao giờ trùng dòng**.
   - Metadata trận lưu ở cột `answers_snapshot` sẵn có (`BattleSubmissionSnapshot`: `source: 'battle_realtime'`, `quizMode: 'exam'`, `roomId`, `rank`, `rewardedBreakMinutes`, `standardBank`, `questionIds`).
   - Trên bảng **Chi tiết Lịch sử Nộp bài** (`ClassTasksView.tsx`), các dòng thi đấu hiển thị nhãn **`Thi đấu · Thi thử`** (kèm hạng `#X` ở chế độ tất cả lượt nộp) thay vì nhãn `Đã xóa`.
3. **Tính `Điểm & Xếp loại` tự động cho Bộ đề chuẩn (`extractBattleExamTasksForGradebook`):**
   - `buildClassStudentGradebookReport()` tự gộp thêm các nhiệm vụ `exam` ảo từ những trận thi đấu có `standardBank` (và không phải `TỔNG HỢP`), đưa thẳng vào cột chuyên đề tương ứng (VD: `LV1-OT1`) cùng với các nhiệm vụ Thi thử thường.
   - Các trận dùng **Bộ đề GV tự tạo** hoặc **`TỔNG HỢP`** vẫn được lưu đầy đủ trong **Chi tiết Lịch sử Nộp bài** nhưng không làm lệch cột điểm chuyên đề.
4. **Quy tắc xếp hạng (`rankBattleParticipants`):** Sắp xếp theo `score` giảm dần → `durationSeconds` tăng dần → `correctCount` giảm dần; Top X (`rank <= topRewardCount`) nhận `rewardedBreakMinutes = config.breakRewardMinutes`.
5. **Cộng dồn Giờ Giải lao theo `expiredAt` khi kết thúc (`finishBattleRoom`):** Với mỗi thí sinh có `rewardedBreakMinutes > 0`, server cộng thêm `rewardedBreakMinutes * 60` giây vào mốc `expiredAt` thực tế (`computeBattleBreakRewardState()`) trong `student_break_states` (đồng thời kích hoạt đồng bộ Realtime cập nhật trạng thái giải lao ở Admin).
6. **Tự động kết thúc phòng hết giờ & dọn phòng không dùng (`isBattleRoomPlayingExpired` / `findPlayingExpiredBattleRoomIds` & `isBattleRoomExpiredForCleanup` / `findExpiredBattleRoomIds`):**
   - **Phòng `playing` hết giờ (`now >= endsAt` hoặc `startedAt + timeLimitSeconds`):** Tự động chuyển sang **`finished`** (idempotent — chống cộng trùng thưởng bằng cập nhật điều kiện trên Supabase), trao thưởng giải lao Top X, lưu kết quả vào `student_task_submissions`, và **giữ lại bảng vinh danh 1 ngày** trước khi xóa.
   - **Phòng `finished`:** Giữ lại **1 ngày (24 giờ)** (`BATTLE_FINISHED_CLEANUP_GRACE_MS`) sau `finishedAt` rồi tự xóa *(kết quả đã lưu lâu dài trong `student_task_submissions` và hiển thị ngay ở mục **Lịch sử Kết quả Thi đấu** trong tab Thi đấu Realtime)*.
   - **Phòng `lobby`:** Nếu mở chờ không sử dụng quá **1 ngày (24 giờ)** (`BATTLE_LOBBY_IDLE_CLEANUP_MS`) sẽ tự xóa.
   - **An toàn dữ liệu:** Trên Supabase, `finish` dùng cập nhật điều kiện nguyên tử (`neq('status', 'finished')`) để không bao giờ cộng thưởng Top X 2 lần khi bấm đúp hoặc đua lệnh; khi dọn phòng `finished`, nếu bước lưu kết quả dự phòng gặp lỗi thì phòng đó **không bị xóa**.
   - **Các điểm kích hoạt:** `GET /api/bootstrap`, `POST /api/battle-rooms`, `POST /api/battle-rooms/cleanup`, vòng quét nền mỗi **60 giây** trên `server.ts`, và đồng hồ đếm ngược tự kích hoạt trên `BattleControlView.tsx`.
7. **Lịch sử Kết quả Thi đấu ngay trong tab Thi đấu Realtime (`groupBattleSubmissionHistory`):** Đọc trực tiếp từ `db.submissions` (`source: 'battle_realtime'`), gom theo từng trận đấu mới nhất trước, mở sẵn trận gần nhất và hiển thị bảng xếp hạng đầy đủ (Hạng, Học sinh, Đúng/Tổng, Điểm, Thời gian, Giải lao thưởng, Kết quả, kèm nhãn `Tính Điểm & Xếp loại` khi dùng Bộ đề chuẩn).
8. **Giới hạn 1 phòng chờ chưa bắt đầu trong mỗi lớp (`findBlockingLobbyBattleRoom`):**
   - Trong cùng 1 lớp, nếu đang có phòng ở trạng thái **`lobby`** (mở nhưng chưa bắt đầu): **khóa tạo thêm phòng mới** (`409 Conflict` ở API cả Local & Supabase, khóa nút **Tạo Phòng mới** kèm gợi ý màu hổ phách trên UI) và **chặn `Reset`** phòng khác về `lobby` (`409 Conflict`).
   - Khi phòng hiện tại đang ở trạng thái **`playing`** (đang thi đấu) hoặc **`finished`**: **được phép tạo thêm phòng mới**. Khi lớp có từ 2 phòng trở lên, giao diện hiển thị thanh chuyển đổi **Phòng trong lớp (`battle-room-switcher`)** để điều khiển song song từng phòng (kèm đồng hồ đếm ngược và sĩ số).
9. **Hủy phòng chờ (`DELETE /api/battle-rooms/:roomId`), xác nhận `Reset` & chống ghi đè lịch sử trận cũ (`matchRound`):**
   - Giáo viên Master có nút **Hủy phòng chờ** (có hộp thoại xác nhận) cho mọi phòng đang ở trạng thái **`lobby`** để xóa ngay khi mở nhầm và mở khóa lại nút **Tạo Phòng mới**. Máy chủ trả `409 Conflict` nếu gọi xóa phòng đang `playing` hoặc `finished`.
   - Nút **Reset** luôn mở hộp thoại xác nhận riêng (cảnh báo rõ khi phòng đang `playing` sẽ xóa tiến độ đang đấu, khi `finished` sẽ mở **Lượt mới** mà vẫn giữ nguyên kết quả lượt cũ).
   - Khi `Reset` một phòng đã `finished`, hệ thống tự tăng `configSnapshot.matchRound` (`getNextBattleMatchRoundOnReset()`) để lượt đấu mới lưu dưới `task_id = "battle:<roomId>:r<N>"` (tiêu đề kèm `(Lượt N)`), đảm bảo **không bao giờ ghi đè** kết quả trận trước trong `student_task_submissions` và **Lịch sử Kết quả Thi đấu**. Khi giáo viên chỉnh sửa cấu hình trong lúc phòng `lobby` này chưa bắt đầu (`PUT /api/battle-configs/:classId`), máy chủ giữ nguyên `matchRound` hiện có qua `mergeBattleConfigPreservingMatchRound()`.
10. **Cơ chế Thẻ Kỹ năng (trong `simulate-step`):** Combo 2 câu nhanh mở Khiên (`+2`) hoặc tung 4 Debuff (`blur`, `frost`, `reverse`, `shake` hiệu lực 6 giây).
11. **Phát hiện & Tự động loại thí sinh mất kết nối khỏi Phòng chờ (`lobby`):**
    - Admin lắng nghe kênh Supabase Realtime Presence **`battle-presence:<roomId>`** (dùng chung với App Học sinh) và đọc cột có sẵn `battle_participants.connected` (không cần migration SQL).
    - Cạnh tên mỗi học sinh trong bảng phòng đấu hiển thị trạng thái **`Trực tuyến`** (chấm xanh ngọc) hoặc **`Mất kết nối`** (chấm hổ phách) qua `resolveBattleParticipantOnline()`.
    - **Chỉ khi phòng ở `lobby`:** nếu `connected === false` → tự động gọi `DELETE /api/battle-rooms/:roomId/participants/:studentId?reason=disconnected` **ngay lập tức**; nếu học sinh đã từng hiện trên Presence (`seenInPresenceIds`) rồi rời kênh → chờ ngưỡng ân hạn **8 giây** (`BATTLE_DISCONNECT_KICK_GRACE_MS`, tránh loại nhầm khi học sinh bấm `F5`) rồi mới tự động loại. Học sinh do giáo viên thêm thủ công để mô phỏng (chưa từng hiện trên Presence và `connected === true`) sẽ **không** bị tự động loại.
    - **Khi phòng đang `playing` hoặc `finished`:** **tuyệt đối không tự động loại** (giữ nguyên điểm/tiến độ; API trả `409 Conflict`).
    - Trong `lobby`, giáo viên Master có thêm nút **`Loại`** thủ công trên từng dòng thí sinh (`data-testid="battle-kick-participant-btn"`).
12. **Thưởng giải lao sớm khi đạt điểm tối đa Top X & Tự động công bố khi HS cuối cùng hoàn thành (không cần migration SQL):**
    - **Trong lúc phòng vẫn đang `playing` (còn thí sinh khác chưa xong):**
      - Thí sinh đạt **điểm tối đa** (`correctCount >= totalQuestions && score >= totalQuestions * 10`, với `totalQuestions > 0`) **và** có thứ hạng 1-based trong nhóm đã `finished` đạt điểm tối đa (sắp theo `durationSeconds` tăng dần → `finishedAt` tăng dần → `studentId` tăng dần) nằm trong **`<= topRewardCount`** → `resolveBattleEarlyAwardEligibility()` / `findEarlyAwardEligibleParticipants()` xác nhận **chắc chắn Top X**, backend tự động ghi bản ghi `student_task_submissions` (ID xác định theo `roomId + studentId + matchRound`, gắn `answers_snapshot.earlyAwarded = true` & `rewardedBreakMinutes`), cộng thưởng giờ giải lao vào `student_break_states` đúng 1 lần và ghi log `battle_events` (`type: 'finish'`). Trên bảng Live hiển thị nhãn xanh ngọc **`Đã xong · Đạt tối đa (+Xp)`** (`data-testid="battle-participant-finish-state-${studentId}"`).
      - Thí sinh chưa đạt điểm tối đa (hoặc đạt tối đa nhưng đã ngoài Top X) → chỉ ghi nhận/hiển thị điểm cá nhân, **chưa cộng giải lao**, bảng Live hiển thị nhãn hổ phách **`Đã xong · Chờ xét thưởng`**.
    - **Chống cộng trùng tuyệt đối (`earlyAwarded` + khóa `23505`):** Trên Supabase, `grantEarlyBattleRewardsOnSupabase()` thực hiện `.insert()` nguyên tử bản ghi `student_task_submissions` **trước** khi cộng `student_break_states` (bỏ qua nếu gặp mã trùng `23505`). Khi phòng kết thúc (`finishBattleRoomLocal` / `finishBattleRoomInternalOnSupabase`), hệ thống đọc danh sách `earlyAwardedStudentIds` để **giữ nguyên `earlyAwarded: true` / `rewardedBreakMinutes`** và **không cộng thưởng lại**.
    - **Tự động công bố kết quả cho cả phòng khi học sinh cuối cùng hoàn thành:** Khi `areAllBattleParticipantsFinished()` trả `true`, máy chủ tự động gọi `finishBattleRoomLocal()` / `finishBattleRoomInternalOnSupabase()` để chuyển `status` sang `'finished'`, lưu `ranked_results`, phát thưởng cho phần thí sinh Top X còn lại và đồng bộ Realtime xuống toàn bộ học sinh mà giáo viên không cần bấm nút **Kết thúc & Trao giải**.
    - **Các điểm kích hoạt tự động:** `POST /api/battle-rooms/:roomId/simulate-step`, endpoint `POST /api/battle-rooms/:roomId/evaluate` (`requireRoles('master')`, được `BattleControlView.tsx` tự gọi qua `api.evaluateBattleRoom()` và dedupe theo `evaluatedSignaturesRef` mỗi khi có thay đổi qua Realtime), và ngay bên trong `cleanupExpiredBattleRoomsLocal` / `cleanupExpiredBattleRoomsOnSupabase` (chạy trên `bootstrap`, `create`, `cleanup` và vòng quét nền 60 giây của `server.ts`).
    - **Hợp đồng `duration_seconds` với App Học sinh:** App Học sinh phải tính `duration_seconds` từ mốc chung `started_at` của phòng (`Math.max(0, Math.floor((finishedAtMs - startedAtMs) / 1000))`) để đảm bảo thứ tự hoàn thành điểm tối đa luôn chính xác tuyệt đối, và **không tự cộng `student_break_states` trực tiếp** từ phía client.

---

## 4. Đồng bộ Realtime & Lưu ý Vận hành

- **Supabase Realtime (`SUPABASE_SCHEMA_SQL` Section 8):** Đã bật `REPLICA IDENTITY FULL` và đăng ký đủ **4 bảng thi đấu** (`class_battle_configs`, `battle_rooms`, `battle_participants`, `battle_events`) vào publication `supabase_realtime`. *(Với dự án Supabase đã tạo trước đó, chạy lại Section 8 SQL một lần trong Supabase SQL Editor để kích hoạt phát sự kiện trực tiếp từ App Học sinh).*
- **Admin Live Sync (`src/App.tsx` + `GET /api/live-activity`):** Tài khoản `master` tự đăng ký lắng nghe `postgres_changes` trên cả 4 bảng thi đấu (kèm fallback SSE `event: battle` ở chế độ Local DB) và hợp nhất âm thầm qua `mergeLiveActivityIntoDatabase()` — không ghi đè bản nháp khi đang mở Modal **Chỉnh sửa Cấu hình**, và tài khoản `teacher_lv1` / `teacher_lv2` không nhận dữ liệu battle qua `/api/live-activity`. Khi có nhiều sự kiện Realtime đến đồng thời lúc đang đồng bộ dở, `syncLiveActivity` tự xếp hàng chạy thêm 1 lượt đồng bộ bù (`liveSyncPendingRef`) để **không bị rớt sự kiện**.
- **Supabase Realtime Presence (`battle-presence:<roomId>`):** App Học sinh cần tham gia kênh `battle-presence:<roomId>` và gọi `track({ student_id, room_id, student_code })` khi vào phòng để Admin nhận biết chính xác trường hợp đóng trình duyệt / mất mạng đột ngột.

---

## 5. Nhật ký thay đổi

- **2026-12-24 (Thưởng giải lao sớm khi đạt điểm tối đa Top X & Tự động công bố khi HS cuối cùng xong):**
  - Bổ sung `earlyAwarded?: boolean` vào `BattleSubmissionSnapshot` (`src/types/ic3.ts`) và giữ cờ này khi lưu lại lúc kết thúc trận (`getBattleSubmissionSnapshot()`, `buildBattleSubmissionRecordsForRoom()`).
  - Bổ sung 4 hàm thuần trong `src/utils/ic3Rules.ts`: `areAllBattleParticipantsFinished()`, `resolveBattleEarlyAwardEligibility()`, `findEarlyAwardEligibleParticipants()` và `buildEarlyBattleSubmissionRecord()`.
  - Bổ sung `evaluateBattleRoomProgressLocal()` / `grantEarlyBattleRewardsLocal()` (`server/app.ts`), `evaluateBattleRoomProgressOnSupabase()` / `grantEarlyBattleRewardsOnSupabase()` (`server/supabaseStore.ts` với khóa `.insert()` nguyên tử mã `23505`), endpoint `POST /api/battle-rooms/:roomId/evaluate` (`requireRoles('master')`), và `api.evaluateBattleRoom()` (`src/utils/api.ts`).
  - Tự động kích hoạt đánh giá khi `simulate-step`, khi quét nền 60s / `cleanup` / `bootstrap` / `create`, và tự động gọi từ `BattleControlView.tsx` (kèm dedupe `evaluatedSignaturesRef` và nhãn **`Đã xong · Đạt tối đa (+Xp)`** / **`Đã xong · Chờ xét thưởng`**).
  - Khi kết thúc trận (`finishBattleRoomLocal` / `finishBattleRoomInternalOnSupabase`), tự động bỏ qua cộng thưởng lại cho các học sinh đã có cờ `earlyAwarded` / `rewardedBreakMinutes > 0`.
  - Bổ sung unit test trong `src/utils/ic3Rules.test.ts` và integration test trong `server/app.test.ts`.
- **2026-12-22 (Tự động loại học sinh Mất kết nối khỏi Phòng chờ + Realtime Presence + sửa rớt sự kiện đồng bộ):**
  - Bổ sung hàm thuần `BATTLE_DISCONNECT_KICK_GRACE_MS` (`8_000` ms), `buildBattlePresenceChannelName()`, `extractOnlineStudentIdsFromPresenceState()`, `resolveBattleParticipantOnline()`, và `findDisconnectedLobbyParticipants()` trong `src/utils/ic3Rules.ts`.
  - Bổ sung API `DELETE /api/battle-rooms/:roomId/participants/:studentId` (`requireRoles('master')`, hỗ trợ `?reason=disconnected|manual`, trả `409` nếu phòng không ở `lobby`, idempotent `removed: false` nếu đã xóa, ghi log `battle_events` với `type: 'join'`) trên cả Local DB (`server/app.ts`) và Supabase (`removeBattleParticipantFromLobbyOnSupabase()` trong `server/supabaseStore.ts`), cùng client helper `api.removeBattleParticipant()`.
  - `BattleControlView.tsx` đăng ký kênh Presence **`battle-presence:<roomId>`** (chia sẻ `realtimeConfig` từ `App.tsx`), hiển thị nhãn **Trực tuyến / Mất kết nối**, nút **Loại** thủ công trong `lobby`, và tự động loại thí sinh `lobby` mất kết nối (ngay lập tức khi `connected === false`, hoặc sau 8s khi rời kênh Presence).
  - Sửa `syncLiveActivity` trong `src/App.tsx` với `liveSyncPendingRef` / `liveSyncPendingNotifyRef` để xếp hàng chạy đồng bộ bù thay vì bỏ qua sự kiện Realtime đến đồng thời, và memoize `silentSyncLiveActivity`.
- **2026-12-21 (Sửa `simulate-step` khi tất cả thí sinh hoàn thành sớm):**
  - Khi mọi thí sinh đều `finished = true` trong `simulate-step`, hệ thống gọi thẳng `finishBattleRoomLocal()` / `finishBattleRoomInternalOnSupabase()` (`allCompleted: true`) để lưu ngay kết quả vào `student_task_submissions`, trao thưởng giải lao Top X đúng 1 lần và phát SSE `event: activity` (chế độ Local) thay vì chỉ đổi trạng thái `finished`.
- **2026-12-21 (Vá cụm 1+2+3: chống cộng trùng thưởng, tự kết thúc phòng hết giờ & Reset sạch tiến độ phụ):**
  - Chặn cộng trùng giờ giải lao khi kết thúc trận (`finishBattleRoomLocal` bỏ qua nếu phòng đã `finished`; `finishBattleRoomOnSupabase` kiểm tra + claim nguyên tử `.neq('status', 'finished')`).
  - Tách `isBattleRoomPlayingExpired()` / `findPlayingExpiredBattleRoomIds()` khỏi `isBattleRoomExpiredForCleanup()`: phòng `playing` hết giờ được tự động **kết thúc (`finished`) + trao thưởng Top X + lưu lịch sử + giữ bảng vinh danh 1 ngày** thay vì xóa ngay.
  - Bổ sung xóa `currentPairCount = 0`, `currentPairElapsedSeconds = 0` (cả Local & Supabase) và `answers: {}` (Supabase `battle_participants`) khi bấm **Reset** phòng.
- **2026-12-21 (Giữ nguyên `matchRound` khi sửa cấu hình phòng `lobby` đang chờ):**
  - Bổ sung hàm thuần `mergeBattleConfigPreservingMatchRound()` (`src/utils/ic3Rules.ts`) và áp dụng cho `PUT /api/battle-configs/:classId` (`server/app.ts`) lẫn `saveBattleConfigOnSupabase()` (`server/supabaseStore.ts`) để việc chỉnh sửa cấu hình trong lúc phòng chờ (đã Reset từ trận `finished`) chưa bắt đầu vẫn đồng bộ cấu hình mới mà không làm mất `configSnapshot.matchRound`.
- **2026-12-21 (Bật đồng bộ Realtime cho 4 bảng Thi đấu — mục 3):**
  - Bổ sung `REPLICA IDENTITY FULL` và đăng ký `class_battle_configs`, `battle_rooms`, `battle_participants`, `battle_events` vào `supabase_realtime` trong Section 8 của `SUPABASE_SCHEMA_SQL` (`src/data/seedData.ts`).
  - Mở rộng `fetchLiveActivityFromSupabase()` / `GET /api/live-activity` trả thêm `battleConfigs` + `battleRooms` riêng cho vai trò `master` (ẩn với `teacher_lv1`/`teacher_lv2`).
  - Phát tín hiệu SSE `event: battle` trên mọi route ghi battle local (`server/app.ts`), bổ sung hàm thuần `mergeLiveActivityIntoDatabase()` (`ic3Rules.ts`), đăng ký listener 4 bảng battle trong `src/App.tsx`, và giữ nguyên bản nháp cấu hình khi Modal **Chỉnh sửa Cấu hình** đang mở (`BattleControlView.tsx`).
- **2026-12-20 (Nút Hủy phòng chờ, hộp thoại xác nhận Reset & chống ghi đè lịch sử khi tái sử dụng phòng `finished`):**
  - Bổ sung `DELETE /api/battle-rooms/:roomId` (cả Local & Supabase, chỉ `master`, trả `409` nếu phòng không ở trạng thái `lobby`), nút **Hủy phòng chờ** + Modal xác nhận trong `BattleControlView.tsx`.
  - Bổ sung Modal xác nhận khi bấm **Reset** (cảnh báo theo từng trạng thái `lobby` / `playing` / `finished`).
  - Bổ sung `matchRound` tùy chọn trong `configSnapshot` / `BattleSubmissionSnapshot` cùng `getNextBattleMatchRoundOnReset()` & `buildBattleTaskId()` để khi Reset phòng đã `finished`, lượt đấu tiếp theo lưu thành bản ghi riêng (`battle:<roomId>:r2`, `(Lượt 2)`) mà không ghi đè trận cũ (giữ nguyên tương thích ngược cho `matchRound = 1`).
- **2026-12-20 (Chặn tạo trùng phòng chờ chưa bắt đầu & cho phép mở thêm phòng khi phòng cũ đang thi đấu):**
  - Bổ sung `findBlockingLobbyBattleRoom()` (`ic3Rules.ts`), chặn `409 Conflict` ở `POST /api/battle-rooms` và `POST /api/battle-rooms/:roomId/reset` (cả Local & Supabase) nếu cùng lớp đang có phòng `lobby` chưa bắt đầu; khi phòng cũ đã sang `playing` hoặc `finished` vẫn cho phép tạo phòng mới.
  - Bổ sung `selectedRoomId`, khóa nút **Tạo Phòng mới** / **Reset** kèm dải nhắc ngắn khi có phòng chờ, và thanh chuyển đổi **Phòng trong lớp** (`data-testid="battle-room-switcher"`) trong `BattleControlView.tsx` khi lớp có từ 2 phòng trở lên.
- **2026-12-20 (Đặt thời hạn tự xóa phòng không dùng là 1 ngày & thêm bảng Lịch sử Kết quả Thi đấu ngay trong tab Thi đấu Realtime):**
  - Cập nhật `BATTLE_LOBBY_IDLE_CLEANUP_MS` và `BATTLE_FINISHED_CLEANUP_GRACE_MS` lên **`24 giờ (1 ngày)`**.
  - Bổ sung hàm thuần `groupBattleSubmissionHistory()` (`ic3Rules.ts`) và khối **Lịch sử Kết quả Thi đấu** ngay trong `BattleControlView.tsx`, đọc trực tiếp từ `student_task_submissions` nên vẫn xem lại được đầy đủ các trận đã đấu sau khi phòng cũ bị dọn dẹp.
- **2026-12-20 (Thống nhất chế độ `Thi thử`, lưu chung vào Chi tiết Lịch sử Nộp bài & tính `Điểm & Xếp loại` khi dùng Bộ đề chuẩn):**
  - Chuẩn hóa **Thi đấu Realtime** dùng chế độ làm bài **`Thi thử (exam)`**; ánh xạ thêm cột sẵn có `answers_snapshot` (`BattleSubmissionSnapshot`) trên `student_task_submissions` mà không cần migration SQL.
  - Tự động lưu kết quả thi đấu (ID xác định theo `roomId + studentId`, chống trùng lặp) vào `student_task_submissions` khi bấm **Kết thúc & Trao giải** và **trước khi** máy chủ tự xóa phòng `playing`/`finished` hết hạn.
  - Gắn nhãn **`Thi đấu · Thi thử`** (kèm hạng `#X`) trong **Chi tiết Lịch sử Nộp bài** (`ClassTasksView.tsx`), đồng thời bổ sung `extractBattleExamTasksForGradebook()` để các trận dùng **Bộ đề chuẩn** (từng mã chuyên đề, trừ `TỔNG HỢP`) tự động tính vào **Quản lý điểm & Xếp loại**.
- **2026-12-20 (Bộ đề chuẩn, đơn vị phút, bỏ tự nạp 3 HS & tự động xóa phòng hết hạn):**
  - Bổ sung 2 lựa chọn nguồn câu hỏi trong Modal cấu hình Thi đấu: **`1. Bộ đề chuẩn`** (lọc từ Ngân hàng câu hỏi đang active theo `Cấp độ › Nhóm › Mã chuyên đề` hoặc `TỔNG HỢP`) và **`2. Bộ đề GV tự tạo`** (`questionSets`), không cần đổi lược đồ CSDL.
  - Đổi **Thời gian trận** trên giao diện, thẻ tóm tắt và sự kiện bắt đầu trận từ giây sang **phút** (giữ nguyên cột `time_limit_seconds` trong CSDL).
  - Gỡ bỏ đoạn mã mẫu tự nạp 3 học sinh đầu lớp khi tạo phòng mới (`server/app.ts` & `server/supabaseStore.ts`) để phòng `lobby` mới luôn bắt đầu rỗng (`participants: []`).
  - Bổ sung cơ chế tự động xóa phòng hết hạn / không dùng (`POST /api/battle-rooms/cleanup`, chạy kèm `GET /api/bootstrap`, `POST /api/battle-rooms`, quét nền 60s trong `server.ts`, và đồng hồ đếm ngược tự kích hoạt trên `BattleControlView.tsx`).
- **2026-12-20:** Chuyển thanh chọn lớp đơn lẻ sang chọn phân cấp **`Chọn trường › Chọn lớp`** (`#battle-school-select` › `#battle-class-select`), đồng bộ với tab Giao Bài tập Lớp và tự vô hiệu hóa nút bật/tắt hoặc tạo phòng khi trường chưa có lớp.
- **2026-12-16:** Cập nhật liên thông với cơ chế cộng dồn `expiredAt` và đồng bộ `student_break_states` realtime.
- **2026-12-12:** Giới hạn quyền tổ chức Thi đấu Realtime chỉ còn dành cho **Giáo viên Master (`master`)**; ẩn tab và chặn `403` đối với cả `teacher_lv1` và `teacher_lv2`.
- **2026-12-09 / 2026-12-02:** Cộng thưởng giải lao theo `expiredAt` máy chủ và tính điểm `số câu đúng × 10`.
- **2026-11-24 – 2026-11-20:** Lưu trực tiếp 4 bảng Supabase & tài liệu hóa đầy đủ vòng đời phòng thi đấu.
