# Quy tắc Bắt buộc Dành cho AI khi Làm việc trên Dự án IC3 Master Admin

> **Áp dụng cho mọi phiên làm việc (chat mới, tiếp nối sau compaction, hoặc tự động hóa):**

1. **Không phụ thuộc vào lịch sử chat (`No Chat-History Dependency`):**
   - AI **không cần và không được giả định** từ lịch sử chat cũ để hiểu ngữ cảnh kiến trúc, nghiệp vụ, giao diện, API hay lược đồ CSDL của ứng dụng.
   - Bất cứ khi nào chưa rõ hoặc trước khi sửa/mở rộng một phân hệ, **phải đọc tài liệu trong thư mục `/docs/`** trước:
     - Bắt đầu tại `/docs/README.md` (tổng quan cấu trúc mã nguồn, mục lục tính năng & quy ước).
     - Kiểm tra `/docs/00-kien-truc-va-du-lieu.md` (kiến trúc Serverless/Express, 17 bảng Supabase, Realtime, REST API, hợp đồng tích hợp App Học sinh).
     - Tra cứu `/docs/types-ic3.md`, `/docs/App.md`, `/docs/server-app.md` và file tính năng chi tiết tương ứng trong `/docs/features/01-*.md` đến `08-*.md`.

2. **Bắt buộc cập nhật `/docs/` sau MỌI thay đổi (`Living Documentation Contract`):**
   - Ngay sau khi thực hiện **bất kỳ thay đổi nào** về tính năng, giao diện (UI/bố cục), luồng nghiệp vụ, kiểu dữ liệu (`src/types/ic3.ts`), logic thuần (`src/utils/ic3Rules.ts`, `ic3Excel.ts`), API (`server/app.ts`, `src/utils/api.ts`), lược đồ/Realtime/RPC Supabase (`src/data/seedData.ts`, `server/supabaseStore.ts`), biến môi trường (`.env.example`) hoặc bài kiểm thử:
   - **Bắt buộc** rà soát và cập nhật đầy đủ các tài liệu tương ứng trong `/docs/` (`README.md`, `00-kien-truc-va-du-lieu.md`, `App.md` / `server-app.md` / `types-ic3.md`, và `features/0X-*.md`) trước khi kết thúc phản hồi.
   - Không để tài liệu trong `/docs/` lệch pha với mã nguồn thực tế.

3. **Kiểm chứng & An toàn Dữ liệu:**
   - Khi cập nhật tài liệu, luôn đối chiếu đúng tên file, endpoint, tên bảng/cột và số lượng test thực tế trong mã nguồn.
   - Không sửa hoặc ghi dữ liệu thử nghiệm vào Supabase production của người dùng khi chạy kiểm thử cục bộ.
