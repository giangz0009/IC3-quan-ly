# Tính năng 04: Ngân hàng Câu hỏi 4 tầng & Bộ đề Luyện/Thi đấu

**Trạng thái:** Đã hoàn thành (6 dạng câu hỏi + **Hotspot nhiều vùng đúng** + ảnh minh họa tùy chọn + **Gạch dưới `<u>` Prompt** + **Giải thích đáp án kiểu Word (`B/I/U`, danh sách `<ul>`/`<ol>`, paste giữ định dạng, ảnh Storage xen kẽ)** + **bật/tắt 3 tầng `is_enabled`** + **Tạo Bộ đề ngẫu nhiên** + **Gộp Bộ đề cùng Level** + **bộ lọc active-only khi tạo Bộ đề**; engine Nhập/Xuất Excel/JSON/CSV tạm ẩn trên UI qua cờ `SHOW_QUESTION_BANK_IMPORT_EXPORT = false`)  
**Cập nhật lần cuối:** 2026-12-16

---

## 1. Mã nguồn liên quan

| Lớp | File | Thành phần / Hàm chính |
|---|---|---|
| Frontend | `src/components/QuestionBankView.tsx` | Luồng drill-down 4 bước (`Mô-đun` → `Nhóm` → `Phần` → `Câu hỏi`), thanh tìm kiếm từ khóa xuyên suốt Bước 1–3 (`#qb-keyword-search`), công tắc `role="switch"` bật/tắt `isEnabled` 3 tầng + nút `Bật tất cả` / `Tắt tất cả` phần, nút **`Tạo bộ đề ngẫu nhiên`** & nút **`Gộp Bộ đề`** (`data-testid="open-combine-sets-btn"`), sub-tab `Bộ đề Luyện & Thi đấu` (chỉ hiển thị câu hỏi/phần **đang active** khi tạo Bộ đề mới), hiển thị `PromptContent` + `ExplanationContent` + `tips`, chọn nhiều & xóa hàng loạt |
| Frontend | `src/components/QuestionSearchResults.tsx` | Hiển thị kết quả tìm kiếm câu hỏi theo từ khóa trong nội dung hoặc đáp án (gồm `PromptContent`, `ExplanationContent`, `tips`, nút `Mở phần <CODE>` & `Sửa`) |
| Frontend | `src/components/RandomQuestionSetModal.tsx` | Modal **Tạo bộ đề ngẫu nhiên** từ Mô-đun, Nhóm và Phần kiến thức đang ở trạng thái bật (`isEnabled !== false`) |
| Frontend | `src/components/CombineQuestionSetsModal.tsx` | Modal **Gộp Bộ đề trong cùng Level** cho phép chọn Level (chỉ lấy các Mô-đun/Nhóm/Phần đang active, VD: `OT1 + OT2` trong `LV1`), chọn chế độ **Lấy tất cả** hoặc **Chọn ngẫu nhiên N câu**, xem trước & tự đặt tên bộ đề gộp |
| Frontend | `src/components/QuestionEditorModal.tsx` | Modal soạn/sửa 6 dạng câu hỏi; `PromptUnderlineEditor` (`<u>`); ảnh minh họa tùy chọn cho 5 dạng; Hotspot nhiều vùng; `ExplanationRichEditor` kiểu Word (thu gọn mặc định khi trống, dán ảnh `blob:` tải lên Storage khi bấm Lưu, đổi/xóa ảnh Storage tức thì); trường `tips` lưu/xóa chính xác |
| Frontend | `src/components/PromptUnderlineEditor.tsx` & `PromptContent.tsx` | Trình soạn thảo gạch dưới từ/dòng nhấn mạnh (`Ctrl+U` / nút `Gạch dưới`) và render JSX an toàn |
| Frontend | `src/components/ExplanationRichEditor.tsx` & `ExplanationContent.tsx` | Trình soạn thảo giải thích kiểu Word (`B`, `I`, `U`, `<ul>`/`<ol>`, giữ định dạng khi paste từ Word/Docs/web, chèn/dán ảnh tại con trỏ) và render JSX an toàn (thu gọn khi dài kèm `Xem thêm` / `Thu gọn`) |
| Frontend | `src/components/HotspotCanvas.tsx` | Vẽ/chọn 1 hoặc nhiều vùng đáp án đúng theo tỷ lệ `%` (`targets`) |
| Logic thuần | `src/utils/ic3Rules.ts` & `src/utils/ic3Excel.ts` | Nhóm hàm Prompt/Explanation rich text (`convertClipboardHtmlToExplanation`, `buildExplanationInsertHtml`, `sanitizePromptContent`, `sanitizeExplanationContent`), Storage (`filterUnreferencedStoragePaths`, `diffRemovedExplanationStorageUrls`), Active-only & Gộp bộ đề (`getActiveQuestionSetFilterOptions`, `getQuestionSetFilterQuestions`, `buildQuestionSetAutoTitle`, `getCombineCandidatePartsByLevel`, `mergeKnowledgePartsWithinLevel`, `buildCombinedQuestionSetAutoTitle`), Random set, 6-type grading & Excel/CSV engine |
| Backend | `server/app.ts` & `server/supabaseStore.ts` | `/api/modules*`, `/api/knowledge-categories*`, `/api/knowledge-parts*` (`batch-readiness`), `/api/questions*` (`reorder`, `batch-delete`), `/api/question-sets*`, `/api/storage/hotspot-upload`, `POST /api/storage/hotspot-delete`, `/api/question-bank/import-remote` |

---

## 2. Mô tả Nghiệp vụ & Giao diện

### 2.1. Luồng Quản lý Phân cấp 4 bước & Thanh Tìm kiếm Từ khóa
- **Bước 1 (Mô-đun / Level), Bước 2 (Nhóm kiến thức), Bước 3 (Phần kiến thức):** Đều có công tắc bật/tắt `isEnabled` trực tiếp trên từng thẻ (`LV2` & `Master`), bộ đếm sẵn sàng và bộ lọc trạng thái (`Tất cả`, `Đã mở HS`, `Tạm tắt`). Riêng Bước 3 có 2 nút **Bật tất cả** và **Tắt tất cả** các phần thuộc nhóm đang mở.
- **Bước 4 (Câu hỏi trong Phần):** Sắp xếp theo `topicOrder`, đổi thứ tự lên/xuống, chọn nhiều để tạo Bộ đề hoặc xóa hàng loạt, tạo nhanh theo khoảng câu.
- **Thanh tìm kiếm `#qb-keyword-search`:** Hoạt động xuyên suốt từ Bước 1 đến Bước 4, tìm khớp cả nội dung câu hỏi lẫn các phương án/đáp án trên cả 6 dạng.

### 2.2. Tạo Bộ đề (Thủ công/Khoảng, Ngẫu nhiên & Gộp Bộ đề cùng Level)
- **Tạo Bộ đề từ danh sách Bộ đề / Bước 4 (Active-only):** Bộ lọc chọn Mô-đun → Nhóm → Phần trong luồng tạo Bộ đề (`getActiveQuestionSetFilterOptions`, `getQuestionSetFilterQuestions`) **chỉ hiển thị các Mô-đun, Nhóm và Phần đang ở trạng thái bật (`isEnabled !== false`)**, tự động gợi ý tên Bộ đề (`buildQuestionSetAutoTitle`).
- **Tạo Bộ đề Ngẫu nhiên (`RandomQuestionSetModal`):** Chọn Mô-đun active → Nhóm active → số câu hợp lệ từ các Phần đang active (`getEligibleQuestionsForRandomSet`) và trộn Fisher-Yates không trùng lặp.
- **Gộp Bộ đề trong cùng Level (`CombineQuestionSetsModal`):**
  - Mở bằng nút **Gộp Bộ đề** trên thanh công cụ Ngân hàng Câu hỏi (`LV2` & `Master`).
  - Cho phép chọn 1 **Level** (chỉ gom từ các Mô-đun, Nhóm và Phần đang active thuộc Level đó), tích chọn nhiều Phần kiến thức (VD: `GM1 + OT1 + OT2`), chọn chế độ **Lấy tất cả câu hỏi** hoặc **Lấy ngẫu nhiên N câu** (`mergeKnowledgePartsWithinLevel`), tự sinh tiêu đề (`buildCombinedQuestionSetAutoTitle`) và lưu thành `QuestionSet`.

### 2.3. 6 Dạng Câu hỏi, Gạch dưới Prompt, Giải thích Kiểu Word & Ảnh Storage
- Hỗ trợ 6 dạng: `single`, `multiple`, `true_false`, `matching`, `matrix_choice`, `hotspot` (1 hoặc nhiều vùng đúng `hotspotTargets`, dung sai `±1.5%`). Cả 5 dạng không phải Hotspot đều hỗ trợ ảnh minh họa tùy chọn (`payload.imageUrl`).
- **Nội dung câu hỏi (`PromptUnderlineEditor`):** Hỗ trợ gạch dưới nhấn mạnh `<u>...</u>` (`Ctrl + U`).
- **Giải thích đáp án (`ExplanationRichEditor`):**
  - Mặc định thu gọn khi tạo mới hoặc sửa câu chưa có giải thích; tự mở khi đã có giải thích.
  - Hỗ trợ `B/I/U`, danh sách chấm đầu dòng (`<ul>`) & đánh số (`<ol>`), giữ định dạng B/I/U và danh sách khi dán từ Word (`MsoListParagraph`), Google Docs, ChatGPT (`convertClipboardHtmlToExplanation`), chèn/dán ảnh tại con trỏ (giữ `blob:` đến lúc bấm Lưu mới nén WebP upload lên `hotspot-images`), và xóa ngay ảnh Storage cũ khi bấm Xóa/Đổi ảnh (`POST /api/storage/hotspot-delete`).
  - Trường **Mẹo ghi nhớ (`tips`)**: cho phép lưu mới, cập nhật hoặc xóa trắng chính xác trên cả Local DB và Supabase (`resolveUpdatedQuestionTips`) và hiển thị trực tiếp trên thẻ câu hỏi.

---

## 3. Quy tắc & Ràng buộc Xử lý

1. **Phân quyền (`canEdit`):** `teacher_lv1` chỉ xem (`[data-testid="qb-readonly-banner"]`); `teacher_lv2` & `master` có toàn quyền CRUD 4 tầng, Bộ đề & Upload/Xóa ảnh Storage.
2. **Toàn vẹn phân cấp:** Chặn xóa Mô-đun/Nhóm/Phần khi còn bản ghi con (`400 Bad Request`). Xóa câu hỏi tự gỡ ID khỏi `questionSets` và dọn ảnh không còn tham chiếu khỏi bucket `hotspot-images`.

---

## 4. Nhật ký thay đổi

- **2026-12-14 (Gộp Bộ đề trong cùng Level & Lọc Active-only khi tạo Bộ đề):** Bổ sung `CombineQuestionSetsModal.tsx` cùng các hàm thuần `getCombineCandidatePartsByLevel()`, `mergeKnowledgePartsWithinLevel()`, `buildCombinedQuestionSetAutoTitle()`, `getActiveQuestionSetFilterOptions()`, `getQuestionSetFilterQuestions()`, `buildQuestionSetAutoTitle()` (`ic3Rules.ts`) để gộp nhiều phần active cùng Level thành Bộ đề mới và lọc chỉ phần active khi tạo Bộ đề.
- **2026-12-12 (Danh sách `<ul>`/`<ol>` & Giữ định dạng khi dán Giải thích đáp án):** Nâng cấp `ExplanationRichEditor.tsx` & `ExplanationContent.tsx` hỗ trợ danh sách chấm/đánh số và paste từ Word/Google Docs/ChatGPT giữ `B/I/U` và danh sách.
- **2026-12-11 (Cập nhật/Xóa Mẹo ghi nhớ, Thu gọn Giải thích & Xóa ảnh Storage tức thì):** Bổ sung `POST /api/storage/hotspot-delete`, thu gọn giải thích dài trên thẻ câu hỏi & khung soạn khi trống, giữ ảnh dán dạng nháp đến lúc Lưu, và sửa cập nhật/xóa `tips`.
- **2026-12-10 (Gạch dưới Prompt & Giải thích kiểu Word xen kẽ ảnh):** Bổ sung `PromptUnderlineEditor.tsx`/`PromptContent.tsx` và nâng cấp `ExplanationRichEditor.tsx`/`ExplanationContent.tsx`.
- **2026-11-30 – 2026-11-20:** Hotspot nhiều vùng đúng, tìm từ khóa, tạo bộ đề ngẫu nhiên, bật/tắt `is_enabled` 3 tầng + batch phần, `matrix_choice`, tạm ẩn UI Nhập/Xuất Excel, lưu trực tiếp 5 bảng Supabase.
