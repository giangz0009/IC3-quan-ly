import {
  CATEGORY_LABELS,
  MODULE_LABELS,
  QUESTION_DEFAULT_INSTRUCTIONS,
  type AdminRole,
  type AdminTaskStatRecord,
  type BattleParticipant,
  type BattleRankedResult,
  type BattleRoomState,
  type BattleSubmissionSnapshot,
  type ClassBattleConfig,
  type ClassTaskItem,
  type HotspotTarget,
  type IC3Level,
  type IC3Module,
  type IC3ModuleRecord,
  type KnowledgeCategory,
  type KnowledgeCategoryRecord,
  type KnowledgePart,
  type MatchingItem,
  type MatchingPair,
  type MatrixChoiceSlot,
  type Question,
  type QuestionOption,
  type QuestionPayload,
  type QuestionSet,
  type QuestionType,
  type School,
  type SchoolClass,
  type StudentBreakState,
  type StudentProfile,
  type StudentRank,
  type TeacherAccountStatus,
  type TrueFalseStatement,
} from '../types/ic3.js';

/**
 * Lấy câu hướng dẫn ngắn mặc định tương ứng với từng dạng câu hỏi IC3.
 */
export function getDefaultInstructionForQuestionType(type: QuestionType): string {
  return QUESTION_DEFAULT_INSTRUCTIONS[type] ?? QUESTION_DEFAULT_INSTRUCTIONS.single;
}

/**
 * Tách họ tên đầy đủ tiếng Việt thành Họ (và tên đệm) + Tên riêng.
 * Ví dụ: "Đỗ Gia Huy" -> { lastName: "Đỗ Gia", firstName: "Huy" }.
 */
export function splitVietnameseFullName(fullName: string): {
  lastName: string;
  firstName: string;
} {
  const normalized = String(fullName ?? '').trim().replace(/\s+/g, ' ');
  if (!normalized) {
    return { lastName: '', firstName: '' };
  }
  const parts = normalized.split(' ');
  if (parts.length === 1) {
    return { lastName: '', firstName: parts[0] };
  }
  return {
    lastName: parts.slice(0, -1).join(' '),
    firstName: parts[parts.length - 1],
  };
}

/**
 * Ghép Họ (và tên đệm) + Tên thành Họ và tên đầy đủ.
 */
export function joinStudentFullName(
  lastName: string,
  firstName: string
): string {
  return [String(lastName ?? '').trim(), String(firstName ?? '').trim()]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ');
}

function dedupeRepeatedStudentPhrase(value: string): string {
  const normalized = value.trim().replace(/\s+/g, ' ');
  if (!normalized) return '';
  const words = normalized.split(' ');
  if (words.length >= 4 && words.length % 2 === 0) {
    const half = words.length / 2;
    const firstHalf = words.slice(0, half).join(' ');
    const secondHalf = words.slice(half).join(' ');
    if (firstHalf.toLowerCase() === secondHalf.toLowerCase()) {
      return firstHalf;
    }
  }
  return normalized;
}

/**
 * Chuẩn hóa đồng bộ bộ 3 trường lastName, firstName, fullName cho học sinh
 * (ưu tiên lastName/firstName nếu được cung cấp, tự tách từ fullName nếu dữ liệu cũ chỉ có fullName,
 * đồng thời chống lặp tên khi cả Họ và Tên đều chứa nguyên họ tên đầy đủ).
 */
export function resolveStudentNameParts(input: {
  lastName?: unknown;
  firstName?: unknown;
  fullName?: unknown;
}): { lastName: string; firstName: string; fullName: string } {
  const rawLast =
    typeof input.lastName === 'string'
      ? dedupeRepeatedStudentPhrase(input.lastName)
      : '';
  const rawFirst =
    typeof input.firstName === 'string'
      ? dedupeRepeatedStudentPhrase(input.firstName)
      : '';
  const rawFull =
    typeof input.fullName === 'string'
      ? dedupeRepeatedStudentPhrase(input.fullName)
      : '';

  if (rawLast && rawFirst) {
    const lowerLast = rawLast.toLowerCase();
    const lowerFirst = rawFirst.toLowerCase();
    const lowerFull = rawFull.toLowerCase();

    if (
      (lowerLast === lowerFirst &&
        (rawLast.includes(' ') || (lowerFull && lowerFull === lowerLast))) ||
      (lowerFirst.startsWith(`${lowerLast} `) &&
        (!lowerFull || lowerFull === lowerFirst)) ||
      (lowerLast.endsWith(` ${lowerFirst}`) &&
        Boolean(lowerFull) &&
        lowerFull === lowerLast)
    ) {
      const source =
        lowerFirst.startsWith(`${lowerLast} `) ? rawFirst : rawLast;
      const split = splitVietnameseFullName(source);
      return {
        lastName: split.lastName,
        firstName: split.firstName,
        fullName: source,
      };
    }

    return {
      lastName: rawLast,
      firstName: rawFirst,
      fullName: joinStudentFullName(rawLast, rawFirst),
    };
  }

  if (rawLast || rawFirst) {
    return {
      lastName: rawLast,
      firstName: rawFirst,
      fullName: joinStudentFullName(rawLast, rawFirst),
    };
  }
  if (rawFull) {
    const split = splitVietnameseFullName(rawFull);
    return {
      lastName: split.lastName,
      firstName: split.firstName,
      fullName: rawFull,
    };
  }
  return { lastName: '', firstName: '', fullName: '' };
}

/**
 * Chuẩn hóa mật khẩu mặc định học sinh từ họ tên tiếng Việt:
 * Viết thường, bỏ toàn bộ dấu tiếng Việt (kể cả đ/Đ -> d), xóa toàn bộ khoảng trắng.
 * Ví dụ: "Đỗ Gia Huy" -> "dogiahuy", "Nguyễn Văn An" -> "nguyenvanan".
 */
export function normalizeVietnamesePassword(fullName: string): string {
  return fullName
    .trim()
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Kiểm tra mật khẩu tự đổi của học sinh:
 * Tối thiểu 4 ký tự, không chứa khoảng trắng, khác mật khẩu hiện tại.
 */
export function validateStudentPassword(
  newPassword: string,
  currentPassword?: string
): { valid: boolean; error?: string } {
  if (!newPassword || newPassword.length < 4) {
    return { valid: false, error: 'Mật khẩu phải có ít nhất 4 ký tự.' };
  }
  if (/\s/.test(newPassword)) {
    return { valid: false, error: 'Mật khẩu không được chứa khoảng trắng.' };
  }
  if (currentPassword && newPassword === currentPassword) {
    return { valid: false, error: 'Mật khẩu mới phải khác mật khẩu hiện tại.' };
  }
  return { valid: true };
}

/**
 * Quy tắc chấm điểm mới: mỗi câu làm đúng được 10 điểm (số câu đúng x 10).
 */
export function calculateIC3Score(correctCount: number, totalCount: number): number {
  if (totalCount <= 0 || correctCount <= 0) return 0;
  const clamped = Math.min(correctCount, totalCount);
  return Math.round(clamped * 10);
}

/**
 * Gợi ý điểm sàn mặc định (~70% tổng điểm tối đa, làm tròn theo bội số 10).
 */
export function suggestDefaultMinScore(questionCount: number): number {
  if (questionCount <= 0) return 0;
  return Math.ceil(questionCount * 0.7) * 10;
}

/**
 * Ngưỡng đạt chuẩn mặc định theo tổng số câu (70% số câu đúng x 10).
 */
export function isPassingIC3Score(score: number, totalCount = 10): boolean {
  if (totalCount <= 0) return false;
  return score >= suggestDefaultMinScore(totalCount);
}

/**
 * Chấm điểm cho cả 6 dạng câu hỏi IC3:
 * single, multiple, true_false, matching, matrix_choice, hotspot (dung sai ±1.5%).
 */
export function gradeQuestion(question: Question, answer: unknown): boolean {
  if (answer == null) return false;
  const payload = question.payload;

  switch (question.type) {
    case 'single': {
      if (!('correctOptionId' in payload)) return false;
      return typeof answer === 'string' && answer === payload.correctOptionId;
    }
    case 'multiple': {
      if (!('correctOptionIds' in payload)) return false;
      if (!Array.isArray(answer)) return false;
      const expected = new Set(payload.correctOptionIds);
      const selected = new Set(answer.filter((x): x is string => typeof x === 'string'));
      if (expected.size === 0 || selected.size !== expected.size) return false;
      for (const id of expected) {
        if (!selected.has(id)) return false;
      }
      return true;
    }
    case 'true_false': {
      if (!('statements' in payload)) return false;
      if (typeof answer !== 'object' || Array.isArray(answer)) return false;
      const map = answer as Record<string, unknown>;
      if (payload.statements.length === 0) return false;
      return payload.statements.every((stmt) => map[stmt.id] === stmt.isTrue);
    }
    case 'matching': {
      if (!('correctPairs' in payload)) return false;
      if (typeof answer !== 'object' || Array.isArray(answer)) return false;
      const map = answer as Record<string, unknown>;
      if (payload.correctPairs.length === 0) return false;
      return payload.correctPairs.every((pair) => map[pair.leftId] === pair.rightId);
    }
    case 'matrix_choice': {
      if (!('slots' in payload)) return false;
      if (typeof answer !== 'object' || Array.isArray(answer)) return false;
      const map = answer as Record<string, unknown>;
      if (payload.slots.length === 0) return false;
      return payload.slots.every((slot) => map[slot.id] === slot.correctOptionId);
    }
    case 'hotspot': {
      const targets = getHotspotTargets(payload);
      if (targets.length === 0) return false;
      if (typeof answer !== 'object' || Array.isArray(answer)) return false;
      const point = answer as { x?: unknown; y?: unknown };
      if (typeof point.x !== 'number' || typeof point.y !== 'number') return false;
      const px = point.x;
      const py = point.y;
      const tolerance = 1.5;
      return targets.some(
        (t) =>
          px >= t.minX - tolerance &&
          px <= t.maxX + tolerance &&
          py >= t.minY - tolerance &&
          py <= t.maxY + tolerance
      );
    }
    default:
      return false;
  }
}

/**
 * Kiểm tra một đối tượng HotspotTarget hợp lệ.
 */
export function isValidHotspotTarget(value: unknown): value is HotspotTarget {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.minX === 'number' &&
    Number.isFinite(v.minX) &&
    typeof v.minY === 'number' &&
    Number.isFinite(v.minY) &&
    typeof v.maxX === 'number' &&
    Number.isFinite(v.maxX) &&
    typeof v.maxY === 'number' &&
    Number.isFinite(v.maxY)
  );
}

/**
 * Chuẩn hóa danh sách các vùng đáp án đúng cho câu hỏi Hotspot.
 */
export function normalizeHotspotTargets(
  targets: HotspotTarget[],
  fallbackLabelPrefix = 'Vùng đáp án'
): HotspotTarget[] {
  const clamp = (val: number) => Number(Math.min(100, Math.max(0, val)).toFixed(1));
  return targets.map((t, idx) => {
    const minX = clamp(Math.min(t.minX, t.maxX));
    const maxX = clamp(Math.max(t.minX, t.maxX));
    const minY = clamp(Math.min(t.minY, t.maxY));
    const maxY = clamp(Math.max(t.minY, t.maxY));
    const trimmedLabel = typeof t.label === 'string' ? t.label.trim() : '';
    return {
      label:
        trimmedLabel ||
        (targets.length === 1 ? 'Điểm đáp án đúng' : `${fallbackLabelPrefix} ${idx + 1}`),
      minX,
      minY,
      maxX,
      maxY,
    };
  });
}

/**
 * Lấy danh sách vùng đáp án đúng từ payload Hotspot (hỗ trợ cả hotspotTargets mới và hotspotTarget cũ).
 */
export function getHotspotTargets(
  payload: QuestionPayload | Record<string, unknown> | null | undefined
): HotspotTarget[] {
  if (!payload || typeof payload !== 'object') return [];
  const p = payload as Record<string, unknown>;
  if (Array.isArray(p.hotspotTargets)) {
    const validList = p.hotspotTargets.filter(isValidHotspotTarget);
    if (validList.length > 0) {
      return validList.map((t, idx) => ({
        label:
          typeof t.label === 'string' && t.label.trim()
            ? t.label
            : validList.length === 1
              ? 'Điểm đáp án đúng'
              : `Vùng đáp án ${idx + 1}`,
        minX: Math.min(t.minX, t.maxX),
        minY: Math.min(t.minY, t.maxY),
        maxX: Math.max(t.minX, t.maxX),
        maxY: Math.max(t.minY, t.maxY),
      }));
    }
  }
  if (isValidHotspotTarget(p.hotspotTarget)) {
    const t = p.hotspotTarget;
    return [
      {
        label: typeof t.label === 'string' && t.label.trim() ? t.label : 'Điểm đáp án đúng',
        minX: Math.min(t.minX, t.maxX),
        minY: Math.min(t.minY, t.maxY),
        maxX: Math.max(t.minX, t.maxX),
        maxY: Math.max(t.minY, t.maxY),
      },
    ];
  }
  return [];
}

/**
 * Tính tọa độ tâm (%) của vùng đáp án Hotspot.
 */
export function getHotspotTargetCenter(target: HotspotTarget): { x: number; y: number } {
  return {
    x: Number(((target.minX + target.maxX) / 2).toFixed(1)),
    y: Number(((target.minY + target.maxY) / 2).toFixed(1)),
  };
}

/**
 * Tạo HotspotTarget từ thao tác nhấp 1 điểm (tạo vùng ±4% x ±6% quanh tâm)
 * hoặc kéo chuột khoanh vùng trên ảnh.
 */
export function buildHotspotTargetFromPoints(
  start: { x: number; y: number },
  end: { x: number; y: number },
  label: string
): HotspotTarget {
  const clamp = (val: number) => Number(Math.min(100, Math.max(0, val)).toFixed(1));
  const minX = clamp(Math.min(start.x, end.x));
  const maxX = clamp(Math.max(start.x, end.x));
  const minY = clamp(Math.min(start.y, end.y));
  const maxY = clamp(Math.max(start.y, end.y));

  if (maxX - minX < 2 || maxY - minY < 2) {
    const cx = clamp((start.x + end.x) / 2);
    const cy = clamp((start.y + end.y) / 2);
    return {
      label: label.trim() || 'Điểm đáp án đúng',
      minX: clamp(cx - 4),
      maxX: clamp(cx + 4),
      minY: clamp(cy - 6),
      maxY: clamp(cy + 6),
    };
  }

  return {
    label: label.trim() || 'Điểm đáp án đúng',
    minX,
    minY,
    maxX,
    maxY,
  };
}

export interface TaskCompletionSummary {
  qualifyingAttempts: number;
  totalAttempts: number;
  bestScore: number;
  completed: boolean;
}

/**
 * Đánh giá tiến độ hoàn thành một nhiệm vụ lớp của học sinh.
 */
export function evaluateTaskCompletion(
  submissions: AdminTaskStatRecord[],
  studentId: string,
  task: Pick<ClassTaskItem, 'id' | 'requiredAttempts' | 'minScore'>
): TaskCompletionSummary {
  const relevant = submissions.filter(
    (s) => s.studentId === studentId && s.taskId === task.id
  );
  const qualifyingAttempts = relevant.filter((s) => s.score >= task.minScore).length;
  const bestScore = relevant.reduce((max, s) => Math.max(max, s.score), 0);
  return {
    qualifyingAttempts,
    totalAttempts: relevant.length,
    bestScore,
    completed: qualifyingAttempts >= task.requiredAttempts,
  };
}

/**
 * Kiểm tra học sinh đã hoàn thành 100% nhiệm vụ của lớp để mở khóa giờ giải lao chưa.
 */
export function isStudentBreakUnlocked(
  tasks: ClassTaskItem[],
  submissions: AdminTaskStatRecord[],
  studentId: string
): boolean {
  if (tasks.length === 0) return false;
  return tasks.every(
    (t) => evaluateTaskCompletion(submissions, studentId, t).completed
  );
}

/**
 * Xếp hạng người chơi trong phòng thi đấu Realtime:
 * Ưu tiên Điểm (score) giảm dần -> Thời gian làm (durationSeconds) tăng dần.
 */
export function rankBattleParticipants(
  participants: BattleParticipant[],
  totalQuestions: number,
  topRewardCount: number,
  breakRewardMinutes: number
): BattleRankedResult[] {
  const sorted = [...participants].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.durationSeconds !== b.durationSeconds) {
      return a.durationSeconds - b.durationSeconds;
    }
    return b.correctCount - a.correctCount;
  });

  return sorted.map((p, index) => {
    const rank = index + 1;
    return {
      rank,
      studentId: p.studentId,
      studentName: p.studentName,
      studentCode: p.studentCode,
      score: p.score,
      correctCount: p.correctCount,
      totalQuestions,
      durationSeconds: p.durationSeconds,
      rewardedBreakMinutes: rank <= topRewardCount ? breakRewardMinutes : 0,
    };
  });
}

export interface ParsedStudentRow {
  lastName: string;
  firstName: string;
  fullName: string;
  studentCode: string;
  defaultPassword: string;
  alwaysBreakReady?: boolean;
}

export interface ParsedClassRow {
  name: string;
  grade: string;
}

/**
 * Sinh mã học sinh nối tiếp theo tên lớp (VD: 6A1-01, 6A1-02... hoặc tiếp theo mã lớn nhất hiện có như 6A1-06).
 */
export function generateNextStudentCode(
  classPrefix: string,
  existingCodes: string[] = []
): string {
  const cleanPrefix =
    classPrefix.trim().toUpperCase().replace(/\s+/g, '') || 'HS';
  const used = new Set(
    existingCodes.map((c) => c.trim().toUpperCase()).filter(Boolean)
  );
  const escapedPrefix = cleanPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const seqPattern = new RegExp(`^${escapedPrefix}-(\\d+)$`, 'i');

  let maxSeq = 0;
  for (const code of used) {
    const match = code.match(seqPattern);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxSeq) {
        maxSeq = n;
      }
    }
  }

  let seq = maxSeq + 1;
  let candidate = `${cleanPrefix}-${String(seq).padStart(2, '0')}`;
  while (used.has(candidate)) {
    seq += 1;
    candidate = `${cleanPrefix}-${String(seq).padStart(2, '0')}`;
  }
  return candidate;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells.map((c) => c.replace(/^["']|["']$/g, '').trim());
}

/**
 * Chuẩn hóa tên khối lớp (VD: "6", "k6", "khoi 6" -> "Khối 6"; hoặc suy luận từ tên lớp như "7A1" -> "Khối 7").
 */
export function normalizeSchoolClassGrade(
  raw: string,
  fallbackClassName = ''
): string {
  const cleaned = String(raw ?? '').trim();
  if (cleaned) {
    const numMatch = cleaned.match(/^(?:kh[oôố]i|k|grade|gr)?\s*(\d{1,2})$/i);
    if (numMatch) {
      return `Khối ${Number(numMatch[1])}`;
    }
    const embeddedMatch = cleaned.match(/^kh[oôố]i\s*(\d{1,2})$/i);
    if (embeddedMatch) {
      return `Khối ${Number(embeddedMatch[1])}`;
    }
    return cleaned;
  }
  const fromName = String(fallbackClassName ?? '').trim().match(/^(\d{1,2})/);
  if (fromName) {
    return `Khối ${Number(fromName[1])}`;
  }
  return 'Khối 6';
}

/**
 * Phân tích bảng dữ liệu (Excel / CSV) danh sách học sinh.
 * Hỗ trợ 2 cột riêng "Họ" và "Tên" (ưu tiên) hoặc 1 cột "Họ và tên" (tự tách thành Họ + Tên);
 * Mã HS luôn được hệ thống tự động đánh nối tiếp theo lớp và Giải lao demo mặc định là false.
 */
export function parseStudentsTabularRows(
  tabularRows: unknown[][],
  classPrefix = 'HS',
  existingCodes: string[] = []
): { rows: ParsedStudentRow[]; warnings: string[]; errors: string[] } {
  const cleanedRows = tabularRows
    .map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '').trim()) : []))
    .filter((r) => r.some((c) => c.length > 0));

  if (cleanedRows.length === 0) {
    return {
      rows: [],
      warnings: [],
      errors: ['Không có dòng dữ liệu học sinh nào.'],
    };
  }

  const HEADER_ALIASES = {
    studentCode: new Set(['mahs', 'mahocsinh', 'masv', 'studentcode', 'code', 'ma']),
    lastName: new Set([
      'ho',
      'hodem',
      'hovadem',
      'hovatendem',
      'holot',
      'lastname',
      'surname',
      'familyname',
    ]),
    firstName: new Set([
      'ten',
      'tenrieng',
      'tengoi',
      'firstname',
      'givenname',
    ]),
    fullName: new Set([
      'hoten',
      'hovaten',
      'fullname',
      'name',
      'hocsinh',
      'tenhocsinh',
    ]),
    stt: new Set(['stt', 'tt', 'sothutu', 'no', 'index']),
    alwaysBreakReady: new Set([
      'giailaodemo',
      'giailao',
      'alwaysbreakready',
      'breakready',
      'mokhoagiailao',
      'demo',
    ]),
  };

  const firstRowKeys = cleanedRows[0].map((c) => normalizeColumnHeaderKey(c));
  const codeColByHeader = firstRowKeys.findIndex((k) =>
    HEADER_ALIASES.studentCode.has(k)
  );
  const lastNameColByHeader = firstRowKeys.findIndex((k) =>
    HEADER_ALIASES.lastName.has(k)
  );
  const firstNameColByHeader = firstRowKeys.findIndex((k) =>
    HEADER_ALIASES.firstName.has(k)
  );
  const nameColByHeader = firstRowKeys.findIndex((k) =>
    HEADER_ALIASES.fullName.has(k)
  );
  const sttColByHeader = firstRowKeys.findIndex((k) =>
    HEADER_ALIASES.stt.has(k)
  );
  const breakColByHeader = firstRowKeys.findIndex((k) =>
    HEADER_ALIASES.alwaysBreakReady.has(k)
  );

  const hasHeaderRow =
    codeColByHeader !== -1 ||
    lastNameColByHeader !== -1 ||
    firstNameColByHeader !== -1 ||
    nameColByHeader !== -1 ||
    sttColByHeader !== -1 ||
    breakColByHeader !== -1;
  const dataStartIndex = hasHeaderRow ? 1 : 0;

  const trackedCodes = existingCodes
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
  const rows: ParsedStudentRow[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];

  for (let i = dataStartIndex; i < cleanedRows.length; i += 1) {
    const cols = cleanedRows[i];
    const lineNum = i + 1;

    let nameParts = { lastName: '', firstName: '', fullName: '' };

    if (hasHeaderRow) {
      if (lastNameColByHeader >= 0 && firstNameColByHeader >= 0) {
        nameParts = resolveStudentNameParts({
          lastName: cols[lastNameColByHeader] ?? '',
          firstName: cols[firstNameColByHeader] ?? '',
        });
      } else if (lastNameColByHeader >= 0) {
        nameParts = resolveStudentNameParts({
          lastName: cols[lastNameColByHeader] ?? '',
          firstName: '',
        });
      } else if (nameColByHeader >= 0) {
        nameParts = resolveStudentNameParts({
          fullName: cols[nameColByHeader] ?? '',
        });
      } else if (firstNameColByHeader >= 0) {
        nameParts = resolveStudentNameParts({
          fullName: cols[firstNameColByHeader] ?? '',
        });
      } else {
        const remaining = cols.filter(
          (val, idx) =>
            idx !== codeColByHeader &&
            idx !== sttColByHeader &&
            idx !== breakColByHeader &&
            Boolean(val)
        );
        if (remaining.length >= 2) {
          nameParts = resolveStudentNameParts({
            lastName: remaining[0],
            firstName: remaining[1],
          });
        } else if (remaining.length === 1) {
          nameParts = resolveStudentNameParts({ fullName: remaining[0] });
        }
      }
    } else if (cols.length >= 2 && cols[0] && cols[1]) {
      const firstCellIsSttOrCode =
        /^\d{1,4}$/.test(cols[0]) ||
        /^(?=.*\d)[A-Za-z0-9_-]{2,20}$/.test(cols[0]);
      const secondCellIsBreakFlag = /^(c[oó]|kh[oô]ng|true|false|yes|no)$/i.test(
        cols[1]
      );
      if (firstCellIsSttOrCode) {
        if (cols.length >= 3 && cols[2] && !/^(c[oó]|kh[oô]ng|true|false|yes|no)$/i.test(cols[2])) {
          nameParts = resolveStudentNameParts({
            lastName: cols[1],
            firstName: cols[2],
          });
        } else {
          nameParts = resolveStudentNameParts({ fullName: cols[1] });
        }
      } else if (secondCellIsBreakFlag) {
        nameParts = resolveStudentNameParts({ fullName: cols[0] });
      } else {
        nameParts = resolveStudentNameParts({
          lastName: cols[0],
          firstName: cols[1],
        });
      }
    } else if (cols[0]) {
      nameParts = resolveStudentNameParts({ fullName: cols[0] });
    }

    if (!nameParts.fullName) {
      errors.push(`Dòng ${lineNum}: Thiếu họ hoặc tên học sinh.`);
      continue;
    }

    const defaultPassword = normalizeVietnamesePassword(nameParts.fullName);
    if (!defaultPassword) {
      errors.push(`Dòng ${lineNum}: Họ tên "${nameParts.fullName}" không hợp lệ.`);
      continue;
    }

    const studentCode = generateNextStudentCode(classPrefix, trackedCodes);
    trackedCodes.push(studentCode);

    rows.push({
      lastName: nameParts.lastName,
      firstName: nameParts.firstName,
      fullName: nameParts.fullName,
      studentCode,
      defaultPassword,
      alwaysBreakReady: false,
    });
  }

  return { rows, warnings, errors };
}

/**
 * Phân tích danh sách học sinh từ CSV/Excel (hỗ trợ dấu phẩy, chấm phẩy hoặc tab, bỏ dòng tiêu đề).
 * Tự sinh mã học sinh nếu thiếu và tạo mật khẩu mặc định chuẩn không dấu.
 */
export function parseStudentsCsv(
  csvText: string,
  classPrefix = 'HS',
  existingCodes: string[] = []
): { rows: ParsedStudentRow[]; warnings: string[]; errors: string[] } {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { rows: [], warnings: [], errors: [] };
  }

  const tabular = lines.map((line) => {
    const delimiter = line.includes(';') ? ';' : line.includes('\t') ? '\t' : ',';
    return splitCsvLine(line, delimiter);
  });

  return parseStudentsTabularRows(tabular, classPrefix, existingCodes);
}

/**
 * Phân tích bảng dữ liệu (Excel / CSV) danh sách lớp học.
 */
export function parseClassesTabularRows(tabularRows: unknown[][]): {
  rows: ParsedClassRow[];
  warnings: string[];
  errors: string[];
} {
  const cleanedRows = tabularRows
    .map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '').trim()) : []))
    .filter((r) => r.some((c) => c.length > 0));

  if (cleanedRows.length === 0) {
    return {
      rows: [],
      warnings: [],
      errors: ['Không có dòng dữ liệu lớp học nào.'],
    };
  }

  const HEADER_ALIASES = {
    name: new Set(['tenlop', 'lop', 'classname', 'name', 'malop']),
    grade: new Set(['khoi', 'khoilop', 'grade', 'level']),
  };

  const firstRowKeys = cleanedRows[0].map((c) => normalizeColumnHeaderKey(c));
  const nameColByHeader = firstRowKeys.findIndex((k) => HEADER_ALIASES.name.has(k));
  const gradeColByHeader = firstRowKeys.findIndex((k) =>
    HEADER_ALIASES.grade.has(k)
  );
  const hasHeaderRow = nameColByHeader !== -1 || gradeColByHeader !== -1;
  const dataStartIndex = hasHeaderRow ? 1 : 0;

  const rows: ParsedClassRow[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];
  const seenNames = new Set<string>();

  for (let i = dataStartIndex; i < cleanedRows.length; i += 1) {
    const cols = cleanedRows[i];
    const lineNum = i + 1;

    const rawName = hasHeaderRow
      ? nameColByHeader >= 0
        ? cols[nameColByHeader] ?? ''
        : cols[0] ?? ''
      : cols[0] ?? '';
    const rawGrade = hasHeaderRow
      ? gradeColByHeader >= 0
        ? cols[gradeColByHeader] ?? ''
        : ''
      : cols[1] ?? '';

    const name = rawName.trim();
    if (!name) {
      errors.push(`Dòng ${lineNum}: Thiếu tên lớp học.`);
      continue;
    }

    const grade = normalizeSchoolClassGrade(rawGrade, name);
    const dedupeKey = name.toLowerCase();
    if (seenNames.has(dedupeKey)) {
      warnings.push(
        `Dòng ${lineNum}: Trùng tên lớp "${name}" trong tệp nhập (đã bỏ qua).`
      );
      continue;
    }
    seenNames.add(dedupeKey);
    rows.push({ name, grade });
  }

  return { rows, warnings, errors };
}

/**
 * Phân tích danh sách lớp học từ văn bản CSV / dán từ Excel.
 */
export function parseClassesCsv(csvText: string): {
  rows: ParsedClassRow[];
  warnings: string[];
  errors: string[];
} {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { rows: [], warnings: [], errors: [] };
  }

  const tabular = lines.map((line) => {
    const delimiter = line.includes(';') ? ';' : line.includes('\t') ? '\t' : ',';
    return splitCsvLine(line, delimiter);
  });

  return parseClassesTabularRows(tabular);
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Xuất bảng thống kê nộp bài ra chuỗi CSV (có UTF-8 BOM để mở chuẩn tiếng Việt trong Excel).
 */
export function formatSubmissionsToCsv(
  records: AdminTaskStatRecord[],
  classes: SchoolClass[],
  students: StudentProfile[]
): string {
  const classMap = new Map(classes.map((c) => [c.id, c.name]));
  const studentMap = new Map(students.map((s) => [s.id, s]));

  const headers = [
    'Mã học sinh',
    'Họ và tên',
    'Lớp',
    'Nhiệm vụ',
    'Lần làm',
    'Điểm',
    'Số câu đúng',
    'Tổng số câu',
    'Điểm sàn',
    'Đạt chuẩn',
    'Thời gian (giây)',
    'Thời điểm nộp',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const r of records) {
    const className = classMap.get(r.classId) ?? r.classId;
    const st = studentMap.get(r.studentId);
    const row = [
      st?.studentCode ?? r.studentCode,
      st?.fullName ?? r.studentName,
      className,
      r.taskTitle,
      `${r.attemptNumber}/${r.requiredAttempts}`,
      r.score,
      r.correctCount,
      r.totalCount,
      r.minScore,
      r.metMinScore ? 'Đạt' : 'Chưa đạt',
      r.durationSeconds,
      r.completedAt,
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  }

  return '\uFEFF' + lines.join('\r\n');
}

/**
 * Xuất danh sách lớp học ra CSV (UTF-8 BOM) gồm sĩ số và thống kê cơ bản.
 */
export function formatClassesToCsv(
  classes: SchoolClass[],
  students: StudentProfile[],
  schoolName = ''
): string {
  const headers = [
    'Tên lớp',
    'Khối',
    'Sĩ số học sinh',
    'Đã tự đổi MK',
    'Bật giải lao demo',
    'Trường học',
  ];
  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const cls of classes) {
    const list = students.filter((s) => s.classId === cls.id);
    const customPwCount = list.filter((s) => s.isCustomPassword).length;
    const breakReadyCount = list.filter((s) => s.alwaysBreakReady).length;
    lines.push(
      [
        cls.name,
        cls.grade,
        list.length,
        customPwCount,
        breakReadyCount,
        schoolName,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return '\uFEFF' + lines.join('\r\n');
}

/**
 * Xuất danh sách học sinh của một lớp ra CSV (UTF-8 BOM) với 2 cột Họ và Tên tách riêng.
 */
export function formatStudentsToCsv(
  students: StudentProfile[],
  className: string,
  schoolName = ''
): string {
  const headers = [
    'Mã HS',
    'Họ',
    'Tên',
    'Mật khẩu hiện hành',
    'Trạng thái mật khẩu',
    'Giải lao demo',
    'Lớp',
    'Trường học',
  ];
  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const st of students) {
    const nameParts = resolveStudentNameParts(st);
    lines.push(
      [
        st.studentCode,
        nameParts.lastName,
        nameParts.firstName,
        st.passwordHash || normalizeVietnamesePassword(nameParts.fullName),
        st.isCustomPassword ? 'Đã tự đổi' : 'Mặc định',
        st.alwaysBreakReady ? 'Có' : 'Không',
        className,
        schoolName,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return '\uFEFF' + lines.join('\r\n');
}

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.max(0, Math.round(seconds % 60));
  if (mins === 0) return `${secs}s`;
  return `${mins}p ${String(secs).padStart(2, '0')}s`;
}

/**
 * Định dạng mốc thời gian nộp bài do máy chủ ghi nhận sang dd/MM/yyyy HH:mm.
 */
export function formatSubmissionDateTime(
  iso: string | null | undefined,
  timeZone?: string
): string {
  if (typeof iso !== 'string' || !iso.trim()) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      ...(timeZone ? { timeZone } : {}),
    }).formatToParts(new Date(ms));
    const partMap = new Map(parts.map((p) => [p.type, p.value]));
    const day = partMap.get('day');
    const month = partMap.get('month');
    const year = partMap.get('year');
    const hour = partMap.get('hour');
    const minute = partMap.get('minute');
    if (day && month && year && hour && minute) {
      return `${day}/${month}/${year} ${hour === '24' ? '00' : hour}:${minute}`;
    }
  } catch {
    // Fallback below if an invalid timeZone is provided
  }
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

/**
 * Trích xuất khóa ngày YYYY-MM-DD từ ISO timestamp theo múi giờ cục bộ (hoặc timeZone chỉ định).
 */
export function getSubmissionDateKey(
  iso: string | null | undefined,
  timeZone?: string
): string {
  if (typeof iso !== 'string' || !iso.trim()) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...(timeZone ? { timeZone } : {}),
    }).formatToParts(new Date(ms));
    const partMap = new Map(parts.map((p) => [p.type, p.value]));
    const year = partMap.get('year');
    const month = partMap.get('month');
    const day = partMap.get('day');
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback below if invalid timeZone
  }
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Lấy danh sách câu hỏi thuộc 1 Phần kiến thức (Module + Category + ContentCode),
 * sắp xếp theo số thứ tự câu hỏi trong chủ đề (topicOrder) tăng dần.
 */
export function getPartQuestionsSorted(
  questions: Question[],
  module: IC3Module,
  category: KnowledgeCategory,
  contentCode: string
): Question[] {
  const normalizedCode = contentCode.trim().toLowerCase();
  return questions
    .filter(
      (q) =>
        q.module === module &&
        q.category === category &&
        (q.contentCode || '').trim().toLowerCase() === normalizedCode
    )
    .sort((a, b) => {
      if ((a.topicOrder ?? 0) !== (b.topicOrder ?? 0)) {
        return (a.topicOrder ?? 0) - (b.topicOrder ?? 0);
      }
      return a.createdAt.localeCompare(b.createdAt);
    });
}

/**
 * Tính số thứ tự (topicOrder) tiếp theo khi thêm câu hỏi mới vào Phần kiến thức.
 */
export function getNextTopicOrder(
  questions: Question[],
  module: IC3Module,
  category: KnowledgeCategory,
  contentCode: string
): number {
  const list = getPartQuestionsSorted(questions, module, category, contentCode);
  if (list.length === 0) return 1;
  const maxOrder = list.reduce((max, q) => Math.max(max, q.topicOrder ?? 0), 0);
  return maxOrder + 1;
}

/**
 * Lấy danh sách câu hỏi theo khoảng số thứ tự (từ câu ... đến câu ...) trong một Phần kiến thức.
 */
export function sliceQuestionsByOrderRange(
  questions: Question[],
  module: IC3Module,
  category: KnowledgeCategory,
  contentCode: string,
  fromOrder: number,
  toOrder: number
): Question[] {
  const minO = Math.min(fromOrder, toOrder);
  const maxO = Math.max(fromOrder, toOrder);
  return getPartQuestionsSorted(questions, module, category, contentCode).filter(
    (q) => q.topicOrder >= minO && q.topicOrder <= maxO
  );
}

/**
 * Đổi vị trí lên/xuống của một câu hỏi trong cùng Phần kiến thức và chuẩn hóa lại số thứ tự 1..N.
 */
export function buildReorderedPartUpdates(
  questions: Question[],
  module: IC3Module,
  category: KnowledgeCategory,
  contentCode: string,
  questionId: string,
  direction: -1 | 1
): Array<{ id: string; topicOrder: number }> {
  const sorted = getPartQuestionsSorted(questions, module, category, contentCode);
  const idx = sorted.findIndex((q) => q.id === questionId);
  const targetIdx = idx + direction;
  if (idx === -1 || targetIdx < 0 || targetIdx >= sorted.length) {
    return sorted.map((q, i) => ({ id: q.id, topicOrder: i + 1 }));
  }
  const reordered = [...sorted];
  [reordered[idx], reordered[targetIdx]] = [reordered[targetIdx], reordered[idx]];
  return reordered.map((q, i) => ({ id: q.id, topicOrder: i + 1 }));
}

export interface QuestionBankSupabasePayload {
  modules: Array<{
    id: string;
    code: string;
    level: string;
    title: string;
    description: string;
    order_index: number;
    is_enabled: boolean;
  }>;
  categories: Array<{
    id: string;
    module: string;
    code: string;
    title: string;
    description: string;
    order_index: number;
    is_enabled: boolean;
  }>;
  parts: Array<{
    id: string;
    module: string;
    level: string;
    category: string;
    code: string;
    title: string;
    description: string;
    order_index: number;
    is_enabled: boolean;
  }>;
  questions: Array<{
    id: string;
    module: string;
    level: string;
    category: string;
    content_code: string;
    topic_order: number;
    topic: string;
    type: Question['type'];
    prompt: string;
    instruction: string | null;
    payload: Question['payload'];
    explanation: string;
    tips: string | null;
    created_at: string;
    updated_at: string;
  }>;
  questionSets: Array<{
    id: string;
    title: string;
    description: string;
    level: string | null;
    category: string | null;
    content_code: string | null;
    question_ids: string[];
    created_at: string;
    updated_at: string;
  }>;
}

function defaultLevelForModule(modCode: string): IC3Level {
  if (modCode === 'computing_fundamentals') return 'LV1';
  if (modCode === 'key_applications') return 'LV2';
  if (modCode === 'living_online') return 'LV3';
  return modCode.toUpperCase();
}

function slugKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Chuẩn hóa toàn bộ dữ liệu Ngân hàng Câu hỏi theo thứ tự cha -> con
 * và tự bù các bản ghi cha còn thiếu để đảm bảo không lỗi Khóa ngoại khi đồng bộ Supabase.
 */
export function buildQuestionBankSupabasePayload(input: {
  modules?: IC3ModuleRecord[];
  knowledgeCategories?: KnowledgeCategoryRecord[];
  knowledgeParts?: KnowledgePart[];
  questions: Question[];
  questionSets: QuestionSet[];
}): QuestionBankSupabasePayload {
  const modulesMap = new Map<string, QuestionBankSupabasePayload['modules'][number]>();
  for (const m of input.modules ?? []) {
    const code = m.code.trim();
    if (!code || modulesMap.has(code)) continue;
    modulesMap.set(code, {
      id: m.id,
      code,
      level: m.level.trim().toUpperCase() || defaultLevelForModule(code),
      title: m.title.trim() || MODULE_LABELS[code] || `Mô-đun ${code}`,
      description: m.description ?? '',
      order_index: typeof m.orderIndex === 'number' ? m.orderIndex : modulesMap.size + 1,
      is_enabled: m.isEnabled !== false,
    });
  }

  const ensureModule = (modCode: string, levelHint?: string) => {
    const code = modCode.trim();
    if (!code || modulesMap.has(code)) return;
    const lv = (levelHint ?? '').trim().toUpperCase() || defaultLevelForModule(code);
    modulesMap.set(code, {
      id: `mod_${slugKey(code) || 'custom'}`,
      code,
      level: lv,
      title: MODULE_LABELS[code] || `${lv} — ${code}`,
      description: '',
      order_index: modulesMap.size + 1,
      is_enabled: true,
    });
  };

  const categoriesMap = new Map<
    string,
    QuestionBankSupabasePayload['categories'][number]
  >();
  for (const c of input.knowledgeCategories ?? []) {
    const mod = c.module.trim();
    const code = c.code.trim().toUpperCase();
    if (!mod || !code) continue;
    ensureModule(mod);
    const key = `${mod}::${code}`;
    if (categoriesMap.has(key)) continue;
    categoriesMap.set(key, {
      id: c.id,
      module: mod,
      code,
      title: c.title.trim() || CATEGORY_LABELS[code]?.name || `Nhóm ${code}`,
      description: c.description ?? '',
      order_index:
        typeof c.orderIndex === 'number' ? c.orderIndex : categoriesMap.size + 1,
      is_enabled: c.isEnabled !== false,
    });
  }

  const ensureCategory = (modCode: string, catCode: string, levelHint?: string) => {
    const mod = modCode.trim();
    const code = catCode.trim().toUpperCase();
    if (!mod || !code) return;
    ensureModule(mod, levelHint);
    const key = `${mod}::${code}`;
    if (categoriesMap.has(key)) return;
    categoriesMap.set(key, {
      id: `cat_${slugKey(`${mod}_${code}`)}`,
      module: mod,
      code,
      title: CATEGORY_LABELS[code]?.name || `Nhóm ${code}`,
      description: CATEGORY_LABELS[code]?.description || '',
      order_index: categoriesMap.size + 1,
      is_enabled: true,
    });
  };

  const partsMap = new Map<string, QuestionBankSupabasePayload['parts'][number]>();
  for (const p of input.knowledgeParts ?? []) {
    const mod = p.module.trim();
    const cat = p.category.trim().toUpperCase();
    const code = p.code.trim().toUpperCase();
    if (!mod || !cat || !code) continue;
    const level =
      p.level.trim().toUpperCase() ||
      modulesMap.get(mod)?.level ||
      defaultLevelForModule(mod);
    ensureCategory(mod, cat, level);
    const key = `${mod}::${cat}::${code}`;
    if (partsMap.has(key)) continue;
    partsMap.set(key, {
      id: p.id,
      module: mod,
      level,
      category: cat,
      code,
      title: p.title.trim() || `Chuyên đề ${code}`,
      description: p.description ?? '',
      order_index: typeof p.orderIndex === 'number' ? p.orderIndex : partsMap.size + 1,
      is_enabled: p.isEnabled !== false,
    });
  }

  const questions: QuestionBankSupabasePayload['questions'] = input.questions.map((q) => {
    const mod = q.module.trim();
    const cat = q.category.trim().toUpperCase();
    const contentCode = (q.contentCode || `${cat}1`).trim().toUpperCase();
    const level =
      q.level.trim().toUpperCase() ||
      modulesMap.get(mod)?.level ||
      defaultLevelForModule(mod);
    ensureCategory(mod, cat, level);
    const partKey = `${mod}::${cat}::${contentCode}`;
    if (!partsMap.has(partKey)) {
      partsMap.set(partKey, {
        id: `part_${slugKey(`${mod}_${cat}_${contentCode}`)}`,
        module: mod,
        level,
        category: cat,
        code: contentCode,
        title: q.topic?.trim() || `Chuyên đề ${contentCode}`,
        description: '',
        order_index: partsMap.size + 1,
        is_enabled: true,
      });
    }
    return {
      id: q.id,
      module: mod,
      level,
      category: cat,
      content_code: contentCode,
      topic_order:
        typeof q.topicOrder === 'number' && q.topicOrder >= 1
          ? Math.round(q.topicOrder)
          : 1,
      topic: (q.topic || 'Tổng hợp').trim(),
      type: q.type,
      prompt: q.prompt,
      instruction: q.instruction ?? getDefaultInstructionForQuestionType(q.type),
      payload: q.payload,
      explanation: q.explanation ?? '',
      tips: q.tips ?? null,
      created_at: q.createdAt,
      updated_at: q.updatedAt,
    };
  });

  const questionSets: QuestionBankSupabasePayload['questionSets'] =
    input.questionSets.map((qs) => ({
      id: qs.id,
      title: qs.title,
      description: qs.description ?? '',
      level: qs.level ?? null,
      category: qs.category ? qs.category.trim().toUpperCase() : null,
      content_code: qs.contentCode ? qs.contentCode.trim() : null,
      question_ids: qs.questionIds,
      created_at: qs.createdAt,
      updated_at: qs.updatedAt,
    }));

  return {
    modules: Array.from(modulesMap.values()),
    categories: Array.from(categoriesMap.values()),
    parts: Array.from(partsMap.values()),
    questions,
    questionSets,
  };
}

/**
 * Bật/tắt chọn tất cả các câu hỏi đang hiển thị (giữ lại lựa chọn ngoài bộ lọc nếu có).
 */
export function toggleSelectAllVisibleIds(
  currentSelectedIds: string[],
  visibleIds: string[]
): string[] {
  if (visibleIds.length === 0) return currentSelectedIds;
  const selectedSet = new Set(currentSelectedIds);
  const allVisibleSelected = visibleIds.every((id) => selectedSet.has(id));
  if (allVisibleSelected) {
    const visibleSet = new Set(visibleIds);
    return currentSelectedIds.filter((id) => !visibleSet.has(id));
  }
  const merged = [...currentSelectedIds];
  for (const id of visibleIds) {
    if (!selectedSet.has(id)) {
      selectedSet.add(id);
      merged.push(id);
    }
  }
  return merged;
}

/**
 * Lọc danh sách câu hỏi theo các ID đã chọn, giữ nguyên thứ tự chuẩn (VD: topicOrder tăng dần).
 */
export function pickQuestionsBySelectedIds(
  orderedQuestions: Question[],
  selectedIds: string[]
): Question[] {
  if (selectedIds.length === 0) return [];
  const selectedSet = new Set(selectedIds);
  return orderedQuestions.filter((q) => selectedSet.has(q.id));
}

/**
 * Tạo chuỗi tóm tắt thứ tự các câu hỏi đã chọn (VD: "Câu 1, Câu 3, Câu 5").
 */
export function formatQuestionOrderSummary(
  questions: Question[],
  maxPreview = 6
): string {
  if (questions.length === 0) return '';
  const labels = questions.map((q) => `Câu ${q.topicOrder}`);
  if (labels.length <= maxPreview) {
    return labels.join(', ');
  }
  return `${labels.slice(0, maxPreview).join(', ')} (+${labels.length - maxPreview} câu)`;
}

export interface SupabasePendingTask {
  id: number;
  label: string;
}

/**
 * Định dạng thông báo trạng thái khi có một hoặc nhiều tác vụ đang chờ phản hồi từ Supabase.
 */
export function formatSupabaseLoadingStatus(
  tasks: SupabasePendingTask[]
): string | null {
  if (tasks.length === 0) return null;
  const latest = tasks[tasks.length - 1];
  if (tasks.length === 1) return latest.label;
  return `${latest.label} (${tasks.length} tác vụ đang chờ Supabase...)`;
}

export interface ClipboardImageSource {
  items?: ArrayLike<{
    kind?: string;
    type?: string;
    getAsFile?: () => File | null;
  }> | null;
  files?: ArrayLike<File> | null;
}

/**
 * Trích xuất tệp hình ảnh đầu tiên từ dữ liệu Clipboard (hỗ trợ Ctrl + V ảnh chụp màn hình hoặc tệp ảnh).
 */
export function extractImageFileFromClipboardData(
  clipboardData: ClipboardImageSource | null | undefined
): File | null {
  if (!clipboardData) return null;

  if (clipboardData.items) {
    for (let i = 0; i < clipboardData.items.length; i += 1) {
      const item = clipboardData.items[i];
      if (!item) continue;
      const isImage =
        (!item.kind || item.kind === 'file') &&
        typeof item.type === 'string' &&
        item.type.toLowerCase().startsWith('image/');
      if (isImage && typeof item.getAsFile === 'function') {
        const file = item.getAsFile();
        if (file) return file;
      }
    }
  }

  if (clipboardData.files) {
    for (let i = 0; i < clipboardData.files.length; i += 1) {
      const file = clipboardData.files[i];
      if (
        file &&
        typeof file.type === 'string' &&
        file.type.toLowerCase().startsWith('image/')
      ) {
        return file;
      }
    }
  }

  return null;
}

/**
 * Chỉ cho phép tải tệp ảnh Hotspot lên Storage bucket khi giáo viên bấm "Lưu Câu hỏi"
 * và toàn bộ dữ liệu câu hỏi (đề bài, ảnh, điểm đúng) đã hợp lệ.
 */
export function shouldUploadHotspotFileOnSave(input: {
  questionType: QuestionType;
  hasPendingFile: boolean;
  supabaseConfigured: boolean;
  promptValid: boolean;
  hotspotImageReady: boolean;
  hotspotTargetReady: boolean;
}): boolean {
  if (input.questionType !== 'hotspot') return false;
  if (!input.hasPendingFile || !input.supabaseConfigured) return false;
  return input.promptValid && input.hotspotImageReady && input.hotspotTargetReady;
}

/**
 * Cho phép tải tệp ảnh câu hỏi (ảnh Hotspot hoặc ảnh minh họa tùy chọn cho các dạng khác)
 * lên Storage bucket khi giáo viên bấm "Lưu Câu hỏi" và dữ liệu câu hỏi đã hợp lệ.
 */
export function shouldUploadQuestionImageOnSave(input: {
  questionType: QuestionType;
  hasPendingFile: boolean;
  supabaseConfigured: boolean;
  promptValid: boolean;
  hotspotImageReady?: boolean;
  hotspotTargetReady?: boolean;
}): boolean {
  if (!input.hasPendingFile || !input.supabaseConfigured || !input.promptValid) {
    return false;
  }
  if (input.questionType === 'hotspot') {
    return Boolean(input.hotspotImageReady && input.hotspotTargetReady);
  }
  return true;
}

export interface QuestionImageRemovePlan {
  clearDraftOnly: boolean;
  storageUrlsToDelete: string[];
  shouldSyncDb: boolean;
}

/**
 * Xác định hành động khi giáo viên bấm "Xóa ảnh" trên ảnh minh họa / ảnh Hotspot:
 * - Nếu chỉ mới có bản nháp cục bộ (chưa có URL đã lưu): chỉ gỡ bản nháp, không đụng Storage hay DB.
 * - Nếu đã có ảnh lưu trên Supabase Storage: trả về danh sách URL cần xóa khỏi Storage và đồng bộ DB.
 */
export function resolveQuestionImageRemovePlan(input: {
  savedImageUrl?: string | null;
  hasPendingDraft: boolean;
  hasStorageBackend: boolean;
  persistedQuestionId?: string | null;
}): QuestionImageRemovePlan {
  const cleanSavedUrl = (input.savedImageUrl || '').trim();
  if (!cleanSavedUrl) {
    return {
      clearDraftOnly: input.hasPendingDraft,
      storageUrlsToDelete: [],
      shouldSyncDb: false,
    };
  }
  const hasStoragePath = Boolean(extractHotspotStoragePathFromUrl(cleanSavedUrl));
  if (!hasStoragePath || !input.hasStorageBackend) {
    return {
      clearDraftOnly: false,
      storageUrlsToDelete: [],
      shouldSyncDb: false,
    };
  }
  return {
    clearDraftOnly: false,
    storageUrlsToDelete: [cleanSavedUrl],
    shouldSyncDb: Boolean(input.persistedQuestionId),
  };
}

/**
 * Tách đường dẫn file trong Supabase Storage bucket từ URL công khai (hoặc signed URL).
 * Trả về null nếu URL là Data URL, Blob URL, rỗng hoặc không thuộc bucket chỉ định.
 */
export function extractHotspotStoragePathFromUrl(
  imageUrl: string | null | undefined,
  bucketName = 'hotspot-images'
): string | null {
  if (!imageUrl || typeof imageUrl !== 'string') return null;
  const trimmed = imageUrl.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return null;
  }

  const escapedBucket = bucketName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `/storage/v1/(?:object|render/image)/(?:public/|authenticated/|sign/)?${escapedBucket}/([^?#]+)`
  );
  const match = trimmed.match(pattern);
  if (!match || !match[1]) return null;

  try {
    return decodeURIComponent(match[1]).replace(/^\/+/, '') || null;
  } catch {
    return match[1].replace(/^\/+/, '') || null;
  }
}

/**
 * Chuẩn hóa một chuỗi URL hoặc đường dẫn tương đối thành object key hợp lệ trong bucket Storage.
 * Chặn traversal (`..`) và chuỗi rỗng.
 */
export function normalizeHotspotStoragePath(
  pathOrUrl: string | null | undefined,
  bucketName = 'hotspot-images'
): string | null {
  if (!pathOrUrl || typeof pathOrUrl !== 'string') return null;
  const trimmed = pathOrUrl.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return null;
  }
  const fromUrl = extractHotspotStoragePathFromUrl(trimmed, bucketName);
  if (fromUrl) {
    return fromUrl.includes('..') ? null : fromUrl;
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || trimmed.startsWith('//')) {
    return null;
  }
  const clean = trimmed.replace(/^\/+/, '').split(/[?#]/)[0].trim();
  if (!clean || clean.includes('..') || clean.includes('\\')) {
    return null;
  }
  return clean;
}

/**
 * Lọc giữ lại chỉ những đường dẫn Storage không còn được bất kỳ câu hỏi khác tham chiếu.
 */
export function filterUnreferencedStoragePaths(
  candidatePaths: string[],
  otherQuestions: Array<Pick<Question, 'id' | 'payload' | 'explanation'>> = [],
  excludeQuestionId?: string,
  bucketName = 'hotspot-images'
): string[] {
  const normalizedCandidates = Array.from(
    new Set(
      candidatePaths
        .map((p) => normalizeHotspotStoragePath(p, bucketName))
        .filter((p): p is string => Boolean(p))
    )
  );
  if (normalizedCandidates.length === 0) return [];

  const referencedByOthers = new Set<string>();
  for (const q of otherQuestions) {
    if (excludeQuestionId && q.id === excludeQuestionId) continue;
    for (const path of extractQuestionStoragePaths(q, bucketName)) {
      referencedByOthers.add(path);
    }
  }

  return normalizedCandidates.filter((p) => !referencedByOthers.has(p));
}

/**
 * Tìm danh sách URL ảnh Supabase Storage đã bị xóa khỏi nội dung giải thích khi so sánh trước và sau chỉnh sửa.
 */
export function diffRemovedExplanationStorageUrls(
  prevExplanation: string | null | undefined,
  nextExplanation: string | null | undefined,
  bucketName = 'hotspot-images'
): string[] {
  const prevUrls = extractExplanationImageUrls(prevExplanation, {
    allowBlobUrls: true,
  });
  if (prevUrls.length === 0) return [];

  const nextPathSet = new Set(
    extractExplanationImageUrls(nextExplanation, { allowBlobUrls: true })
      .map((u) => extractHotspotStoragePathFromUrl(u, bucketName))
      .filter((p): p is string => Boolean(p))
  );

  const removed: string[] = [];
  const seenPaths = new Set<string>();
  for (const url of prevUrls) {
    const path = extractHotspotStoragePathFromUrl(url, bucketName);
    if (!path || nextPathSet.has(path) || seenPaths.has(path)) continue;
    seenPaths.add(path);
    removed.push(url);
  }
  return removed;
}

/**
 * Xóa bỏ đúng 1 URL ảnh cụ thể khỏi chuỗi explanation (dùng để đồng bộ DB ngay khi giáo viên xóa ảnh giải thích).
 */
export function removeExplanationImageUrl(
  raw: string | null | undefined,
  urlToRemove: string
): string {
  const cleanTarget = urlToRemove.trim();
  if (!cleanTarget) return sanitizeExplanationContent(raw);
  const targetPath = extractHotspotStoragePathFromUrl(cleanTarget);
  const withPreview = sanitizeExplanationContent(raw, { allowBlobUrls: true });
  if (!withPreview) return '';

  const lines = withPreview.split('\n');
  const keptLines: string[] = [];
  for (const line of lines) {
    let hadMatch = false;
    const replacedLine = line.replace(
      EXPLANATION_IMAGE_TOKEN_REGEX,
      (full, _rawAlt: string, rawUrl: string) => {
        const candidate = String(rawUrl || '').trim();
        const candidatePath = targetPath
          ? extractHotspotStoragePathFromUrl(candidate)
          : null;
        if (
          candidate === cleanTarget ||
          (targetPath && candidatePath && candidatePath === targetPath)
        ) {
          hadMatch = true;
          return '';
        }
        return full;
      }
    );
    if (hadMatch && !replacedLine.trim()) {
      continue;
    }
    keptLines.push(replacedLine);
  }
  return sanitizeExplanationContent(keptLines.join('\n'));
}

/**
 * Trả về bản sao payload đã gỡ bỏ `imageUrl` (và `imageAlt` nếu không phải hotspot) để đồng bộ DB khi xóa ảnh.
 */
export function buildQuestionPayloadWithoutImage(
  payload: QuestionPayload
): QuestionPayload {
  if (!payload || typeof payload !== 'object') return payload;
  if ('hotspotTarget' in payload) {
    const { imageUrl: _dropUrl, ...rest } = payload;
    return rest as QuestionPayload;
  }
  const { imageUrl: _dropUrl, imageAlt: _dropAlt, ...rest } = payload;
  return rest as QuestionPayload;
}

/**
 * Trả về bản sao payload đã cập nhật `imageUrl` (và `imageAlt` tùy chọn) để đồng bộ DB khi thay ảnh mới ngay lập tức.
 */
export function buildQuestionPayloadWithImage(
  payload: QuestionPayload,
  imageUrl: string,
  imageAlt?: string
): QuestionPayload {
  const cleanUrl = imageUrl.trim();
  if (!cleanUrl) return buildQuestionPayloadWithoutImage(payload);
  const cleanAlt = typeof imageAlt === 'string' ? imageAlt.trim() : '';
  return {
    ...payload,
    imageUrl: cleanUrl,
    ...(cleanAlt ? { imageAlt: cleanAlt } : {}),
  } as QuestionPayload;
}

/**
 * Xác định đường dẫn ảnh cũ trên Storage cần xóa khi giáo viên sửa câu hỏi (đổi sang ảnh khác hoặc đổi dạng câu hỏi).
 */
export function getObsoleteHotspotStoragePath(
  oldImageUrl: string | null | undefined,
  newImageUrl: string | null | undefined,
  remainingQuestions: Question[] = [],
  bucketName = 'hotspot-images'
): string | null {
  const oldPath = extractHotspotStoragePathFromUrl(oldImageUrl, bucketName);
  if (!oldPath) return null;

  const newPath = extractHotspotStoragePathFromUrl(newImageUrl, bucketName);
  if (newPath && newPath === oldPath) return null;

  const stillReferenced = remainingQuestions.some((q) => {
    const url = 'imageUrl' in q.payload ? q.payload.imageUrl : undefined;
    return extractHotspotStoragePathFromUrl(url, bucketName) === oldPath;
  });
  return stillReferenced ? null : oldPath;
}

/**
 * Thu thập tất cả đường dẫn Storage (ảnh Hotspot, ảnh minh họa payload.imageUrl và ảnh trong giải thích explanation) của một câu hỏi.
 */
export function extractQuestionStoragePaths(
  question: Pick<Question, 'payload' | 'explanation'>,
  bucketName = 'hotspot-images'
): string[] {
  const paths = new Set<string>();
  const payloadUrl =
    'imageUrl' in question.payload ? question.payload.imageUrl : undefined;
  const payloadPath = extractHotspotStoragePathFromUrl(payloadUrl, bucketName);
  if (payloadPath) {
    paths.add(payloadPath);
  }
  for (const expUrl of extractExplanationImageUrls(question.explanation)) {
    const expPath = extractHotspotStoragePathFromUrl(expUrl, bucketName);
    if (expPath) {
      paths.add(expPath);
    }
  }
  return Array.from(paths);
}

/**
 * Xác định toàn bộ đường dẫn ảnh cũ trên Storage (payload.imageUrl + ảnh giải thích) cần xóa khi cập nhật câu hỏi.
 */
export function getObsoleteQuestionStoragePathsOnUpdate(
  oldQuestion: Pick<Question, 'payload' | 'explanation'>,
  newQuestion: Pick<Question, 'payload' | 'explanation'>,
  remainingQuestions: Question[] = [],
  bucketName = 'hotspot-images'
): string[] {
  const oldPaths = extractQuestionStoragePaths(oldQuestion, bucketName);
  if (oldPaths.length === 0) return [];

  const newPathSet = new Set(extractQuestionStoragePaths(newQuestion, bucketName));
  const remainingPathSet = new Set<string>();
  for (const q of remainingQuestions) {
    for (const path of extractQuestionStoragePaths(q, bucketName)) {
      remainingPathSet.add(path);
    }
  }

  return oldPaths.filter((p) => !newPathSet.has(p) && !remainingPathSet.has(p));
}

/**
 * Thu thập danh sách đường dẫn ảnh trên Storage cần xóa khi xóa 1 hoặc nhiều câu hỏi (bao gồm ảnh Hotspot, minh họa và ảnh trong giải thích).
 */
export function collectHotspotStoragePathsToDelete(
  deletedQuestions: Question[],
  remainingQuestions: Question[] = [],
  bucketName = 'hotspot-images'
): string[] {
  const remainingPaths = new Set<string>();
  for (const q of remainingQuestions) {
    for (const path of extractQuestionStoragePaths(q, bucketName)) {
      remainingPaths.add(path);
    }
  }

  const toDelete = new Set<string>();
  for (const q of deletedQuestions) {
    for (const path of extractQuestionStoragePaths(q, bucketName)) {
      if (!remainingPaths.has(path)) {
        toDelete.add(path);
      }
    }
  }

  return Array.from(toDelete);
}

export type ToastVariant = 'success' | 'warning' | 'error' | 'info';

export const TOAST_VARIANT_TITLES: Record<ToastVariant, string> = {
  success: 'THÀNH CÔNG!',
  warning: 'CẢNH BÁO!',
  error: 'LỖI THAO TÁC!',
  info: 'THÔNG BÁO!',
};

/**
 * Tự động phân loại mức độ thông báo (success / warning / error / info) từ cờ lỗi hoặc nội dung thông điệp.
 */
export function resolveToastVariant(
  msg: string,
  variantOrIsError: boolean | ToastVariant = false
): ToastVariant {
  if (typeof variantOrIsError === 'string') {
    return variantOrIsError;
  }
  const lower = msg.trim().toLowerCase();
  if (variantOrIsError) {
    const isWarningMessage =
      lower.includes('nhưng') ||
      lower.startsWith('vui lòng') ||
      lower.includes('cảnh báo') ||
      lower.includes('chưa cấu hình') ||
      lower.includes('không đọc được dòng dữ liệu nào');
    return isWarningMessage ? 'warning' : 'error';
  }
  const isInfoMessage =
    lower.includes('đã tạm tắt') ||
    lower.includes('sao chép') ||
    lower.startsWith('thông báo') ||
    lower.startsWith('đang ');
  return isInfoMessage ? 'info' : 'success';
}

export interface TeacherPermissions {
  role: AdminRole;
  label: string;
  shortLabel: string;
  description: string;
  canAccessAllSchools: boolean;
  canManageSchools: boolean;
  canManageClassesAndStudents: boolean;
  canViewTeachers: boolean;
  canManageTeachers: boolean;
  canEditQuestionBank: boolean;
  canAssignClassTasks: boolean;
  canHostBattle: boolean;
  canManageSupabase: boolean;
}

export const ADMIN_ROLE_LIST: AdminRole[] = ['teacher_lv1', 'teacher_lv2', 'master'];

export const ADMIN_ROLE_PERMISSIONS: Record<AdminRole, TeacherPermissions> = {
  teacher_lv1: {
    role: 'teacher_lv1',
    label: 'Giáo viên Giảng dạy (LV1)',
    shortLabel: 'GV Giảng dạy (LV1)',
    description:
      'Chỉ có quyền xem dữ liệu (Trường/Lớp/Học sinh, Ngân hàng Câu hỏi, Bài tập Lớp và Báo cáo). Không thể thêm, sửa hoặc xóa bất kỳ dữ liệu nào.',
    canAccessAllSchools: true,
    canManageSchools: false,
    canManageClassesAndStudents: false,
    canViewTeachers: false,
    canManageTeachers: false,
    canEditQuestionBank: false,
    canAssignClassTasks: false,
    canHostBattle: false,
    canManageSupabase: false,
  },
  teacher_lv2: {
    role: 'teacher_lv2',
    label: 'Giáo viên Chuyên môn (LV2)',
    shortLabel: 'GV Chuyên môn (LV2)',
    description:
      'Toàn quyền quản trị Trường/Lớp/Học sinh, Ngân hàng câu hỏi & Bộ đề, Giao bài tập lớp và Báo cáo. Chỉ xem danh sách Giáo viên; không có quyền Thi đấu Realtime và Kết nối Supabase.',
    canAccessAllSchools: true,
    canManageSchools: true,
    canManageClassesAndStudents: true,
    canViewTeachers: true,
    canManageTeachers: false,
    canEditQuestionBank: true,
    canAssignClassTasks: true,
    canHostBattle: false,
    canManageSupabase: false,
  },
  master: {
    role: 'master',
    label: 'Giáo viên Master',
    shortLabel: 'Giáo viên Master',
    description:
      'Có mọi quyền trên toàn hệ thống: quản trị Trường/Lớp/Học sinh, toàn quyền thêm/sửa/xóa và phân quyền Giáo viên, Ngân hàng câu hỏi, Bài tập, Thi đấu Realtime và Supabase.',
    canAccessAllSchools: true,
    canManageSchools: true,
    canManageClassesAndStudents: true,
    canViewTeachers: true,
    canManageTeachers: true,
    canEditQuestionBank: true,
    canAssignClassTasks: true,
    canHostBattle: true,
    canManageSupabase: true,
  },
};

export function normalizeAdminRole(role?: string | null): AdminRole {
  if (role === 'master' || role === 'super_admin') return 'master';
  if (role === 'teacher_lv2') return 'teacher_lv2';
  return 'teacher_lv1';
}

export interface TeacherPermissionDetailItem {
  key: string;
  label: string;
  description: string;
  allowed: boolean;
}

export function getTeacherPermissionDetails(
  role?: string | null
): TeacherPermissionDetailItem[] {
  const perms = getTeacherPermissions(role);
  return [
    {
      key: 'schools_classes_students',
      label: 'Quản lý Trường, Lớp học & Học sinh',
      description:
        perms.canManageSchools && perms.canManageClassesAndStudents
          ? 'Toàn quyền thêm/sửa/xóa trường học, lớp học, nhập Excel/CSV học sinh và đặt lại mật khẩu.'
          : 'Chỉ xem — Tài khoản LV1 chỉ được xem danh sách trường, lớp, học sinh và xuất dữ liệu, không thể thêm, sửa hoặc xóa.',
      allowed: perms.canManageSchools && perms.canManageClassesAndStudents,
    },
    {
      key: 'class_tasks',
      label: 'Giao Bài tập Lớp & Reset Giải lao',
      description: perms.canAssignClassTasks
        ? 'Giao nhiệm vụ theo lớp, chỉnh sửa tiêu đề, sắp xếp/xóa nhiệm vụ và reset thời gian giải lao học sinh.'
        : 'Chỉ xem — Tài khoản LV1 chỉ được xem danh sách nhiệm vụ và lịch sử nộp bài, không thể chỉnh sửa hay reset.',
      allowed: perms.canAssignClassTasks,
    },
    {
      key: 'reports_csv',
      label: 'Xem Thống kê & Xuất Báo cáo CSV',
      description:
        'Theo dõi lịch sử nộp bài, xếp hạng và xuất dữ liệu báo cáo chuẩn UTF-8 BOM cho Excel.',
      allowed: true,
    },
    {
      key: 'question_bank_edit',
      label: 'Chỉnh sửa Ngân hàng Câu hỏi & Bộ đề',
      description: perms.canEditQuestionBank
        ? 'Toàn quyền thêm, sửa, xóa, sắp xếp 4 tầng (Mô-đun, Nhóm, Phần, Câu hỏi Hotspot) và Bộ đề.'
        : 'Chỉ xem — Tài khoản LV1 chỉ có quyền xem Ngân hàng Câu hỏi và Bộ đề.',
      allowed: perms.canEditQuestionBank,
    },
    {
      key: 'realtime_battle',
      label: 'Tổ chức & Điều phối Thi đấu Realtime',
      description: perms.canHostBattle
        ? 'Bật chế độ thi đấu theo lớp, cấu hình thẻ kỹ năng và điều khiển phòng thi đấu trực tiếp.'
        : 'Không có quyền — Chỉ dành cho Giáo viên Master; tài khoản LV1 và LV2 không thể mở hoặc điều khiển phòng Thi đấu Realtime.',
      allowed: perms.canHostBattle,
    },
    {
      key: 'manage_supabase',
      label: 'Kết nối & Đồng bộ CSDL Supabase',
      description: perms.canManageSupabase
        ? 'Kiểm tra lược đồ 17 bảng, sao chép SQL và đồng bộ dữ liệu học vụ với Supabase.'
        : 'Không có quyền — Chỉ dành cho Giáo viên Master; tài khoản LV1 và LV2 không thể kết nối hoặc đồng bộ Supabase.',
      allowed: perms.canManageSupabase,
    },
    {
      key: 'manage_teachers',
      label: 'Quản lý & Phân quyền Tài khoản Giáo viên',
      description: perms.canManageTeachers
        ? 'Cấp mới, chỉnh sửa vai trò, khóa/mở khóa, xóa tài khoản giáo viên và đồng bộ bảng admin_teachers.'
        : perms.canViewTeachers
          ? 'Chỉ xem — Tài khoản LV2 chỉ xem được danh sách giáo viên và chi tiết quyền, không thể thêm, sửa hoặc xóa.'
          : 'Không có quyền — Tài khoản LV1 không xem và không quản lý danh sách giáo viên.',
      allowed: perms.canManageTeachers,
    },
  ];
}

export function normalizeTeacherStatus(status?: string | null): TeacherAccountStatus {
  return status === 'locked' ? 'locked' : 'active';
}

export function getTeacherPermissions(role?: string | null): TeacherPermissions {
  return ADMIN_ROLE_PERMISSIONS[normalizeAdminRole(role)];
}

export function canDeleteOrDemoteMaster(
  teachers: Array<{ userId: string; role: string; status?: string | null }>,
  targetUserId: string,
  nextRole?: AdminRole,
  nextStatus?: TeacherAccountStatus
): { ok: boolean; error?: string } {
  const target = teachers.find((t) => t.userId === targetUserId);
  if (!target) {
    return { ok: false, error: 'Không tìm thấy tài khoản giáo viên.' };
  }
  const targetRole = normalizeAdminRole(target.role);
  const targetActive = normalizeTeacherStatus(target.status) === 'active';
  const effectiveNextRole = nextRole ?? targetRole;
  const effectiveNextActive =
    nextRole === undefined && nextStatus === undefined
      ? false
      : (nextStatus ?? normalizeTeacherStatus(target.status)) === 'active';

  const willLoseActiveMaster =
    targetRole === 'master' &&
    targetActive &&
    (effectiveNextRole !== 'master' || !effectiveNextActive);

  if (willLoseActiveMaster) {
    const activeMasterCount = teachers.filter(
      (t) =>
        normalizeAdminRole(t.role) === 'master' &&
        normalizeTeacherStatus(t.status) === 'active'
    ).length;
    if (activeMasterCount <= 1) {
      return {
        ok: false,
        error:
          'Phải giữ lại ít nhất 1 tài khoản Giáo viên Master đang hoạt động trong hệ thống.',
      };
    }
  }
  return { ok: true };
}

export function filterTeachers<
  T extends { fullName: string; email: string; role: string; status?: string | null }
>(
  teachers: T[],
  searchQuery: string,
  roleFilter: 'all' | AdminRole,
  statusFilter: 'all' | TeacherAccountStatus = 'all'
): T[] {
  const q = searchQuery.trim().toLowerCase();
  return teachers.filter((t) => {
    const normalizedRole = normalizeAdminRole(t.role);
    const normalizedStatus = normalizeTeacherStatus(t.status);
    if (roleFilter !== 'all' && normalizedRole !== roleFilter) {
      return false;
    }
    if (statusFilter !== 'all' && normalizedStatus !== statusFilter) {
      return false;
    }
    if (!q) return true;
    return (
      t.fullName.toLowerCase().includes(q) ||
      t.email.toLowerCase().includes(q)
    );
  });
}

export function summarizeTeachersByRole(
  teachers: Array<{ role: string }>
): Record<AdminRole, number> & { total: number } {
  const counts: Record<AdminRole, number> & { total: number } = {
    teacher_lv1: 0,
    teacher_lv2: 0,
    master: 0,
    total: teachers.length,
  };
  for (const t of teachers) {
    counts[normalizeAdminRole(t.role)] += 1;
  }
  return counts;
}

export function summarizeTeacherStatuses(
  teachers: Array<{ status?: string | null }>
): Record<TeacherAccountStatus, number> & { total: number } {
  const counts: Record<TeacherAccountStatus, number> & { total: number } = {
    active: 0,
    locked: 0,
    total: teachers.length,
  };
  for (const t of teachers) {
    counts[normalizeTeacherStatus(t.status)] += 1;
  }
  return counts;
}

export interface AdminTeacherSupabaseRow {
  user_id: string;
  full_name: string;
  email: string;
  password_hash: string;
  role: AdminRole;
  status: TeacherAccountStatus;
  created_at: string;
}

export function buildAdminTeachersSupabasePayload(
  teachers: Array<{
    userId: string;
    fullName: string;
    email: string;
    password: string;
    role: string;
    status?: string | null;
    createdAt?: string;
  }>
): AdminTeacherSupabaseRow[] {
  const now = new Date().toISOString();
  const seenEmails = new Set<string>();
  const rows: AdminTeacherSupabaseRow[] = [];
  for (const t of teachers) {
    const email = t.email.trim().toLowerCase();
    const userId = t.userId.trim();
    if (!userId || !email || seenEmails.has(email)) continue;
    seenEmails.add(email);
    rows.push({
      user_id: userId,
      full_name: t.fullName.trim() || email,
      email,
      password_hash: t.password || '',
      role: normalizeAdminRole(t.role),
      status: normalizeTeacherStatus(t.status),
      created_at: t.createdAt || now,
    });
  }
  return rows;
}

export function mapSupabaseRowToAdminTeacher(
  row: Record<string, unknown>,
  existing?: {
    userId: string;
    fullName: string;
    email: string;
    password: string;
    role: AdminRole;
    status: TeacherAccountStatus;
    createdAt: string;
  }
) {
  const email = String(row.email ?? existing?.email ?? '')
    .trim()
    .toLowerCase();
  const userId = String(row.user_id ?? existing?.userId ?? '').trim();
  if (!userId || !email) return null;

  const remoteHash =
    typeof row.password_hash === 'string' ? row.password_hash.trim() : '';

  return {
    userId,
    fullName: String(row.full_name ?? existing?.fullName ?? email).trim() || email,
    email,
    password: remoteHash || existing?.password || '',
    role: normalizeAdminRole(
      typeof row.role === 'string' ? row.role : existing?.role
    ),
    status: normalizeTeacherStatus(
      typeof row.status === 'string' ? row.status : existing?.status
    ),
    createdAt: String(
      row.created_at ?? existing?.createdAt ?? new Date().toISOString()
    ),
  };
}

export function mergeRemoteTeachersWithLocal<
  T extends {
    userId: string;
    fullName: string;
    email: string;
    password: string;
    role: AdminRole;
    status: TeacherAccountStatus;
    createdAt: string;
  }
>(localTeachers: T[], remoteRows: Array<Record<string, unknown>>) {
  const next = localTeachers.map((t) => ({ ...t }));
  let addedCount = 0;
  let updatedCount = 0;

  for (const row of remoteRows) {
    const rowUserId = String(row.user_id ?? '').trim();
    const rowEmail = String(row.email ?? '')
      .trim()
      .toLowerCase();
    if (!rowUserId || !rowEmail) continue;

    const matchIdx = next.findIndex(
      (t) =>
        t.userId === rowUserId ||
        t.email.trim().toLowerCase() === rowEmail
    );

    if (matchIdx >= 0) {
      const existing = next[matchIdx];
      const mapped = mapSupabaseRowToAdminTeacher(row, existing);
      if (!mapped) continue;
      const changed =
        mapped.fullName !== existing.fullName ||
        mapped.email !== existing.email ||
        mapped.role !== existing.role ||
        mapped.status !== existing.status ||
        (Boolean(row.password_hash) && mapped.password !== existing.password);
      next[matchIdx] = {
        ...existing,
        ...mapped,
        // Keep local userId stability when matched by email unless remote matches directly
        userId: existing.userId,
      };
      if (changed) updatedCount += 1;
    } else {
      const mapped = mapSupabaseRowToAdminTeacher(row);
      if (!mapped) continue;
      next.push(mapped as T);
      addedCount += 1;
    }
  }

  return { merged: next, addedCount, updatedCount };
}

export function isSafeRemoteSupabaseUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !host ||
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    if (
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2[0-9]|3[01])\./.test(host) ||
      /^fc00:/i.test(host) ||
      /^fd[0-9a-f]{2}:/i.test(host) ||
      /^fe80:/i.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function filterSchools(schools: School[], query: string): School[] {
  const q = query.trim().toLowerCase();
  if (!q) return schools;
  return schools.filter(
    (s) =>
      s.name.toLowerCase().includes(q) || s.district.toLowerCase().includes(q)
  );
}

export function summarizeSchoolHierarchyStats(
  schoolId: string,
  classes: SchoolClass[],
  students: StudentProfile[]
): {
  classCount: number;
  studentCount: number;
  classNames: string[];
} {
  const schoolClasses = classes.filter((c) => c.schoolId === schoolId);
  const classIds = new Set(schoolClasses.map((c) => c.id));
  const studentCount = students.filter((st) => classIds.has(st.classId)).length;
  return {
    classCount: schoolClasses.length,
    studentCount,
    classNames: schoolClasses.map((c) => c.name),
  };
}

export function filterClassesByGradeAndQuery(
  classes: SchoolClass[],
  gradeFilter: string,
  query: string
): SchoolClass[] {
  const q = query.trim().toLowerCase();
  return classes.filter((c) => {
    if (gradeFilter !== 'all' && c.grade !== gradeFilter) return false;
    if (
      q &&
      !c.name.toLowerCase().includes(q) &&
      !c.grade.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });
}

export function summarizeClassStudentStats(
  classId: string,
  students: StudentProfile[]
): {
  studentCount: number;
  customPasswordCount: number;
  breakReadyCount: number;
} {
  const list = students.filter((s) => s.classId === classId);
  let customPasswordCount = 0;
  let breakReadyCount = 0;
  for (const st of list) {
    if (st.isCustomPassword) customPasswordCount += 1;
    if (st.alwaysBreakReady) breakReadyCount += 1;
  }
  return {
    studentCount: list.length,
    customPasswordCount,
    breakReadyCount,
  };
}

export type StudentStatusFilter =
  | 'all'
  | 'default_pw'
  | 'custom_pw'
  | 'break_ready'
  | 'inclusive_d';

export function filterStudentsByStatusAndQuery(
  students: StudentProfile[],
  statusFilter: StudentStatusFilter,
  query: string
): StudentProfile[] {
  const q = query.trim().toLowerCase();
  return students.filter((st) => {
    if (statusFilter === 'default_pw' && st.isCustomPassword) return false;
    if (statusFilter === 'custom_pw' && !st.isCustomPassword) return false;
    if (statusFilter === 'break_ready' && !st.alwaysBreakReady) return false;
    if (statusFilter === 'inclusive_d' && normalizeStudentRank(st.studentRank) !== 'D') {
      return false;
    }
    const nameParts = resolveStudentNameParts(st);
    if (
      q &&
      !nameParts.fullName.toLowerCase().includes(q) &&
      !nameParts.lastName.toLowerCase().includes(q) &&
      !nameParts.firstName.toLowerCase().includes(q) &&
      !st.studentCode.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });
}

// =========================================================================
// Question Bank Import / Export Helpers
// =========================================================================

export interface QuestionBankExportScope {
  module?: IC3Module;
  category?: KnowledgeCategory;
  contentCode?: string;
  questionSetId?: string;
}

export interface QuestionBankExportPackage {
  format: 'ic3-question-bank-v1';
  exportedAt: string;
  scopeLabel: string;
  modules: IC3ModuleRecord[];
  knowledgeCategories: KnowledgeCategoryRecord[];
  knowledgeParts: KnowledgePart[];
  questions: Question[];
  questionSets: QuestionSet[];
}

export interface QuestionBankImportBundle {
  modules: IC3ModuleRecord[];
  knowledgeCategories: KnowledgeCategoryRecord[];
  knowledgeParts: KnowledgePart[];
  questions: Question[];
  questionSets: QuestionSet[];
}

const VALID_QUESTION_TYPES: ReadonlySet<QuestionType> = new Set([
  'single',
  'multiple',
  'true_false',
  'matching',
  'hotspot',
  'matrix_choice',
]);

export function buildQuestionBankExportPackage(
  db: {
    modules?: IC3ModuleRecord[];
    knowledgeCategories?: KnowledgeCategoryRecord[];
    knowledgeParts?: KnowledgePart[];
    questions: Question[];
    questionSets: QuestionSet[];
  },
  scope?: QuestionBankExportScope
): QuestionBankExportPackage {
  const allModules = db.modules ?? [];
  const allCategories = db.knowledgeCategories ?? [];
  const allParts = db.knowledgeParts ?? [];
  const allQuestions = db.questions ?? [];
  const allSets = db.questionSets ?? [];

  if (scope?.questionSetId) {
    const targetSet = allSets.find((s) => s.id === scope.questionSetId);
    const idSet = new Set(targetSet?.questionIds ?? []);
    const questions = allQuestions.filter((q) => idSet.has(q.id));
    const modCodes = new Set(questions.map((q) => q.module));
    const catKeys = new Set(
      questions.map((q) => `${q.module}::${q.category.toUpperCase()}`)
    );
    const partKeys = new Set(
      questions.map(
        (q) =>
          `${q.module}::${q.category.toUpperCase()}::${(q.contentCode || '').toUpperCase()}`
      )
    );
    return {
      format: 'ic3-question-bank-v1',
      exportedAt: new Date().toISOString(),
      scopeLabel: targetSet
        ? `Bộ đề: ${targetSet.title}`
        : `Bộ đề: ${scope.questionSetId}`,
      modules: allModules.filter((m) => modCodes.has(m.code)),
      knowledgeCategories: allCategories.filter((c) =>
        catKeys.has(`${c.module}::${c.code.toUpperCase()}`)
      ),
      knowledgeParts: allParts.filter((p) =>
        partKeys.has(
          `${p.module}::${p.category.toUpperCase()}::${p.code.toUpperCase()}`
        )
      ),
      questions,
      questionSets: targetSet ? [targetSet] : [],
    };
  }

  if (scope?.module) {
    const targetMod = scope.module;
    const targetCat = scope.category?.trim().toUpperCase();
    const targetPart = scope.contentCode?.trim().toUpperCase();

    const questions = allQuestions.filter((q) => {
      if (q.module !== targetMod) return false;
      if (targetCat && q.category.trim().toUpperCase() !== targetCat) {
        return false;
      }
      if (
        targetPart &&
        (q.contentCode || '').trim().toUpperCase() !== targetPart
      ) {
        return false;
      }
      return true;
    });

    const modules = allModules.filter((m) => m.code === targetMod);
    const knowledgeCategories = allCategories.filter((c) => {
      if (c.module !== targetMod) return false;
      if (targetCat && c.code.trim().toUpperCase() !== targetCat) return false;
      return true;
    });
    const knowledgeParts = allParts.filter((p) => {
      if (p.module !== targetMod) return false;
      if (targetCat && p.category.trim().toUpperCase() !== targetCat) {
        return false;
      }
      if (targetPart && p.code.trim().toUpperCase() !== targetPart) {
        return false;
      }
      return true;
    });
    const qIdSet = new Set(questions.map((q) => q.id));
    const questionSets = allSets.filter((s) =>
      s.questionIds.some((id) => qIdSet.has(id))
    );

    const scopeParts = [
      MODULE_LABELS[targetMod] || targetMod,
      targetCat,
      targetPart,
    ].filter(Boolean);

    return {
      format: 'ic3-question-bank-v1',
      exportedAt: new Date().toISOString(),
      scopeLabel: scopeParts.join(' / '),
      modules,
      knowledgeCategories,
      knowledgeParts,
      questions,
      questionSets,
    };
  }

  return {
    format: 'ic3-question-bank-v1',
    exportedAt: new Date().toISOString(),
    scopeLabel: 'Toàn bộ Ngân hàng Câu hỏi',
    modules: [...allModules],
    knowledgeCategories: [...allCategories],
    knowledgeParts: [...allParts],
    questions: [...allQuestions],
    questionSets: [...allSets],
  };
}

export function formatQuestionBankToCsv(questions: Question[]): string {
  const headers = [
    'id',
    'module',
    'level',
    'category',
    'contentCode',
    'topicOrder',
    'topic',
    'type',
    'prompt',
    'instruction',
    'payloadJson',
    'explanation',
    'tips',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const q of questions) {
    lines.push(
      [
        q.id,
        q.module,
        q.level,
        q.category,
        q.contentCode,
        q.topicOrder,
        q.topic,
        q.type,
        q.prompt,
        q.instruction ?? '',
        JSON.stringify(q.payload),
        q.explanation ?? '',
        q.tips ?? '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return '\uFEFF' + lines.join('\r\n');
}

function parseRfc4180CsvRows(rawText: string): string[][] {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

function isValidPayloadForType(type: QuestionType, payload: unknown): boolean {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return false;
  }
  const p = payload as Record<string, unknown>;
  switch (type) {
    case 'single':
      return (
        Array.isArray(p.options) &&
        p.options.length >= 2 &&
        typeof p.correctOptionId === 'string' &&
        p.correctOptionId.trim().length > 0
      );
    case 'multiple':
      return (
        Array.isArray(p.options) &&
        p.options.length >= 2 &&
        Array.isArray(p.correctOptionIds) &&
        p.correctOptionIds.length >= 1
      );
    case 'true_false':
      return Array.isArray(p.statements) && p.statements.length >= 1;
    case 'matching':
      return (
        Array.isArray(p.matchingLeft) &&
        Array.isArray(p.matchingRight) &&
        Array.isArray(p.correctPairs) &&
        p.matchingLeft.length >= 1 &&
        p.matchingRight.length >= 1 &&
        p.correctPairs.length >= 1
      );
    case 'hotspot':
      return (
        getHotspotTargets(p).length >= 1 &&
        (typeof p.imageUrl === 'string' || typeof p.hotspotType === 'string')
      );
    case 'matrix_choice':
      return (
        Array.isArray(p.options) &&
        p.options.length >= 2 &&
        Array.isArray(p.slots) &&
        p.slots.length >= 1 &&
        p.slots.every(
          (s) =>
            Boolean(s && typeof s === 'object') &&
            typeof (s as { id?: unknown }).id === 'string' &&
            typeof (s as { correctOptionId?: unknown }).correctOptionId === 'string' &&
            Boolean((s as { correctOptionId: string }).correctOptionId.trim())
        )
      );
    default:
      return false;
  }
}

function normalizeColumnHeaderKey(header: string): string {
  return header
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const TABULAR_COLUMN_ALIASES: Record<string, string[]> = {
  id: ['id', 'macauhoi', 'questionid'],
  module: ['module', 'modun', 'machuongtrinh', 'chuongtrinh'],
  level: ['level', 'capdo', 'trinhdo'],
  category: ['category', 'nhom', 'nhomkienthuc', 'manhom'],
  contentCode: ['contentcode', 'maphan', 'phankienthuc', 'maphankienthuc'],
  topicOrder: ['topicorder', 'thutu', 'sothutu', 'stt', 'thutucau'],
  topic: ['topic', 'chude', 'chuyende'],
  type: ['type', 'dangcauhoi', 'loaicauhoi', 'loai', 'questiontype'],
  prompt: ['prompt', 'cauhoi', 'noidungcauhoi', 'noidung', 'debai'],
  instruction: ['instruction', 'huongdan', 'huongdanlambai'],
  payloadJson: ['payloadjson', 'payload'],
  options: ['options', 'cacluachon', 'luachon', 'phuongan', 'cacphuongan'],
  optionA: ['optiona', 'dapana', 'phuongana', 'luachona'],
  optionB: ['optionb', 'dapanb', 'phuonganb', 'luachonb'],
  optionC: ['optionc', 'dapanc', 'phuonganc', 'luachonc'],
  optionD: ['optiond', 'dapand', 'phuongand', 'luachond'],
  optionE: ['optione', 'dapane', 'phuongane', 'luachone'],
  optionF: ['optionf', 'dapanf', 'phuonganf', 'luachonf'],
  correctAnswer: ['correctanswer', 'dapandung', 'dapan', 'ketquadung'],
  matchingLeft: ['matchingleft', 'cota', 'traicota', 'vea'],
  matchingRight: ['matchingright', 'cotb', 'phaicotb', 'veb'],
  imageUrl: ['imageurl', 'hinhanh', 'anhminhhoa', 'image'],
  imageAlt: ['imagealt', 'motaanh', 'alt'],
  explanation: ['explanation', 'giaithich'],
  tips: ['tips', 'goiy', 'meo'],
};

function normalizeImportedQuestionType(rawTypeInput: unknown): QuestionType | null {
  const raw = String(rawTypeInput ?? '').trim();
  if (!raw) return 'single';
  if (VALID_QUESTION_TYPES.has(raw as QuestionType)) {
    return raw as QuestionType;
  }
  const key = normalizeColumnHeaderKey(raw);
  if (
    key === 'single' ||
    key === '1dapan' ||
    key === 'motdapan' ||
    key === 'tracnghiem' ||
    key === '1luachon' ||
    key === 'sc'
  ) {
    return 'single';
  }
  if (
    key === 'multiple' ||
    key === 'nhieudapan' ||
    key === 'nhieuluachon' ||
    key === 'tracnghiemnhieudapan' ||
    key === 'mc'
  ) {
    return 'multiple';
  }
  if (
    key === 'truefalse' ||
    key === 'dungsai' ||
    key === 'dungsaitungy' ||
    key === 'tf'
  ) {
    return 'true_false';
  }
  if (
    key === 'matching' ||
    key === 'ghepnoi' ||
    key === 'noicot' ||
    key === 'ghepnoicotab'
  ) {
    return 'matching';
  }
  if (
    key === 'hotspot' ||
    key === 'chondiem' ||
    key === 'chondiemtrenhinh' ||
    key === 'khoanhvung'
  ) {
    return 'hotspot';
  }
  if (
    key === 'matrixchoice' ||
    key === 'matrix' ||
    key === 'dienkhuyet' ||
    key === 'dienkhuyetbangchon' ||
    key === 'bangchon' ||
    key === 'dropdownmatrix'
  ) {
    return 'matrix_choice';
  }
  return null;
}

function normalizeImportedModuleCode(
  rawModuleInput: unknown,
  rawLevelInput?: unknown
): IC3Module {
  const raw = String(rawModuleInput ?? '').trim();
  if (raw) {
    const key = normalizeColumnHeaderKey(raw);
    if (key === 'computingfundamentals' || key === 'cf' || key === 'maytinhcanban') {
      return 'computing_fundamentals';
    }
    if (key === 'keyapplications' || key === 'ka' || key === 'ungdungchuchot') {
      return 'key_applications';
    }
    if (key === 'livingonline' || key === 'lo' || key === 'cuocsongtructuyen') {
      return 'living_online';
    }
    if (key === 'ailiteracy' || key === 'ai') {
      return 'ai_literacy';
    }
    return raw as IC3Module;
  }
  const lvl = String(rawLevelInput ?? '').trim().toUpperCase();
  if (lvl === 'LV2') return 'key_applications';
  if (lvl === 'LV3') return 'living_online';
  return 'computing_fundamentals';
}

function buildSimpleTabularPayload(
  type: QuestionType,
  optionsRaw: string,
  answerRaw: string,
  matchingLeftRaw?: string,
  matchingRightRaw?: string
): QuestionPayload | null {
  const splitTokens = (val: string) =>
    val
      .split(/\r?\n|\|/)
      .map((s) => s.trim())
      .filter(Boolean);

  if (type === 'matching') {
    const leftTokens = splitTokens(matchingLeftRaw ?? '');
    const rightTokens = splitTokens(matchingRightRaw ?? '');
    if (leftTokens.length >= 1 && rightTokens.length >= 1) {
      const matchingLeft = leftTokens.map((text, idx) => ({
        id: `l${idx + 1}`,
        text,
      }));
      const matchingRight = rightTokens.map((text, idx) => ({
        id: `r${idx + 1}`,
        text,
      }));
      const pairTokens = answerRaw
        .split(/[;,|]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const correctPairs: Array<{ leftId: string; rightId: string }> = [];
      if (pairTokens.length > 0) {
        for (const tok of pairTokens) {
          const m = tok.match(/^([a-z0-9]+)\s*[-:=→>]+\s*([a-z0-9]+)$/i);
          if (m) {
            const leftNum = Number(m[1].replace(/^l/i, ''));
            const rightNum = Number(m[2].replace(/^r/i, ''));
            const leftItem = Number.isFinite(leftNum) && leftNum >= 1 ? matchingLeft[leftNum - 1] : undefined;
            const rightItem = Number.isFinite(rightNum) && rightNum >= 1 ? matchingRight[rightNum - 1] : undefined;
            if (leftItem && rightItem) {
              correctPairs.push({ leftId: leftItem.id, rightId: rightItem.id });
            }
          }
        }
      } else if (matchingLeft.length === matchingRight.length) {
        matchingLeft.forEach((l, idx) => {
          correctPairs.push({ leftId: l.id, rightId: matchingRight[idx].id });
        });
      }
      if (correctPairs.length >= 1) {
        return { matchingLeft, matchingRight, correctPairs };
      }
    }

    const pairLines = splitTokens(optionsRaw);
    if (pairLines.length >= 1) {
      const matchingLeft: Array<{ id: string; text: string }> = [];
      const matchingRight: Array<{ id: string; text: string }> = [];
      const correctPairs: Array<{ leftId: string; rightId: string }> = [];
      pairLines.forEach((line, idx) => {
        const parts = line.split(/\s*(?:->|=>|::)\s*/);
        if (parts.length >= 2 && parts[0].trim() && parts[1].trim()) {
          const leftId = `l${idx + 1}`;
          const rightId = `r${idx + 1}`;
          matchingLeft.push({ id: leftId, text: parts[0].trim() });
          matchingRight.push({ id: rightId, text: parts.slice(1).join(' -> ').trim() });
          correctPairs.push({ leftId, rightId });
        }
      });
      if (matchingLeft.length >= 1) {
        return { matchingLeft, matchingRight, correctPairs };
      }
    }
    return null;
  }

  const parts = splitTokens(optionsRaw);
  if (type === 'single' && parts.length >= 2) {
    const options = parts.map((text, idx) => ({
      id: String.fromCharCode(97 + idx),
      text,
    }));
    const ansClean = answerRaw.trim();
    const byLetter = options.find(
      (o, i) =>
        o.id.toLowerCase() === ansClean.toLowerCase() ||
        String(i + 1) === ansClean
    );
    const byText = options.find(
      (o) => o.text.toLowerCase() === ansClean.toLowerCase()
    );
    const correctOptionId = (byLetter ?? byText ?? options[0]).id;
    return { options, correctOptionId };
  }
  if (type === 'multiple' && parts.length >= 2) {
    const options = parts.map((text, idx) => ({
      id: String.fromCharCode(97 + idx),
      text,
    }));
    const tokens = answerRaw
      .split(/[;,|]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const selectedIds = tokens
      .map((tok) => {
        const idxMatch = options.findIndex(
          (o, i) =>
            o.id.toLowerCase() === tok.toLowerCase() ||
            String(i + 1) === tok ||
            o.text.toLowerCase() === tok.toLowerCase()
        );
        return idxMatch >= 0 ? options[idxMatch].id : '';
      })
      .filter(Boolean);
    if (selectedIds.length === 0) return null;
    return { options, correctOptionIds: Array.from(new Set(selectedIds)) };
  }
  if (type === 'true_false' && parts.length >= 1) {
    const boolTokens = answerRaw
      .split(/[;,|]/)
      .map((s) => s.trim().toLowerCase());
    const statements = parts.map((text, idx) => {
      const tok = boolTokens[idx] ?? 'true';
      const isTrue =
        tok === 'true' ||
        tok === '1' ||
        tok === 'đúng' ||
        tok === 'dung' ||
        tok === 't' ||
        tok === 'd';
      return { id: `s${idx + 1}`, text, isTrue };
    });
    return { statements };
  }
  return null;
}

function normalizeImportedQuestion(
  raw: Record<string, unknown>,
  index: number,
  errors: string[],
  warnings: string[]
): Question | null {
  const rowLabel = `Dòng câu ${index + 1}`;
  const rawType = normalizeImportedQuestionType(raw.type);
  if (!rawType) {
    errors.push(
      `${rowLabel}: Dạng câu hỏi "${String(raw.type ?? '')}" không hợp lệ (hỗ trợ single, multiple, true_false, matching, matrix_choice, hotspot hoặc tên tiếng Việt tương ứng).`
    );
    return null;
  }

  const prompt = sanitizePromptContent(String(raw.prompt ?? ''));
  if (!extractPromptPlainText(prompt)) {
    errors.push(`${rowLabel}: Thiếu nội dung câu hỏi (prompt).`);
    return null;
  }

  const mod = normalizeImportedModuleCode(raw.module, raw.level);
  const level = (
    String(raw.level ?? defaultLevelForModule(mod)).trim().toUpperCase() ||
    defaultLevelForModule(mod)
  ) as IC3Level;
  const category = (
    String(raw.category ?? 'GM').trim().toUpperCase() || 'GM'
  ) as KnowledgeCategory;
  const contentCode =
    String(raw.contentCode ?? raw.content_code ?? `${category}1`)
      .trim()
      .toUpperCase() || `${category}1`;
  const parsedOrder = Number(raw.topicOrder ?? raw.topic_order ?? index + 1);
  const topicOrder =
    Number.isFinite(parsedOrder) && parsedOrder >= 1
      ? Math.round(parsedOrder)
      : index + 1;
  const topic =
    String(raw.topic ?? '').trim() || `Chuyên đề ${contentCode}`;

  let payload: unknown = raw.payload;
  if (!payload && typeof raw.payloadJson === 'string' && raw.payloadJson.trim()) {
    try {
      payload = JSON.parse(raw.payloadJson);
    } catch {
      errors.push(`${rowLabel}: payloadJson không đúng định dạng JSON.`);
      return null;
    }
  }
  if (!payload) {
    const combinedOptions =
      typeof raw.options === 'string' && raw.options.trim()
        ? raw.options
        : [
            raw.optionA,
            raw.optionB,
            raw.optionC,
            raw.optionD,
            raw.optionE,
            raw.optionF,
          ]
            .map((v) => String(v ?? '').trim())
            .filter(Boolean)
            .join('|');
    const answerText = String(raw.correctAnswer ?? '');
    const leftText = String(raw.matchingLeft ?? '');
    const rightText = String(raw.matchingRight ?? '');
    if (combinedOptions || (leftText && rightText)) {
      payload = buildSimpleTabularPayload(
        rawType,
        combinedOptions,
        answerText,
        leftText,
        rightText
      );
    }
  }

  if (!isValidPayloadForType(rawType, payload)) {
    errors.push(
      `${rowLabel}: Dữ liệu lựa chọn/đáp án không hợp lệ cho dạng "${rawType}".`
    );
    return null;
  }

  const optionalImageUrl = String(raw.imageUrl ?? raw.image_url ?? '').trim();
  const optionalImageAlt = String(raw.imageAlt ?? raw.image_alt ?? '').trim();
  const normalizedPayload =
    rawType !== 'hotspot' &&
    optionalImageUrl &&
    payload &&
    typeof payload === 'object' &&
    !('imageUrl' in (payload as Record<string, unknown>))
      ? ({
          ...(payload as Record<string, unknown>),
          imageUrl: optionalImageUrl,
          ...(optionalImageAlt ? { imageAlt: optionalImageAlt } : {}),
        } as QuestionPayload)
      : (payload as QuestionPayload);

  const rawId = String(raw.id ?? '').trim();
  const id =
    rawId ||
    `q_imp_${slugKey(`${mod}_${contentCode}`) || 'ic3'}_${index + 1}_${Math.abs(
      prompt.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7)
    ).toString(36)}`;
  if (!rawId) {
    warnings.push(`${rowLabel}: Chưa có id, hệ thống đã tự tạo mã "${id}".`);
  }

  const now = new Date().toISOString();
  return {
    id,
    module: mod,
    level,
    category,
    contentCode,
    topicOrder,
    topic,
    type: rawType,
    prompt,
    instruction:
      typeof raw.instruction === 'string' && raw.instruction.trim()
        ? raw.instruction.trim()
        : getDefaultInstructionForQuestionType(rawType),
    payload: normalizedPayload,
    explanation: String(raw.explanation ?? '').trim(),
    tips:
      typeof raw.tips === 'string' && raw.tips.trim()
        ? raw.tips.trim()
        : undefined,
    createdAt: String(raw.createdAt ?? raw.created_at ?? now),
    updatedAt: String(raw.updatedAt ?? raw.updated_at ?? now),
  };
}

function mapTabularRowsToObjects(
  rows: unknown[][],
  sourceLabel: string
): {
  headerIndexMap: Map<string, number>;
  records: Record<string, unknown>[];
  error?: string;
} {
  const nonEmptyRows = rows.filter((r) =>
    r.some((c) => String(c ?? '').trim().length > 0)
  );
  if (nonEmptyRows.length < 2) {
    return {
      headerIndexMap: new Map(),
      records: [],
      error: `${sourceLabel} cần có ít nhất 1 dòng tiêu đề và 1 dòng câu hỏi.`,
    };
  }
  const headers = nonEmptyRows[0].map((h) =>
    normalizeColumnHeaderKey(String(h ?? '').trim())
  );
  const idxMap = new Map<string, number>();
  headers.forEach((h, idx) => {
    if (h && !idxMap.has(h)) idxMap.set(h, idx);
  });

  const findIndex = (canonical: string): number | undefined => {
    const aliases = TABULAR_COLUMN_ALIASES[canonical] ?? [canonical.toLowerCase()];
    for (const alias of aliases) {
      const idx = idxMap.get(alias);
      if (idx !== undefined) return idx;
    }
    return undefined;
  };

  if (findIndex('prompt') === undefined) {
    return {
      headerIndexMap: idxMap,
      records: [],
      error: `${sourceLabel} thiếu cột nội dung câu hỏi ("prompt" hoặc "Nội dung câu hỏi"). Hãy tải file Excel/CSV mẫu để xem cấu trúc chuẩn.`,
    };
  }

  const records: Record<string, unknown>[] = [];
  for (let r = 1; r < nonEmptyRows.length; r += 1) {
    const cols = nonEmptyRows[r];
    const getCol = (canonical: string) => {
      const idx = findIndex(canonical);
      return idx !== undefined ? String(cols[idx] ?? '').trim() : '';
    };
    records.push({
      id: getCol('id'),
      module: getCol('module'),
      level: getCol('level'),
      category: getCol('category'),
      contentCode: getCol('contentCode'),
      topicOrder: getCol('topicOrder'),
      topic: getCol('topic'),
      type: getCol('type') || 'single',
      prompt: getCol('prompt'),
      instruction: getCol('instruction'),
      payloadJson: getCol('payloadJson'),
      options: getCol('options'),
      optionA: getCol('optionA'),
      optionB: getCol('optionB'),
      optionC: getCol('optionC'),
      optionD: getCol('optionD'),
      optionE: getCol('optionE'),
      optionF: getCol('optionF'),
      correctAnswer: getCol('correctAnswer'),
      matchingLeft: getCol('matchingLeft'),
      matchingRight: getCol('matchingRight'),
      imageUrl: getCol('imageUrl'),
      imageAlt: getCol('imageAlt'),
      explanation: getCol('explanation'),
      tips: getCol('tips'),
    });
  }

  return { headerIndexMap: idxMap, records };
}

function finalizeQuestionBankBundle(
  rawModules: Record<string, unknown>[],
  rawCategories: Record<string, unknown>[],
  rawParts: Record<string, unknown>[],
  rawQuestions: Record<string, unknown>[],
  rawSets: Record<string, unknown>[],
  errors: string[],
  warnings: string[]
): {
  bundle: QuestionBankImportBundle;
  warnings: string[];
  errors: string[];
} {
  const questions: Question[] = [];
  rawQuestions.forEach((rq, idx) => {
    const normalized = normalizeImportedQuestion(rq, idx, errors, warnings);
    if (normalized) questions.push(normalized);
  });

  const modulesInput: IC3ModuleRecord[] = rawModules
    .filter((m) => String(m.code ?? '').trim().length > 0)
    .map((m, idx) => {
      const code = String(m.code).trim();
      const level = (
        String(m.level ?? defaultLevelForModule(code)).trim().toUpperCase() ||
        defaultLevelForModule(code)
      ) as IC3Level;
      const rawEnabled = m.isEnabled ?? m.is_enabled;
      return {
        id: String(m.id ?? `mod_${slugKey(code)}`),
        code,
        level,
        title: String(m.title ?? MODULE_LABELS[code] ?? `${level} — ${code}`).trim(),
        description: String(m.description ?? ''),
        orderIndex: Number(m.orderIndex ?? m.order_index ?? idx + 1) || idx + 1,
        isEnabled:
          rawEnabled === undefined || rawEnabled === null
            ? true
            : Boolean(rawEnabled),
      };
    });

  const categoriesInput: KnowledgeCategoryRecord[] = rawCategories
    .filter(
      (c) =>
        String(c.module ?? '').trim().length > 0 &&
        String(c.code ?? '').trim().length > 0
    )
    .map((c, idx) => {
      const mod = String(c.module).trim();
      const code = String(c.code).trim().toUpperCase();
      const rawEnabled = c.isEnabled ?? c.is_enabled;
      return {
        id: String(c.id ?? `cat_${slugKey(`${mod}_${code}`)}`),
        module: mod,
        code,
        title: String(c.title ?? CATEGORY_LABELS[code]?.name ?? `Nhóm ${code}`).trim(),
        description: String(c.description ?? ''),
        orderIndex: Number(c.orderIndex ?? c.order_index ?? idx + 1) || idx + 1,
        isEnabled:
          rawEnabled === undefined || rawEnabled === null
            ? true
            : Boolean(rawEnabled),
      };
    });

  const partsInput: KnowledgePart[] = rawParts
    .filter(
      (p) =>
        String(p.module ?? '').trim().length > 0 &&
        String(p.category ?? '').trim().length > 0 &&
        String(p.code ?? '').trim().length > 0
    )
    .map((p, idx) => {
      const mod = String(p.module).trim();
      const category = String(p.category).trim().toUpperCase();
      const code = String(p.code).trim().toUpperCase();
      const level = String(p.level ?? defaultLevelForModule(mod))
        .trim()
        .toUpperCase();
      const rawEnabled = p.isEnabled ?? p.is_enabled;
      return {
        id: String(p.id ?? `part_${slugKey(`${mod}_${category}_${code}`)}`),
        module: mod,
        level,
        category,
        code,
        title: String(p.title ?? `Phần ${code}`).trim(),
        description: String(p.description ?? ''),
        orderIndex: Number(p.orderIndex ?? p.order_index ?? idx + 1) || idx + 1,
        isEnabled:
          rawEnabled === undefined || rawEnabled === null
            ? true
            : Boolean(rawEnabled),
      };
    });

  const now = new Date().toISOString();
  const questionSetsInput: QuestionSet[] = rawSets
    .filter((s) => String(s.title ?? '').trim().length > 0)
    .map((s, idx) => {
      const rawQIds = s.questionIds ?? s.question_ids;
      const questionIds = Array.isArray(rawQIds)
        ? rawQIds.filter((id): id is string => typeof id === 'string')
        : typeof rawQIds === 'string'
          ? rawQIds
              .split(/[;,|]/)
              .map((x) => x.trim())
              .filter(Boolean)
          : [];
      return {
        id: String(s.id ?? `set_imp_${idx + 1}`),
        title: String(s.title).trim(),
        description: String(s.description ?? ''),
        level: typeof s.level === 'string' && s.level.trim() ? s.level.trim() : undefined,
        category:
          typeof s.category === 'string' && s.category.trim()
            ? s.category.trim()
            : undefined,
        contentCode:
          typeof s.contentCode === 'string' && s.contentCode.trim()
            ? s.contentCode.trim()
            : typeof s.content_code === 'string' && s.content_code.trim()
              ? s.content_code.trim()
              : undefined,
        questionIds,
        createdAt: String(s.createdAt ?? s.created_at ?? now),
        updatedAt: String(s.updatedAt ?? s.updated_at ?? now),
      };
    });

  const synthesized = buildQuestionBankSupabasePayload({
    modules: modulesInput,
    knowledgeCategories: categoriesInput,
    knowledgeParts: partsInput,
    questions,
    questionSets: questionSetsInput,
  });

  return {
    bundle: {
      modules: synthesized.modules.map((m) => ({
        id: m.id,
        code: m.code,
        level: m.level,
        title: m.title,
        description: m.description,
        orderIndex: m.order_index,
        isEnabled: m.is_enabled,
      })),
      knowledgeCategories: synthesized.categories.map((c) => ({
        id: c.id,
        module: c.module,
        code: c.code,
        title: c.title,
        description: c.description,
        orderIndex: c.order_index,
        isEnabled: c.is_enabled,
      })),
      knowledgeParts: synthesized.parts.map((p) => ({
        id: p.id,
        module: p.module,
        level: p.level,
        category: p.category,
        code: p.code,
        title: p.title,
        description: p.description,
        orderIndex: p.order_index,
        isEnabled: p.is_enabled,
      })),
      questions,
      questionSets: questionSetsInput,
    },
    warnings,
    errors,
  };
}

export function parseQuestionBankTabularRows(
  rows: unknown[][],
  options?: {
    sourceLabel?: string;
    questionSetRows?: unknown[][];
    defaultContext?: {
      module?: IC3Module;
      level?: IC3Level;
      category?: KnowledgeCategory;
      contentCode?: string;
    };
  }
): {
  bundle: QuestionBankImportBundle;
  warnings: string[];
  errors: string[];
} {
  const emptyBundle: QuestionBankImportBundle = {
    modules: [],
    knowledgeCategories: [],
    knowledgeParts: [],
    questions: [],
    questionSets: [],
  };
  const warnings: string[] = [];
  const errors: string[] = [];
  const sourceLabel = options?.sourceLabel ?? 'Bảng dữ liệu';

  const mapped = mapTabularRowsToObjects(rows, sourceLabel);
  if (mapped.error) {
    errors.push(mapped.error);
    return { bundle: emptyBundle, warnings, errors };
  }

  const rawQuestions = mapped.records.map((rec) => ({
    ...rec,
    module: rec.module || options?.defaultContext?.module || '',
    level: rec.level || options?.defaultContext?.level || '',
    category: rec.category || options?.defaultContext?.category || 'GM',
    contentCode:
      rec.contentCode || options?.defaultContext?.contentCode || '',
  }));

  let rawSets: Record<string, unknown>[] = [];
  if (options?.questionSetRows && options.questionSetRows.length >= 2) {
    const setRows = options.questionSetRows.filter((r) =>
      r.some((c) => String(c ?? '').trim().length > 0)
    );
    if (setRows.length >= 2) {
      const setHeaders = setRows[0].map((h) =>
        normalizeColumnHeaderKey(String(h ?? '').trim())
      );
      const sMap = new Map<string, number>();
      setHeaders.forEach((h, i) => {
        if (h && !sMap.has(h)) sMap.set(h, i);
      });
      const getS = (cols: unknown[], key: string) => {
        const idx = sMap.get(key);
        return idx !== undefined ? String(cols[idx] ?? '').trim() : '';
      };
      for (let i = 1; i < setRows.length; i += 1) {
        const cols = setRows[i];
        const title = getS(cols, 'title') || getS(cols, 'tenbode');
        if (!title) continue;
        rawSets.push({
          id: getS(cols, 'id') || undefined,
          title,
          description: getS(cols, 'description') || getS(cols, 'mota'),
          level: getS(cols, 'level') || getS(cols, 'capdo'),
          category: getS(cols, 'category') || getS(cols, 'nhom'),
          contentCode: getS(cols, 'contentcode') || getS(cols, 'maphan'),
          questionIds: getS(cols, 'questionids') || getS(cols, 'danhsachcauhoi'),
        });
      }
    }
  }

  return finalizeQuestionBankBundle(
    [],
    [],
    [],
    rawQuestions,
    rawSets,
    errors,
    warnings
  );
}

export function parseQuestionBankImportInput(
  rawText: string,
  fileName?: string
): {
  bundle: QuestionBankImportBundle;
  warnings: string[];
  errors: string[];
} {
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  const emptyBundle: QuestionBankImportBundle = {
    modules: [],
    knowledgeCategories: [],
    knowledgeParts: [],
    questions: [],
    questionSets: [],
  };

  if (!trimmed) {
    return {
      bundle: emptyBundle,
      warnings: [],
      errors: ['Nội dung nhập đang trống. Vui lòng chọn file Excel/JSON/CSV hoặc dán dữ liệu.'],
    };
  }

  const warnings: string[] = [];
  const errors: string[] = [];
  const looksLikeJson =
    trimmed.startsWith('{') ||
    trimmed.startsWith('[') ||
    (fileName ? fileName.toLowerCase().endsWith('.json') : false);

  let rawModules: Record<string, unknown>[] = [];
  let rawCategories: Record<string, unknown>[] = [];
  let rawParts: Record<string, unknown>[] = [];
  let rawQuestions: Record<string, unknown>[] = [];
  let rawSets: Record<string, unknown>[] = [];

  if (looksLikeJson) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        rawQuestions = parsed.filter(
          (item): item is Record<string, unknown> =>
            Boolean(item && typeof item === 'object')
        );
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (Array.isArray(obj.modules)) rawModules = obj.modules;
        if (Array.isArray(obj.knowledgeCategories)) {
          rawCategories = obj.knowledgeCategories;
        }
        if (Array.isArray(obj.knowledgeParts)) rawParts = obj.knowledgeParts;
        if (Array.isArray(obj.questions)) rawQuestions = obj.questions;
        if (Array.isArray(obj.questionSets)) rawSets = obj.questionSets;
      } else {
        errors.push('File JSON phải là đối tượng ngân hàng câu hỏi hoặc mảng câu hỏi.');
      }
    } catch {
      errors.push('Nội dung JSON không hợp lệ (lỗi cú pháp JSON).');
      return { bundle: emptyBundle, warnings, errors };
    }
    return finalizeQuestionBankBundle(
      rawModules,
      rawCategories,
      rawParts,
      rawQuestions,
      rawSets,
      errors,
      warnings
    );
  }

  const csvRows = parseRfc4180CsvRows(trimmed);
  return parseQuestionBankTabularRows(csvRows, { sourceLabel: 'File CSV' });
}

export function mergeQuestionBankImport(
  current: Partial<QuestionBankImportBundle>,
  imported: QuestionBankImportBundle,
  mode: 'merge' | 'replace'
): QuestionBankImportBundle {
  if (mode === 'replace') {
    const normalized = buildQuestionBankSupabasePayload({
      modules: imported.modules,
      knowledgeCategories: imported.knowledgeCategories,
      knowledgeParts: imported.knowledgeParts,
      questions: imported.questions,
      questionSets: imported.questionSets,
    });
    return {
      modules: normalized.modules.map((m) => ({
        id: m.id,
        code: m.code,
        level: m.level,
        title: m.title,
        description: m.description,
        orderIndex: m.order_index,
        isEnabled: m.is_enabled,
      })),
      knowledgeCategories: normalized.categories.map((c) => ({
        id: c.id,
        module: c.module,
        code: c.code,
        title: c.title,
        description: c.description,
        orderIndex: c.order_index,
        isEnabled: c.is_enabled,
      })),
      knowledgeParts: normalized.parts.map((p) => ({
        id: p.id,
        module: p.module,
        level: p.level,
        category: p.category,
        code: p.code,
        title: p.title,
        description: p.description,
        orderIndex: p.order_index,
        isEnabled: p.is_enabled,
      })),
      questions: imported.questions,
      questionSets: imported.questionSets,
    };
  }

  const modMap = new Map<string, IC3ModuleRecord>();
  for (const m of current.modules ?? []) modMap.set(m.code, m);
  for (const m of imported.modules) {
    const prev = modMap.get(m.code);
    modMap.set(m.code, prev ? { ...m, id: prev.id } : m);
  }

  const catMap = new Map<string, KnowledgeCategoryRecord>();
  for (const c of current.knowledgeCategories ?? []) {
    catMap.set(`${c.module}::${c.code.toUpperCase()}`, c);
  }
  for (const c of imported.knowledgeCategories) {
    const key = `${c.module}::${c.code.toUpperCase()}`;
    const prev = catMap.get(key);
    catMap.set(key, prev ? { ...c, id: prev.id } : c);
  }

  const partMap = new Map<string, KnowledgePart>();
  for (const p of current.knowledgeParts ?? []) {
    partMap.set(
      `${p.module}::${p.category.toUpperCase()}::${p.code.toUpperCase()}`,
      p
    );
  }
  for (const p of imported.knowledgeParts) {
    const key = `${p.module}::${p.category.toUpperCase()}::${p.code.toUpperCase()}`;
    const prev = partMap.get(key);
    partMap.set(key, prev ? { ...p, id: prev.id } : p);
  }

  const qMap = new Map<string, Question>();
  for (const q of current.questions ?? []) qMap.set(q.id, q);
  for (const q of imported.questions) qMap.set(q.id, q);

  const setMap = new Map<string, QuestionSet>();
  for (const s of current.questionSets ?? []) setMap.set(s.id, s);
  for (const s of imported.questionSets) setMap.set(s.id, s);

  const mergedQuestions = Array.from(qMap.values());
  const mergedSets = Array.from(setMap.values());
  const normalized = buildQuestionBankSupabasePayload({
    modules: Array.from(modMap.values()),
    knowledgeCategories: Array.from(catMap.values()),
    knowledgeParts: Array.from(partMap.values()),
    questions: mergedQuestions,
    questionSets: mergedSets,
  });

  return {
    modules: normalized.modules.map((m) => ({
      id: m.id,
      code: m.code,
      level: m.level,
      title: m.title,
      description: m.description,
      orderIndex: m.order_index,
      isEnabled: m.is_enabled,
    })),
    knowledgeCategories: normalized.categories.map((c) => ({
      id: c.id,
      module: c.module,
      code: c.code,
      title: c.title,
      description: c.description,
      orderIndex: c.order_index,
      isEnabled: c.is_enabled,
    })),
    knowledgeParts: normalized.parts.map((p) => ({
      id: p.id,
      module: p.module,
      level: p.level,
      category: p.category,
      code: p.code,
      title: p.title,
      description: p.description,
      orderIndex: p.order_index,
      isEnabled: p.is_enabled,
    })),
    questions: mergedQuestions,
    questionSets: mergedSets,
  };
}

export function isKnowledgeCategoryEnabled(
  cat?: { isEnabled?: boolean | null } | null
): boolean {
  return cat?.isEnabled !== false;
}

export function summarizeKnowledgeCategoryReadiness(
  categories: Array<{ isEnabled?: boolean | null }>
): {
  total: number;
  enabledCount: number;
  disabledCount: number;
} {
  let enabledCount = 0;
  let disabledCount = 0;
  for (const cat of categories) {
    if (isKnowledgeCategoryEnabled(cat)) {
      enabledCount += 1;
    } else {
      disabledCount += 1;
    }
  }
  return {
    total: categories.length,
    enabledCount,
    disabledCount,
  };
}

export function filterKnowledgeCategoriesByReadiness<
  T extends {
    isEnabled?: boolean | null;
    code: string;
    title: string;
    description?: string;
  }
>(
  categories: T[],
  statusFilter: 'all' | 'enabled' | 'disabled',
  query = ''
): T[] {
  const cleanQuery = query.trim().toLowerCase();
  return categories.filter((cat) => {
    const enabled = isKnowledgeCategoryEnabled(cat);
    if (statusFilter === 'enabled' && !enabled) return false;
    if (statusFilter === 'disabled' && enabled) return false;
    if (cleanQuery) {
      const hay = `${cat.code} ${cat.title} ${cat.description ?? ''}`.toLowerCase();
      if (!hay.includes(cleanQuery)) return false;
    }
    return true;
  });
}

export function isKnowledgePartEnabled(
  part?: { isEnabled?: boolean | null } | null
): boolean {
  return part?.isEnabled !== false;
}

export function summarizeKnowledgePartReadiness(
  parts: Array<{ isEnabled?: boolean | null }>
): {
  total: number;
  enabledCount: number;
  disabledCount: number;
} {
  return summarizeKnowledgeCategoryReadiness(parts);
}

export function filterKnowledgePartsByReadiness<
  T extends {
    isEnabled?: boolean | null;
    code: string;
    title: string;
    description?: string;
  }
>(
  parts: T[],
  statusFilter: 'all' | 'enabled' | 'disabled',
  query = ''
): T[] {
  return filterKnowledgeCategoriesByReadiness(parts, statusFilter, query);
}

export function canBatchToggleKnowledgeParts(
  parts: Array<{ isEnabled?: boolean | null }>
): {
  canEnableAll: boolean;
  canDisableAll: boolean;
  partsToEnableCount: number;
  partsToDisableCount: number;
} {
  const { enabledCount, disabledCount } = summarizeKnowledgePartReadiness(parts);
  return {
    canEnableAll: disabledCount > 0,
    canDisableAll: enabledCount > 0,
    partsToEnableCount: disabledCount,
    partsToDisableCount: enabledCount,
  };
}

export function isIC3ModuleEnabled(
  mod?: { isEnabled?: boolean | null } | null
): boolean {
  return mod?.isEnabled !== false;
}

export function summarizeIC3ModuleReadiness(
  modules: Array<{ isEnabled?: boolean | null }>
): {
  total: number;
  enabledCount: number;
  disabledCount: number;
} {
  return summarizeKnowledgeCategoryReadiness(modules);
}

export function filterIC3ModulesByReadiness<
  T extends {
    isEnabled?: boolean | null;
    code: string;
    level?: string;
    title: string;
    description?: string;
  }
>(
  modules: T[],
  statusFilter: 'all' | 'enabled' | 'disabled',
  query = ''
): T[] {
  const cleanQuery = query.trim().toLowerCase();
  return modules.filter((mod) => {
    const enabled = isIC3ModuleEnabled(mod);
    if (statusFilter === 'enabled' && !enabled) return false;
    if (statusFilter === 'disabled' && enabled) return false;
    if (cleanQuery) {
      const hay =
        `${mod.code} ${mod.level ?? ''} ${mod.title} ${mod.description ?? ''}`.toLowerCase();
      if (!hay.includes(cleanQuery)) return false;
    }
    return true;
  });
}

export interface RandomSetPartSummary {
  code: string;
  title: string;
  questionCount: number;
}

export interface EligibleRandomQuestionsResult {
  moduleEnabled: boolean;
  categoryEnabled: boolean;
  totalInScope: number;
  excludedDisabledPartsCount: number;
  eligibleQuestions: Question[];
  enabledPartCodes: string[];
  partBreakdown: RandomSetPartSummary[];
}

/**
 * Gộp danh sách nhóm kiến thức đã khai báo và các nhóm ảo phát sinh từ Phần/Câu hỏi của một Mô-đun.
 */
export function getCategoriesForModuleWithVirtuals(
  module: IC3Module,
  knowledgeCategories: KnowledgeCategoryRecord[] = [],
  knowledgeParts: KnowledgePart[] = [],
  questions: Question[] = []
): KnowledgeCategoryRecord[] {
  const defined = knowledgeCategories
    .filter((c) => c.module === module)
    .sort((a, b) => a.orderIndex - b.orderIndex);

  const seenCodes = new Set(defined.map((c) => c.code.trim().toUpperCase()));
  const extras: KnowledgeCategoryRecord[] = [];

  for (const item of [...knowledgeParts, ...questions]) {
    if (item.module !== module) continue;
    const code = item.category.trim().toUpperCase();
    if (code && !seenCodes.has(code)) {
      seenCodes.add(code);
      extras.push({
        id: `virtual_cat_${module}_${code}`,
        module,
        code,
        title: CATEGORY_LABELS[code]?.name || `Nhóm ${code}`,
        description:
          CATEGORY_LABELS[code]?.description ||
          'Tạo tự động từ dữ liệu phần/câu hỏi hiện có.',
        orderIndex: defined.length + extras.length + 1,
        isEnabled: true,
      });
    }
  }

  return [...defined, ...extras];
}

/**
 * Lọc các câu hỏi đủ điều kiện tạo bộ đề ngẫu nhiên:
 * Thuộc đúng mô-đun & nhóm kiến thức đã chọn, đồng thời cả Mô-đun, Nhóm kiến thức
 * và Phần kiến thức chứa câu hỏi đó đều phải đang ở trạng thái bật (isEnabled !== false).
 */
export function getEligibleQuestionsForRandomSet(input: {
  module: IC3Module;
  category: KnowledgeCategory;
  modules?: IC3ModuleRecord[];
  knowledgeCategories?: KnowledgeCategoryRecord[];
  knowledgeParts?: KnowledgePart[];
  questions: Question[];
}): EligibleRandomQuestionsResult {
  const cleanCat = input.category.trim().toUpperCase();
  const moduleRec = (input.modules ?? []).find((m) => m.code === input.module);
  const categoryRec = (input.knowledgeCategories ?? []).find(
    (c) =>
      c.module === input.module && c.code.trim().toUpperCase() === cleanCat
  );

  const moduleEnabled = isIC3ModuleEnabled(moduleRec);
  const categoryEnabled = isKnowledgeCategoryEnabled(categoryRec);

  const inScopeQuestions = input.questions.filter(
    (q) =>
      q.module === input.module &&
      q.category.trim().toUpperCase() === cleanCat
  );

  if (!moduleEnabled || !categoryEnabled) {
    return {
      moduleEnabled,
      categoryEnabled,
      totalInScope: inScopeQuestions.length,
      excludedDisabledPartsCount: 0,
      eligibleQuestions: [],
      enabledPartCodes: [],
      partBreakdown: [],
    };
  }

  const partsMap = new Map<string, KnowledgePart>();
  for (const part of input.knowledgeParts ?? []) {
    if (
      part.module === input.module &&
      part.category.trim().toUpperCase() === cleanCat
    ) {
      partsMap.set(part.code.trim().toUpperCase(), part);
    }
  }

  const eligibleQuestions: Question[] = [];
  let excludedDisabledPartsCount = 0;
  const breakdownMap = new Map<string, RandomSetPartSummary>();

  for (const q of inScopeQuestions) {
    const partCode = (q.contentCode || `${cleanCat}1`).trim().toUpperCase();
    const partRec = partsMap.get(partCode);
    if (!isKnowledgePartEnabled(partRec)) {
      excludedDisabledPartsCount += 1;
      continue;
    }
    eligibleQuestions.push(q);
    const existing = breakdownMap.get(partCode);
    if (existing) {
      existing.questionCount += 1;
    } else {
      breakdownMap.set(partCode, {
        code: partCode,
        title: partRec?.title || q.topic || `Chuyên đề ${partCode}`,
        questionCount: 1,
      });
    }
  }

  const partBreakdown = Array.from(breakdownMap.values()).sort((a, b) => {
    const partA = partsMap.get(a.code);
    const partB = partsMap.get(b.code);
    if (partA && partB && partA.orderIndex !== partB.orderIndex) {
      return partA.orderIndex - partB.orderIndex;
    }
    return a.code.localeCompare(b.code, 'vi', { numeric: true });
  });

  return {
    moduleEnabled,
    categoryEnabled,
    totalInScope: inScopeQuestions.length,
    excludedDisabledPartsCount,
    eligibleQuestions,
    enabledPartCodes: partBreakdown.map((p) => p.code),
    partBreakdown,
  };
}

/**
 * Chọn ngẫu nhiên không trùng lặp đúng `count` câu hỏi bằng thuật toán Fisher-Yates.
 */
export function pickRandomQuestions<T>(
  eligibleQuestions: T[],
  count: number,
  rng: () => number = Math.random
): T[] {
  if (!Number.isInteger(count) || count < 1) {
    throw new Error('Số lượng câu hỏi phải là số nguyên lớn hơn hoặc bằng 1.');
  }
  if (count > eligibleQuestions.length) {
    throw new Error(
      `Số lượng yêu cầu (${count}) vượt quá số câu hỏi khả dụng (${eligibleQuestions.length}).`
    );
  }

  const pool = [...eligibleQuestions];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const raw = rng();
    const clamped = Number.isFinite(raw)
      ? Math.min(0.999999999, Math.max(0, raw))
      : 0;
    const j = Math.floor(clamped * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  return pool.slice(0, count);
}

/**
 * Tạo payload hoàn chỉnh để lưu QuestionSet mới từ danh sách câu hỏi đã chọn ngẫu nhiên.
 */
export function buildRandomQuestionSetPayload(input: {
  module: IC3Module;
  level: IC3Level;
  moduleTitle?: string;
  category: KnowledgeCategory;
  categoryTitle?: string;
  pickedQuestions: Question[];
  customTitle?: string;
  customDescription?: string;
}): Omit<QuestionSet, 'id' | 'createdAt' | 'updatedAt'> {
  if (input.pickedQuestions.length === 0) {
    throw new Error('Không thể tạo bộ đề ngẫu nhiên khi chưa có câu hỏi nào được chọn.');
  }

  const cleanCat = input.category.trim().toUpperCase();
  const partCodes = Array.from(
    new Set(
      input.pickedQuestions
        .map((q) => (q.contentCode || '').trim().toUpperCase())
        .filter(Boolean)
    )
  );

  const defaultTitle = `Đề ngẫu nhiên ${input.level} · ${cleanCat} (${input.pickedQuestions.length} câu)`;
  const modLabel = input.moduleTitle || MODULE_LABELS[input.module] || input.level;
  const catLabel =
    input.categoryTitle || CATEGORY_LABELS[cleanCat]?.name || `Nhóm ${cleanCat}`;
  const partsSuffix =
    partCodes.length > 0 ? ` từ các phần: ${partCodes.join(', ')}` : '';
  const defaultDescription = `Tạo ngẫu nhiên ${input.pickedQuestions.length} câu hỏi đang mở thuộc ${modLabel} — ${catLabel}${partsSuffix}.`;

  return {
    title: input.customTitle?.trim() || defaultTitle,
    description: input.customDescription?.trim() || defaultDescription,
    level: input.level,
    category: cleanCat,
    contentCode:
      partCodes.length === 1 ? partCodes[0] : `${cleanCat}-Ngẫu nhiên`,
    questionIds: input.pickedQuestions.map((q) => q.id),
  };
}

export interface QuestionSearchFields {
  promptTexts: string[];
  answerTexts: string[];
}

export interface QuestionKeywordMatch {
  matched: boolean;
  matchedInPrompt: boolean;
  matchedInAnswer: boolean;
  matchedAnswerSnippets: string[];
}

export interface QuestionKeywordSearchResult {
  question: Question;
  matchedInPrompt: boolean;
  matchedInAnswer: boolean;
  matchedAnswerSnippets: string[];
}

function normalizeSearchText(raw: string): string {
  return raw.normalize('NFC').toLowerCase();
}

/**
 * Trích xuất toàn bộ văn bản trong phần nội dung câu hỏi và phần đáp án/phương án
 * của cả 6 dạng câu hỏi IC3 để phục vụ tìm kiếm theo từ khóa.
 */
export function extractQuestionSearchFields(
  question: Question
): QuestionSearchFields {
  const promptTexts: string[] = [];
  const answerTexts: string[] = [];

  const plainPrompt = extractPromptPlainText(question.prompt);
  if (plainPrompt) {
    promptTexts.push(plainPrompt);
  }

  const payload = question.payload;
  switch (question.type) {
    case 'single':
    case 'multiple': {
      if ('options' in payload && Array.isArray(payload.options)) {
        for (const opt of payload.options) {
          if (opt?.text?.trim()) answerTexts.push(opt.text.trim());
        }
      }
      break;
    }
    case 'true_false': {
      if ('statements' in payload && Array.isArray(payload.statements)) {
        for (const stmt of payload.statements) {
          if (stmt?.text?.trim()) answerTexts.push(stmt.text.trim());
        }
      }
      break;
    }
    case 'matching': {
      if ('matchingLeft' in payload && Array.isArray(payload.matchingLeft)) {
        for (const left of payload.matchingLeft) {
          if (left?.text?.trim()) answerTexts.push(left.text.trim());
        }
      }
      if ('matchingRight' in payload && Array.isArray(payload.matchingRight)) {
        for (const right of payload.matchingRight) {
          if (right?.text?.trim()) answerTexts.push(right.text.trim());
        }
      }
      break;
    }
    case 'matrix_choice': {
      if ('templateText' in payload && payload.templateText?.trim()) {
        promptTexts.push(payload.templateText.trim());
      }
      if ('options' in payload && Array.isArray(payload.options)) {
        for (const opt of payload.options) {
          if (opt?.text?.trim()) answerTexts.push(opt.text.trim());
        }
      }
      if ('slots' in payload && Array.isArray(payload.slots)) {
        for (const slot of payload.slots) {
          if (slot?.label?.trim()) answerTexts.push(slot.label.trim());
        }
      }
      break;
    }
    case 'hotspot': {
      const seenLabels = new Set<string>();
      for (const target of getHotspotTargets(payload)) {
        const cleanLabel = target.label?.trim();
        if (cleanLabel && !seenLabels.has(cleanLabel)) {
          seenLabels.add(cleanLabel);
          answerTexts.push(cleanLabel);
        }
      }
      if ('imageAlt' in payload && payload.imageAlt?.trim()) {
        answerTexts.push(payload.imageAlt.trim());
      }
      break;
    }
    default:
      break;
  }

  return { promptTexts, answerTexts };
}

/**
 * Kiểm tra một câu hỏi có chứa từ khóa trong nội dung câu hỏi hoặc trong các phương án/đáp án hay không.
 */
export function matchQuestionByKeyword(
  question: Question,
  keyword: string
): QuestionKeywordMatch {
  const needle = normalizeSearchText(keyword.trim());
  if (!needle) {
    return {
      matched: true,
      matchedInPrompt: false,
      matchedInAnswer: false,
      matchedAnswerSnippets: [],
    };
  }

  const { promptTexts, answerTexts } = extractQuestionSearchFields(question);
  const matchedInPrompt = promptTexts.some((t) =>
    normalizeSearchText(t).includes(needle)
  );

  const seenSnippets = new Set<string>();
  const matchedAnswerSnippets: string[] = [];
  for (const text of answerTexts) {
    if (normalizeSearchText(text).includes(needle) && !seenSnippets.has(text)) {
      seenSnippets.add(text);
      matchedAnswerSnippets.push(text);
    }
  }

  const matchedInAnswer = matchedAnswerSnippets.length > 0;
  return {
    matched: matchedInPrompt || matchedInAnswer,
    matchedInPrompt,
    matchedInAnswer,
    matchedAnswerSnippets,
  };
}

/**
 * Tìm kiếm câu hỏi trên toàn ngân hàng hoặc trong phạm vi Mô-đun / Nhóm / Dạng câu hỏi,
 * khớp từ khóa trong nội dung câu hỏi hoặc đáp án.
 */
export function searchQuestionsByKeyword(
  questions: Question[],
  keyword: string,
  filters?: {
    module?: IC3Module | null;
    category?: KnowledgeCategory | null;
    type?: 'all' | QuestionType;
  }
): QuestionKeywordSearchResult[] {
  const cleanKeyword = keyword.trim();
  const typeFilter = filters?.type ?? 'all';
  if (!cleanKeyword && typeFilter === 'all') {
    return [];
  }

  const cleanModule = filters?.module?.trim() || null;
  const cleanCategory = filters?.category?.trim().toUpperCase() || null;

  const results: QuestionKeywordSearchResult[] = [];
  for (const question of questions) {
    if (cleanModule && question.module !== cleanModule) continue;
    if (
      cleanCategory &&
      question.category.trim().toUpperCase() !== cleanCategory
    ) {
      continue;
    }
    if (typeFilter !== 'all' && question.type !== typeFilter) continue;

    const match = matchQuestionByKeyword(question, cleanKeyword);
    if (!match.matched) continue;

    results.push({
      question,
      matchedInPrompt: match.matchedInPrompt,
      matchedInAnswer: match.matchedInAnswer,
      matchedAnswerSnippets: match.matchedAnswerSnippets,
    });
  }

  results.sort((a, b) => {
    const qa = a.question;
    const qb = b.question;
    if (qa.level !== qb.level) {
      return qa.level.localeCompare(qb.level, 'vi', { numeric: true });
    }
    if (qa.category !== qb.category) {
      return qa.category.localeCompare(qb.category, 'vi', { numeric: true });
    }
    const codeCmp = (qa.contentCode || '').localeCompare(
      qb.contentCode || '',
      'vi',
      { numeric: true }
    );
    if (codeCmp !== 0) return codeCmp;
    return (qa.topicOrder ?? 0) - (qb.topicOrder ?? 0);
  });

  return results;
}

/**
 * Bật/tắt chọn 1 học sinh trong danh sách ID đã chọn.
 */
export function toggleStudentSelection(
  selectedIds: string[],
  studentId: string
): string[] {
  if (!studentId) return selectedIds;
  return selectedIds.includes(studentId)
    ? selectedIds.filter((id) => id !== studentId)
    : [...selectedIds, studentId];
}

/**
 * Chọn tất cả hoặc bỏ chọn tất cả các học sinh đang hiển thị (theo bộ lọc hiện tại).
 * Nếu tất cả visibleIds đều đang được chọn thì bỏ chọn chúng; ngược lại thêm toàn bộ visibleIds vào danh sách chọn.
 */
export function toggleSelectAllVisibleStudents(
  selectedIds: string[],
  visibleIds: string[]
): string[] {
  if (visibleIds.length === 0) return selectedIds;
  const selectedSet = new Set(selectedIds);
  const allVisibleSelected = visibleIds.every((id) => selectedSet.has(id));
  if (allVisibleSelected) {
    const visibleSet = new Set(visibleIds);
    return selectedIds.filter((id) => !visibleSet.has(id));
  }
  const merged = [...selectedIds];
  for (const id of visibleIds) {
    if (!selectedSet.has(id)) {
      selectedSet.add(id);
      merged.push(id);
    }
  }
  return merged;
}

/**
 * Tính trạng thái chọn của danh sách học sinh đang hiển thị (dùng cho nút Chọn tất cả & checkbox indeterminate).
 */
export function getVisibleSelectionState(
  selectedIds: string[],
  visibleIds: string[]
): {
  selectedVisibleCount: number;
  allVisibleSelected: boolean;
  someVisibleSelected: boolean;
} {
  if (visibleIds.length === 0) {
    return {
      selectedVisibleCount: 0,
      allVisibleSelected: false,
      someVisibleSelected: false,
    };
  }
  const selectedSet = new Set(selectedIds);
  let selectedVisibleCount = 0;
  for (const id of visibleIds) {
    if (selectedSet.has(id)) selectedVisibleCount++;
  }
  const allVisibleSelected = selectedVisibleCount === visibleIds.length;
  const someVisibleSelected =
    selectedVisibleCount > 0 && selectedVisibleCount < visibleIds.length;
  return {
    selectedVisibleCount,
    allVisibleSelected,
    someVisibleSelected,
  };
}

/**
 * Loại bỏ các ID không còn nằm trong danh sách hợp lệ (khi đổi lớp hoặc xóa học sinh).
 */
export function pruneSelectedStudentIds(
  selectedIds: string[],
  validIds: string[]
): string[] {
  if (selectedIds.length === 0 || validIds.length === 0) return [];
  const validSet = new Set(validIds);
  return selectedIds.filter((id) => validSet.has(id));
}

export interface ActiveTaskKnowledgeContext {
  modules?: IC3ModuleRecord[];
  knowledgeCategories?: KnowledgeCategoryRecord[];
  knowledgeParts?: KnowledgePart[];
  questions?: Question[];
}

function defaultModuleForLevelHint(level?: string): IC3Module {
  const lv = String(level ?? '').trim().toUpperCase();
  if (lv === 'LV1') return 'computing_fundamentals';
  if (lv === 'LV2') return 'key_applications';
  if (lv === 'LV3') return 'living_online';
  return lv.toLowerCase();
}

function buildEffectiveModulesForTasks(
  context: ActiveTaskKnowledgeContext
): IC3ModuleRecord[] {
  const map = new Map<string, IC3ModuleRecord>();
  for (const m of context.modules ?? []) {
    const code = m.code.trim();
    if (!code || map.has(code)) continue;
    map.set(code, m);
  }

  if (map.size === 0) {
    map.set('computing_fundamentals', {
      id: 'mod_cf',
      code: 'computing_fundamentals',
      level: 'LV1',
      title: MODULE_LABELS.computing_fundamentals || 'Máy tính căn bản (LV1)',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    });
    map.set('key_applications', {
      id: 'mod_ka',
      code: 'key_applications',
      level: 'LV2',
      title: MODULE_LABELS.key_applications || 'Ứng dụng chủ chốt (LV2)',
      description: '',
      orderIndex: 2,
      isEnabled: true,
    });
    map.set('living_online', {
      id: 'mod_lo',
      code: 'living_online',
      level: 'LV3',
      title: MODULE_LABELS.living_online || 'Cuộc sống trực tuyến (LV3)',
      description: '',
      orderIndex: 3,
      isEnabled: true,
    });
  }

  for (const item of [
    ...(context.knowledgeCategories ?? []),
    ...(context.knowledgeParts ?? []),
    ...(context.questions ?? []),
  ]) {
    const code = item.module.trim();
    if (!code || map.has(code)) continue;
    const lv =
      'level' in item && item.level
        ? item.level.trim().toUpperCase()
        : defaultLevelForModule(code);
    map.set(code, {
      id: `virtual_mod_${code}`,
      code,
      level: lv,
      title: MODULE_LABELS[code] || `${lv} — ${code}`,
      description: '',
      orderIndex: map.size + 1,
      isEnabled: true,
    });
  }

  return Array.from(map.values()).sort((a, b) => a.orderIndex - b.orderIndex);
}

function makeActivePartKey(
  module: string,
  category: string,
  code: string
): string {
  return `${module.trim()}::${category.trim().toUpperCase()}::${code.trim().toUpperCase()}`;
}

/**
 * Lọc toàn bộ các Phần kiến thức đang ở trạng thái hoạt động (active):
 * Mô-đun cha bật, Nhóm kiến thức cha bật, và chính Phần kiến thức đó đang bật.
 */
export function getActiveKnowledgePartsForTasks(
  context: ActiveTaskKnowledgeContext
): KnowledgePart[] {
  const effectiveModules = buildEffectiveModulesForTasks(context);
  const moduleMap = new Map(effectiveModules.map((m) => [m.code, m]));

  const categoryMap = new Map<string, KnowledgeCategoryRecord>();
  for (const cat of context.knowledgeCategories ?? []) {
    const key = `${cat.module.trim()}::${cat.code.trim().toUpperCase()}`;
    if (!categoryMap.has(key)) categoryMap.set(key, cat);
  }

  const allPartsMap = new Map<string, KnowledgePart>();
  for (const part of context.knowledgeParts ?? []) {
    const mod = part.module.trim();
    const cat = part.category.trim().toUpperCase();
    const code = part.code.trim().toUpperCase();
    if (!mod || !cat || !code) continue;
    const key = makeActivePartKey(mod, cat, code);
    if (!allPartsMap.has(key)) {
      allPartsMap.set(key, {
        ...part,
        module: mod,
        level:
          part.level.trim().toUpperCase() ||
          moduleMap.get(mod)?.level ||
          defaultLevelForModule(mod),
        category: cat,
        code,
      });
    }
  }

  // Bổ sung các phần kiến thức phát sinh từ câu hỏi nếu chưa được khai báo tường minh
  for (const q of context.questions ?? []) {
    const mod = q.module.trim();
    const cat = q.category.trim().toUpperCase();
    const code = (q.contentCode || `${cat}1`).trim().toUpperCase();
    if (!mod || !cat || !code) continue;
    const key = makeActivePartKey(mod, cat, code);
    if (!allPartsMap.has(key)) {
      allPartsMap.set(key, {
        id: `virtual_part_${mod}_${cat}_${code}`,
        module: mod,
        level:
          q.level.trim().toUpperCase() ||
          moduleMap.get(mod)?.level ||
          defaultLevelForModule(mod),
        category: cat,
        code,
        title: q.topic?.trim() || `Chuyên đề ${code}`,
        description: '',
        orderIndex: allPartsMap.size + 1,
        isEnabled: true,
      });
    }
  }

  const activeParts: KnowledgePart[] = [];
  for (const part of allPartsMap.values()) {
    const modRec = moduleMap.get(part.module);
    if (!isIC3ModuleEnabled(modRec)) continue;
    const catRec = categoryMap.get(`${part.module}::${part.category}`);
    if (!isKnowledgeCategoryEnabled(catRec)) continue;
    if (!isKnowledgePartEnabled(part)) continue;
    activeParts.push(part);
  }

  activeParts.sort((a, b) => {
    const modOrderA = moduleMap.get(a.module)?.orderIndex ?? 999;
    const modOrderB = moduleMap.get(b.module)?.orderIndex ?? 999;
    if (modOrderA !== modOrderB) return modOrderA - modOrderB;

    const catOrderA =
      categoryMap.get(`${a.module}::${a.category}`)?.orderIndex ?? 999;
    const catOrderB =
      categoryMap.get(`${b.module}::${b.category}`)?.orderIndex ?? 999;
    if (catOrderA !== catOrderB) return catOrderA - catOrderB;

    if (a.orderIndex !== b.orderIndex) return a.orderIndex - b.orderIndex;
    return a.code.localeCompare(b.code, 'vi', { numeric: true });
  });

  return activeParts;
}

/**
 * Lấy danh sách Mô-đun đang bật và có ít nhất 1 phần kiến thức active để giao nhiệm vụ.
 */
export function getActiveModulesForTasks(
  activeParts: KnowledgePart[],
  modules: IC3ModuleRecord[] = []
): IC3ModuleRecord[] {
  const activeModCodes = new Set(activeParts.map((p) => p.module));
  if (activeModCodes.size === 0) return [];

  const declaredMap = new Map(modules.map((m) => [m.code, m]));
  const result: IC3ModuleRecord[] = [];
  for (const code of activeModCodes) {
    const rec = declaredMap.get(code);
    if (rec) {
      if (isIC3ModuleEnabled(rec)) result.push(rec);
    } else {
      const samplePart = activeParts.find((p) => p.module === code);
      const lv = samplePart?.level || defaultLevelForModule(code);
      result.push({
        id: `virtual_mod_${code}`,
        code,
        level: lv,
        title: MODULE_LABELS[code] || `${lv} — ${code}`,
        description: '',
        orderIndex: result.length + 1,
        isEnabled: true,
      });
    }
  }

  return result.sort((a, b) => a.orderIndex - b.orderIndex);
}

/**
 * Lấy danh sách Nhóm kiến thức đang bật và có ít nhất 1 phần kiến thức active trong mô-đun chỉ định.
 */
export function getActiveCategoriesForModuleInTasks(
  moduleCode: IC3Module,
  activeParts: KnowledgePart[],
  categories: KnowledgeCategoryRecord[] = []
): KnowledgeCategoryRecord[] {
  const partsInModule = activeParts.filter((p) => p.module === moduleCode);
  if (partsInModule.length === 0) return [];

  const activeCatCodes = new Set(
    partsInModule.map((p) => p.category.trim().toUpperCase())
  );
  const declaredMap = new Map<string, KnowledgeCategoryRecord>();
  for (const c of categories) {
    if (c.module === moduleCode) {
      declaredMap.set(c.code.trim().toUpperCase(), c);
    }
  }

  const result: KnowledgeCategoryRecord[] = [];
  for (const catCode of activeCatCodes) {
    const rec = declaredMap.get(catCode);
    if (rec) {
      if (isKnowledgeCategoryEnabled(rec)) result.push(rec);
    } else {
      result.push({
        id: `virtual_cat_${moduleCode}_${catCode}`,
        module: moduleCode,
        code: catCode,
        title: CATEGORY_LABELS[catCode]?.name || `Nhóm ${catCode}`,
        description: CATEGORY_LABELS[catCode]?.description || '',
        orderIndex: result.length + 1,
        isEnabled: true,
      });
    }
  }

  return result.sort((a, b) => {
    if (a.orderIndex !== b.orderIndex) return a.orderIndex - b.orderIndex;
    return a.code.localeCompare(b.code, 'vi', { numeric: true });
  });
}

/**
 * Lọc danh sách Bộ đề (QuestionSet) hợp lệ để giao nhiệm vụ:
 * toàn bộ câu hỏi (hoặc phần kiến thức tham chiếu) trong bộ đề đều phải thuộc phần đang active.
 */
export function getActiveQuestionSetsForTasks(
  input: ActiveTaskKnowledgeContext & { questionSets: QuestionSet[] }
): QuestionSet[] {
  const activeParts = getActiveKnowledgePartsForTasks(input);
  if (activeParts.length === 0) return [];

  const activePartKeys = new Set(
    activeParts.map((p) => makeActivePartKey(p.module, p.category, p.code))
  );
  const effectiveModules = buildEffectiveModulesForTasks(input);
  const questionMap = new Map((input.questions ?? []).map((q) => [q.id, q]));
  const hasQuestionBank = (input.questions ?? []).length > 0;

  return input.questionSets.filter((qs) => {
    if (!Array.isArray(qs.questionIds) || qs.questionIds.length === 0) {
      return false;
    }

    const resolved = qs.questionIds
      .map((id) => questionMap.get(id))
      .filter((q): q is Question => Boolean(q));

    if (resolved.length > 0) {
      return resolved.every((q) =>
        activePartKeys.has(
          makeActivePartKey(
            q.module,
            q.category,
            q.contentCode || `${q.category}1`
          )
        )
      );
    }

    if (hasQuestionBank) {
      return false;
    }

    const modRec = effectiveModules.find(
      (m) => m.level.toUpperCase() === (qs.level || '').toUpperCase()
    );
    const modCode = modRec?.code || defaultModuleForLevelHint(qs.level);
    const cleanCat = (qs.category || '').trim().toUpperCase();
    const cleanCode = (qs.contentCode || '').trim().toUpperCase();

    if (!cleanCode) return false;
    if (cleanCode === 'TỔNG HỢP') return activeParts.length > 0;
    if (cleanCode.endsWith('-NGẪU NHIÊN')) {
      return activeParts.some(
        (p) => p.module === modCode && p.category === cleanCat
      );
    }
    if (cleanCode.includes('+')) {
      const segments = cleanCode
        .split('+')
        .map((s) => s.trim())
        .filter(Boolean);
      return (
        segments.length > 0 &&
        segments.every((seg) =>
          activeParts.some(
            (p) =>
              p.module === modCode &&
              p.code.trim().toUpperCase() === seg &&
              (cleanCat === 'TỔNG HỢP' || p.category === cleanCat)
          )
        )
      );
    }
    return activePartKeys.has(makeActivePartKey(modCode, cleanCat, cleanCode));
  });
}

/**
 * Lấy toàn bộ câu hỏi thuộc các Phần kiến thức đang active trong một Nhóm kiến thức của Mô-đun,
 * sắp xếp theo thứ tự phần kiến thức -> thứ tự câu hỏi (topicOrder) tăng dần và loại bỏ trùng lặp.
 */
export function getCategoryAggregateQuestionsSorted(input: {
  module: IC3Module;
  category: KnowledgeCategory;
  activeParts: KnowledgePart[];
  questions: Question[];
}): Question[] {
  const cleanCat = input.category.trim().toUpperCase();
  const matchingParts = input.activeParts.filter(
    (p) =>
      p.module === input.module &&
      p.category.trim().toUpperCase() === cleanCat
  );
  if (matchingParts.length === 0) return [];

  const seenIds = new Set<string>();
  const collected: Question[] = [];
  for (const part of matchingParts) {
    const partQuestions = getPartQuestionsSorted(
      input.questions,
      part.module,
      part.category,
      part.code
    );
    for (const q of partQuestions) {
      if (!seenIds.has(q.id)) {
        seenIds.add(q.id);
        collected.push(q);
      }
    }
  }
  return collected;
}

/**
 * Kiểm tra xem một nhiệm vụ sắp thêm/lưu có tham chiếu tới Mô-đun, Nhóm hoặc Phần kiến thức đang tạm tắt hay không.
 * Trả về thông báo lỗi tiếng Việt nếu vi phạm, hoặc `null` nếu hợp lệ.
 */
export function findInactiveTaskPartError(
  task: Pick<
    ClassTaskItem,
    'level' | 'category' | 'contentCode' | 'moduleFilter' | 'questionIds'
  >,
  context: ActiveTaskKnowledgeContext
): string | null {
  const activeParts = getActiveKnowledgePartsForTasks(context);
  if (activeParts.length === 0) {
    return 'Hiện chưa có phần kiến thức nào đang bật (active) trong Ngân hàng Câu hỏi để giao nhiệm vụ.';
  }

  const effectiveModules = buildEffectiveModulesForTasks(context);
  const activePartKeys = new Set(
    activeParts.map((p) => makeActivePartKey(p.module, p.category, p.code))
  );

  const levelClean = String(task.level ?? '').trim().toUpperCase();
  const cleanCat = String(task.category ?? '').trim().toUpperCase();
  const cleanCode = String(task.contentCode ?? '').trim().toUpperCase();

  const modRec =
    task.moduleFilter && task.moduleFilter !== 'all'
      ? effectiveModules.find((m) => m.code === task.moduleFilter)
      : effectiveModules.find((m) => m.level.toUpperCase() === levelClean);
  const modCode =
    modRec?.code ||
    (task.moduleFilter && task.moduleFilter !== 'all'
      ? task.moduleFilter
      : defaultModuleForLevelHint(levelClean));

  const catRec = (context.knowledgeCategories ?? []).find(
    (c) => c.module === modCode && c.code.trim().toUpperCase() === cleanCat
  );

  if (modRec && !isIC3ModuleEnabled(modRec)) {
    return `Mô-đun "${modRec.title || levelClean}" đang tạm tắt. Chỉ được thêm nhiệm vụ từ phần kiến thức đang hoạt động.`;
  }
  if (catRec && !isKnowledgeCategoryEnabled(catRec)) {
    return `Nhóm kiến thức "${catRec.title || cleanCat}" đang tạm tắt. Chỉ được thêm nhiệm vụ từ phần kiến thức đang hoạt động.`;
  }

  const questions = context.questions ?? [];
  const questionMap = new Map(questions.map((q) => [q.id, q]));
  const isCompositeCode =
    cleanCode === 'TỔNG HỢP' ||
    cleanCode.endsWith('-NGẪU NHIÊN') ||
    cleanCode.includes('+');

  if (isCompositeCode) {
    const isScopedCategoryAggregate =
      cleanCode.endsWith('-NGẪU NHIÊN') ||
      (cleanCode === 'TỔNG HỢP' &&
        Boolean(task.moduleFilter && task.moduleFilter !== 'all'));

    if (isScopedCategoryAggregate) {
      const hasAnyInScope = activeParts.some(
        (p) => p.module === modCode && p.category === cleanCat
      );
      if (!hasAnyInScope) {
        return `Nhóm kiến thức "${cleanCat}" (${levelClean}) không còn phần kiến thức nào đang bật.`;
      }
    }

    if (questions.length > 0) {
      const requestedIds = Array.isArray(task.questionIds) ? task.questionIds : [];
      const resolved = requestedIds
        .map((id) => questionMap.get(id))
        .filter((q): q is Question => Boolean(q));

      const hasQuestionsInScopedCategory =
        isScopedCategoryAggregate &&
        cleanCode === 'TỔNG HỢP' &&
        getCategoryAggregateQuestionsSorted({
          module: modCode,
          category: cleanCat,
          activeParts,
          questions,
        }).length > 0;

      if (
        resolved.length === 0 &&
        (requestedIds.length > 0 ||
          !isScopedCategoryAggregate ||
          cleanCode !== 'TỔNG HỢP' ||
          hasQuestionsInScopedCategory)
      ) {
        return 'Bộ đề hoặc phần Tổng hợp được chọn chưa có câu hỏi hợp lệ thuộc phần kiến thức đang hoạt động.';
      }

      const inactiveQ = resolved.find(
        (q) =>
          !activePartKeys.has(
            makeActivePartKey(
              q.module,
              q.category,
              q.contentCode || `${q.category}1`
            )
          )
      );
      if (inactiveQ) {
        return `Nhiệm vụ được chọn chứa câu hỏi thuộc phần kiến thức đang tạm tắt (${inactiveQ.level} · ${inactiveQ.contentCode || inactiveQ.category}).`;
      }
    }
    return null;
  }

  if (!cleanCode) {
    return 'Vui lòng chọn một phần kiến thức đang hoạt động.';
  }

  const targetKey = makeActivePartKey(modCode, cleanCat, cleanCode);
  if (!activePartKeys.has(targetKey)) {
    const declaredDisabled = (context.knowledgeParts ?? []).find(
      (p) =>
        makeActivePartKey(p.module, p.category, p.code) === targetKey &&
        !isKnowledgePartEnabled(p)
    );
    if (declaredDisabled) {
      return `Phần kiến thức "${cleanCode}" đang tạm tắt. Chỉ được thêm nhiệm vụ từ phần kiến thức đang hoạt động.`;
    }
    return `Phần kiến thức "${cleanCode}" (${levelClean} · ${cleanCat}) không tồn tại hoặc đang tạm tắt.`;
  }

  if (questions.length > 0 && Array.isArray(task.questionIds) && task.questionIds.length > 0) {
    const inactiveQ = task.questionIds
      .map((id) => questionMap.get(id))
      .filter((q): q is Question => Boolean(q))
      .find(
        (q) =>
          !activePartKeys.has(
            makeActivePartKey(
              q.module,
              q.category,
              q.contentCode || `${q.category}1`
            )
          )
      );
    if (inactiveQ) {
      return `Danh sách câu hỏi có câu thuộc phần kiến thức đang tạm tắt (${inactiveQ.level} · ${inactiveQ.contentCode || inactiveQ.category}).`;
    }
  }

  return null;
}

export type SubmissionStatusFilter = 'all' | 'pass' | 'fail';

export type BestTaskSubmissionStatusFilter =
  | 'all'
  | 'pass'
  | 'fail'
  | 'unattempted';

export type SubmissionViewMode = 'attempts' | 'best_per_task' | 'exam_average';

export type SubmissionSortBy =
  | 'newest'
  | 'name_asc'
  | 'name_desc'
  | 'score_desc'
  | 'score_asc'
  | 'duration_asc';

/**
 * So sánh tên học sinh theo chuẩn tiếng Việt (ưu tiên Tên riêng A→Z, sau đó Họ & tên đệm, rồi Mã HS).
 */
export function compareVietnameseStudentNames(
  a: {
    lastName?: unknown;
    firstName?: unknown;
    fullName?: unknown;
    studentCode?: unknown;
  },
  b: {
    lastName?: unknown;
    firstName?: unknown;
    fullName?: unknown;
    studentCode?: unknown;
  }
): number {
  const partsA = resolveStudentNameParts(a);
  const partsB = resolveStudentNameParts(b);
  const firstCmp = partsA.firstName.localeCompare(partsB.firstName, 'vi', {
    sensitivity: 'base',
  });
  if (firstCmp !== 0) return firstCmp;
  const lastCmp = partsA.lastName.localeCompare(partsB.lastName, 'vi', {
    sensitivity: 'base',
  });
  if (lastCmp !== 0) return lastCmp;
  const fullCmp = partsA.fullName.localeCompare(partsB.fullName, 'vi', {
    sensitivity: 'base',
  });
  if (fullCmp !== 0) return fullCmp;
  return String(a.studentCode ?? '').localeCompare(
    String(b.studentCode ?? ''),
    'vi',
    { numeric: true, sensitivity: 'base' }
  );
}

/**
 * Sắp xếp danh sách học sinh theo tên tiếng Việt (A→Z) mà không làm biến đổi mảng gốc.
 */
export function sortStudentsVietnameseAlpha<
  T extends {
    lastName?: unknown;
    firstName?: unknown;
    fullName?: unknown;
    studentCode?: unknown;
  },
>(students: T[]): T[] {
  return [...students].sort((a, b) => compareVietnameseStudentNames(a, b));
}

export interface ClassTaskSubmissionFilterOptions {
  taskId?: string;
  studentId?: string;
  searchQuery?: string;
  sortBy?: SubmissionSortBy;
  dateFrom?: string;
  dateTo?: string;
  timeZone?: string;
}

export interface ClassTaskSubmissionSummary {
  totalCount: number;
  uniqueStudentCount: number;
  passCount: number;
  failCount: number;
  passRate: number;
  avgScore: number;
  maxScore: number;
  minScore: number;
  avgDurationSeconds: number;
}

function normalizeIsoDateFilterKey(raw: string | undefined): string {
  const val = (raw ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(val) ? val : '';
}

/**
 * Lọc và sắp xếp danh sách lịch sử nộp bài theo lớp đang chọn, trạng thái đạt điểm sàn,
 * nhiệm vụ, học sinh, khoảng ngày nộp và từ khóa tìm kiếm.
 */
export function filterClassTaskSubmissions(
  submissions: AdminTaskStatRecord[],
  classId: string,
  statusFilter: SubmissionStatusFilter = 'all',
  options: ClassTaskSubmissionFilterOptions = {}
): AdminTaskStatRecord[] {
  if (!classId) return [];
  const taskId = options.taskId && options.taskId !== 'all' ? options.taskId : '';
  const studentId =
    options.studentId && options.studentId !== 'all' ? options.studentId : '';
  const query = (options.searchQuery ?? '').trim().toLowerCase();
  const sortBy = options.sortBy ?? 'newest';
  let dateFrom = normalizeIsoDateFilterKey(options.dateFrom);
  let dateTo = normalizeIsoDateFilterKey(options.dateTo);
  if (dateFrom && dateTo && dateFrom > dateTo) {
    [dateFrom, dateTo] = [dateTo, dateFrom];
  }

  return submissions
    .filter((s) => {
      if (s.classId !== classId) return false;
      if (statusFilter === 'pass' && !s.metMinScore) return false;
      if (statusFilter === 'fail' && s.metMinScore) return false;
      if (taskId && s.taskId !== taskId) return false;
      if (studentId && s.studentId !== studentId) return false;
      if (dateFrom || dateTo) {
        const subDate = getSubmissionDateKey(s.completedAt, options.timeZone);
        if (!subDate) return false;
        if (dateFrom && subDate < dateFrom) return false;
        if (dateTo && subDate > dateTo) return false;
      }
      if (query) {
        const hay =
          `${s.studentName} ${s.studentCode} ${s.taskTitle}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'name_asc' || sortBy === 'name_desc') {
        const cmp = compareVietnameseStudentNames(
          { fullName: a.studentName, studentCode: a.studentCode },
          { fullName: b.studentName, studentCode: b.studentCode }
        );
        if (cmp !== 0) return sortBy === 'name_asc' ? cmp : -cmp;
      } else if (sortBy === 'score_desc') {
        if (b.score !== a.score) return b.score - a.score;
      } else if (sortBy === 'score_asc') {
        if (a.score !== b.score) return a.score - b.score;
      } else if (sortBy === 'duration_asc') {
        if (a.durationSeconds !== b.durationSeconds) {
          return a.durationSeconds - b.durationSeconds;
        }
        if (b.score !== a.score) return b.score - a.score;
      }
      return (b.completedAt || '').localeCompare(a.completedAt || '');
    });
}

export interface ClassSubmissionExportDetailRow {
  studentId: string;
  studentCode: string;
  lastName: string;
  firstName: string;
  fullName: string;
  className: string;
  hasSubmitted: boolean;
  taskId: string;
  taskTitle: string;
  taskStatusLabel: string;
  attemptLabel: string;
  correctTotalLabel: string;
  score: number | '';
  minScore: number | '';
  durationLabel: string;
  durationSeconds: number | '';
  completedAtFormatted: string;
  resultLabel: string;
}

export interface ClassSubmissionExportStudentSummaryRow {
  studentId: string;
  studentCode: string;
  lastName: string;
  firstName: string;
  fullName: string;
  className: string;
  submissionCount: number;
  passCount: number;
  bestScore: number | '';
  avgScore: number | '';
  latestSubmittedAt: string;
  statusLabel: string;
}

/**
 * Chuẩn bị dữ liệu xuất Excel lịch sử nộp bài dựa theo danh sách học sinh của lớp:
 * mọi học sinh thuộc phạm vi lớp đều được đưa vào (kể cả học sinh chưa làm bài lần nào).
 */
export function buildClassSubmissionExportRows(params: {
  students: StudentProfile[];
  submissions: AdminTaskStatRecord[];
  activeTaskIds: Iterable<string>;
  className: string;
  selectedStudentId?: string;
  timeZone?: string;
}): {
  detailRows: ClassSubmissionExportDetailRow[];
  summaryRows: ClassSubmissionExportStudentSummaryRow[];
} {
  const activeTaskIdSet = new Set(params.activeTaskIds);
  const sortedRoster = sortStudentsVietnameseAlpha(params.students);
  const selectedId =
    params.selectedStudentId && params.selectedStudentId !== 'all'
      ? params.selectedStudentId
      : '';
  const targetStudents = selectedId
    ? sortedRoster.filter((st) => st.id === selectedId)
    : sortedRoster;

  const subsByStudent = new Map<string, AdminTaskStatRecord[]>();
  for (const sub of params.submissions) {
    const arr = subsByStudent.get(sub.studentId);
    if (arr) {
      arr.push(sub);
    } else {
      subsByStudent.set(sub.studentId, [sub]);
    }
  }

  const detailRows: ClassSubmissionExportDetailRow[] = [];
  const summaryRows: ClassSubmissionExportStudentSummaryRow[] = [];

  for (const st of targetStudents) {
    const parts = resolveStudentNameParts(st);
    const list = subsByStudent.get(st.id) ?? [];

    if (list.length === 0) {
      detailRows.push({
        studentId: st.id,
        studentCode: st.studentCode,
        lastName: parts.lastName,
        firstName: parts.firstName,
        fullName: parts.fullName,
        className: params.className,
        hasSubmitted: false,
        taskId: '',
        taskTitle: '—',
        taskStatusLabel: '—',
        attemptLabel: '0',
        correctTotalLabel: '—',
        score: '',
        minScore: '',
        durationLabel: '—',
        durationSeconds: '',
        completedAtFormatted: '—',
        resultLabel: 'Chưa làm bài',
      });
      summaryRows.push({
        studentId: st.id,
        studentCode: st.studentCode,
        lastName: parts.lastName,
        firstName: parts.firstName,
        fullName: parts.fullName,
        className: params.className,
        submissionCount: 0,
        passCount: 0,
        bestScore: '',
        avgScore: '',
        latestSubmittedAt: '—',
        statusLabel: 'Chưa làm bài',
      });
      continue;
    }

    let passCount = 0;
    let totalScore = 0;
    let bestScore = -Infinity;
    let latestIso = '';

    for (const sub of list) {
      if (sub.metMinScore) passCount += 1;
      totalScore += sub.score;
      if (sub.score > bestScore) bestScore = sub.score;
      if ((sub.completedAt || '') > latestIso) {
        latestIso = sub.completedAt || '';
      }

      detailRows.push({
        studentId: st.id,
        studentCode: st.studentCode,
        lastName: parts.lastName,
        firstName: parts.firstName,
        fullName: parts.fullName,
        className: params.className,
        hasSubmitted: true,
        taskId: sub.taskId,
        taskTitle: sub.taskTitle || sub.taskId,
        taskStatusLabel: activeTaskIdSet.has(sub.taskId) ? 'Đang giao' : 'Đã xóa',
        attemptLabel: `${sub.attemptNumber}/${sub.requiredAttempts}`,
        correctTotalLabel: `${sub.correctCount}/${sub.totalCount}`,
        score: sub.score,
        minScore: sub.minScore,
        durationLabel: formatDuration(sub.durationSeconds),
        durationSeconds: sub.durationSeconds,
        completedAtFormatted: formatSubmissionDateTime(
          sub.completedAt,
          params.timeZone
        ),
        resultLabel: sub.metMinScore ? 'Đạt' : 'Chưa đạt',
      });
    }

    summaryRows.push({
      studentId: st.id,
      studentCode: st.studentCode,
      lastName: parts.lastName,
      firstName: parts.firstName,
      fullName: parts.fullName,
      className: params.className,
      submissionCount: list.length,
      passCount,
      bestScore,
      avgScore: Math.round(totalScore / list.length),
      latestSubmittedAt: formatSubmissionDateTime(latestIso, params.timeZone),
      statusLabel: passCount > 0 ? 'Đã có lượt đạt' : 'Chưa đạt điểm sàn',
    });
  }

  return { detailRows, summaryRows };
}

/**
 * Thống kê nhanh tập lượt nộp bài đang khớp bộ lọc (sĩ số tham gia, tỷ lệ đạt, điểm TB/cao nhất, thời gian TB).
 */
export function summarizeClassTaskSubmissions(
  submissions: AdminTaskStatRecord[]
): ClassTaskSubmissionSummary {
  const totalCount = submissions.length;
  if (totalCount === 0) {
    return {
      totalCount: 0,
      uniqueStudentCount: 0,
      passCount: 0,
      failCount: 0,
      passRate: 0,
      avgScore: 0,
      maxScore: 0,
      minScore: 0,
      avgDurationSeconds: 0,
    };
  }

  const studentIds = new Set<string>();
  let passCount = 0;
  let totalScore = 0;
  let totalDuration = 0;
  let maxScore = -Infinity;
  let minScore = Infinity;

  for (const s of submissions) {
    studentIds.add(s.studentId);
    if (s.metMinScore) passCount += 1;
    totalScore += s.score;
    totalDuration += s.durationSeconds;
    if (s.score > maxScore) maxScore = s.score;
    if (s.score < minScore) minScore = s.score;
  }

  return {
    totalCount,
    uniqueStudentCount: studentIds.size,
    passCount,
    failCount: totalCount - passCount,
    passRate: Math.round((passCount / totalCount) * 100),
    avgScore: Math.round(totalScore / totalCount),
    maxScore,
    minScore,
    avgDurationSeconds: Math.round(totalDuration / totalCount),
  };
}

/**
 * Gom danh sách nhiệm vụ dùng cho dropdown lọc lịch sử nộp bài của lớp (ưu tiên thứ tự nhiệm vụ hiện tại).
 */
export function getSubmissionTaskFilterOptions(
  tasks: ClassTaskItem[],
  submissions: AdminTaskStatRecord[],
  classId: string
): Array<{ id: string; title: string }> {
  const result: Array<{ id: string; title: string }> = [];
  const seen = new Set<string>();

  for (const t of tasks) {
    if (!seen.has(t.id)) {
      seen.add(t.id);
      result.push({ id: t.id, title: t.title });
    }
  }
  for (const s of submissions) {
    if (s.classId === classId && s.taskId && !seen.has(s.taskId)) {
      seen.add(s.taskId);
      result.push({ id: s.taskId, title: s.taskTitle || s.taskId });
    }
  }
  return result;
}

export interface StudentTaskBestSubmissionRow {
  key: string;
  studentId: string;
  studentName: string;
  lastName: string;
  firstName: string;
  studentCode: string;
  classId: string;
  taskId: string;
  taskTitle: string;
  isDeletedTask: boolean;
  hasSubmitted: boolean;
  attemptCount: number;
  status: 'pass' | 'fail' | 'unattempted';
  bestSubmission: AdminTaskStatRecord | null;
  score: number | null;
  correctCount: number | null;
  totalCount: number | null;
  durationSeconds: number | null;
  completedAt: string | null;
  minScore: number | null;
  requiredAttempts: number | null;
  metMinScore: boolean;
}

export interface StudentTaskBestSubmissionSummary {
  totalRows: number;
  submittedCount: number;
  unattemptedCount: number;
  passCount: number;
  failCount: number;
  passRate: number;
  avgBestScore: number;
  maxBestScore: number;
  avgDurationSeconds: number;
}

function compareBestAttemptCandidate(
  a: AdminTaskStatRecord,
  b: AdminTaskStatRecord
): number {
  if (b.score !== a.score) return b.score - a.score;
  if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
  if (a.metMinScore !== b.metMinScore) return a.metMinScore ? -1 : 1;
  if (a.durationSeconds !== b.durationSeconds) {
    return a.durationSeconds - b.durationSeconds;
  }
  return (b.completedAt || '').localeCompare(a.completedAt || '');
}

/**
 * Tổng hợp điểm cao nhất mà mỗi học sinh đạt được theo từng nhiệm vụ cụ thể.
 * Những học sinh chưa làm nhiệm vụ đó lần nào vẫn được liệt kê với trạng thái "Chưa làm".
 */
export function buildStudentTaskBestSubmissions(params: {
  classId: string;
  students: StudentProfile[];
  tasks: ClassTaskItem[];
  submissions: AdminTaskStatRecord[];
  statusFilter?: BestTaskSubmissionStatusFilter;
  taskId?: string;
  studentId?: string;
  searchQuery?: string;
  sortBy?: SubmissionSortBy;
  dateFrom?: string;
  dateTo?: string;
  timeZone?: string;
}): StudentTaskBestSubmissionRow[] {
  if (!params.classId) return [];

  const taskIdFilter =
    params.taskId && params.taskId !== 'all' ? params.taskId : '';
  const studentIdFilter =
    params.studentId && params.studentId !== 'all' ? params.studentId : '';
  const statusFilter = params.statusFilter ?? 'all';
  const query = (params.searchQuery ?? '').trim().toLowerCase();
  const sortBy = params.sortBy ?? 'newest';

  let dateFrom = normalizeIsoDateFilterKey(params.dateFrom);
  let dateTo = normalizeIsoDateFilterKey(params.dateTo);
  if (dateFrom && dateTo && dateFrom > dateTo) {
    [dateFrom, dateTo] = [dateTo, dateFrom];
  }

  const allTaskOptions = getSubmissionTaskFilterOptions(
    params.tasks,
    params.submissions,
    params.classId
  );
  const targetTasks = taskIdFilter
    ? allTaskOptions.filter((t) => t.id === taskIdFilter)
    : allTaskOptions;

  const activeTaskMap = new Map(params.tasks.map((t) => [t.id, t]));
  const sortedStudents = sortStudentsVietnameseAlpha(params.students);
  const targetStudents = studentIdFilter
    ? sortedStudents.filter((s) => s.id === studentIdFilter)
    : sortedStudents;

  const grouped = new Map<string, AdminTaskStatRecord[]>();
  for (const s of params.submissions) {
    if (s.classId !== params.classId) continue;
    if (taskIdFilter && s.taskId !== taskIdFilter) continue;
    if (studentIdFilter && s.studentId !== studentIdFilter) continue;
    if (dateFrom || dateTo) {
      const subDate = getSubmissionDateKey(s.completedAt, params.timeZone);
      if (!subDate) continue;
      if (dateFrom && subDate < dateFrom) continue;
      if (dateTo && subDate > dateTo) continue;
    }
    const key = `${s.taskId}::${s.studentId}`;
    const arr = grouped.get(key);
    if (arr) {
      arr.push(s);
    } else {
      grouped.set(key, [s]);
    }
  }

  const rows: StudentTaskBestSubmissionRow[] = [];
  for (const taskOpt of targetTasks) {
    const activeTask = activeTaskMap.get(taskOpt.id);
    const isDeletedTask = !activeTask;

    for (const st of targetStudents) {
      const parts = resolveStudentNameParts(st);
      const key = `${taskOpt.id}::${st.id}`;
      const list = grouped.get(key) ?? [];

      if (list.length > 0) {
        const best = [...list].sort(compareBestAttemptCandidate)[0];
        const status: StudentTaskBestSubmissionRow['status'] = best.metMinScore
          ? 'pass'
          : 'fail';
        rows.push({
          key,
          studentId: st.id,
          studentName: parts.fullName,
          lastName: parts.lastName,
          firstName: parts.firstName,
          studentCode: st.studentCode,
          classId: params.classId,
          taskId: taskOpt.id,
          taskTitle: taskOpt.title || best.taskTitle || taskOpt.id,
          isDeletedTask,
          hasSubmitted: true,
          attemptCount: list.length,
          status,
          bestSubmission: best,
          score: best.score,
          correctCount: best.correctCount,
          totalCount: best.totalCount,
          durationSeconds: best.durationSeconds,
          completedAt: best.completedAt,
          minScore: best.minScore,
          requiredAttempts: best.requiredAttempts,
          metMinScore: best.metMinScore,
        });
      } else {
        rows.push({
          key,
          studentId: st.id,
          studentName: parts.fullName,
          lastName: parts.lastName,
          firstName: parts.firstName,
          studentCode: st.studentCode,
          classId: params.classId,
          taskId: taskOpt.id,
          taskTitle: taskOpt.title || taskOpt.id,
          isDeletedTask,
          hasSubmitted: false,
          attemptCount: 0,
          status: 'unattempted',
          bestSubmission: null,
          score: null,
          correctCount: null,
          totalCount: null,
          durationSeconds: null,
          completedAt: null,
          minScore: activeTask?.minScore ?? null,
          requiredAttempts: activeTask?.requiredAttempts ?? null,
          metMinScore: false,
        });
      }
    }
  }

  const filtered = rows.filter((r) => {
    if (statusFilter === 'pass' && r.status !== 'pass') return false;
    if (statusFilter === 'fail' && r.status !== 'fail') return false;
    if (statusFilter === 'unattempted' && r.status !== 'unattempted') return false;
    if (query) {
      const statusHint = r.hasSubmitted ? '' : 'chưa làm';
      const hay =
        `${r.studentName} ${r.studentCode} ${r.taskTitle} ${statusHint}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const taskOrderMap = new Map(
    targetTasks.map((t, index) => [t.id, index])
  );

  return filtered.sort((a, b) => {
    if (sortBy === 'name_asc' || sortBy === 'name_desc') {
      const cmp = compareVietnameseStudentNames(a, b);
      if (cmp !== 0) return sortBy === 'name_asc' ? cmp : -cmp;
      return (taskOrderMap.get(a.taskId) ?? 0) - (taskOrderMap.get(b.taskId) ?? 0);
    }

    if (a.hasSubmitted !== b.hasSubmitted) {
      return a.hasSubmitted ? -1 : 1;
    }

    if (!a.hasSubmitted && !b.hasSubmitted) {
      const taskDiff =
        (taskOrderMap.get(a.taskId) ?? 0) - (taskOrderMap.get(b.taskId) ?? 0);
      if (taskDiff !== 0) return taskDiff;
      return compareVietnameseStudentNames(a, b);
    }

    if (sortBy === 'score_desc') {
      if ((b.score ?? 0) !== (a.score ?? 0)) {
        return (b.score ?? 0) - (a.score ?? 0);
      }
      if ((a.durationSeconds ?? 0) !== (b.durationSeconds ?? 0)) {
        return (a.durationSeconds ?? 0) - (b.durationSeconds ?? 0);
      }
    } else if (sortBy === 'score_asc') {
      if ((a.score ?? 0) !== (b.score ?? 0)) {
        return (a.score ?? 0) - (b.score ?? 0);
      }
      if ((a.durationSeconds ?? 0) !== (b.durationSeconds ?? 0)) {
        return (a.durationSeconds ?? 0) - (b.durationSeconds ?? 0);
      }
    } else if (sortBy === 'duration_asc') {
      if ((a.durationSeconds ?? 0) !== (b.durationSeconds ?? 0)) {
        return (a.durationSeconds ?? 0) - (b.durationSeconds ?? 0);
      }
      if ((b.score ?? 0) !== (a.score ?? 0)) {
        return (b.score ?? 0) - (a.score ?? 0);
      }
    }

    const timeCmp = (b.completedAt || '').localeCompare(a.completedAt || '');
    if (timeCmp !== 0) return timeCmp;
    return compareVietnameseStudentNames(a, b);
  });
}

/**
 * Thống kê nhanh cho chế độ Điểm cao nhất theo nhiệm vụ (tính cả sĩ số/cặp chưa làm).
 */
export function summarizeStudentTaskBestSubmissions(
  rows: StudentTaskBestSubmissionRow[]
): StudentTaskBestSubmissionSummary {
  const totalRows = rows.length;
  if (totalRows === 0) {
    return {
      totalRows: 0,
      submittedCount: 0,
      unattemptedCount: 0,
      passCount: 0,
      failCount: 0,
      passRate: 0,
      avgBestScore: 0,
      maxBestScore: 0,
      avgDurationSeconds: 0,
    };
  }

  let submittedCount = 0;
  let unattemptedCount = 0;
  let passCount = 0;
  let failCount = 0;
  let totalScore = 0;
  let totalDuration = 0;
  let maxBestScore = 0;

  for (const r of rows) {
    if (!r.hasSubmitted) {
      unattemptedCount += 1;
      continue;
    }
    submittedCount += 1;
    if (r.status === 'pass') passCount += 1;
    else failCount += 1;
    const score = r.score ?? 0;
    totalScore += score;
    totalDuration += r.durationSeconds ?? 0;
    if (score > maxBestScore) maxBestScore = score;
  }

  return {
    totalRows,
    submittedCount,
    unattemptedCount,
    passCount,
    failCount,
    passRate: totalRows > 0 ? Math.round((passCount / totalRows) * 100) : 0,
    avgBestScore: submittedCount > 0 ? Math.round(totalScore / submittedCount) : 0,
    maxBestScore,
    avgDurationSeconds:
      submittedCount > 0 ? Math.round(totalDuration / submittedCount) : 0,
  };
}

/**
 * Xóa một nhiệm vụ theo vị trí trong danh sách và đánh số lại orderIndex (1..N).
 */
export function removeClassTaskAtIndex(
  tasks: ClassTaskItem[],
  index: number
): ClassTaskItem[] {
  if (index < 0 || index >= tasks.length) {
    return tasks.map((t, i) => ({ ...t, orderIndex: i + 1 }));
  }
  return tasks
    .filter((_, i) => i !== index)
    .map((t, i) => ({ ...t, orderIndex: i + 1 }));
}

/**
 * Di chuyển một nhiệm vụ lên (-1) hoặc xuống (+1) và đánh số lại orderIndex (1..N).
 */
export function moveClassTaskInList(
  tasks: ClassTaskItem[],
  index: number,
  direction: -1 | 1
): ClassTaskItem[] {
  const targetIdx = index + direction;
  if (
    index < 0 ||
    index >= tasks.length ||
    targetIdx < 0 ||
    targetIdx >= tasks.length
  ) {
    return tasks.map((t, i) => ({ ...t, orderIndex: i + 1 }));
  }
  const next = [...tasks];
  [next[index], next[targetIdx]] = [next[targetIdx], next[index]];
  return next.map((t, i) => ({ ...t, orderIndex: i + 1 }));
}

export interface DisplayedClassTaskEntry {
  task: ClassTaskItem;
  rawIndex: number;
  displayOrder: number;
}

/**
 * Sắp xếp danh sách nhiệm vụ của lớp theo thứ tự ưu tiên nhiệm vụ mới nhất lên đầu
 * (dựa theo orderIndex giảm dần / vị trí thêm mới sau cùng lên trước), đồng thời giữ rawIndex
 * để thao tác Sửa, Xóa, Di chuyển ánh xạ chính xác vào danh sách gốc.
 */
export function orderClassTasksNewestFirst(
  tasks: ClassTaskItem[]
): DisplayedClassTaskEntry[] {
  return tasks
    .map((task, rawIndex) => ({
      task,
      rawIndex,
      displayOrder:
        typeof task.orderIndex === 'number' && Number.isFinite(task.orderIndex)
          ? task.orderIndex
          : rawIndex + 1,
    }))
    .sort((a, b) => {
      if (b.displayOrder !== a.displayOrder) {
        return b.displayOrder - a.displayOrder;
      }
      return b.rawIndex - a.rawIndex;
    });
}

function isValidCalendarDateParts(
  year: number,
  month: number,
  day: number
): boolean {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day)
  ) {
    return false;
  }
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Trích xuất ngày giao bài (dạng số YYYYMMDD, VD: 20261223) từ tiêu đề nhiệm vụ.
 * Ưu tiên khớp cuối cùng trong tiêu đề (phù hợp định dạng `... — dd/MM/yyyy` hoặc `(dd/MM/yyyy)`).
 * Hỗ trợ dd/MM/yyyy, dd-MM-yyyy, yyyy-MM-dd, yyyy/MM/dd. Trả về `null` nếu không có ngày hợp lệ.
 */
export function extractTaskAssignedDateKey(title?: string | null): number | null {
  const text = String(title ?? '');
  if (!text.trim()) return null;

  const pattern =
    /(?<!\d)(?:(\d{4})([/-])(\d{1,2})\2(\d{1,2})|(\d{1,2})([/-])(\d{1,2})\6(\d{4}))(?!\d)/g;

  let lastValidKey: number | null = null;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    let year: number;
    let month: number;
    let day: number;
    if (match[1]) {
      year = Number(match[1]);
      month = Number(match[3]);
      day = Number(match[4]);
    } else {
      day = Number(match[5]);
      month = Number(match[7]);
      year = Number(match[8]);
    }
    if (isValidCalendarDateParts(year, month, day)) {
      lastValidKey = year * 10000 + month * 100 + day;
    }
  }
  return lastValidKey;
}

/**
 * Sắp xếp danh sách nhiệm vụ của lớp để hiển thị cho giáo viên:
 * 1. Ngày giao bài tập gần nhất (tính theo ngày tháng năm, giảm dần; bài có ngày trước bài không ngày).
 * 2. Cùng ngày → nhóm kiến thức tăng dần tự nhiên (`level` → `category` → phần đơn trước phần tổng hợp → `contentCode`, VD: `OT1` < `OT2` < `OT10`).
 * 3. Cùng nhóm kiến thức → chế độ làm bài (ưu tiên `practice` / Luyện tập trước `exam` / Thi thử).
 * 4. Trùng cả 3 tiêu chí → `orderIndex` giảm dần, sau đó `rawIndex` giảm dần.
 */
export function orderClassTasksForDisplay(
  tasks: ClassTaskItem[]
): DisplayedClassTaskEntry[] {
  const collatorOpts: Intl.CollatorOptions = {
    numeric: true,
    sensitivity: 'base',
  };
  const compareNatural = (a: string, b: string) =>
    a.trim().localeCompare(b.trim(), 'vi', collatorOpts);

  return tasks
    .map((task, rawIndex) => ({
      task,
      rawIndex,
      displayOrder:
        typeof task.orderIndex === 'number' && Number.isFinite(task.orderIndex)
          ? task.orderIndex
          : rawIndex + 1,
      dateKey: extractTaskAssignedDateKey(task.title),
      isComposite: isCompositeOrAggregatePartCode(
        task.category,
        task.contentCode
      ),
    }))
    .sort((a, b) => {
      // 1. Assigned date descending (valid dates before null)
      if (a.dateKey !== b.dateKey) {
        if (a.dateKey === null) return 1;
        if (b.dateKey === null) return -1;
        return b.dateKey - a.dateKey;
      }

      // 2. Knowledge group ascending (level -> category -> single before composite -> contentCode)
      const levelCmp = compareNatural(
        a.task.level || '',
        b.task.level || ''
      );
      if (levelCmp !== 0) return levelCmp;

      const catCmp = compareNatural(
        a.task.category || '',
        b.task.category || ''
      );
      if (catCmp !== 0) return catCmp;

      if (a.isComposite !== b.isComposite) {
        return a.isComposite ? 1 : -1;
      }

      const codeCmp = compareNatural(
        a.task.contentCode || '',
        b.task.contentCode || ''
      );
      if (codeCmp !== 0) return codeCmp;

      // 3. Quiz mode: practice before exam
      const modeRankA = a.task.quizMode === 'practice' ? 0 : 1;
      const modeRankB = b.task.quizMode === 'practice' ? 0 : 1;
      if (modeRankA !== modeRankB) {
        return modeRankA - modeRankB;
      }

      // 4. Fallback tie-breaker: newest orderIndex / rawIndex first
      if (b.displayOrder !== a.displayOrder) {
        return b.displayOrder - a.displayOrder;
      }
      return b.rawIndex - a.rawIndex;
    })
    .map(({ task, rawIndex, displayOrder }) => ({
      task,
      rawIndex,
      displayOrder,
    }));
}

/**
 * Chuẩn hóa trạng thái giờ giải lao theo thời điểm máy chủ (nowMs), dựa trên mốc expiredAt
 * để thời gian giải lao tiếp tục trôi ngay cả khi học sinh rời trang và không phụ thuộc đồng hồ máy tính.
 */
export function resolveBreakStateAtTime(
  breakState: StudentBreakState,
  nowMs: number = Date.now()
): StudentBreakState {
  if (breakState.status === 'locked') {
    return {
      ...breakState,
      remainingSeconds: 0,
    };
  }

  if (breakState.expiredAt) {
    const expiredMs = Date.parse(breakState.expiredAt);
    if (!Number.isNaN(expiredMs)) {
      const remainingSeconds = Math.max(0, Math.ceil((expiredMs - nowMs) / 1000));
      return {
        ...breakState,
        status: remainingSeconds > 0 ? 'active' : 'expired',
        remainingSeconds,
      };
    }
  }

  if (breakState.status === 'expired' || breakState.remainingSeconds <= 0) {
    return {
      ...breakState,
      status: 'expired',
      remainingSeconds: 0,
    };
  }

  return breakState;
}

/**
 * Tạo trạng thái mở khóa giải lao mới với mốc hết hạn cố định (unlockedAt + grantedSeconds).
 */
export function computeBreakUnlockState(
  studentId: string,
  grantedSeconds: number,
  nowMs: number = Date.now()
): StudentBreakState {
  const safeSeconds = Math.max(0, Math.round(grantedSeconds));
  const nowIso = new Date(nowMs).toISOString();
  const expiredIso = new Date(nowMs + safeSeconds * 1000).toISOString();
  return {
    studentId,
    status: safeSeconds > 0 ? 'active' : 'expired',
    totalGrantedSeconds: safeSeconds,
    remainingSeconds: safeSeconds,
    unlockedAt: nowIso,
    expiredAt: expiredIso,
    updatedAt: nowIso,
  };
}

/**
 * Cộng thêm thời gian giải lao từ phần thưởng Thi đấu dựa trên thời gian thực còn lại tại nowMs
 * (nếu phần giải lao trước đã hết hạn theo expiredAt thì tính từ 0 giây chứ không cộng dồn số cũ).
 */
export function computeBattleBreakRewardState(
  existing: StudentBreakState | undefined,
  studentId: string,
  extraMinutes: number,
  nowMs: number = Date.now()
): StudentBreakState {
  const extraSec = Math.max(0, Math.round(extraMinutes * 60));
  const nowIso = new Date(nowMs).toISOString();
  const resolvedExisting = existing
    ? resolveBreakStateAtTime(existing, nowMs)
    : undefined;
  const activeRemaining =
    resolvedExisting && resolvedExisting.status === 'active'
      ? resolvedExisting.remainingSeconds
      : 0;
  const nextRemaining = activeRemaining + extraSec;
  const prevGranted =
    resolvedExisting && resolvedExisting.status === 'active'
      ? resolvedExisting.totalGrantedSeconds
      : 0;
  const nextTotalGranted = prevGranted + extraSec;

  return {
    studentId,
    status: nextRemaining > 0 ? 'active' : 'expired',
    totalGrantedSeconds: nextTotalGranted,
    remainingSeconds: nextRemaining,
    unlockedAt:
      activeRemaining > 0 && resolvedExisting?.unlockedAt
        ? resolvedExisting.unlockedAt
        : nowIso,
    expiredAt: new Date(nowMs + nextRemaining * 1000).toISOString(),
    updatedAt: nowIso,
  };
}

/**
 * Tính thời điểm hiện tại theo đồng hồ máy chủ bằng bộ đếm đơn điệu (performance.now),
 * ngăn gian lận khi người dùng tự chỉnh đồng hồ hệ thống trên máy tính.
 */
export function computeAuthoritativeNowMs(
  serverNowIso: string | undefined,
  syncedPerfMs: number,
  currentPerfMs: number,
  fallbackDateNowMs: number = Date.now()
): number {
  const parsedServerMs = serverNowIso ? Date.parse(serverNowIso) : Number.NaN;
  if (Number.isNaN(parsedServerMs)) {
    return fallbackDateNowMs;
  }
  const elapsedMs = Math.max(0, currentPerfMs - syncedPerfMs);
  return parsedServerMs + elapsedMs;
}

export interface StudentBreakDisplayInfo {
  mode: 'demo' | 'active' | 'expired' | 'locked';
  remainingSeconds: number;
  expiredAt?: string;
}

/**
 * Tổng hợp trạng thái hiển thị Khu vực Giải lao cho từng học sinh theo thời điểm máy chủ nowMs.
 */
export function getStudentBreakDisplayInfo(params: {
  student: Pick<StudentProfile, 'id' | 'alwaysBreakReady'>;
  tasks: ClassTaskItem[];
  submissions: AdminTaskStatRecord[];
  breakState?: StudentBreakState;
  breakRewardMinutes: number;
  nowMs: number;
}): StudentBreakDisplayInfo {
  const {
    student,
    tasks,
    submissions,
    breakState,
    breakRewardMinutes,
    nowMs,
  } = params;

  if (student.alwaysBreakReady) {
    return {
      mode: 'demo',
      remainingSeconds: breakState?.remainingSeconds ?? 3600,
      expiredAt: breakState?.expiredAt,
    };
  }

  if (breakState) {
    const resolved = resolveBreakStateAtTime(breakState, nowMs);
    if (resolved.status === 'active' && resolved.remainingSeconds > 0) {
      return {
        mode: 'active',
        remainingSeconds: resolved.remainingSeconds,
        expiredAt: resolved.expiredAt,
      };
    }
    if (resolved.status === 'expired') {
      return {
        mode: 'expired',
        remainingSeconds: 0,
        expiredAt: resolved.expiredAt,
      };
    }
  }

  if (isStudentBreakUnlocked(tasks, submissions, student.id)) {
    if (breakRewardMinutes <= 0) {
      return { mode: 'expired', remainingSeconds: 0 };
    }
    return {
      mode: 'active',
      remainingSeconds: Math.max(0, Math.round(breakRewardMinutes * 60)),
    };
  }

  return { mode: 'locked', remainingSeconds: 0 };
}

/**
 * Tạo trạng thái giải lao đã bị giáo viên reset về 0 giây (status = 'expired', remainingSeconds = 0).
 * Đặt expiredAt = nowMs để cả giao diện Admin lẫn App Học sinh khóa ngay khu vực giải lao
 * đồng thời giữ bản ghi tồn tại nhằm chặn học sinh nộp lại bài cũ để nhận lại thời gian.
 */
export function computeResetBreakState(
  studentId: string,
  nowMs: number = Date.now(),
  existing?: StudentBreakState
): StudentBreakState {
  const nowIso = new Date(nowMs).toISOString();
  return {
    studentId,
    status: 'expired',
    totalGrantedSeconds: 0,
    remainingSeconds: 0,
    unlockedAt: existing?.unlockedAt,
    expiredAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Xác định danh sách bản ghi StudentBreakState cần cập nhật khi giáo viên reset thời gian giải lao về 0
 * cho toàn bộ lớp hoặc danh sách học sinh chỉ định.
 * - Bỏ qua học sinh tài khoản Demo (`alwaysBreakReady = true`).
 * - Học sinh chưa mở khóa (`locked` và chưa đạt 100% nhiệm vụ) giữ nguyên trạng thái khóa (đã là 0s).
 * - Học sinh đang có giờ giải lao mở, đã hoàn thành 100% nhiệm vụ, hoặc có bản ghi `expired` cũ
 *   được cập nhật về `expired` với `totalGrantedSeconds = 0`, `remainingSeconds = 0`, `expiredAt = nowMs`.
 */
export function selectStudentsForBreakReset(params: {
  students: Array<Pick<StudentProfile, 'id' | 'classId' | 'alwaysBreakReady'>>;
  classId: string;
  targetStudentIds?: string[];
  tasks: ClassTaskItem[];
  submissions: AdminTaskStatRecord[];
  breakStates: StudentBreakState[];
  nowMs?: number;
}): {
  targetedStudents: Array<
    Pick<StudentProfile, 'id' | 'classId' | 'alwaysBreakReady'>
  >;
  nextBreakStates: StudentBreakState[];
  activeResetCount: number;
  skippedDemoCount: number;
} {
  const {
    students,
    classId,
    targetStudentIds,
    tasks,
    submissions,
    breakStates,
    nowMs = Date.now(),
  } = params;
  const targetSet = Array.isArray(targetStudentIds)
    ? new Set(targetStudentIds)
    : null;
  const breakMap = new Map(breakStates.map((b) => [b.studentId, b]));
  const targetedStudents = students.filter(
    (s) => s.classId === classId && (!targetSet || targetSet.has(s.id))
  );

  const nextBreakStates: StudentBreakState[] = [];
  let activeResetCount = 0;
  let skippedDemoCount = 0;

  for (const st of targetedStudents) {
    if (st.alwaysBreakReady) {
      skippedDemoCount += 1;
      continue;
    }
    const existing = breakMap.get(st.id);
    const resolved = existing
      ? resolveBreakStateAtTime(existing, nowMs)
      : undefined;
    const isActiveFromState =
      resolved?.status === 'active' && resolved.remainingSeconds > 0;
    const isUnlockedWithoutState =
      !resolved && isStudentBreakUnlocked(tasks, submissions, st.id);

    if (isActiveFromState || isUnlockedWithoutState) {
      activeResetCount += 1;
      nextBreakStates.push(computeResetBreakState(st.id, nowMs, existing));
      continue;
    }

    if (
      existing &&
      (existing.status === 'expired' ||
        existing.status === 'active' ||
        existing.remainingSeconds > 0 ||
        existing.totalGrantedSeconds > 0)
    ) {
      nextBreakStates.push(computeResetBreakState(st.id, nowMs, existing));
    }
  }

  return {
    targetedStudents,
    nextBreakStates,
    activeResetCount,
    skippedDemoCount,
  };
}

/**
 * Chuẩn hóa cặp chọn Trường -> Lớp hợp lệ cho màn hình Giao Bài tập Lớp.
 * - Khi `selectedSchoolId` hợp lệ thì giữ nguyên trường đó; ngược lại ưu tiên trường của lớp đầu tiên hoặc trường đầu tiên.
 * - Lọc danh sách lớp thuộc `effectiveSchoolId`, giữ `selectedClassId` nếu thuộc trường đó hoặc chọn lớp đầu tiên của trường.
 */
export function resolveSchoolAndClassSelection<
  TSchool extends Pick<School, 'id'>,
  TClass extends Pick<SchoolClass, 'id' | 'schoolId'>,
>(
  schools: TSchool[],
  classes: TClass[],
  selectedSchoolId: string,
  selectedClassId: string
): {
  effectiveSchoolId: string;
  schoolClasses: TClass[];
  effectiveClassId: string;
} {
  const effectiveSchoolId = schools.some((s) => s.id === selectedSchoolId)
    ? selectedSchoolId
    : schools.find((s) => s.id === classes[0]?.schoolId)?.id ??
      schools[0]?.id ??
      '';

  const schoolClasses = effectiveSchoolId
    ? classes.filter((c) => c.schoolId === effectiveSchoolId)
    : [];

  const effectiveClassId = schoolClasses.some((c) => c.id === selectedClassId)
    ? selectedClassId
    : schoolClasses[0]?.id ?? '';

  return {
    effectiveSchoolId,
    schoolClasses,
    effectiveClassId,
  };
}

export interface ExplanationInlineSegment {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

export type ExplanationBlock =
  | {
      type: 'text';
      lines: ExplanationInlineSegment[][];
    }
  | {
      type: 'list';
      ordered: boolean;
      items: ExplanationInlineSegment[][];
    }
  | {
      type: 'image';
      alt: string;
      url: string;
    };

export interface ExplanationImageItem {
  alt: string;
  url: string;
}

const SAFE_EXPLANATION_DATA_IMAGE_REGEX =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const EXPLANATION_IMAGE_TOKEN_REGEX =
  /!\[([^\]]*)\]\(([^()\s]*(?:\([^()\s]*\)[^()\s]*)*)\)/g;

export interface ExplanationUrlOptions {
  allowBlobUrls?: boolean;
}

/**
 * Chỉ cho phép URL ảnh giải thích dùng http/https hợp lệ hoặc Data URL ảnh raster (png, jpg, webp, gif).
 * Tùy chọn `allowBlobUrls` chỉ bật nội bộ trong trình soạn thảo trước khi tải lên Storage.
 * Chặn javascript:, data:text/html, svg nhúng script, v.v.
 */
export function isSafeExplanationImageUrl(
  url: string | null | undefined,
  options: ExplanationUrlOptions = {}
): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (SAFE_EXPLANATION_DATA_IMAGE_REGEX.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (options.allowBlobUrls && parsed.protocol === 'blob:') {
      return true;
    }
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeExplanationAlt(alt: string): string {
  return alt.replace(/[\[\]<>\r\n]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Chuẩn hóa & lọc an toàn nội dung giải thích:
 * - Chỉ giữ lại 3 thẻ định dạng chữ: <b>...</b>, <i>...</i>, <u>...</u> (quy đổi từ <strong>, <em>, <ins>)
 * - Chỉ giữ lại thẻ danh sách đầu dòng <ul>/<ol>/<li> (không giữ thuộc tính)
 * - Chỉ giữ lại token ảnh ![alt](url) có URL hợp lệ
 * - Loại bỏ thẻ HTML/script nguy hiểm, giữ nguyên ký tự so sánh như "a < b"
 */
export function sanitizeExplanationContent(
  raw: string | null | undefined,
  options: ExplanationUrlOptions = {}
): string {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw.replace(/\r\n?/g, '\n');

  // Loại bỏ hoàn toàn khối script / style nếu có
  text = text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');

  // Quy đổi <br> và thẻ đóng đoạn cơ bản thành xuống dòng (giữ lại </li> cho danh sách)
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/(?:div|p)>/gi, '\n');

  // Chuẩn hóa các thẻ cho phép <b>, <i>, <u>, <ul>, <ol>, <li>; loại bỏ mọi thẻ HTML khác nhưng giữ dấu < toán học
  text = text.replace(
    /<(\/?)([a-zA-Z][a-zA-Z0-9]*)(?:\s[^>]*)?>/g,
    (_full, slash: string, rawTag: string) => {
      const tag = rawTag.toLowerCase();
      const close = slash === '/' ? '/' : '';
      if (tag === 'b' || tag === 'strong') return `<${close}b>`;
      if (tag === 'i' || tag === 'em') return `<${close}i>`;
      if (tag === 'u' || tag === 'ins') return `<${close}u>`;
      if (tag === 'ul') return `<${close}ul>`;
      if (tag === 'ol') return `<${close}ol>`;
      if (tag === 'li') return `<${close}li>`;
      return '';
    }
  );

  // Dọn các mục danh sách rỗng và khoảng trắng thừa giữa <ul>/<ol>/<li>
  text = text.replace(/<li>([\s\S]*?)<\/li>/gi, (_full, inner: string) => {
    const cleanInner = inner.replace(/^\s+|\s+$/g, '').replace(/\n+/g, ' ');
    const plain = cleanInner.replace(/<\/?(?:b|i|u)>/g, '').trim();
    return plain ? `<li>${cleanInner}</li>` : '';
  });
  text = text
    .replace(/<(ul|ol)>\s+/gi, '<$1>')
    .replace(/\s+<\/(ul|ol)>/gi, '</$1>')
    .replace(/<\/li>\s+<li/gi, '</li><li')
    .replace(/<(ul|ol)>\s*<\/\1>/gi, '');

  // Kiểm tra URL của mọi ảnh ![alt](url)
  text = text.replace(
    EXPLANATION_IMAGE_TOKEN_REGEX,
    (_full, rawAlt: string, rawUrl: string) => {
      const cleanUrl = String(rawUrl || '').trim();
      if (!isSafeExplanationImageUrl(cleanUrl, options)) return '';
      const cleanAlt = sanitizeExplanationAlt(String(rawAlt || ''));
      return `![${cleanAlt}](${cleanUrl})`;
    }
  );

  text = text.replace(/\n{3,}/g, '\n\n');
  return text.trim();
}

/**
 * Trích xuất danh sách ảnh hợp lệ ![alt](url) trong nội dung giải thích.
 */
export function extractExplanationImageItems(
  raw: string | null | undefined,
  options: ExplanationUrlOptions = {}
): ExplanationImageItem[] {
  const clean = sanitizeExplanationContent(raw, options);
  if (!clean) return [];
  const items: ExplanationImageItem[] = [];
  const regex = new RegExp(EXPLANATION_IMAGE_TOKEN_REGEX.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(clean)) !== null) {
    const url = match[2].trim();
    if (isSafeExplanationImageUrl(url, options)) {
      items.push({
        alt: sanitizeExplanationAlt(match[1] || ''),
        url,
      });
    }
  }
  return items;
}

/**
 * Trích xuất danh sách URL ảnh trong giải thích câu hỏi.
 */
export function extractExplanationImageUrls(
  raw: string | null | undefined,
  options: ExplanationUrlOptions = {}
): string[] {
  return extractExplanationImageItems(raw, options).map((item) => item.url);
}

/**
 * Tách phần văn bản rich-text (chỉ chứa <b>, <i>, <u>) và danh sách ảnh để hiển thị trong trình soạn thảo.
 */
export function splitExplanationRichTextAndImages(
  raw: string | null | undefined
): {
  richText: string;
  images: ExplanationImageItem[];
} {
  const clean = sanitizeExplanationContent(raw);
  if (!clean) {
    return { richText: '', images: [] };
  }
  const images = extractExplanationImageItems(clean);
  const richText = clean
    .replace(EXPLANATION_IMAGE_TOKEN_REGEX, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { richText, images };
}

/**
 * Ghép phần văn bản rich-text và danh sách ảnh thành chuỗi explanation chuẩn lưu DB.
 */
export function composeExplanationContent(
  richText: string | null | undefined,
  images: ExplanationImageItem[] = []
): string {
  const cleanText = sanitizeExplanationContent(
    String(richText || '').replace(EXPLANATION_IMAGE_TOKEN_REGEX, '')
  );
  const imageTokens = images
    .filter((img) => isSafeExplanationImageUrl(img.url))
    .map((img) => `![${sanitizeExplanationAlt(img.alt)}](${img.url.trim()})`);

  if (cleanText && imageTokens.length > 0) {
    return `${cleanText}\n${imageTokens.join('\n')}`;
  }
  if (cleanText) return cleanText;
  return imageTokens.join('\n');
}

/**
 * Tách 1 dòng văn bản thành các đoạn inline có thuộc tính bold/italic/underline (an toàn, không dùng innerHTML).
 */
export function parseExplanationInlineSegments(
  line: string
): ExplanationInlineSegment[] {
  if (!line) return [];
  const rawSegments: ExplanationInlineSegment[] = [];
  const tagRegex = /<(\/?)(b|i|u)>/g;

  let boldDepth = 0;
  let italicDepth = 0;
  let underlineDepth = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const pushText = (chunk: string) => {
    if (!chunk) return;
    const bold = boldDepth > 0;
    const italic = italicDepth > 0;
    const underline = underlineDepth > 0;
    const prev = rawSegments[rawSegments.length - 1];
    if (
      prev &&
      prev.bold === bold &&
      prev.italic === italic &&
      prev.underline === underline
    ) {
      prev.text += chunk;
    } else {
      rawSegments.push({ text: chunk, bold, italic, underline });
    }
  };

  while ((match = tagRegex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      pushText(line.slice(lastIndex, match.index));
    }
    const isClose = match[1] === '/';
    const tag = match[2];
    if (tag === 'b') {
      boldDepth = isClose ? Math.max(0, boldDepth - 1) : boldDepth + 1;
    } else if (tag === 'i') {
      italicDepth = isClose ? Math.max(0, italicDepth - 1) : italicDepth + 1;
    } else if (tag === 'u') {
      underlineDepth = isClose
        ? Math.max(0, underlineDepth - 1)
        : underlineDepth + 1;
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < line.length) {
    pushText(line.slice(lastIndex));
  }

  return rawSegments;
}

/**
 * Thay thế các URL ảnh tạm (VD: blob: preview) trong nội dung giải thích bằng URL vĩnh viễn sau khi upload Storage,
 * giữ nguyên hoàn toàn thứ tự xen kẽ văn bản - hình ảnh và chuẩn hóa an toàn trước khi lưu DB.
 */
export function replaceExplanationImageUrls(
  raw: string | null | undefined,
  urlMap: Record<string, string>
): string {
  const withPreview = sanitizeExplanationContent(raw, { allowBlobUrls: true });
  if (!withPreview) return '';
  const replaced = withPreview.replace(
    EXPLANATION_IMAGE_TOKEN_REGEX,
    (_full, rawAlt: string, rawUrl: string) => {
      const cleanOldUrl = String(rawUrl || '').trim();
      const nextUrl = (urlMap[cleanOldUrl] ?? cleanOldUrl).trim();
      if (!isSafeExplanationImageUrl(nextUrl)) return '';
      return `![${sanitizeExplanationAlt(String(rawAlt || ''))}](${nextUrl})`;
    }
  );
  return sanitizeExplanationContent(replaced);
}

/**
 * Phân tích chuỗi explanation thành các khối văn bản (từng dòng + inline segments), khối danh sách (<ul>/<ol>) và khối hình ảnh.
 */
export function parseExplanationBlocks(
  raw: string | null | undefined,
  options: ExplanationUrlOptions = {}
): ExplanationBlock[] {
  const clean = sanitizeExplanationContent(raw, options);
  if (!clean) return [];

  const blocks: ExplanationBlock[] = [];
  const regex = new RegExp(EXPLANATION_IMAGE_TOKEN_REGEX.source, 'g');
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const pushPlainTextPart = (part: string) => {
    const trimmed = part.replace(/^\n+|\n+$/g, '');
    if (!trimmed) return;
    const lines = trimmed.split('\n').map((l) => parseExplanationInlineSegments(l));
    blocks.push({ type: 'text', lines });
  };

  const pushTextAndListChunk = (chunk: string) => {
    const listRegex = /(<(ul|ol)>[\s\S]*?<\/\2>)/gi;
    let cursor = 0;
    let listMatch: RegExpExecArray | null;

    while ((listMatch = listRegex.exec(chunk)) !== null) {
      if (listMatch.index > cursor) {
        pushPlainTextPart(chunk.slice(cursor, listMatch.index));
      }
      const listHtml = listMatch[1];
      const ordered = listMatch[2].toLowerCase() === 'ol';
      const items: ExplanationInlineSegment[][] = [];
      const itemRegex = /<li>([\s\S]*?)<\/li>/gi;
      let itemMatch: RegExpExecArray | null;
      while ((itemMatch = itemRegex.exec(listHtml)) !== null) {
        const segs = parseExplanationInlineSegments(
          itemMatch[1].replace(/\n+/g, ' ').trim()
        );
        if (segs.length > 0) {
          items.push(segs);
        }
      }
      if (items.length > 0) {
        blocks.push({ type: 'list', ordered, items });
      }
      cursor = listMatch.index + listMatch[0].length;
    }

    if (cursor < chunk.length) {
      pushPlainTextPart(chunk.slice(cursor));
    }
  };

  while ((match = regex.exec(clean)) !== null) {
    if (match.index > lastIndex) {
      pushTextAndListChunk(clean.slice(lastIndex, match.index));
    }
    const url = match[2].trim();
    if (isSafeExplanationImageUrl(url, options)) {
      blocks.push({
        type: 'image',
        alt: sanitizeExplanationAlt(match[1] || ''),
        url,
      });
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < clean.length) {
    pushTextAndListChunk(clean.slice(lastIndex));
  }

  return blocks;
}

/**
 * Trích xuất văn bản thuần từ nội dung giải thích (bỏ thẻ <b>/<i>/<u>, giữ gạch đầu dòng/số thứ tự danh sách và bỏ mã ảnh).
 */
export function extractExplanationPlainText(raw: string | null | undefined): string {
  const clean = sanitizeExplanationContent(raw);
  if (!clean) return '';
  const withoutImages = clean.replace(EXPLANATION_IMAGE_TOKEN_REGEX, '');
  const listRegex = /<(ul|ol)>([\s\S]*?)<\/\1>/gi;
  let result = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = listRegex.exec(withoutImages)) !== null) {
    result += withoutImages.slice(lastIndex, match.index);

    const isOrdered = match[1].toLowerCase() === 'ol';
    const items: string[] = [];
    const itemRegex = /<li>([\s\S]*?)<\/li>/gi;
    let itemMatch: RegExpExecArray | null;
    while ((itemMatch = itemRegex.exec(match[2])) !== null) {
      const text = itemMatch[1].replace(/<\/?(?:b|i|u)>/g, '').trim();
      if (text) {
        items.push(isOrdered ? `${items.length + 1}. ${text}` : `• ${text}`);
      }
    }

    if (items.length > 0) {
      if (result && !result.endsWith('\n')) {
        result += '\n';
      }
      result += items.join('\n');
      const nextChar = withoutImages[match.index + match[0].length];
      if (nextChar && nextChar !== '\n') {
        result += '\n';
      }
    }

    lastIndex = match.index + match[0].length;
  }

  result += withoutImages.slice(lastIndex);
  return result
    .replace(/<\/?(?:b|i|u|ul|ol|li)>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface PromptInlineSegment {
  text: string;
  underline: boolean;
}

/**
 * Chuẩn hóa & lọc an toàn nội dung câu hỏi (`questions.prompt`):
 * - Chỉ giữ lại thẻ <u>...</u> (quy đổi từ <ins>) và xuống dòng \n
 * - Loại bỏ toàn bộ thẻ HTML/script khác, giữ nguyên ký tự so sánh như "a < b"
 */
export function sanitizePromptContent(
  raw: string | null | undefined
): string {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw.replace(/\r\n?/g, '\n');

  text = text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/(?:div|p|li)>/gi, '\n');

  text = text.replace(
    /<(\/?)([a-zA-Z][a-zA-Z0-9]*)(?:\s[^>]*)?>/g,
    (_full, slash: string, rawTag: string) => {
      const tag = rawTag.toLowerCase();
      const close = slash === '/' ? '/' : '';
      if (tag === 'u' || tag === 'ins') return `<${close}u>`;
      return '';
    }
  );

  // Loại bỏ cặp thẻ rỗng như <u></u>
  text = text.replace(/<u>\s*<\/u>/g, (match) =>
    match.includes(' ') ? ' ' : ''
  );

  text = text.replace(/\n{3,}/g, '\n\n');
  return text.trim();
}

/**
 * Phân tích nội dung câu hỏi theo từng dòng và từng đoạn gạch dưới (an toàn, không dùng innerHTML).
 */
export function parsePromptLines(
  raw: string | null | undefined
): PromptInlineSegment[][] {
  const clean = sanitizePromptContent(raw);
  if (!clean) return [];

  return clean.split('\n').map((line) => {
    if (!line) return [];
    const segments: PromptInlineSegment[] = [];
    const tagRegex = /<(\/?)u>/g;
    let underlineDepth = 0;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    const pushChunk = (chunk: string) => {
      if (!chunk) return;
      const underline = underlineDepth > 0;
      const prev = segments[segments.length - 1];
      if (prev && prev.underline === underline) {
        prev.text += chunk;
      } else {
        segments.push({ text: chunk, underline });
      }
    };

    while ((match = tagRegex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        pushChunk(line.slice(lastIndex, match.index));
      }
      const isClose = match[1] === '/';
      underlineDepth = isClose
        ? Math.max(0, underlineDepth - 1)
        : underlineDepth + 1;
      lastIndex = match.index + match[0].length;
    }

    if (lastIndex < line.length) {
      pushChunk(line.slice(lastIndex));
    }

    return segments;
  });
}

/**
 * Trích xuất văn bản thuần từ nội dung câu hỏi (bỏ thẻ <u>...</u>).
 */
export function extractPromptPlainText(
  raw: string | null | undefined
): string {
  const clean = sanitizePromptContent(raw);
  if (!clean) return '';
  return clean
    .replace(/<\/?u>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Tự động mở rộng trình soạn thảo Giải thích đáp án khi câu hỏi đã có sẵn nội dung giải thích;
 * giữ thu gọn mặc định khi tạo câu hỏi mới hoặc sửa câu hỏi chưa có giải thích.
 */
export function shouldExpandExplanationByDefault(
  explanation: string | null | undefined
): boolean {
  return sanitizeExplanationContent(explanation).length > 0;
}

/**
 * Chuẩn hóa trường `tips` (Mẹo ghi nhớ) khi cập nhật câu hỏi:
 * - Nếu payload có trường `tips` (kể cả chuỗi rỗng `""` hoặc `null`), dùng giá trị đã trim hoặc `undefined` để xóa mẹo cũ.
 * - Nếu payload không chứa trường `tips` (cập nhật cục bộ ảnh/vùng chọn), giữ nguyên mẹo hiện có.
 */
export function resolveUpdatedQuestionTips(
  body: Record<string, unknown>,
  existingTips?: string
): string | undefined {
  if (Object.prototype.hasOwnProperty.call(body, 'tips')) {
    return typeof body.tips === 'string' && body.tips.trim()
      ? body.tips.trim()
      : undefined;
  }
  return existingTips?.trim() || undefined;
}

const CLIPBOARD_VOID_TAGS = new Set([
  'br',
  'hr',
  'img',
  'meta',
  'link',
  'input',
  'wbr',
  'col',
  'area',
  'base',
  'embed',
  'param',
  'source',
  'track',
]);

const CLIPBOARD_LINE_BLOCK_TAGS = new Set([
  'p',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'tr',
  'blockquote',
  'pre',
  'section',
  'article',
  'header',
  'footer',
  'aside',
]);

const CLIPBOARD_BOLD_TAGS = new Set([
  'b',
  'strong',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'th',
]);

const CLIPBOARD_ITALIC_TAGS = new Set(['i', 'em', 'cite', 'var', 'dfn']);
const CLIPBOARD_UNDERLINE_TAGS = new Set(['u', 'ins']);

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: '\u00A0',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
  hellip: '…',
};

function decodeClipboardHtmlEntities(input: string): string {
  return input.replace(
    /&([a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);/g,
    (full, entity: string) => {
      if (entity.startsWith('#x') || entity.startsWith('#X')) {
        const code = Number.parseInt(entity.slice(2), 16);
        if (!Number.isNaN(code) && code > 0 && code <= 0x10ffff) {
          return String.fromCodePoint(code);
        }
        return full;
      }
      if (entity.startsWith('#')) {
        const code = Number.parseInt(entity.slice(1), 10);
        if (!Number.isNaN(code) && code > 0 && code <= 0x10ffff) {
          return String.fromCodePoint(code);
        }
        return full;
      }
      const mapped = NAMED_HTML_ENTITIES[entity.toLowerCase()];
      return mapped !== undefined ? mapped : full;
    }
  );
}

function parseStyleFormatOverrides(attrs: string): {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
} {
  if (!attrs) return {};
  const styleMatch = attrs.match(
    /(?:^|\s)style\s*=\s*(?:"([^"]*)"|'([^']*)')/i
  );
  if (!styleMatch) return {};
  const rawStyle = decodeClipboardHtmlEntities(
    styleMatch[1] ?? styleMatch[2] ?? ''
  );
  if (!rawStyle) return {};

  const result: { bold?: boolean; italic?: boolean; underline?: boolean } = {};

  const weightMatch = rawStyle.match(/(?:^|;)\s*font-weight\s*:\s*([^;]+)/i);
  if (weightMatch) {
    const val = weightMatch[1]
      .replace(/!important/gi, '')
      .trim()
      .toLowerCase();
    if (
      val === 'bold' ||
      val === 'bolder' ||
      (/^\d+$/.test(val) && Number(val) >= 600)
    ) {
      result.bold = true;
    } else if (
      val === 'normal' ||
      val === 'lighter' ||
      (/^\d+$/.test(val) && Number(val) < 600)
    ) {
      result.bold = false;
    }
  }

  const italicMatch = rawStyle.match(/(?:^|;)\s*font-style\s*:\s*([^;]+)/i);
  if (italicMatch) {
    const val = italicMatch[1]
      .replace(/!important/gi, '')
      .trim()
      .toLowerCase();
    if (/^(?:italic|oblique)\b/.test(val)) {
      result.italic = true;
    } else if (/^normal\b/.test(val)) {
      result.italic = false;
    }
  }

  const decoMatch = rawStyle.match(
    /(?:^|;)\s*text-decoration(?:-line)?\s*:\s*([^;]+)/i
  );
  if (decoMatch) {
    const val = decoMatch[1]
      .replace(/!important/gi, '')
      .trim()
      .toLowerCase();
    if (/\bunderline\b/.test(val)) {
      result.underline = true;
    } else if (/^(?:none|initial|unset|revert)\b/.test(val)) {
      result.underline = false;
    }
  }

  return result;
}

function wrapInlineExplanationSegment(seg: ExplanationInlineSegment): string {
  if (!seg.text) return '';
  let out = seg.text;
  if (seg.underline) out = `<u>${out}</u>`;
  if (seg.italic) out = `<i>${out}</i>`;
  if (seg.bold) out = `<b>${out}</b>`;
  return out;
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeWordListParagraphs(html: string): string {
  const converted = html.replace(
    /<p\b([^>]*)>([\s\S]*?)<\/p>/gi,
    (full, attrs: string, inner: string) => {
      const isMsoList = /MsoListParagraph|mso-list\s*:/i.test(attrs);
      const supportMatch =
        /<!--\s*\[if\s+!supportLists\]\s*-->([\s\S]*?)<!--\s*\[endif\]\s*-->/i.exec(
          inner
        );
      if (!isMsoList || !supportMatch) {
        return full;
      }
      const rawMarker = decodeClipboardHtmlEntities(
        supportMatch[1].replace(/<[^>]+>/g, '')
      )
        .replace(/\u00A0/g, ' ')
        .trim();
      const isOrdered = /^(?:\d+|[a-zA-Z]|[ivxlcdm]+)[.)]$/i.test(rawMarker);
      const body = inner
        .replace(
          /<!--\s*\[if\s+!supportLists\]\s*-->[\s\S]*?<!--\s*\[endif\]\s*-->/gi,
          ''
        )
        .trim();
      return `<li data-word-list="${isOrdered ? 'ol' : 'ul'}">${body}</li>`;
    }
  );

  // Gom các <li data-word-list="ul|ol"> liên tiếp vào <ul> hoặc <ol>
  return converted.replace(
    /(?:<li data-word-list="(ul|ol)">[\s\S]*?<\/li>\s*)+/gi,
    (group) => {
      const tagMatch = /<li data-word-list="(ul|ol)">/i.exec(group);
      const listTag = tagMatch?.[1]?.toLowerCase() === 'ol' ? 'ol' : 'ul';
      const cleanedItems = group.replace(/ data-word-list="(?:ul|ol)"/gi, '');
      return `<${listTag}>${cleanedItems}</${listTag}>`;
    }
  );
}

function finalizeFormattedSegmentsLine(
  rawLine: ExplanationInlineSegment[]
): ExplanationInlineSegment[] {
  const cleaned = rawLine
    .map((seg, idx) => {
      if (!/^ +$/.test(seg.text)) return { ...seg };
      const left = idx > 0 ? rawLine[idx - 1] : null;
      const right = idx < rawLine.length - 1 ? rawLine[idx + 1] : null;
      const sameBothSides =
        left &&
        right &&
        left.bold === seg.bold &&
        right.bold === seg.bold &&
        left.italic === seg.italic &&
        right.italic === seg.italic &&
        left.underline === seg.underline &&
        right.underline === seg.underline;
      return sameBothSides
        ? { ...seg }
        : { text: seg.text, bold: false, italic: false, underline: false };
    })
    .filter((seg) => seg.text.length > 0);

  while (cleaned.length > 0) {
    cleaned[0].text = cleaned[0].text.replace(/^ +/, '');
    if (!cleaned[0].text) cleaned.shift();
    else break;
  }
  while (cleaned.length > 0) {
    const last = cleaned[cleaned.length - 1];
    last.text = last.text.replace(/ +$/, '');
    if (!last.text) cleaned.pop();
    else break;
  }

  const merged: ExplanationInlineSegment[] = [];
  for (const seg of cleaned) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.bold === seg.bold &&
      prev.italic === seg.italic &&
      prev.underline === seg.underline
    ) {
      prev.text += seg.text;
    } else {
      merged.push(seg);
    }
  }
  return merged;
}

/**
 * Chuyển đổi HTML từ Clipboard (Word, Google Docs, trình duyệt, v.v.) thành định dạng giải thích an toàn:
 * giữ nguyên in đậm (<b>), in nghiêng (<i>), gạch dưới (<u>), danh sách đầu dòng (<ul>/<ol>) và ngắt dòng;
 * loại bỏ CSS rác, script và thẻ nguy hiểm.
 */
export function convertClipboardHtmlToExplanation(
  rawHtml: string | null | undefined
): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';

  let html = rawHtml.replace(/\r\n?/g, '\n');

  const startFragMatch = /<!--\s*StartFragment\s*-->/i.exec(html);
  const endFragMatch = /<!--\s*EndFragment\s*-->/i.exec(html);
  if (
    startFragMatch &&
    endFragMatch &&
    endFragMatch.index > startFragMatch.index + startFragMatch[0].length
  ) {
    html = html.slice(
      startFragMatch.index + startFragMatch[0].length,
      endFragMatch.index
    );
  }

  // Chuyển đổi danh sách MsoListParagraph của Microsoft Word trước khi xóa HTML comments
  html = normalizeWordListParagraphs(html);

  // Loại bỏ hoàn toàn head, style, script, xml, svg và comment Word
  html = html.replace(
    /<(head|style|script|noscript|template|svg|xml|title|object|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi,
    ''
  );
  html = html.replace(/<!--[\s\S]*?-->/g, '');
  html = html.replace(/<!\[if[\s\S]*?<!\[endif\]>/gi, '');
  html = html.replace(/<!DOCTYPE[^>]*>/gi, '');

  type Token =
    | { kind: 'newline' }
    | { kind: 'list_item'; ordered: boolean }
    | { kind: 'list_end' }
    | {
        kind: 'text';
        text: string;
        bold: boolean;
        italic: boolean;
        underline: boolean;
      };

  interface StackFrame {
    tag: string;
    bold: boolean;
    italic: boolean;
    underline: boolean;
    isBlock: boolean;
    isPre: boolean;
    isListContainer: boolean;
    isListItem: boolean;
  }

  const tokens: Token[] = [];
  const stack: StackFrame[] = [];
  const listTypeStack: Array<'ul' | 'ol'> = [];
  let listItemDepth = 0;

  const getCurrentFrame = () =>
    stack[stack.length - 1] ?? {
      tag: 'root',
      bold: false,
      italic: false,
      underline: false,
      isBlock: false,
      isPre: false,
      isListContainer: false,
      isListItem: false,
    };

  const pushTextChunk = (rawChunk: string) => {
    if (!rawChunk) return;
    if (listTypeStack.length > 0 && listItemDepth === 0) {
      // Bỏ qua khoảng trắng/thụt dòng giữa <ul> và <li> hoặc </li> và <li>
      if (/^[ \t\n]+$/.test(rawChunk)) return;
    }
    const frame = getCurrentFrame();
    if (!frame.isPre) {
      if (/^[ \t\n]+$/.test(rawChunk)) {
        const prev = tokens[tokens.length - 1];
        if (
          rawChunk.includes('\n') &&
          (!prev || prev.kind === 'newline' || prev.kind === 'list_item' || prev.kind === 'list_end')
        ) {
          return;
        }
        if (prev && prev.kind === 'text' && prev.text.endsWith(' ')) {
          return;
        }
        if (!prev || prev.kind === 'newline' || prev.kind === 'list_item' || prev.kind === 'list_end') {
          return;
        }
        tokens.push({
          kind: 'text',
          text: ' ',
          bold: frame.bold,
          italic: frame.italic,
          underline: frame.underline,
        });
        return;
      }

      const collapsed = rawChunk.replace(/[ \t\n]+/g, ' ');
      const decoded = decodeClipboardHtmlEntities(collapsed).replace(
        /\u00A0/g,
        ' '
      );
      const prev = tokens[tokens.length - 1];
      let finalStr = decoded;
      if (!prev || prev.kind === 'newline' || prev.kind === 'list_item' || prev.kind === 'list_end') {
        finalStr = finalStr.replace(/^ +/, '');
        if (!finalStr && decoded.includes(' ') && listItemDepth === 0) {
          // Giữ lại khoảng trắng đơn của đoạn trống như <p>&nbsp;</p> để bảo toàn dòng trống
          finalStr = ' ';
        }
      }
      if (!finalStr) return;
      tokens.push({
        kind: 'text',
        text: finalStr,
        bold: frame.bold,
        italic: frame.italic,
        underline: frame.underline,
      });
      return;
    }

    const decodedPre = decodeClipboardHtmlEntities(rawChunk).replace(
      /\u00A0/g,
      ' '
    );
    const parts = decodedPre.split('\n');
    parts.forEach((part, idx) => {
      if (idx > 0 && listItemDepth === 0) tokens.push({ kind: 'newline' });
      else if (idx > 0) {
        tokens.push({
          kind: 'text',
          text: ' ',
          bold: false,
          italic: false,
          underline: false,
        });
      }
      if (part) {
        tokens.push({
          kind: 'text',
          text: part,
          bold: frame.bold,
          italic: frame.italic,
          underline: frame.underline,
        });
      }
    });
  };

  const tagRegex =
    /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:\s+(?:"[^"]*"|'[^']*'|[^>"'])*)?)\s*(\/?)>/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(html)) !== null) {
    if (match.index > lastIdx) {
      pushTextChunk(html.slice(lastIdx, match.index));
    }

    const isClose = match[1] === '/';
    const tag = match[2].toLowerCase();
    const attrs = match[3] || '';
    const isSelfClosing = match[4] === '/';

    if (isClose) {
      let foundIdx = -1;
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].tag === tag) {
          foundIdx = i;
          break;
        }
      }
      if (foundIdx !== -1) {
        const popped = stack.splice(foundIdx);
        for (let pIdx = popped.length - 1; pIdx >= 0; pIdx -= 1) {
          const frame = popped[pIdx];
          if (frame.isListItem) {
            listItemDepth = Math.max(0, listItemDepth - 1);
          } else if (frame.isListContainer) {
            listTypeStack.pop();
            if (listTypeStack.length === 0) {
              const prev = tokens[tokens.length - 1];
              if (prev && prev.kind !== 'list_end' && prev.kind !== 'newline') {
                tokens.push({ kind: 'list_end' });
              }
            }
          } else if (frame.isBlock && listItemDepth === 0) {
            const prev = tokens[tokens.length - 1];
            if (prev && prev.kind !== 'newline' && prev.kind !== 'list_end') {
              tokens.push({ kind: 'newline' });
            }
          }
        }
      }
    } else if (CLIPBOARD_VOID_TAGS.has(tag)) {
      if (tag === 'br' || tag === 'hr') {
        if (listItemDepth === 0) {
          tokens.push({ kind: 'newline' });
        } else {
          const prev = tokens[tokens.length - 1];
          if (prev && prev.kind === 'text' && !/\s$/.test(prev.text)) {
            tokens.push({
              kind: 'text',
              text: ' ',
              bold: false,
              italic: false,
              underline: false,
            });
          }
        }
      }
    } else if (!isSelfClosing) {
      const parent = getCurrentFrame();
      const styleOverrides = parseStyleFormatOverrides(attrs);
      const nextBold =
        styleOverrides.bold !== undefined
          ? styleOverrides.bold
          : parent.bold || CLIPBOARD_BOLD_TAGS.has(tag);
      const nextItalic =
        styleOverrides.italic !== undefined
          ? styleOverrides.italic
          : parent.italic || CLIPBOARD_ITALIC_TAGS.has(tag);
      const nextUnderline =
        styleOverrides.underline !== undefined
          ? styleOverrides.underline
          : parent.underline || CLIPBOARD_UNDERLINE_TAGS.has(tag);
      const isListContainer = tag === 'ul' || tag === 'ol';
      const isListItem = tag === 'li';
      const isBlock =
        !isListItem &&
        !isListContainer &&
        CLIPBOARD_LINE_BLOCK_TAGS.has(tag);
      const isPre = parent.isPre || tag === 'pre';

      if (isListContainer) {
        if (listTypeStack.length === 0) {
          const prev = tokens[tokens.length - 1];
          if (prev && prev.kind !== 'newline' && prev.kind !== 'list_end') {
            tokens.push({ kind: 'newline' });
          }
        }
        listTypeStack.push(tag === 'ol' ? 'ol' : 'ul');
      } else if (isListItem) {
        const ordered = listTypeStack[listTypeStack.length - 1] === 'ol';
        tokens.push({ kind: 'list_item', ordered });
        listItemDepth += 1;
      } else if (isBlock) {
        if (listItemDepth === 0) {
          const prev = tokens[tokens.length - 1];
          if (prev && prev.kind !== 'newline' && prev.kind !== 'list_end') {
            tokens.push({ kind: 'newline' });
          }
        } else {
          // Đoạn <p>/<div> bên trong <li>: ngăn các đoạn dính chữ vào nhau mà không tách khỏi <li>
          const prev = tokens[tokens.length - 1];
          if (prev && prev.kind === 'text' && !/\s$/.test(prev.text)) {
            tokens.push({
              kind: 'text',
              text: ' ',
              bold: false,
              italic: false,
              underline: false,
            });
          }
        }
      } else if (tag === 'td' || tag === 'th') {
        const prev = tokens[tokens.length - 1];
        if (
          prev &&
          prev.kind === 'text' &&
          !/\s$/.test(prev.text)
        ) {
          tokens.push({
            kind: 'text',
            text: ' ',
            bold: false,
            italic: false,
            underline: false,
          });
        }
      }

      stack.push({
        tag,
        bold: nextBold,
        italic: nextItalic,
        underline: nextUnderline,
        isBlock,
        isPre,
        isListContainer,
        isListItem,
      });
    }

    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < html.length) {
    pushTextChunk(html.slice(lastIdx));
  }

  // Biến đổi tokens thành các dòng văn bản và cụm danh sách (<ul> / <ol>)
  type OutBlock =
    | { kind: 'line'; segments: ExplanationInlineSegment[] }
    | { kind: 'list_item'; ordered: boolean; segments: ExplanationInlineSegment[] };

  const outBlocks: OutBlock[] = [];
  let currentSegments: ExplanationInlineSegment[] | null = null;
  let currentListOrdered: boolean | null = null;

  const ensureLineTarget = () => {
    if (!currentSegments) {
      currentSegments = [];
      currentListOrdered = null;
      outBlocks.push({ kind: 'line', segments: currentSegments });
    }
  };

  for (const tok of tokens) {
    if (tok.kind === 'newline') {
      if (!currentSegments) {
        outBlocks.push({ kind: 'line', segments: [] });
      } else {
        currentSegments = null;
        currentListOrdered = null;
      }
      continue;
    }
    if (tok.kind === 'list_end') {
      currentSegments = null;
      currentListOrdered = null;
      continue;
    }
    if (tok.kind === 'list_item') {
      currentSegments = [];
      currentListOrdered = tok.ordered;
      outBlocks.push({
        kind: 'list_item',
        ordered: tok.ordered,
        segments: currentSegments,
      });
      continue;
    }

    if (!currentSegments) {
      if (currentListOrdered !== null) {
        currentSegments = [];
        outBlocks.push({
          kind: 'list_item',
          ordered: currentListOrdered,
          segments: currentSegments,
        });
      } else {
        ensureLineTarget();
      }
    }

    const target = currentSegments!;
    const prev = target[target.length - 1];
    if (
      prev &&
      prev.bold === tok.bold &&
      prev.italic === tok.italic &&
      prev.underline === tok.underline
    ) {
      prev.text += tok.text;
    } else {
      target.push({
        text: tok.text,
        bold: tok.bold,
        italic: tok.italic,
        underline: tok.underline,
      });
    }
  }

  // Gom các list_item liên tiếp cùng kiểu thành <ul>/<ol>
  const outputLines: string[] = [];
  let idx = 0;
  while (idx < outBlocks.length) {
    const blk = outBlocks[idx];
    if (blk.kind === 'line') {
      const cleaned = finalizeFormattedSegmentsLine(blk.segments);
      outputLines.push(
        cleaned.map((seg) => wrapInlineExplanationSegment(seg)).join('')
      );
      idx += 1;
      continue;
    }

    const ordered = blk.ordered;
    const itemHtmls: string[] = [];
    while (
      idx < outBlocks.length &&
      outBlocks[idx].kind === 'list_item' &&
      (outBlocks[idx] as Extract<OutBlock, { kind: 'list_item' }>).ordered === ordered
    ) {
      const itemBlk = outBlocks[idx] as Extract<OutBlock, { kind: 'list_item' }>;
      const cleaned = finalizeFormattedSegmentsLine(itemBlk.segments);
      const itemStr = cleaned
        .map((seg) => wrapInlineExplanationSegment(seg))
        .join('');
      if (itemStr) {
        itemHtmls.push(`<li>${itemStr}</li>`);
      }
      idx += 1;
    }
    if (itemHtmls.length > 0) {
      const listTag = ordered ? 'ol' : 'ul';
      outputLines.push(`<${listTag}>${itemHtmls.join('')}</${listTag}>`);
    }
  }

  return sanitizeExplanationContent(outputLines.join('\n'));
}

/**
 * Tạo chuỗi HTML an toàn (chỉ gồm <b>, <i>, <u>, <ul>, <ol>, <li>, <br> và văn bản đã escape) để chèn vào contentEditable khi dán.
 */
export function buildExplanationInsertHtml(
  richText: string | null | undefined
): string {
  const blocks = parseExplanationBlocks(richText);
  if (blocks.length === 0) return '';

  const renderSegments = (segs: ExplanationInlineSegment[]) =>
    segs
      .map((seg) =>
        wrapInlineExplanationSegment({
          ...seg,
          text: escapeHtmlText(seg.text),
        })
      )
      .join('');

  let html = '';
  blocks.forEach((block, bIdx) => {
    const prevBlock = bIdx > 0 ? blocks[bIdx - 1] : null;
    if (block.type === 'text') {
      if (prevBlock && prevBlock.type === 'text') {
        html += '<br>';
      }
      html += block.lines.map((line) => renderSegments(line)).join('<br>');
    } else if (block.type === 'list') {
      const tag = block.ordered ? 'ol' : 'ul';
      html += `<${tag}>${block.items
        .map((itemSegs) => `<li>${renderSegments(itemSegs)}</li>`)
        .join('')}</${tag}>`;
    }
  });
  return html;
}

/**
 * Định dạng ngày (mặc định là ngày hiện tại theo múi giờ cục bộ hoặc timeZone chỉ định) sang dd/MM/yyyy để gắn vào tên nhiệm vụ tự động.
 */
export function formatTaskTitleDate(
  dateInput?: Date | string | number,
  timeZone?: string
): string {
  let target: Date;
  if (dateInput instanceof Date) {
    target = Number.isFinite(dateInput.getTime()) ? dateInput : new Date();
  } else if (typeof dateInput === 'number') {
    const parsed = new Date(dateInput);
    target = Number.isFinite(parsed.getTime()) ? parsed : new Date();
  } else if (typeof dateInput === 'string' && dateInput.trim()) {
    const parsed = new Date(dateInput);
    target = Number.isFinite(parsed.getTime()) ? parsed : new Date();
  } else {
    target = new Date();
  }

  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      ...(timeZone ? { timeZone } : {}),
    }).formatToParts(target);
    const partMap = new Map(parts.map((p) => [p.type, p.value]));
    const day = partMap.get('day');
    const month = partMap.get('month');
    const year = partMap.get('year');
    if (day && month && year) {
      return `${day}/${month}/${year}`;
    }
  } catch {
    // Fallback below if an invalid timeZone is provided
  }

  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(target.getDate())}/${pad(target.getMonth() + 1)}/${target.getFullYear()}`;
}

/**
 * Tự động gắn thêm ngày tháng năm (dd/MM/yyyy) vào cuối tên nhiệm vụ được tạo tự động.
 */
export function buildAutoTaskTitle(
  baseTitle: string,
  dateInput?: Date | string | number,
  timeZone?: string
): string {
  const cleanBase = baseTitle.trim();
  if (!cleanBase) return '';
  const dateLabel = formatTaskTitleDate(dateInput, timeZone);
  if (!dateLabel) return cleanBase;
  if (cleanBase.endsWith(dateLabel) || cleanBase.endsWith(`(${dateLabel})`)) {
    return cleanBase;
  }
  return `${cleanBase} — ${dateLabel}`;
}

/**
 * Chuẩn hóa danh sách ID lượt nộp bài cần xóa (loại bỏ giá trị rỗng, trùng lặp, phần tử không phải chuỗi).
 */
export function normalizeSubmissionDeleteIds(rawIds: unknown): string[] {
  if (!Array.isArray(rawIds)) return [];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const item of rawIds) {
    if (typeof item !== 'string' && typeof item !== 'number') continue;
    const trimmed = String(item).trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    unique.push(trimmed);
  }
  return unique;
}

/**
 * Xóa các bản ghi lịch sử nộp bài có ID nằm trong danh sách chỉ định.
 */
export function removeSubmissionsByIds<T extends { id: string }>(
  submissions: T[],
  idsToRemove: Iterable<string>
): { remaining: T[]; deletedCount: number } {
  const idSet = new Set(
    Array.from(idsToRemove, (id) => String(id).trim()).filter(Boolean)
  );
  if (idSet.size === 0) {
    return { remaining: submissions, deletedCount: 0 };
  }
  const remaining = submissions.filter((s) => !idSet.has(s.id));
  return {
    remaining,
    deletedCount: submissions.length - remaining.length,
  };
}

export type QuestionSetSelectionMode = 'range' | 'random' | 'manual';

export interface QuestionSetAutoTitleParams {
  level?: string;
  category?: string;
  contentCode?: string;
  selectionMode: QuestionSetSelectionMode;
  selectedCount: number;
  rangeFrom?: number;
  rangeTo?: number;
  defaultFrom?: number;
  defaultTo?: number;
}

export interface ActiveQuestionSetFilterOptions {
  activeParts: KnowledgePart[];
  levels: IC3Level[];
  resolvedLevel: IC3Level;
  categories: KnowledgeCategory[];
  resolvedCategory: KnowledgeCategory;
  parts: KnowledgePart[];
}

/**
 * Lấy danh sách Cấp độ > Nhóm > Mã chuyên đề đang ở trạng thái hoạt động (active)
 * để chọn trong bộ lọc Tạo/Sửa Bộ đề.
 */
export function getActiveQuestionSetFilterOptions(
  context: ActiveTaskKnowledgeContext,
  preferredLevel?: string | null,
  preferredCategory?: string | null
): ActiveQuestionSetFilterOptions {
  const activeParts = getActiveKnowledgePartsForTasks(context);
  const activeModules = getActiveModulesForTasks(activeParts, context.modules ?? []);

  const levelMap = new Map<string, IC3Level>();
  for (const mod of activeModules) {
    const lv = (mod.level || defaultLevelForModule(mod.code)).trim();
    const upper = lv.toUpperCase();
    if (upper && !levelMap.has(upper)) {
      levelMap.set(upper, lv);
    }
  }
  for (const p of activeParts) {
    const lv = (p.level || '').trim();
    const upper = lv.toUpperCase();
    if (upper && !levelMap.has(upper)) {
      levelMap.set(upper, lv);
    }
  }
  const levels = Array.from(levelMap.values());

  const cleanPrefLevel = (preferredLevel || '').trim().toUpperCase();
  const resolvedLevel =
    levels.find((lv) => lv.toUpperCase() === cleanPrefLevel) ?? levels[0] ?? '';
  const cleanResolvedLevel = resolvedLevel.toUpperCase();

  const matchingModCodes = activeModules
    .filter(
      (m) =>
        (m.level || defaultLevelForModule(m.code)).trim().toUpperCase() ===
        cleanResolvedLevel
    )
    .map((m) => m.code);

  const catOrdered: KnowledgeCategory[] = [];
  const catSeen = new Set<string>();
  for (const modCode of matchingModCodes) {
    const modCats = getActiveCategoriesForModuleInTasks(
      modCode,
      activeParts,
      context.knowledgeCategories ?? []
    );
    for (const c of modCats) {
      const upper = c.code.trim().toUpperCase();
      if (upper && !catSeen.has(upper)) {
        catSeen.add(upper);
        catOrdered.push(c.code.trim());
      }
    }
  }
  for (const p of activeParts) {
    if ((p.level || '').trim().toUpperCase() !== cleanResolvedLevel) continue;
    const upper = p.category.trim().toUpperCase();
    if (upper && !catSeen.has(upper)) {
      catSeen.add(upper);
      catOrdered.push(p.category.trim());
    }
  }

  const cleanPrefCat = (preferredCategory || '').trim().toUpperCase();
  const resolvedCategory =
    catOrdered.find((c) => c.toUpperCase() === cleanPrefCat) ??
    catOrdered[0] ??
    '';
  const cleanResolvedCat = resolvedCategory.toUpperCase();

  const parts = activeParts.filter(
    (p) =>
      (p.level || '').trim().toUpperCase() === cleanResolvedLevel &&
      p.category.trim().toUpperCase() === cleanResolvedCat
  );

  return {
    activeParts,
    levels,
    resolvedLevel,
    categories: catOrdered,
    resolvedCategory,
    parts,
  };
}

/**
 * Lọc danh sách câu hỏi trong modal Tạo/Sửa Bộ đề theo Cấp độ, Nhóm và Mã chuyên đề, sắp xếp theo thứ tự câu.
 * Khi truyền `activeParts`, chỉ giữ lại các câu hỏi thuộc Phần kiến thức đang active.
 */
export function getQuestionSetFilterQuestions(params: {
  questions: Question[];
  level?: string;
  category?: string;
  contentCode?: string;
  activeParts?: KnowledgePart[];
}): Question[] {
  const cleanLevel = (params.level || '').trim().toUpperCase();
  const cleanCat = (params.category || '').trim().toUpperCase();
  const cleanCode = (params.contentCode || '').trim().toUpperCase();
  const ignoreCode =
    !cleanCode ||
    cleanCode === 'ALL' ||
    cleanCode === 'TỔNG HỢP' ||
    cleanCode.endsWith('-NGẪU NHIÊN');

  const activePartKeys = params.activeParts
    ? new Set(
        params.activeParts.map((p) =>
          makeActivePartKey(p.module, p.category, p.code)
        )
      )
    : null;

  return params.questions
    .filter((q) => {
      if (activePartKeys) {
        const key = makeActivePartKey(
          q.module,
          q.category,
          q.contentCode || `${q.category}1`
        );
        if (!activePartKeys.has(key)) return false;
      }
      if (cleanLevel && cleanLevel !== 'ALL' && cleanLevel !== 'TỔNG HỢP') {
        if ((q.level || '').trim().toUpperCase() !== cleanLevel) return false;
      }
      if (cleanCat && cleanCat !== 'ALL' && cleanCat !== 'TỔNG HỢP') {
        if ((q.category || '').trim().toUpperCase() !== cleanCat) return false;
      }
      if (!ignoreCode) {
        if ((q.contentCode || '').trim().toUpperCase() !== cleanCode) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      const codeCmp = (a.contentCode || '').localeCompare(b.contentCode || '');
      if (codeCmp !== 0) return codeCmp;
      if ((a.topicOrder ?? 0) !== (b.topicOrder ?? 0)) {
        return (a.topicOrder ?? 0) - (b.topicOrder ?? 0);
      }
      return a.createdAt.localeCompare(b.createdAt);
    });
}

/**
 * Tính số thứ tự bắt đầu (mặc định câu 1) và kết thúc (câu cuối) của danh sách câu hỏi đang lọc.
 */
export function getFilteredQuestionOrderBounds(
  filteredQuestions: Question[]
): { minOrder: number; maxOrder: number; isSinglePart: boolean } {
  if (filteredQuestions.length === 0) {
    return { minOrder: 1, maxOrder: 1, isSinglePart: true };
  }
  const distinctCodes = new Set(
    filteredQuestions.map((q) => (q.contentCode || '').trim().toUpperCase())
  );
  if (distinctCodes.size <= 1) {
    let minOrder = Infinity;
    let maxOrder = -Infinity;
    for (let i = 0; i < filteredQuestions.length; i += 1) {
      const order = filteredQuestions[i].topicOrder || i + 1;
      if (order < minOrder) minOrder = order;
      if (order > maxOrder) maxOrder = order;
    }
    return { minOrder, maxOrder, isSinglePart: true };
  }
  return {
    minOrder: 1,
    maxOrder: filteredQuestions.length,
    isSinglePart: false,
  };
}

/**
 * Chọn nhanh danh sách câu hỏi theo khoảng Từ câu ... Đến câu trong danh sách câu hỏi đang lọc.
 */
export function selectFilteredQuestionsByOrderRange(
  filteredQuestions: Question[],
  fromOrder: number,
  toOrder: number
): Question[] {
  if (filteredQuestions.length === 0) return [];
  const { isSinglePart } = getFilteredQuestionOrderBounds(filteredQuestions);
  const minO = Math.min(fromOrder, toOrder);
  const maxO = Math.max(fromOrder, toOrder);
  return filteredQuestions.filter((q, idx) => {
    const pos = isSinglePart ? q.topicOrder || idx + 1 : idx + 1;
    return pos >= minO && pos <= maxO;
  });
}

/**
 * Tự động tạo tên bộ đề theo chuẩn:
 * - Mặc định (từ câu 1 đến câu cuối): [Cấp độ]-[Nhóm]-[Mã chuyên đề]
 * - Giới hạn khoảng câu: [Cấp độ]-[Nhóm]-[Mã chuyên đề]-([Từ câu]-[Đến câu])
 * - Chọn ngẫu nhiên: [Cấp độ]-[Nhóm]-[Mã chuyên đề]-Ngẫu-nhiên-[Số câu đã chọn]-câu
 */
export function buildQuestionSetAutoTitle(
  params: QuestionSetAutoTitleParams
): string {
  const cleanLevel = (params.level || '').trim();
  const cleanCat = (params.category || '').trim();
  const cleanCode = (params.contentCode || '').trim();
  const base =
    [cleanLevel, cleanCat, cleanCode].filter(Boolean).join('-') || 'Bộ-đề';

  if (params.selectionMode === 'random') {
    const count = Math.max(0, Math.round(params.selectedCount));
    return `${base}-Ngẫu-nhiên-${count}-câu`;
  }

  if (params.selectionMode === 'range') {
    const defFrom = params.defaultFrom ?? 1;
    const defTo = params.defaultTo ?? defFrom;
    const rawFrom = params.rangeFrom ?? defFrom;
    const rawTo = params.rangeTo ?? defTo;
    const minO = Math.min(rawFrom, rawTo);
    const maxO = Math.max(rawFrom, rawTo);
    if (minO <= defFrom && maxO >= defTo) {
      return base;
    }
    return `${base}-(${minO}-${maxO})`;
  }

  return base;
}

export interface CombineCandidatePartItem {
  key: string;
  part: KnowledgePart;
  questions: Question[];
}

export interface CombineCandidatePartsResult {
  activeParts: KnowledgePart[];
  levels: IC3Level[];
  resolvedLevel: IC3Level;
  partsForLevel: CombineCandidatePartItem[];
}

/**
 * Lấy danh sách Cấp độ đang hoạt động và các Phần kiến thức (VD: OT1, OT2, OT3, OT4...)
 * thuộc cùng một Cấp độ để kết hợp thành Bộ đề mới.
 */
export function getCombineCandidatePartsByLevel(
  context: ActiveTaskKnowledgeContext,
  preferredLevel?: string | null
): CombineCandidatePartsResult {
  const filterOpts = getActiveQuestionSetFilterOptions(context, preferredLevel);
  const activeParts = filterOpts.activeParts;

  const levelMap = new Map<string, IC3Level>();
  for (const lv of filterOpts.levels) {
    const upper = lv.trim().toUpperCase();
    if (upper && !levelMap.has(upper)) {
      levelMap.set(upper, lv);
    }
  }
  for (const part of activeParts) {
    const lv = (part.level || '').trim();
    const upper = lv.toUpperCase();
    if (upper && !levelMap.has(upper)) {
      levelMap.set(upper, lv);
    }
  }
  const levels = Array.from(levelMap.values());

  const partsCountByLevel = new Map<string, number>();
  for (const part of activeParts) {
    const upperLv = (part.level || '').trim().toUpperCase();
    if (!upperLv) continue;
    const partQs = getPartQuestionsSorted(
      context.questions ?? [],
      part.module,
      part.category,
      part.code
    );
    if (partQs.length > 0) {
      partsCountByLevel.set(upperLv, (partsCountByLevel.get(upperLv) ?? 0) + 1);
    }
  }

  const cleanPref = (preferredLevel || '').trim().toUpperCase();
  const preferredResolved =
    cleanPref && levels.some((lv) => lv.toUpperCase() === cleanPref)
      ? levels.find((lv) => lv.toUpperCase() === cleanPref)!
      : '';
  const firstLevelWithMultiParts = levels.find(
    (lv) => (partsCountByLevel.get(lv.toUpperCase()) ?? 0) >= 2
  );
  const resolvedLevel =
    preferredResolved || firstLevelWithMultiParts || levels[0] || '';

  const cleanResolved = resolvedLevel.toUpperCase();
  const partsForLevel: CombineCandidatePartItem[] = activeParts
    .filter((p) => (p.level || '').trim().toUpperCase() === cleanResolved)
    .map((part) => ({
      key: makeActivePartKey(part.module, part.category, part.code),
      part,
      questions: getPartQuestionsSorted(
        context.questions ?? [],
        part.module,
        part.category,
        part.code
      ),
    }))
    .sort((a, b) => {
      const catCmp = (a.part.category || '').localeCompare(
        b.part.category || '',
        'vi',
        { numeric: true, sensitivity: 'base' }
      );
      if (catCmp !== 0) return catCmp;
      const codeCmp = (a.part.code || '').localeCompare(
        b.part.code || '',
        'vi',
        { numeric: true, sensitivity: 'base' }
      );
      if (codeCmp !== 0) return codeCmp;
      return (a.part.orderIndex ?? 0) - (b.part.orderIndex ?? 0);
    });

  return {
    activeParts,
    levels,
    resolvedLevel,
    partsForLevel,
  };
}

export interface MergedKnowledgePartsResult {
  level: IC3Level;
  category: KnowledgeCategory;
  contentCode: string;
  uniqueQuestions: Question[];
  duplicateCount: number;
}

/**
 * Gộp câu hỏi từ nhiều Phần kiến thức (VD: OT3 + OT4) trong cùng một Cấp độ,
 * tự động loại bỏ câu trùng ID và sinh Nhóm + Mã chuyên đề kết hợp (ví dụ OT3+OT4).
 */
export function mergeKnowledgePartsWithinLevel(params: {
  selectedParts: KnowledgePart[];
  questions: Question[];
  level: string;
}): MergedKnowledgePartsResult {
  const cleanLevel = params.level.trim();
  const sortedParts = [...params.selectedParts].sort((a, b) => {
    const catCmp = (a.category || '').localeCompare(b.category || '', 'vi', {
      numeric: true,
      sensitivity: 'base',
    });
    if (catCmp !== 0) return catCmp;
    return (a.code || '').localeCompare(b.code || '', 'vi', {
      numeric: true,
      sensitivity: 'base',
    });
  });

  const seenQuestionIds = new Set<string>();
  const uniqueQuestions: Question[] = [];
  let totalRawCount = 0;

  for (const part of sortedParts) {
    const partQs = getPartQuestionsSorted(
      params.questions,
      part.module,
      part.category,
      part.code
    );
    for (const q of partQs) {
      totalRawCount += 1;
      if (!seenQuestionIds.has(q.id)) {
        seenQuestionIds.add(q.id);
        uniqueQuestions.push(q);
      }
    }
  }

  const categorySet = new Set<string>();
  const categoryValues: string[] = [];
  for (const part of sortedParts) {
    const cat = (part.category || '').trim();
    const upper = cat.toUpperCase();
    if (cat && upper !== 'TỔNG HỢP' && !categorySet.has(upper)) {
      categorySet.add(upper);
      categoryValues.push(cat);
    }
  }
  const category =
    categoryValues.length === 1 ? categoryValues[0] : 'Tổng hợp';

  const codeSeen = new Set<string>();
  const codeSegments: string[] = [];
  for (const part of sortedParts) {
    const cleanCode = (part.code || '').trim();
    const upperCode = cleanCode.toUpperCase();
    if (cleanCode && upperCode !== 'TỔNG HỢP' && !codeSeen.has(upperCode)) {
      codeSeen.add(upperCode);
      codeSegments.push(cleanCode);
    }
  }
  codeSegments.sort((a, b) =>
    a.localeCompare(b, 'vi', { numeric: true, sensitivity: 'base' })
  );

  const contentCode =
    codeSegments.length > 0 && codeSegments.length <= 4
      ? codeSegments.join('+')
      : 'Tổng hợp';

  return {
    level: cleanLevel,
    category,
    contentCode,
    uniqueQuestions,
    duplicateCount: Math.max(0, totalRawCount - uniqueQuestions.length),
  };
}

/**
 * Tự động đặt tên cho Bộ đề kết hợp:
 * - Gộp tất cả: [Cấp độ]-[Nhóm]-[Mã1+Mã2] (ví dụ LV3-OT-OT3+OT4)
 * - Chọn ngẫu nhiên: [Cấp độ]-[Nhóm]-[Mã1+Mã2]-Ngẫu-nhiên-[Số câu]-câu
 */
export function buildCombinedQuestionSetAutoTitle(params: {
  level?: string;
  category?: string;
  contentCode?: string;
  selectionMode: 'all' | 'random';
  selectedCount: number;
}): string {
  return buildQuestionSetAutoTitle({
    level: params.level,
    category: params.category,
    contentCode: params.contentCode,
    selectionMode: params.selectionMode === 'random' ? 'random' : 'manual',
    selectedCount: params.selectedCount,
  });
}

export const CANONICAL_IC3_LEVELS: readonly IC3Level[] = ['LV1', 'LV2', 'LV3'];

export interface ActiveModuleLevelOption {
  level: IC3Level;
  title: string;
  moduleCode: string;
  orderIndex: number;
}

/**
 * Lấy danh sách Level học chính dựa trên các Module đang được bật (active) trong Ngân hàng câu hỏi.
 * Nếu danh sách modules chưa được khởi tạo (mảng rỗng), fallback về danh sách chuẩn LV1, LV2, LV3.
 * Nếu đã có danh sách modules nhưng tất cả đang tắt, trả về [] để phản ánh đúng trạng thái.
 */
export function getActiveModuleLevelOptions(
  modules: IC3ModuleRecord[] = []
): ActiveModuleLevelOption[] {
  if (modules.length === 0) {
    return CANONICAL_IC3_LEVELS.map((lv, idx) => ({
      level: lv,
      title: lv,
      moduleCode: lv,
      orderIndex: idx + 1,
    }));
  }

  const activeModules = [...modules]
    .filter((mod) => isIC3ModuleEnabled(mod))
    .sort((a, b) => {
      const orderDiff = (a.orderIndex ?? 999) - (b.orderIndex ?? 999);
      if (orderDiff !== 0) return orderDiff;
      const lvA = (a.level || defaultLevelForModule(a.code)).trim().toUpperCase();
      const lvB = (b.level || defaultLevelForModule(b.code)).trim().toUpperCase();
      return lvA.localeCompare(lvB, 'en', { numeric: true, sensitivity: 'base' });
    });

  const seenLevels = new Set<string>();
  const options: ActiveModuleLevelOption[] = [];

  for (const mod of activeModules) {
    const rawLevel = (mod.level || defaultLevelForModule(mod.code))
      .trim()
      .toUpperCase();
    if (!rawLevel || !/^LV[1-9]\d*$/.test(rawLevel) || seenLevels.has(rawLevel)) {
      continue;
    }
    seenLevels.add(rawLevel);
    options.push({
      level: rawLevel,
      title: mod.title?.trim() || MODULE_LABELS[mod.code] || rawLevel,
      moduleCode: mod.code,
      orderIndex: mod.orderIndex ?? options.length + 1,
    });
  }

  return options;
}

export function getActiveModuleLevels(
  modules: IC3ModuleRecord[] = []
): IC3Level[] {
  return getActiveModuleLevelOptions(modules).map((opt) => opt.level);
}

/**
 * Xác định cấp độ Module (Level) học chính mặc định theo Khối lớp:
 * - Khối 6 -> LV1
 * - Khối 7 -> LV2
 * - Khối 8 -> LV3
 * - Khối 9 -> LV3 (tạm mặc định vì đa số trường không học IC3 ở khối 9)
 */
export function getDefaultLevelsForClassGrade(grade: string): IC3Level[] {
  const normalized = normalizeSchoolClassGrade(grade, '');
  const match = normalized.match(/\d+/);
  const gradeNum = match ? Number(match[0]) : 6;
  if (gradeNum === 7) return ['LV2'];
  if (gradeNum === 8 || gradeNum === 9) return ['LV3'];
  return ['LV1'];
}

/**
 * Xác định Level mặc định theo Khối lớp nhưng giới hạn trong các Module đang active.
 * Nếu Level mặc định của khối đang tắt, tự fallback về Module active đầu tiên (hoặc [] nếu không có Module active).
 */
export function getDefaultActiveLevelsForClassGrade(
  grade: string,
  modules: IC3ModuleRecord[] = []
): IC3Level[] {
  const activeLevels = getActiveModuleLevels(modules);
  if (activeLevels.length === 0) return [];
  const activeSet = new Set(activeLevels);
  const canonicalDefaults = getDefaultLevelsForClassGrade(grade).filter((lv) =>
    activeSet.has(lv)
  );
  if (canonicalDefaults.length > 0) return canonicalDefaults;
  return [activeLevels[0]];
}

/**
 * Chuẩn hóa danh sách Level học chính của lớp (hỗ trợ chọn 1 hoặc đồng thời nhiều Level như LV1, LV2, LV3).
 * Luôn trả về ít nhất 1 Level hợp lệ (tự fallback theo Khối nếu rỗng).
 */
export function normalizeClassPrimaryLevels(
  rawLevels: unknown,
  fallbackGrade?: string
): IC3Level[] {
  const rawList: unknown[] = Array.isArray(rawLevels)
    ? rawLevels
    : typeof rawLevels === 'string'
      ? rawLevels.split(/[,\s;]+/)
      : [];

  const seen = new Set<string>();
  const cleaned: IC3Level[] = [];
  for (const item of rawList) {
    const val = String(item ?? '').trim().toUpperCase();
    if (!val || !/^LV[1-9]\d*$/.test(val) || seen.has(val)) continue;
    seen.add(val);
    cleaned.push(val);
  }

  if (cleaned.length === 0) {
    return getDefaultLevelsForClassGrade(fallbackGrade ?? '');
  }

  return cleaned.sort((a, b) =>
    a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })
  );
}

export function resolveClassPrimaryLevels(
  cls?: Pick<SchoolClass, 'grade' | 'primaryLevels'> | null
): IC3Level[] {
  if (!cls) return ['LV1'];
  return normalizeClassPrimaryLevels(cls.primaryLevels, cls.grade);
}

/**
 * Chuẩn hóa giá trị xếp loại học sinh lưu trong CSDL ('A' | 'B' | 'C' | 'D' | null).
 */
export function normalizeStudentRank(raw: unknown): StudentRank | null {
  if (raw === null || raw === undefined) return null;
  const upper = String(raw).trim().toUpperCase();
  if (upper === 'A' || upper === 'B' || upper === 'C' || upper === 'D') {
    return upper;
  }
  return null;
}

export function isValidStudentRankInput(raw: unknown): boolean {
  if (raw === null || raw === undefined) return true;
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim().toUpperCase();
  return trimmed === '' || trimmed === 'A' || trimmed === 'B' || trimmed === 'C' || trimmed === 'D';
}

export type GradebookUnattemptedMode = 'include_unattempted' | 'attempted_only';

export type StudentGradeRank = StudentRank | 'none';

export interface ClassPrimaryPartColumn {
  partKey: string;
  columnCode: string;
  level: IC3Level;
  category: KnowledgeCategory;
  contentCode: string;
  partTitle: string;
  label: string;
  totalExamTaskCount: number;
  recentTasks: ClassTaskItem[];
}

export interface StudentGradebookTaskCell {
  taskId: string;
  taskTitle: string;
  taskQuestionCount: number;
  hasSubmitted: boolean;
  attemptCount: number;
  bestScale10: number | null;
  effectiveScale10: number | null;
  bestCorrectCount: number | null;
  effectiveCorrectCount: number | null;
  bestTotalCount: number | null;
  bestRawScore: number | null;
  latestCompletedAt: string | null;
}

export interface StudentGradebookPartCell {
  partKey: string;
  columnCode: string;
  contentCode: string;
  level: IC3Level;
  partLabel: string;
  assignedCount: number;
  attemptedCount: number;
  averageCorrectCount: number | null;
  averageScale10: number | null;
  rank: StudentGradeRank;
  taskCells: StudentGradebookTaskCell[];
}

export interface StudentGradebookRow {
  studentId: string;
  studentCode: string;
  lastName: string;
  firstName: string;
  studentName: string;
  classId: string;
  persistedRank: StudentRank | null;
  isInclusive: boolean;
  assignedTaskCount: number;
  attemptedTaskCount: number;
  taskCells: StudentGradebookTaskCell[];
  partCells: StudentGradebookPartCell[];
  averageCorrectCount: number | null;
  averageScale10: number | null;
  rank: StudentGradeRank;
}

export interface ClassGradebookSummary {
  studentCount: number;
  filteredStudentCount: number;
  activeColumnCount: number;
  examTaskCountConsidered: number;
  rankACount: number;
  rankBCount: number;
  rankCCount: number;
  rankDCount: number;
  unrankedCount: number;
  classAverageScale10: number | null;
}

export interface ClassStudentGradebookReport {
  mode: 'part' | 'all_parts';
  classGrade: string;
  primaryLevels: IC3Level[];
  selectedPartKey: string;
  selectedPartOption: ClassPrimaryPartColumn | null;
  partOptions: ClassPrimaryPartColumn[];
  recentTasks: ClassTaskItem[];
  rows: StudentGradebookRow[];
  summary: ClassGradebookSummary;
}

function roundScale10(value: number): number {
  return Math.round(value * 100) / 100;
}

function isCompositeOrAggregatePartCode(category: string, code: string): boolean {
  const catUpper = (category || '').trim().toUpperCase();
  const codeUpper = (code || '').trim().toUpperCase();
  if (!codeUpper) return true;
  if (catUpper === 'TỔNG HỢP' || codeUpper === 'TỔNG HỢP') return true;
  if (codeUpper.includes('+')) return true;
  return false;
}

export function buildGradebookPartKey(
  part: Pick<ClassTaskItem, 'level' | 'category' | 'contentCode'>
): string {
  const level = (part.level || 'LV1').trim().toUpperCase();
  const category = (part.category || '').trim().toUpperCase();
  const contentCode = (part.contentCode || category || 'KHAC').trim().toUpperCase();
  return `${level}::${category}::${contentCode}`;
}

/**
 * Quy đổi kết quả một lượt nộp bài sang thang điểm 10 (làm tròn 2 chữ số thập phân).
 */
export function convertSubmissionToScale10(
  sub: Pick<AdminTaskStatRecord, 'correctCount' | 'totalCount' | 'score'>,
  fallbackQuestionCount?: number
): number {
  const rawTotal =
    typeof sub.totalCount === 'number' && Number.isFinite(sub.totalCount) && sub.totalCount > 0
      ? sub.totalCount
      : typeof fallbackQuestionCount === 'number' &&
          Number.isFinite(fallbackQuestionCount) &&
          fallbackQuestionCount > 0
        ? fallbackQuestionCount
        : 0;
  if (rawTotal <= 0) return 0;

  const rawCorrect =
    typeof sub.correctCount === 'number' && Number.isFinite(sub.correctCount)
      ? Math.max(0, sub.correctCount)
      : 0;
  const scaled = Math.min(10, Math.max(0, (rawCorrect / rawTotal) * 10));
  return roundScale10(scaled);
}

/**
 * Xếp loại học sinh theo cơ chế 4 loại:
 * - D: Học sinh hoà nhập (do GV chỉnh sửa thủ công, không đánh giá dựa trên Điểm Tổng)
 * - A: Điểm Tổng >= 9.0
 * - B: Điểm Tổng >= 3.0 và < 9.0
 * - C: Điểm Tổng < 3.0
 * - 'none': Chưa có dữ liệu điểm để xếp loại
 */
export function classifyStudentGradeRank(
  averageScale10: number | null,
  persistedRank?: StudentRank | null
): StudentGradeRank {
  if (persistedRank === 'D') {
    return 'D';
  }
  if (averageScale10 === null || !Number.isFinite(averageScale10)) {
    return 'none';
  }
  const normalized = roundScale10(averageScale10);
  if (normalized >= 9) return 'A';
  if (normalized >= 3) return 'B';
  return 'C';
}

/**
 * Lấy danh sách các cột điểm chính cho bảng điểm lớp:
 * Là tất cả các phần kiến thức đang ở trạng thái active (không phải bộ đề ghép) thuộc các Level học chính của lớp,
 * ghép kèm tối đa 5 nhiệm vụ "Thi thử" (quizMode === 'exam') mới nhất tương ứng với từng phần.
 */
export function getClassPrimaryActivePartColumns(params: {
  classGrade?: string;
  primaryLevels?: IC3Level[];
  modules?: IC3ModuleRecord[];
  knowledgeCategories?: KnowledgeCategoryRecord[];
  knowledgeParts?: KnowledgePart[];
  questions?: Question[];
  tasks: ClassTaskItem[];
  maxRecentTasksPerPart?: number;
}): ClassPrimaryPartColumn[] {
  const limit =
    typeof params.maxRecentTasksPerPart === 'number' && params.maxRecentTasksPerPart > 0
      ? Math.floor(params.maxRecentTasksPerPart)
      : 5;

  const targetLevels = normalizeClassPrimaryLevels(
    params.primaryLevels,
    params.classGrade
  );
  const targetLevelSet = new Set(targetLevels.map((lv) => lv.toUpperCase()));

  const activeParts = getActiveKnowledgePartsForTasks({
    modules: params.modules,
    knowledgeCategories: params.knowledgeCategories,
    knowledgeParts: params.knowledgeParts,
    questions: params.questions,
  });

  const examTasksNewestFirst = orderClassTasksNewestFirst(
    params.tasks.filter((t) => t.quizMode === 'exam')
  ).map((entry) => entry.task);

  const tasksByPartKey = new Map<string, ClassTaskItem[]>();
  for (const task of examTasksNewestFirst) {
    if (isCompositeOrAggregatePartCode(task.category, task.contentCode)) {
      continue;
    }
    const key = buildGradebookPartKey(task);
    const list = tasksByPartKey.get(key);
    if (list) {
      list.push(task);
    } else {
      tasksByPartKey.set(key, [task]);
    }
  }

  const columns: ClassPrimaryPartColumn[] = [];
  const seenKeys = new Set<string>();

  for (const part of activeParts) {
    if (isCompositeOrAggregatePartCode(part.category, part.code)) continue;
    const partLevel = (part.level || '').trim().toUpperCase();
    if (!partLevel || !targetLevelSet.has(partLevel)) continue;

    const cleanCategory = (part.category || '').trim().toUpperCase();
    const cleanCode = (part.code || '').trim().toUpperCase();
    const partKey = buildGradebookPartKey({
      level: partLevel,
      category: cleanCategory,
      contentCode: cleanCode,
    });
    if (seenKeys.has(partKey)) continue;
    seenKeys.add(partKey);

    const matchingTasks = tasksByPartKey.get(partKey) ?? [];
    const columnCode = `${partLevel}-${cleanCode}`;
    const partTitle = part.title?.trim() || '';
    const label = partTitle ? `${columnCode} — ${partTitle}` : columnCode;

    columns.push({
      partKey,
      columnCode,
      level: partLevel,
      category: cleanCategory,
      contentCode: cleanCode,
      partTitle,
      label,
      totalExamTaskCount: matchingTasks.length,
      recentTasks: matchingTasks.slice(0, limit),
    });
  }

  columns.sort((a, b) => {
    const lvlCmp = a.level.localeCompare(b.level, 'en', {
      numeric: true,
      sensitivity: 'base',
    });
    if (lvlCmp !== 0) return lvlCmp;
    const catCmp = a.category.localeCompare(b.category, 'vi', {
      numeric: true,
      sensitivity: 'base',
    });
    if (catCmp !== 0) return catCmp;
    return a.contentCode.localeCompare(b.contentCode, 'vi', {
      numeric: true,
      sensitivity: 'base',
    });
  });

  return columns;
}

/**
 * Tổng hợp bảng Quản lý điểm và Xếp loại của học sinh theo cơ chế mới:
 * - Cột điểm chính: tất cả phần kiến thức đang active thuộc các Level học chính của lớp (gộp nếu học nhiều Level: LV1-OT1, LV1-OT2, LV2-OT1...).
 * - Giá trị mỗi cột phần kiến thức: số câu đúng trung bình sau tối đa 5 nhiệm vụ Thi thử gần nhất (điểm cao nhất mỗi NV).
 * - Cột "Điểm Tổng": quy đổi thang điểm 10 để xếp loại A (>=9), B (3-<9), C (<3).
 * - Loại D (Học sinh hoà nhập): do GV chỉnh sửa thủ công, không đánh giá xếp loại dựa trên Điểm Tổng.
 */
export type GradebookSortBy =
  | 'original'
  | 'name_asc'
  | 'name_desc'
  | 'score_desc'
  | 'score_asc';

export function buildClassStudentGradebookReport(params: {
  classId: string;
  classGrade?: string;
  primaryLevels?: IC3Level[];
  students: StudentProfile[];
  modules?: IC3ModuleRecord[];
  knowledgeCategories?: KnowledgeCategoryRecord[];
  knowledgeParts?: KnowledgePart[];
  questions?: Question[];
  tasks: ClassTaskItem[];
  submissions: AdminTaskStatRecord[];
  selectedPartKey?: string;
  unattemptedMode?: GradebookUnattemptedMode;
  rankFilter?: 'all' | StudentGradeRank;
  studentId?: string;
  searchQuery?: string;
  sortBy?: GradebookSortBy;
  maxRecentTasksPerPart?: number;
}): ClassStudentGradebookReport {
  const unattemptedMode: GradebookUnattemptedMode =
    params.unattemptedMode ?? 'include_unattempted';
  const rankFilter = params.rankFilter ?? 'all';
  const studentIdFilter =
    params.studentId && params.studentId !== 'all' ? params.studentId : '';
  const query = (params.searchQuery ?? '').trim().toLowerCase();
  const sortBy = params.sortBy ?? 'original';
  const classGrade = normalizeSchoolClassGrade(params.classGrade || '', '');
  const primaryLevels = normalizeClassPrimaryLevels(
    params.primaryLevels,
    params.classGrade
  );

  const battleExamTasks = extractBattleExamTasksForGradebook(
    params.classId,
    params.submissions,
    params.tasks
  );
  const effectiveTasks =
    battleExamTasks.length > 0
      ? [...params.tasks, ...battleExamTasks]
      : params.tasks;

  const partOptions = getClassPrimaryActivePartColumns({
    classGrade: params.classGrade,
    primaryLevels,
    modules: params.modules,
    knowledgeCategories: params.knowledgeCategories,
    knowledgeParts: params.knowledgeParts,
    questions: params.questions,
    tasks: effectiveTasks,
    maxRecentTasksPerPart: params.maxRecentTasksPerPart,
  });

  const requestedKey = (params.selectedPartKey ?? '').trim();
  const matchedPart =
    requestedKey && requestedKey !== 'all'
      ? partOptions.find((p) => p.partKey === requestedKey) ?? null
      : null;

  const selectedPartOption = matchedPart;
  const effectiveMode: 'part' | 'all_parts' =
    selectedPartOption !== null ? 'part' : 'all_parts';
  const effectiveSelectedPartKey =
    selectedPartOption !== null ? selectedPartOption.partKey : 'all';

  const activeColumnsToCompute =
    effectiveMode === 'part' && selectedPartOption
      ? [selectedPartOption]
      : partOptions;

  const consideredTaskIds = new Set<string>();
  for (const col of activeColumnsToCompute) {
    for (const t of col.recentTasks) {
      consideredTaskIds.add(t.id);
    }
  }

  const groupedSubs = new Map<string, AdminTaskStatRecord[]>();
  if (params.classId && consideredTaskIds.size > 0) {
    for (const sub of params.submissions) {
      if (sub.classId !== params.classId) continue;
      if (!consideredTaskIds.has(sub.taskId)) continue;
      const key = `${sub.taskId}::${sub.studentId}`;
      const list = groupedSubs.get(key);
      if (list) {
        list.push(sub);
      } else {
        groupedSubs.set(key, [sub]);
      }
    }
  }

  const classStudentsInInputOrder = params.students.filter(
    (st) => !params.classId || st.classId === params.classId
  );

  const allRows: StudentGradebookRow[] = classStudentsInInputOrder.map((st) => {
    const parts = resolveStudentNameParts(st);
    const persistedRank = normalizeStudentRank(st.studentRank);
    const isInclusive = persistedRank === 'D';

    const partCells: StudentGradebookPartCell[] = activeColumnsToCompute.map(
      (col) => {
        const taskCells: StudentGradebookTaskCell[] = col.recentTasks.map(
          (task) => {
            const list = groupedSubs.get(`${task.id}::${st.id}`) ?? [];
            if (list.length === 0) {
              return {
                taskId: task.id,
                taskTitle: task.title,
                taskQuestionCount: task.questionIds.length,
                hasSubmitted: false,
                attemptCount: 0,
                bestScale10: null,
                effectiveScale10:
                  unattemptedMode === 'include_unattempted' ? 0 : null,
                bestCorrectCount: null,
                effectiveCorrectCount:
                  unattemptedMode === 'include_unattempted' ? 0 : null,
                bestTotalCount:
                  task.questionIds.length > 0 ? task.questionIds.length : null,
                bestRawScore: null,
                latestCompletedAt: null,
              };
            }

            let bestSub = list[0];
            let bestScale10 = convertSubmissionToScale10(
              bestSub,
              task.questionIds.length
            );
            let latestCompletedAt = bestSub.completedAt || null;

            for (let i = 1; i < list.length; i += 1) {
              const candidate = list[i];
              const candidateScale10 = convertSubmissionToScale10(
                candidate,
                task.questionIds.length
              );
              if (
                candidateScale10 > bestScale10 ||
                (candidateScale10 === bestScale10 &&
                  compareBestAttemptCandidate(candidate, bestSub) < 0)
              ) {
                bestSub = candidate;
                bestScale10 = candidateScale10;
              }
              if (
                candidate.completedAt &&
                (!latestCompletedAt || candidate.completedAt > latestCompletedAt)
              ) {
                latestCompletedAt = candidate.completedAt;
              }
            }

            const bestCorrectCount =
              typeof bestSub.correctCount === 'number' &&
              Number.isFinite(bestSub.correctCount)
                ? Math.max(0, bestSub.correctCount)
                : 0;
            const resolvedTotalCount =
              bestSub.totalCount > 0
                ? bestSub.totalCount
                : task.questionIds.length;

            return {
              taskId: task.id,
              taskTitle: task.title,
              taskQuestionCount: resolvedTotalCount,
              hasSubmitted: true,
              attemptCount: list.length,
              bestScale10,
              effectiveScale10: bestScale10,
              bestCorrectCount,
              effectiveCorrectCount: bestCorrectCount,
              bestTotalCount: resolvedTotalCount,
              bestRawScore: bestSub.score,
              latestCompletedAt,
            };
          }
        );

        const attemptedCells = taskCells.filter((c) => c.hasSubmitted);
        let partAvgScale10: number | null = null;
        let partAvgCorrect: number | null = null;

        if (col.recentTasks.length > 0) {
          if (unattemptedMode === 'include_unattempted') {
            const sumScale = taskCells.reduce(
              (acc, c) => acc + (c.effectiveScale10 ?? 0),
              0
            );
            const sumCorrect = taskCells.reduce(
              (acc, c) => acc + (c.effectiveCorrectCount ?? 0),
              0
            );
            partAvgScale10 = roundScale10(sumScale / taskCells.length);
            partAvgCorrect = roundScale10(sumCorrect / taskCells.length);
          } else if (attemptedCells.length > 0) {
            const sumScale = attemptedCells.reduce(
              (acc, c) => acc + (c.bestScale10 ?? 0),
              0
            );
            const sumCorrect = attemptedCells.reduce(
              (acc, c) => acc + (c.bestCorrectCount ?? 0),
              0
            );
            partAvgScale10 = roundScale10(sumScale / attemptedCells.length);
            partAvgCorrect = roundScale10(sumCorrect / attemptedCells.length);
          }
        }

        return {
          partKey: col.partKey,
          columnCode: col.columnCode,
          contentCode: col.contentCode,
          level: col.level,
          partLabel: col.label,
          assignedCount: taskCells.length,
          attemptedCount: attemptedCells.length,
          averageCorrectCount: partAvgCorrect,
          averageScale10: partAvgScale10,
          rank: classifyStudentGradeRank(partAvgScale10, persistedRank),
          taskCells,
        };
      }
    );

    const assignedTaskCount = partCells.reduce(
      (sum, pc) => sum + pc.assignedCount,
      0
    );
    const attemptedTaskCount = partCells.reduce(
      (sum, pc) => sum + pc.attemptedCount,
      0
    );

    let overallAvgScale10: number | null = null;
    let overallAvgCorrect: number | null = null;

    if (effectiveMode === 'part') {
      overallAvgScale10 = partCells[0]?.averageScale10 ?? null;
      overallAvgCorrect = partCells[0]?.averageCorrectCount ?? null;
    } else {
      const validScaleAverages = partCells
        .map((pc) => pc.averageScale10)
        .filter((v): v is number => v !== null);
      if (validScaleAverages.length > 0) {
        const sum = validScaleAverages.reduce((acc, v) => acc + v, 0);
        overallAvgScale10 = roundScale10(sum / validScaleAverages.length);
      }

      const validCorrectAverages = partCells
        .map((pc) => pc.averageCorrectCount)
        .filter((v): v is number => v !== null);
      if (validCorrectAverages.length > 0) {
        const sum = validCorrectAverages.reduce((acc, v) => acc + v, 0);
        overallAvgCorrect = roundScale10(sum / validCorrectAverages.length);
      }
    }

    const rowRank = classifyStudentGradeRank(overallAvgScale10, persistedRank);

    return {
      studentId: st.id,
      studentCode: st.studentCode,
      lastName: parts.lastName,
      firstName: parts.firstName,
      studentName: parts.fullName,
      classId: st.classId,
      persistedRank,
      isInclusive,
      assignedTaskCount,
      attemptedTaskCount,
      taskCells: effectiveMode === 'part' ? (partCells[0]?.taskCells ?? []) : [],
      partCells,
      averageCorrectCount: overallAvgCorrect,
      averageScale10: overallAvgScale10,
      rank: rowRank,
    };
  });

  let rankACount = 0;
  let rankBCount = 0;
  let rankCCount = 0;
  let rankDCount = 0;
  let unrankedCount = 0;
  let avgSum = 0;
  let avgCount = 0;

  for (const row of allRows) {
    if (row.rank === 'D') {
      rankDCount += 1;
      continue;
    }
    if (row.rank === 'A') rankACount += 1;
    else if (row.rank === 'B') rankBCount += 1;
    else if (row.rank === 'C') rankCCount += 1;
    else unrankedCount += 1;

    if (row.averageScale10 !== null) {
      avgSum += row.averageScale10;
      avgCount += 1;
    }
  }

  let filteredRows = allRows.filter((row) => {
    if (studentIdFilter && row.studentId !== studentIdFilter) return false;
    if (rankFilter !== 'all' && row.rank !== rankFilter) return false;
    if (query) {
      const hay = `${row.studentName} ${row.studentCode}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  if (sortBy !== 'original') {
    filteredRows = [...filteredRows].sort((a, b) => {
      if (sortBy === 'name_desc') {
        return compareVietnameseStudentNames(b, a);
      }
      if (sortBy === 'score_desc' || sortBy === 'score_asc') {
        if (a.isInclusive !== b.isInclusive) {
          return a.isInclusive ? 1 : -1;
        }
        if (a.averageScale10 === null && b.averageScale10 === null) {
          return compareVietnameseStudentNames(a, b);
        }
        if (a.averageScale10 === null) return 1;
        if (b.averageScale10 === null) return -1;
        if (a.averageScale10 !== b.averageScale10) {
          return sortBy === 'score_desc'
            ? b.averageScale10 - a.averageScale10
            : a.averageScale10 - b.averageScale10;
        }
        return compareVietnameseStudentNames(a, b);
      }
      return compareVietnameseStudentNames(a, b);
    });
  }

  return {
    mode: effectiveMode,
    classGrade,
    primaryLevels,
    selectedPartKey: effectiveSelectedPartKey,
    selectedPartOption,
    partOptions,
    recentTasks:
      effectiveMode === 'part' && selectedPartOption
        ? selectedPartOption.recentTasks
        : [],
    rows: filteredRows,
    summary: {
      studentCount: allRows.length,
      filteredStudentCount: filteredRows.length,
      activeColumnCount: partOptions.length,
      examTaskCountConsidered: consideredTaskIds.size,
      rankACount,
      rankBCount,
      rankCCount,
      rankDCount,
      unrankedCount,
      classAverageScale10: avgCount > 0 ? roundScale10(avgSum / avgCount) : null,
    },
  };
}

/**
 * Tính danh sách giá trị `studentRank` ('A' | 'B' | 'C' | 'D' | null) để đồng bộ/lưu vào cột `student_rank` trên Supabase.
 * Luôn giữ nguyên học sinh hoà nhập ('D').
 */
export function computeClassPersistedStudentRanks(params: {
  classId: string;
  classGrade?: string;
  primaryLevels?: IC3Level[];
  students: StudentProfile[];
  modules?: IC3ModuleRecord[];
  knowledgeCategories?: KnowledgeCategoryRecord[];
  knowledgeParts?: KnowledgePart[];
  questions?: Question[];
  tasks: ClassTaskItem[];
  submissions: AdminTaskStatRecord[];
  unattemptedMode?: GradebookUnattemptedMode;
}): Array<{ studentId: string; studentRank: StudentRank | null }> {
  const report = buildClassStudentGradebookReport({
    classId: params.classId,
    classGrade: params.classGrade,
    primaryLevels: params.primaryLevels,
    students: params.students,
    modules: params.modules,
    knowledgeCategories: params.knowledgeCategories,
    knowledgeParts: params.knowledgeParts,
    questions: params.questions,
    tasks: params.tasks,
    submissions: params.submissions,
    selectedPartKey: 'all',
    unattemptedMode: params.unattemptedMode ?? 'include_unattempted',
  });

  return report.rows.map((row) => ({
    studentId: row.studentId,
    studentRank: row.rank === 'none' ? null : row.rank,
  }));
}

export type GradebookCopyScope =
  | { type: 'all_scores_and_rank' }
  | { type: 'total_score' }
  | { type: 'rank' }
  | { type: 'part'; partKey: string }
  | { type: 'part_avg_correct' }
  | { type: 'task'; taskId: string };

/**
 * Tạo chuỗi văn bản dạng cột dọc (ngăn cách dòng bằng \n, nhiều cột bằng \t)
 * theo đúng thứ tự hàng đang hiển thị trong bảng Quản lý điểm & Xếp loại để dán (Ctrl+V) sang Excel khác.
 */
export function buildGradebookClipboardText(
  report: ClassStudentGradebookReport,
  scope: GradebookCopyScope,
  unattemptedMode: GradebookUnattemptedMode = 'include_unattempted'
): { text: string; rowCount: number; columnCount: number; label: string } {
  const rows = report.rows;
  if (rows.length === 0) {
    return { text: '', rowCount: 0, columnCount: 0, label: '' };
  }

  const formatTaskCell = (cell?: StudentGradebookTaskCell): string => {
    if (!cell) return '';
    if (cell.hasSubmitted && cell.bestCorrectCount !== null) {
      return String(cell.bestCorrectCount);
    }
    return unattemptedMode === 'include_unattempted' ? '0' : '';
  };

  const formatPartCell = (pc?: StudentGradebookPartCell): string => {
    if (!pc || pc.assignedCount === 0 || pc.averageCorrectCount === null) {
      return '';
    }
    return String(pc.averageCorrectCount);
  };

  const formatTotalScore = (row: StudentGradebookRow): string =>
    row.averageScale10 !== null ? String(row.averageScale10) : '';

  const formatRank = (row: StudentGradebookRow): string =>
    row.rank === 'none' ? '' : row.rank;

  if (scope.type === 'total_score') {
    return {
      text: rows.map(formatTotalScore).join('\n'),
      rowCount: rows.length,
      columnCount: 1,
      label: 'Điểm Tổng',
    };
  }

  if (scope.type === 'rank') {
    return {
      text: rows.map(formatRank).join('\n'),
      rowCount: rows.length,
      columnCount: 1,
      label: 'Xếp loại',
    };
  }

  if (scope.type === 'part_avg_correct') {
    return {
      text: rows
        .map((r) => (r.averageCorrectCount !== null ? String(r.averageCorrectCount) : ''))
        .join('\n'),
      rowCount: rows.length,
      columnCount: 1,
      label: 'TB đúng',
    };
  }

  if (scope.type === 'part') {
    const colIndex = report.partOptions.findIndex(
      (opt) => opt.partKey === scope.partKey
    );
    const col = colIndex >= 0 ? report.partOptions[colIndex] : undefined;
    return {
      text: rows
        .map((r) =>
          colIndex >= 0 ? formatPartCell(r.partCells[colIndex]) : ''
        )
        .join('\n'),
      rowCount: rows.length,
      columnCount: 1,
      label: col?.columnCode || 'Cột điểm',
    };
  }

  if (scope.type === 'task') {
    const taskIndex = report.recentTasks.findIndex((t) => t.id === scope.taskId);
    return {
      text: rows
        .map((r) =>
          taskIndex >= 0 ? formatTaskCell(r.taskCells[taskIndex]) : ''
        )
        .join('\n'),
      rowCount: rows.length,
      columnCount: 1,
      label: taskIndex >= 0 ? `NV ${taskIndex + 1}` : 'Nhiệm vụ',
    };
  }

  // scope.type === 'all_scores_and_rank': copy all active score columns + Diem Tong + Xep loai (TSV)
  if (report.mode === 'part') {
    const columnCount = report.recentTasks.length + 3;
    const lines = rows.map((r) =>
      [
        ...r.taskCells.map((c) => formatTaskCell(c)),
        r.averageCorrectCount !== null ? String(r.averageCorrectCount) : '',
        formatTotalScore(r),
        formatRank(r),
      ].join('\t')
    );
    return {
      text: lines.join('\n'),
      rowCount: rows.length,
      columnCount,
      label: 'Các cột điểm & Xếp loại',
    };
  }

  const columnCount = report.partOptions.length + 2;
  const lines = rows.map((r) =>
    [
      ...r.partCells.map((pc) => formatPartCell(pc)),
      formatTotalScore(r),
      formatRank(r),
    ].join('\t')
  );
  return {
    text: lines.join('\n'),
    rowCount: rows.length,
    columnCount,
    label: 'Các cột điểm & Xếp loại',
  };
}

/**
 * Chuẩn hóa danh sách ID học sinh cần xóa (loại bỏ giá trị rỗng, trùng lặp, phần tử không hợp lệ).
 */
export function normalizeStudentDeleteIds(rawIds: unknown): string[] {
  if (!Array.isArray(rawIds)) return [];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const item of rawIds) {
    if (typeof item !== 'string' && typeof item !== 'number') continue;
    const trimmed = String(item).trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    unique.push(trimmed);
  }
  return unique;
}

/**
 * Xóa danh sách học sinh theo ID cùng toàn bộ lượt nộp bài và trạng thái giải lao liên quan.
 */
export function removeStudentsAndRelatedRecords<
  TStudent extends { id: string },
  TSubmission extends { studentId: string },
  TBreakState extends { studentId: string },
>(
  data: {
    students: TStudent[];
    submissions: TSubmission[];
    breakStates: TBreakState[];
  },
  idsToRemove: Iterable<string>
): {
  students: TStudent[];
  submissions: TSubmission[];
  breakStates: TBreakState[];
  deletedCount: number;
} {
  const idSet = new Set(
    Array.from(idsToRemove, (id) => String(id).trim()).filter(Boolean)
  );
  if (idSet.size === 0) {
    return {
      students: data.students,
      submissions: data.submissions,
      breakStates: data.breakStates,
      deletedCount: 0,
    };
  }
  const remainingStudents = data.students.filter((st) => !idSet.has(st.id));
  const remainingSubmissions = data.submissions.filter(
    (sub) => !idSet.has(sub.studentId)
  );
  const remainingBreakStates = data.breakStates.filter(
    (b) => !idSet.has(b.studentId)
  );
  return {
    students: remainingStudents,
    submissions: remainingSubmissions,
    breakStates: remainingBreakStates,
    deletedCount: data.students.length - remainingStudents.length,
  };
}

export type TaskSourceMode = 'question_set' | 'default_bank';

export interface TaskModalDraftFields {
  title: string;
  level: IC3Level;
  category: KnowledgeCategory;
  contentCode: string;
  moduleFilter: 'all' | IC3Module;
  questionIds: string[];
  minScore: number;
}

export function applyQuestionSetToTaskDraft<T extends TaskModalDraftFields>(
  currentTask: T,
  questionSet: QuestionSet,
  activeModules: IC3ModuleRecord[],
  options: {
    isEditing: boolean;
    titleTouched: boolean;
    minScoreTouched: boolean;
  }
): T {
  const matchedMod = activeModules.find(
    (m) => m.level.toUpperCase() === (questionSet.level ?? '').toUpperCase()
  );
  const nextCode = questionSet.contentCode ?? currentTask.contentCode;
  return {
    ...currentTask,
    title: options.titleTouched
      ? currentTask.title
      : options.isEditing
        ? questionSet.title
        : buildAutoTaskTitle(questionSet.title),
    level: questionSet.level ?? matchedMod?.level ?? currentTask.level,
    category: questionSet.category ?? currentTask.category,
    contentCode: nextCode,
    moduleFilter:
      nextCode.trim().toUpperCase() === 'TỔNG HỢP'
        ? 'all'
        : matchedMod?.code ?? currentTask.moduleFilter,
    questionIds: [...questionSet.questionIds],
    minScore: options.minScoreTouched
      ? currentTask.minScore
      : suggestDefaultMinScore(questionSet.questionIds.length),
  };
}

export function resolveDefaultBankPartForModal<T extends TaskModalDraftFields>(
  currentTask: T,
  context: {
    activeModules: IC3ModuleRecord[];
    activeParts: KnowledgePart[];
    knowledgeCategories?: KnowledgeCategoryRecord[];
    questions: Question[];
  },
  options: {
    isEditing: boolean;
    titleTouched: boolean;
    minScoreTouched: boolean;
  }
): T {
  const { activeModules, activeParts, knowledgeCategories, questions } = context;
  const matchedMod =
    activeModules.find(
      (m) => m.level.toUpperCase() === currentTask.level.toUpperCase()
    ) ?? activeModules[0];
  if (!matchedMod) {
    return currentTask;
  }
  const cats = getActiveCategoriesForModuleInTasks(
    matchedMod.code,
    activeParts,
    knowledgeCategories
  );
  const matchedCat =
    cats.find((c) => c.code === currentTask.category.trim().toUpperCase()) ??
    cats[0];
  const cleanCode = currentTask.contentCode.trim().toUpperCase();
  const nextPart =
    activeParts.find(
      (p) =>
        p.module === matchedMod.code &&
        p.category === matchedCat?.code &&
        p.code.toUpperCase() === cleanCode
    ) ??
    activeParts.find(
      (p) => p.module === matchedMod.code && p.category === matchedCat?.code
    ) ??
    activeParts[0];
  if (!nextPart) {
    return currentTask;
  }
  const qIds = getPartQuestionsSorted(
    questions,
    nextPart.module,
    nextPart.category,
    nextPart.code
  ).map((q) => q.id);
  const autoBase = `${nextPart.level} — ${nextPart.title} (${nextPart.code})`;
  return {
    ...currentTask,
    level: nextPart.level,
    category: nextPart.category,
    contentCode: nextPart.code,
    moduleFilter: nextPart.module,
    questionIds: qIds,
    minScore: options.minScoreTouched
      ? currentTask.minScore
      : suggestDefaultMinScore(qIds.length),
    title: options.titleTouched
      ? currentTask.title
      : options.isEditing
        ? autoBase
        : buildAutoTaskTitle(autoBase),
  };
}

export function findNewlyArrivedSubmissions<T extends { id: string }>(
  knownIds: ReadonlySet<string>,
  nextSubmissions: readonly T[]
): T[] {
  const newlyArrived: T[] = [];
  for (const sub of nextSubmissions) {
    if (!knownIds.has(sub.id)) {
      newlyArrived.push(sub);
    }
  }
  return newlyArrived;
}

export function formatNewSubmissionsToast(
  newSubmissions: ReadonlyArray<{
    studentName: string;
    taskTitle: string;
    score: number;
  }>
): string {
  if (newSubmissions.length === 0) return '';
  if (newSubmissions.length === 1) {
    const first = newSubmissions[0];
    const student = first.studentName.trim() || 'Học sinh';
    const task = first.taskTitle.trim() || 'bài tập';
    return `${student} vừa hoàn thành "${task}" (${first.score}đ).`;
  }
  return `Vừa cập nhật ${newSubmissions.length} lượt làm bài mới từ học sinh.`;
}

export interface Base64ImageParts {
  mimeType: string;
  base64Data: string;
}

const SUPPORTED_AI_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

export function extractBase64ImageParts(
  rawDataUrl: unknown
): Base64ImageParts | null {
  if (typeof rawDataUrl !== 'string') return null;
  const trimmed = rawDataUrl.trim();
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    trimmed
  );
  if (!match) return null;
  let mimeType = match[1].toLowerCase();
  if (mimeType === 'image/jpg') {
    mimeType = 'image/jpeg';
  }
  if (!SUPPORTED_AI_IMAGE_MIMES.has(mimeType)) {
    return null;
  }
  const base64Data = match[2].replace(/\s+/g, '');
  if (!base64Data || base64Data.length < 32) {
    return null;
  }
  return { mimeType, base64Data };
}

export function parseRawJsonFromModelText(rawText: string): unknown {
  const trimmed = String(rawText ?? '').trim();
  if (!trimmed) {
    throw new Error('Mô hình AI không trả về dữ liệu JSON.');
  }
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('Không phân tích được JSON kết quả từ AI.');
  }
}

export interface NormalizedParsedQuestion {
  type: QuestionType;
  prompt: string;
  options: QuestionOption[];
  correctOptionId: string;
  correctOptionIds: string[];
  statements: TrueFalseStatement[];
  matchingLeft: MatchingItem[];
  matchingRight: MatchingItem[];
  correctPairs: MatchingPair[];
  matrixTemplateText: string;
  matrixOptions: QuestionOption[];
  matrixSlots: MatrixChoiceSlot[];
  hotspotAlt: string;
  explanation: string;
  tips: string;
  detectedNotes: string;
}

function coerceQuestionType(rawType: unknown): QuestionType {
  const value = String(rawType ?? '').trim().toLowerCase();
  if (
    value === 'single' ||
    value === 'multiple' ||
    value === 'true_false' ||
    value === 'matching' ||
    value === 'matrix_choice' ||
    value === 'hotspot'
  ) {
    return value;
  }
  if (value.includes('multi')) return 'multiple';
  if (value.includes('true') || value.includes('false')) return 'true_false';
  if (value.includes('match')) return 'matching';
  if (value.includes('matrix') || value.includes('blank')) return 'matrix_choice';
  if (value.includes('hotspot') || value.includes('click') || value.includes('image')) {
    return 'hotspot';
  }
  return 'single';
}

export function normalizeParsedQuestionFromAiOutput(
  rawInput: unknown
): NormalizedParsedQuestion {
  const raw =
    rawInput && typeof rawInput === 'object'
      ? (rawInput as Record<string, unknown>)
      : {};

  let resolvedType = coerceQuestionType(raw.type);
  const prompt = sanitizePromptContent(
    typeof raw.prompt === 'string' ? raw.prompt : ''
  );

  // Normalize single / multiple options
  const rawOptions = Array.isArray(raw.options) ? raw.options : [];
  const options: QuestionOption[] = [];
  const correctIdxSet = new Set<number>();

  rawOptions.forEach((item, idx) => {
    if (typeof item === 'string') {
      const text = item.trim();
      if (text) {
        options.push({ id: `opt_${options.length + 1}`, text });
      }
      return;
    }
    if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      const text = String(obj.text ?? obj.label ?? '').trim();
      if (!text) return;
      const newIdx = options.length;
      options.push({ id: `opt_${newIdx + 1}`, text });
      if (obj.isCorrect === true || obj.is_correct === true) {
        correctIdxSet.add(newIdx);
      }
      if (Array.isArray(raw.correctOptionIndices) && raw.correctOptionIndices.includes(idx)) {
        correctIdxSet.add(newIdx);
      }
    }
  });

  if (options.length > 0 && resolvedType === 'single' && correctIdxSet.size > 1) {
    resolvedType = 'multiple';
  }

  while (options.length < 2) {
    options.push({ id: `opt_${options.length + 1}`, text: '' });
  }

  const correctOptionIds = Array.from(correctIdxSet)
    .map((idx) => options[idx]?.id)
    .filter((id): id is string => Boolean(id));
  const correctOptionId = correctOptionIds[0] ?? options[0].id;
  const normalizedMultiCorrectIds =
    correctOptionIds.length > 0 ? correctOptionIds : [options[0].id];

  // Normalize true/false statements
  const rawStatements = Array.isArray(raw.statements) ? raw.statements : [];
  const statements: TrueFalseStatement[] = rawStatements
    .map((item, idx): TrueFalseStatement | null => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const text = String(obj.text ?? '').trim();
      if (!text) return null;
      return {
        id: `st_${idx + 1}`,
        text,
        isTrue: obj.isTrue === true || obj.is_true === true,
      };
    })
    .filter((s): s is TrueFalseStatement => Boolean(s));

  if (statements.length === 0) {
    statements.push(
      { id: 'st_1', text: '', isTrue: true },
      { id: 'st_2', text: '', isTrue: false }
    );
  }

  // Normalize matching items & pairs
  const rawLeft = Array.isArray(raw.matchingLeft) ? raw.matchingLeft : [];
  const rawRight = Array.isArray(raw.matchingRight) ? raw.matchingRight : [];
  const matchingLeft: MatchingItem[] = rawLeft
    .map((t, idx) => ({
      id: `l${idx + 1}`,
      text: String(
        typeof t === 'string'
          ? t
          : (t as Record<string, unknown>)?.text ?? ''
      ).trim(),
    }))
    .filter((x) => x.text.length > 0);
  const matchingRight: MatchingItem[] = rawRight
    .map((t, idx) => ({
      id: `r${idx + 1}`,
      text: String(
        typeof t === 'string'
          ? t
          : (t as Record<string, unknown>)?.text ?? ''
      ).trim(),
    }))
    .filter((x) => x.text.length > 0);

  while (matchingLeft.length < 2) {
    matchingLeft.push({ id: `l${matchingLeft.length + 1}`, text: '' });
  }
  while (matchingRight.length < 2) {
    matchingRight.push({ id: `r${matchingRight.length + 1}`, text: '' });
  }

  const rawPairs = Array.isArray(raw.matchingPairs) ? raw.matchingPairs : [];
  const pairByLeft = new Map<string, string>();
  for (const p of rawPairs) {
    if (!p || typeof p !== 'object') continue;
    const obj = p as Record<string, unknown>;
    const lIdx = Number(obj.leftIndex);
    const rIdx = Number(obj.rightIndex);
    if (
      Number.isInteger(lIdx) &&
      Number.isInteger(rIdx) &&
      matchingLeft[lIdx] &&
      matchingRight[rIdx]
    ) {
      pairByLeft.set(matchingLeft[lIdx].id, matchingRight[rIdx].id);
    }
  }
  const correctPairs: MatchingPair[] = matchingLeft.map((l, idx) => ({
    leftId: l.id,
    rightId:
      pairByLeft.get(l.id) ??
      matchingRight[Math.min(idx, matchingRight.length - 1)].id,
  }));

  // Normalize matrix_choice
  const matrixTemplateText = String(raw.matrixTemplateText ?? '').trim();
  const rawMatrixOpts = Array.isArray(raw.matrixOptions) ? raw.matrixOptions : [];
  const matrixOptions: QuestionOption[] = rawMatrixOpts
    .map((t, idx) => ({
      id: `mopt_${idx + 1}`,
      text: String(
        typeof t === 'string'
          ? t
          : (t as Record<string, unknown>)?.text ?? ''
      ).trim(),
    }))
    .filter((o) => o.text.length > 0);
  while (matrixOptions.length < 2) {
    matrixOptions.push({ id: `mopt_${matrixOptions.length + 1}`, text: '' });
  }

  const rawMatrixSlots = Array.isArray(raw.matrixSlots) ? raw.matrixSlots : [];
  const matrixSlots: MatrixChoiceSlot[] = rawMatrixSlots
    .map((s, idx): MatrixChoiceSlot | null => {
      if (!s || typeof s !== 'object') return null;
      const obj = s as Record<string, unknown>;
      const optIdx = Number(obj.correctOptionIndex);
      const safeOptIdx =
        Number.isInteger(optIdx) && optIdx >= 0 && optIdx < matrixOptions.length
          ? optIdx
          : 0;
      return {
        id: `slot_${idx + 1}`,
        label: String(obj.label ?? `(${idx + 1})`).trim() || `(${idx + 1})`,
        correctOptionId: matrixOptions[safeOptIdx].id,
      };
    })
    .filter((s): s is MatrixChoiceSlot => Boolean(s));

  if (matrixSlots.length === 0) {
    matrixSlots.push(
      { id: 'slot_1', label: '(1)', correctOptionId: matrixOptions[0].id },
      {
        id: 'slot_2',
        label: '(2)',
        correctOptionId: matrixOptions[Math.min(1, matrixOptions.length - 1)].id,
      }
    );
  }

  const hotspotAlt = String(raw.hotspotAlt ?? '').trim() ||
    'Ảnh câu hỏi chọn điểm trên hình';
  const explanation = sanitizeExplanationContent(
    typeof raw.explanation === 'string' ? raw.explanation : ''
  );
  const tips = typeof raw.tips === 'string' ? raw.tips.trim() : '';
  const detectedNotes =
    typeof raw.detectedNotes === 'string' ? raw.detectedNotes.trim() : '';

  return {
    type: resolvedType,
    prompt,
    options,
    correctOptionId,
    correctOptionIds: normalizedMultiCorrectIds,
    statements,
    matchingLeft,
    matchingRight,
    correctPairs,
    matrixTemplateText:
      matrixTemplateText || 'Để _(1)_ kết quả tìm kiếm bằng cách _(2)_',
    matrixOptions,
    matrixSlots,
    hotspotAlt,
    explanation,
    tips,
    detectedNotes,
  };
}

export function mapGeminiErrorToVietnameseMessage(err: unknown): {
  status: number;
  message: string;
} {
  const rawMsg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : JSON.stringify(err ?? '');
  const lower = rawMsg.toLowerCase();
  const statusHint =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : typeof (err as { code?: unknown })?.code === 'number'
        ? (err as { code: number }).code
        : 0;

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('api key expired') ||
    lower.includes('expired') ||
    lower.includes('invalid api key') ||
    statusHint === 401
  ) {
    return {
      status: 400,
      message:
        'GEMINI_API_KEY đã hết hạn hoặc không hợp lệ. Vui lòng cập nhật lại khóa API mới trong phần Secrets / Environment Variables.',
    };
  }

  if (
    lower.includes('free tier is not available') ||
    lower.includes('set up billing') ||
    lower.includes('project-unavailable') ||
    lower.includes('billing')
  ) {
    return {
      status: 403,
      message:
        'Dự án Google Cloud của GEMINI_API_KEY hiện tại không hỗ trợ gói miễn phí (Free Tier) cho Gemini API. Vui lòng bật thanh toán (Billing) tại aistudio.google.com/billing hoặc tạo/dùng API Key từ tài khoản Google cá nhân (@gmail.com) khác trong Settings > Secrets.',
    };
  }

  if (lower.includes('leaked')) {
    return {
      status: 403,
      message:
        'GEMINI_API_KEY này đã bị Google khóa vì bị lộ (leaked). Vui lòng tạo khóa API mới và cập nhật trong Settings > Secrets.',
    };
  }

  if (
    lower.includes('has not been used in project') ||
    lower.includes('it is disabled')
  ) {
    return {
      status: 403,
      message:
        'Gemini API (Generative Language API) chưa được bật trên dự án Google Cloud của khóa này. Vui lòng bật API hoặc tạo khóa mới tại Google AI Studio.',
    };
  }

  if (lower.includes('permission_denied') || statusHint === 403) {
    return {
      status: 403,
      message:
        'GEMINI_API_KEY không có quyền truy cập mô hình Gemini hoặc đã bị thu hồi. Vui lòng kiểm tra lại khóa trong phần Secrets.',
    };
  }

  if (
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    statusHint === 429
  ) {
    return {
      status: 429,
      message:
        'Gemini API đã tạm hết hạn mức (quota/lượt gọi) trong lúc này. Vui lòng thử lại sau ít phút hoặc nâng hạn mức khóa API.',
    };
  }

  if (lower.includes('not_found') || statusHint === 404) {
    return {
      status: 502,
      message:
        'Không tìm thấy mô hình AI được cấu hình trên máy chủ. Vui lòng thử lại sau.',
    };
  }

  if (lower.includes('json')) {
    return {
      status: 502,
      message:
        'AI chưa trích xuất được cấu trúc câu hỏi rõ ràng từ ảnh này. Vui lòng thử chụp ảnh rõ chữ hơn hoặc kiểm tra lại.',
    };
  }

  return {
    status: 502,
    message:
      'Không thể phân tích ảnh bằng Gemini lúc này. Vui lòng kiểm tra kết nối mạng hoặc thử lại sau.',
  };
}

export type QuestionAiProvider = 'groq' | 'gemini';

export function resolveQuestionAiProvider(raw: unknown): QuestionAiProvider {
  return raw === 'gemini' ? 'gemini' : 'groq';
}

export function mapGroqErrorToVietnameseMessage(
  statusCode: number,
  rawMessage: string
): {
  status: number;
  message: string;
} {
  const lower = String(rawMessage || '').toLowerCase();

  if (
    statusCode === 401 ||
    lower.includes('invalid_api_key') ||
    lower.includes('invalid api key') ||
    lower.includes('expired')
  ) {
    return {
      status: 400,
      message:
        'GROQ_API_KEY không hợp lệ hoặc đã hết hạn. Vui lòng kiểm tra lại khóa Groq API trong Settings > Secrets.',
    };
  }

  if (
    statusCode === 403 ||
    lower.includes('permission') ||
    lower.includes('forbidden')
  ) {
    return {
      status: 403,
      message:
        'GROQ_API_KEY không có quyền truy cập mô hình Vision trên Groq. Vui lòng kiểm tra lại khóa trong Settings > Secrets.',
    };
  }

  if (
    statusCode === 429 ||
    lower.includes('rate_limit') ||
    lower.includes('rate limit') ||
    lower.includes('quota')
  ) {
    return {
      status: 429,
      message:
        'Groq API đã tạm chạm giới hạn lượt gọi (rate limit / quota). Vui lòng đợi vài giây rồi thử lại hoặc chuyển sang Lựa chọn 2 (Gemini AI).',
    };
  }

  if (statusCode === 413 || lower.includes('too large')) {
    return {
      status: 400,
      message:
        'Ảnh gửi lên vượt quá giới hạn dung lượng của Groq Vision. Vui lòng chọn ảnh gọn hơn hoặc chuyển sang Lựa chọn 2 (Gemini AI).',
    };
  }

  if (
    lower.includes('model_not_found') ||
    lower.includes('decommissioned') ||
    statusCode === 404
  ) {
    return {
      status: 502,
      message:
        'Mô hình Groq Vision hiện không khả dụng hoặc đã thay đổi tên. Vui lòng chuyển sang Lựa chọn 2 (Gemini AI) để tiếp tục.',
    };
  }

  if (lower.includes('json')) {
    return {
      status: 502,
      message:
        'Groq AI chưa trích xuất được cấu trúc câu hỏi rõ ràng từ ảnh này. Hãy thử chuyển sang Lựa chọn 2 (Gemini AI) cho câu phức tạp hoặc chụp ảnh rõ chữ hơn.',
    };
  }

  const statusTag = statusCode ? ` (HTTP ${statusCode})` : '';
  return {
    status: 502,
    message: `Không thể phân tích ảnh bằng Groq Vision lúc này${statusTag}. Vui lòng kiểm tra kết nối mạng hoặc chuyển sang Lựa chọn 2 (Gemini AI).`,
  };
}

export const BATTLE_LOBBY_IDLE_CLEANUP_MS = 24 * 60 * 60 * 1000;
export const BATTLE_FINISHED_CLEANUP_GRACE_MS = 24 * 60 * 60 * 1000;

export function secondsToBattleMinutes(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 5;
  return Math.max(1, Math.round(seconds / 60));
}

export function battleMinutesToSeconds(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) return 60;
  return Math.max(60, Math.round(minutes) * 60);
}

export function formatBattleTimeLimitMinutes(seconds: number): string {
  const safeSeconds = Math.max(0, Math.round(Number(seconds) || 0));
  if (safeSeconds === 0) return '0 phút';
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  if (mins === 0) return `${secs} giây`;
  if (secs === 0) return `${mins} phút`;
  return `${mins} phút ${secs} giây`;
}

export function buildBattleStandardBankLabel(
  level: string,
  category: string,
  contentCode: string
): string {
  const cleanLevel = level.trim().toUpperCase();
  const cleanCategory = category.trim().toUpperCase();
  const cleanCode = contentCode.trim().toUpperCase();
  return `Bộ đề chuẩn · ${cleanLevel} › ${cleanCategory} › ${cleanCode}`;
}

export function parseBattleStandardBankLabel(
  questionSetName: string
): { level: string; category: string; contentCode: string } | null {
  const match = /^Bộ đề chuẩn\s*·\s*([^›]+?)\s*›\s*([^›]+?)\s*›\s*(.+)$/i.exec(
    (questionSetName || '').trim()
  );
  if (!match) return null;
  const level = match[1].trim().toUpperCase();
  const category = match[2].trim().toUpperCase();
  const contentCode = match[3].trim().toUpperCase();
  if (!level || !category || !contentCode) return null;
  return { level, category, contentCode };
}

export interface BattleRoomCleanupCandidate {
  id: string;
  status: 'lobby' | 'playing' | 'finished';
  endsAt?: string;
  startedAt?: string;
  finishedAt?: string;
  createdAt?: string;
  configSnapshot?: {
    timeLimitSeconds?: number;
  };
}

/**
 * Kiểm tra phòng đang thi đấu (`playing`) đã hết thời gian trận hay chưa.
 * Những phòng này cần được tự động **kết thúc** (`finished`), trao thưởng Top X,
 * lưu kết quả và giữ lại bảng vinh danh 1 ngày trước khi bị xóa.
 */
export function isBattleRoomPlayingExpired(
  room: BattleRoomCleanupCandidate,
  nowMs: number = Date.now()
): boolean {
  if (room.status !== 'playing') return false;
  const endsMs = room.endsAt ? Date.parse(room.endsAt) : Number.NaN;
  if (!Number.isNaN(endsMs)) {
    return nowMs >= endsMs;
  }
  const startedMs = room.startedAt ? Date.parse(room.startedAt) : Number.NaN;
  const limitMs =
    Math.max(30, Number(room.configSnapshot?.timeLimitSeconds ?? 300)) * 1000;
  if (!Number.isNaN(startedMs)) {
    return nowMs >= startedMs + limitMs;
  }
  return false;
}

export function findPlayingExpiredBattleRoomIds(
  rooms: BattleRoomCleanupCandidate[],
  nowMs: number = Date.now()
): string[] {
  return rooms
    .filter((room) => isBattleRoomPlayingExpired(room, nowMs))
    .map((room) => room.id);
}

/**
 * - Phòng `finished`: đã kết thúc quá `finishedGraceMs` (mặc định 1 ngày / 24 giờ).
 * - Phòng `lobby`: mở chờ nhưng không bắt đầu quá `lobbyIdleMs` (mặc định 1 ngày / 24 giờ).
 * - Phòng `playing` hết giờ KHÔNG bị xóa ngay — xem `isBattleRoomPlayingExpired()` để tự kết thúc & trao thưởng trước.
 */
export function isBattleRoomExpiredForCleanup(
  room: BattleRoomCleanupCandidate,
  nowMs: number = Date.now(),
  options?: {
    lobbyIdleMs?: number;
    finishedGraceMs?: number;
  }
): boolean {
  const lobbyIdleMs = options?.lobbyIdleMs ?? BATTLE_LOBBY_IDLE_CLEANUP_MS;
  const finishedGraceMs =
    options?.finishedGraceMs ?? BATTLE_FINISHED_CLEANUP_GRACE_MS;

  if (room.status === 'finished') {
    const finishedMs = room.finishedAt ? Date.parse(room.finishedAt) : Number.NaN;
    if (!Number.isNaN(finishedMs)) {
      return nowMs >= finishedMs + finishedGraceMs;
    }
    return false;
  }

  if (room.status === 'lobby') {
    const createdMs = room.createdAt ? Date.parse(room.createdAt) : Number.NaN;
    if (!Number.isNaN(createdMs)) {
      return nowMs >= createdMs + lobbyIdleMs;
    }
    return false;
  }

  return false;
}

export function findExpiredBattleRoomIds(
  rooms: BattleRoomCleanupCandidate[],
  nowMs: number = Date.now(),
  options?: {
    lobbyIdleMs?: number;
    finishedGraceMs?: number;
  }
): string[] {
  return rooms
    .filter((room) => isBattleRoomExpiredForCleanup(room, nowMs, options))
    .map((room) => room.id);
}

/**
 * Tìm phòng thi đấu đang mở nhưng vẫn ở trạng thái chờ (`lobby`) trong cùng một lớp.
 * Quy tắc:
 * - Nếu lớp đã có phòng `lobby` chưa bắt đầu → không cho tạo thêm hoặc đặt lại phòng khác về `lobby`.
 * - Nếu phòng hiện tại đang `playing` (đang thi đấu) hoặc `finished` → vẫn cho tạo thêm phòng mới.
 */
export function findBlockingLobbyBattleRoom<
  T extends { id: string; classId: string; status: string }
>(rooms: T[], classId: string, excludeRoomId?: string): T | null {
  if (!classId) return null;
  return (
    rooms.find(
      (room) =>
        room.classId === classId &&
        room.status === 'lobby' &&
        room.id !== excludeRoomId
    ) ?? null
  );
}

/** Thời gian chờ trước khi tự động loại thí sinh rời kênh Presence khỏi phòng chờ (tránh đá khi HS bấm F5). */
export const BATTLE_DISCONNECT_KICK_GRACE_MS = 8_000;

/** Tên kênh Supabase Realtime Presence dùng chung giữa Admin và App Học sinh. */
export function buildBattlePresenceChannelName(roomId: string): string {
  return `battle-presence:${String(roomId ?? '').trim()}`;
}

/** Trích xuất danh sách `student_id` đang trực tuyến từ `channel.presenceState()`. */
export function extractOnlineStudentIdsFromPresenceState(
  presenceState: Record<string, unknown>
): Set<string> {
  const online = new Set<string>();
  for (const entries of Object.values(presenceState ?? {})) {
    if (!Array.isArray(entries)) continue;
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const rawId = rec.student_id ?? rec.studentId;
      if (typeof rawId === 'string' && rawId.trim()) {
        online.add(rawId.trim());
      }
    }
  }
  return online;
}

/**
 * Xác định học sinh đang **Trực tuyến** hay **Mất kết nối**:
 * - Nếu DB đánh dấu `connected === false` → chắc chắn Mất kết nối.
 * - Nếu đã nhận Presence của kênh phòng (`seenInPresenceIds` có học sinh đó) → theo `onlineStudentIds`.
 * - Nếu học sinh chưa từng xuất hiện trên Presence (VD: GV thêm thủ công để mô phỏng) → fallback theo `connected`.
 */
export function resolveBattleParticipantOnline(
  participant: { studentId: string; connected: boolean },
  options?: {
    onlineStudentIds?: ReadonlySet<string>;
    seenInPresenceIds?: ReadonlySet<string>;
  }
): boolean {
  if (!participant.connected) return false;
  const studentId = participant.studentId;
  if (
    options?.seenInPresenceIds?.has(studentId) &&
    options.onlineStudentIds
  ) {
    return options.onlineStudentIds.has(studentId);
  }
  return true;
}

/**
 * Tìm danh sách học sinh cần tự động loại khỏi phòng chờ (`lobby`):
 * - Nếu phòng không ở `lobby` → luôn trả `[]` (bảo toàn điểm/tiến độ khi đang đấu hoặc đã kết thúc).
 * - Nếu `connected === false` → loại ngay.
 * - Nếu đã từng kết nối Presence rồi rời đi quá ngưỡng ân hạn → trả về để caller loại khỏi phòng chờ.
 */
export function findDisconnectedLobbyParticipants<
  T extends { studentId: string; connected: boolean }
>(
  status: string,
  participants: T[],
  options?: {
    onlineStudentIds?: ReadonlySet<string>;
    seenInPresenceIds?: ReadonlySet<string>;
  }
): T[] {
  if (status !== 'lobby') return [];
  return participants.filter(
    (p) => !resolveBattleParticipantOnline(p, options)
  );
}

export const BATTLE_SUBMISSION_TASK_PREFIX = 'battle:';

export function isBattleTaskId(taskId?: string | null): boolean {
  return typeof taskId === 'string' && taskId.startsWith(BATTLE_SUBMISSION_TASK_PREFIX);
}

export function getBattleMatchRound(
  configSnapshot?: { matchRound?: number | null } | null
): number {
  const n = Number(configSnapshot?.matchRound ?? 1);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.floor(n);
}

/**
 * Khi bấm Reset trên phòng đã `finished`, tăng `matchRound` để lượt đấu mới
 * lưu thành một bản ghi riêng trong `student_task_submissions`, không ghi đè trận cũ.
 * Khi Reset phòng `playing` (chưa kết thúc), giữ nguyên `matchRound`.
 */
export function getNextBattleMatchRoundOnReset(
  status: string,
  configSnapshot?: { matchRound?: number | null } | null
): number {
  const current = getBattleMatchRound(configSnapshot);
  return status === 'finished' ? current + 1 : current;
}

/**
 * Hợp nhất cấu hình mới vào `configSnapshot` của phòng `lobby` đang mở
 * mà vẫn giữ nguyên `matchRound` hiện tại (khi phòng được Reset từ trận đã kết thúc).
 */
export function mergeBattleConfigPreservingMatchRound(
  nextConfig: ClassBattleConfig,
  existingSnapshot?: { matchRound?: number | null } | null
): ClassBattleConfig {
  const existingRound = getBattleMatchRound(existingSnapshot);
  if (existingRound > 1) {
    return {
      ...nextConfig,
      matchRound: existingRound,
    };
  }
  const nextRound = getBattleMatchRound(nextConfig);
  if (nextRound > 1) {
    return {
      ...nextConfig,
      matchRound: nextRound,
    };
  }
  const { matchRound: _drop, ...clean } = nextConfig;
  return clean;
}

export function buildBattleTaskId(roomId: string, matchRound: number = 1): string {
  const round = Math.max(1, Math.floor(Number(matchRound || 1)));
  return round > 1
    ? `${BATTLE_SUBMISSION_TASK_PREFIX}${roomId}:r${round}`
    : `${BATTLE_SUBMISSION_TASK_PREFIX}${roomId}`;
}

export function buildBattleSubmissionId(
  roomId: string,
  studentId: string,
  matchRound: number = 1
): string {
  const round = Math.max(1, Math.floor(Number(matchRound || 1)));
  return round > 1
    ? `sub_battle_${roomId}_r${round}_${studentId}`
    : `sub_battle_${roomId}_${studentId}`;
}

export function getBattleSubmissionSnapshot(
  sub: Pick<AdminTaskStatRecord, 'taskId' | 'answersSnapshot'>
): BattleSubmissionSnapshot | null {
  const raw = sub.answersSnapshot;
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.source !== 'battle_realtime') return null;

  const rawStd =
    obj.standardBank && typeof obj.standardBank === 'object'
      ? (obj.standardBank as Record<string, unknown>)
      : null;
  const standardBank =
    rawStd &&
    typeof rawStd.level === 'string' &&
    typeof rawStd.category === 'string' &&
    typeof rawStd.contentCode === 'string' &&
    rawStd.level.trim() &&
    rawStd.category.trim() &&
    rawStd.contentCode.trim()
      ? {
          level: rawStd.level.trim().toUpperCase(),
          category: rawStd.category.trim().toUpperCase(),
          contentCode: rawStd.contentCode.trim().toUpperCase(),
        }
      : null;

  const rawQuestionIds = Array.isArray(obj.questionIds)
    ? obj.questionIds.filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
    : [];

  return {
    source: 'battle_realtime',
    quizMode: 'exam',
    roomId:
      typeof obj.roomId === 'string' && obj.roomId.trim()
        ? obj.roomId.trim()
        : isBattleTaskId(sub.taskId)
          ? sub.taskId.slice(BATTLE_SUBMISSION_TASK_PREFIX.length)
          : '',
    rank:
      typeof obj.rank === 'number' && Number.isFinite(obj.rank) && obj.rank > 0
        ? Math.round(obj.rank)
        : 0,
    rewardedBreakMinutes:
      typeof obj.rewardedBreakMinutes === 'number' &&
      Number.isFinite(obj.rewardedBreakMinutes) &&
      obj.rewardedBreakMinutes >= 0
        ? Math.round(obj.rewardedBreakMinutes)
        : 0,
    ...(obj.earlyAwarded === true ? { earlyAwarded: true } : {}),
    questionSetId:
      typeof obj.questionSetId === 'string' && obj.questionSetId.trim()
        ? obj.questionSetId.trim()
        : null,
    questionSetName:
      typeof obj.questionSetName === 'string' ? obj.questionSetName : '',
    moduleFilter:
      typeof obj.moduleFilter === 'string' && obj.moduleFilter.trim()
        ? (obj.moduleFilter.trim() as 'all' | IC3Module)
        : 'all',
    standardBank,
    questionIds: rawQuestionIds,
  };
}

export function isBattleSubmission(
  sub: Pick<AdminTaskStatRecord, 'taskId' | 'answersSnapshot'>
): boolean {
  return isBattleTaskId(sub.taskId) || getBattleSubmissionSnapshot(sub) !== null;
}

/**
 * Chuyển kết quả phòng Thi đấu Realtime (chế độ Thi thử / exam) thành các bản ghi
 * `student_task_submissions` dùng ID xác định theo (roomId, studentId) để lưu chung
 * vào "Chi tiết Lịch sử Nộp bài" mà không bị trùng khi gọi lại lúc dọn phòng.
 */
export function buildBattleSubmissionRecordsForRoom(params: {
  room: BattleRoomState;
  schoolId: string;
  completedAt?: string;
  earlyAwardedStudentIds?: ReadonlySet<string>;
}): AdminTaskStatRecord[] {
  const { room, schoolId, earlyAwardedStudentIds } = params;
  if (!room.participants || room.participants.length === 0) return [];

  const totalQuestions = Math.max(1, room.questionIds.length);
  const completedAt =
    params.completedAt ||
    room.finishedAt ||
    room.endsAt ||
    new Date().toISOString();
  const ranked =
    room.rankedResults && room.rankedResults.length > 0
      ? room.rankedResults
      : rankBattleParticipants(
          room.participants,
          totalQuestions,
          room.configSnapshot.topRewardCount,
          room.configSnapshot.breakRewardMinutes
        );

  const standardBank = parseBattleStandardBankLabel(
    room.configSnapshot.questionSetName
  );
  const dateTag = formatTaskTitleDate(completedAt);
  const partTag = standardBank
    ? ` (${standardBank.level}-${standardBank.contentCode})`
    : '';
  const matchRound = getBattleMatchRound(room.configSnapshot);
  const taskId = buildBattleTaskId(room.id, matchRound);
  const baseTitle = room.configSnapshot.title?.trim() || 'Đấu trường lớp';
  const roundTag = matchRound > 1 ? ` (Lượt ${matchRound})` : '';
  const taskTitle = `[Thi đấu] ${baseTitle}${partTag}${roundTag}${dateTag ? ` · ${dateTag}` : ''}`;
  const minScore = suggestDefaultMinScore(totalQuestions);

  return ranked.map((r) => {
    const score = calculateIC3Score(r.correctCount, totalQuestions);
    const wasEarlyAwarded = earlyAwardedStudentIds?.has(r.studentId) === true;
    const rewardedBreakMinutes =
      r.rewardedBreakMinutes > 0
        ? r.rewardedBreakMinutes
        : wasEarlyAwarded
          ? Math.max(0, Math.round(room.configSnapshot.breakRewardMinutes || 0))
          : 0;
    const snapshot: BattleSubmissionSnapshot = {
      source: 'battle_realtime',
      quizMode: 'exam',
      roomId: room.id,
      ...(matchRound > 1 ? { matchRound } : {}),
      rank: r.rank,
      rewardedBreakMinutes,
      ...(wasEarlyAwarded ? { earlyAwarded: true } : {}),
      questionSetId: room.configSnapshot.questionSetId ?? null,
      questionSetName: room.configSnapshot.questionSetName ?? '',
      moduleFilter: room.configSnapshot.moduleFilter ?? 'all',
      standardBank,
      questionIds: room.questionIds,
    };
    return {
      id: buildBattleSubmissionId(room.id, r.studentId, matchRound),
      studentId: r.studentId,
      studentName: r.studentName,
      studentCode: r.studentCode,
      schoolId,
      classId: room.classId,
      taskId,
      taskTitle,
      score,
      correctCount: r.correctCount,
      totalCount: totalQuestions,
      durationSeconds: Math.max(0, Math.round(r.durationSeconds || 0)),
      completedAt,
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore,
      metMinScore: isPassingIC3Score(score, totalQuestions),
      answersSnapshot: snapshot,
    };
  });
}

/** Kiểm tra toàn bộ học sinh trong phòng đã hoàn thành bài thi hay chưa. */
export function areAllBattleParticipantsFinished(
  participants: Array<{ finished: boolean }>
): boolean {
  return participants.length > 0 && participants.every((p) => p.finished === true);
}

/**
 * Xác định một học sinh đã làm xong trong lúc phòng còn `playing` có **chắc chắn**
 * đạt điều kiện cộng thưởng sớm giờ giải lao hay không:
 * - Đã hoàn thành (`finished === true`)
 * - Đạt điểm tối đa (`correctCount >= totalQuestions` và `score >= totalQuestions * 10`)
 * - Xếp hạng trong nhóm thí sinh đã hoàn thành đạt điểm tối đa `<= topRewardCount`
 *   (sắp xếp theo `durationSeconds` tăng dần → `finishedAt` tăng dần → `studentId`).
 */
export function resolveBattleEarlyAwardEligibility(
  participant: BattleParticipant,
  allParticipants: BattleParticipant[],
  totalQuestions: number,
  topRewardCount: number
): {
  eligible: boolean;
  isMaxScore: boolean;
  rank: number | null;
} {
  if (totalQuestions <= 0 || !participant.finished) {
    return { eligible: false, isMaxScore: false, rank: null };
  }
  const maxScore = calculateIC3Score(totalQuestions, totalQuestions);
  const isMaxScore =
    participant.correctCount >= totalQuestions && participant.score >= maxScore;
  if (!isMaxScore || topRewardCount <= 0) {
    return { eligible: false, isMaxScore, rank: null };
  }

  const finishedMaxScorers = allParticipants
    .filter(
      (p) =>
        p.finished &&
        p.correctCount >= totalQuestions &&
        p.score >= maxScore
    )
    .sort((a, b) => {
      if (a.durationSeconds !== b.durationSeconds) {
        return a.durationSeconds - b.durationSeconds;
      }
      const finA = a.finishedAt ? Date.parse(a.finishedAt) : Number.MAX_SAFE_INTEGER;
      const finB = b.finishedAt ? Date.parse(b.finishedAt) : Number.MAX_SAFE_INTEGER;
      if (Number.isFinite(finA) && Number.isFinite(finB) && finA !== finB) {
        return finA - finB;
      }
      return a.studentId.localeCompare(b.studentId);
    });

  const idx = finishedMaxScorers.findIndex(
    (p) => p.studentId === participant.studentId
  );
  if (idx === -1) {
    return { eligible: false, isMaxScore: true, rank: null };
  }
  const rank = idx + 1;
  return {
    eligible: rank <= topRewardCount,
    isMaxScore: true,
    rank,
  };
}

/**
 * Tìm danh sách thí sinh mới đủ điều kiện **thưởng giải lao sớm** khi phòng còn đang `playing`
 * (loại trừ những em đã được thưởng trước đó qua `alreadyAwardedStudentIds`).
 */
export function findEarlyAwardEligibleParticipants(
  room: BattleRoomState,
  alreadyAwardedStudentIds?: ReadonlySet<string>
): Array<{ participant: BattleParticipant; rank: number }> {
  if (room.status !== 'playing' || room.participants.length === 0) return [];
  const totalQuestions = Math.max(0, room.questionIds.length);
  const topRewardCount = Math.max(0, room.configSnapshot.topRewardCount ?? 0);
  const breakMinutes = Math.max(0, room.configSnapshot.breakRewardMinutes ?? 0);
  if (totalQuestions <= 0 || topRewardCount <= 0 || breakMinutes <= 0) {
    return [];
  }

  const eligible: Array<{ participant: BattleParticipant; rank: number }> = [];
  for (const p of room.participants) {
    if (!p.finished) continue;
    if (alreadyAwardedStudentIds?.has(p.studentId)) continue;
    const check = resolveBattleEarlyAwardEligibility(
      p,
      room.participants,
      totalQuestions,
      topRewardCount
    );
    if (check.eligible && check.rank !== null) {
      eligible.push({ participant: p, rank: check.rank });
    }
  }
  return eligible.sort((a, b) => a.rank - b.rank);
}

/**
 * Tạo bản ghi `student_task_submissions` đánh dấu `earlyAwarded = true` khi thưởng sớm cho
 * học sinh đạt điểm tối đa trong Top X lúc phòng đang `playing` (dùng ID xác định chống cộng trùng).
 */
export function buildEarlyBattleSubmissionRecord(params: {
  room: BattleRoomState;
  participant: BattleParticipant;
  schoolId: string;
  rank: number;
  completedAt?: string;
}): AdminTaskStatRecord {
  const { room, participant, schoolId, rank } = params;
  const totalQuestions = Math.max(1, room.questionIds.length);
  const completedAt =
    params.completedAt ||
    participant.finishedAt ||
    new Date().toISOString();
  const standardBank = parseBattleStandardBankLabel(
    room.configSnapshot.questionSetName
  );
  const dateTag = formatTaskTitleDate(completedAt);
  const partTag = standardBank
    ? ` (${standardBank.level}-${standardBank.contentCode})`
    : '';
  const matchRound = getBattleMatchRound(room.configSnapshot);
  const taskId = buildBattleTaskId(room.id, matchRound);
  const baseTitle = room.configSnapshot.title?.trim() || 'Đấu trường lớp';
  const roundTag = matchRound > 1 ? ` (Lượt ${matchRound})` : '';
  const taskTitle = `[Thi đấu] ${baseTitle}${partTag}${roundTag}${dateTag ? ` · ${dateTag}` : ''}`;
  const score = calculateIC3Score(participant.correctCount, totalQuestions);
  const minScore = suggestDefaultMinScore(totalQuestions);
  const rewardedBreakMinutes = Math.max(
    0,
    Math.round(room.configSnapshot.breakRewardMinutes || 0)
  );

  const snapshot: BattleSubmissionSnapshot = {
    source: 'battle_realtime',
    quizMode: 'exam',
    roomId: room.id,
    ...(matchRound > 1 ? { matchRound } : {}),
    rank,
    rewardedBreakMinutes,
    earlyAwarded: true,
    questionSetId: room.configSnapshot.questionSetId ?? null,
    questionSetName: room.configSnapshot.questionSetName ?? '',
    moduleFilter: room.configSnapshot.moduleFilter ?? 'all',
    standardBank,
    questionIds: room.questionIds,
  };

  return {
    id: buildBattleSubmissionId(room.id, participant.studentId, matchRound),
    studentId: participant.studentId,
    studentName: participant.studentName,
    studentCode: participant.studentCode,
    schoolId,
    classId: room.classId,
    taskId,
    taskTitle,
    score,
    correctCount: participant.correctCount,
    totalCount: totalQuestions,
    durationSeconds: Math.max(0, Math.round(participant.durationSeconds || 0)),
    completedAt,
    attemptNumber: 1,
    requiredAttempts: 1,
    minScore,
    metMinScore: isPassingIC3Score(score, totalQuestions),
    answersSnapshot: snapshot,
  };
}

/**
 * Tạo các nhiệm vụ "Thi thử" (exam) ảo từ kết quả Thi đấu Realtime dùng Bộ đề chuẩn
 * (loại trừ TỔNG HỢP & bộ đề GV tự tạo) để tích hợp tự động vào bảng Điểm & Xếp loại.
 */
export function extractBattleExamTasksForGradebook(
  classId: string,
  submissions: AdminTaskStatRecord[],
  existingTasks: ClassTaskItem[] = []
): ClassTaskItem[] {
  if (!classId || submissions.length === 0) return [];
  const existingIds = new Set(existingTasks.map((t) => t.id));
  const grouped = new Map<
    string,
    {
      taskId: string;
      title: string;
      completedAt: string;
      snapshot: BattleSubmissionSnapshot;
      totalCount: number;
    }
  >();

  for (const sub of submissions) {
    if (sub.classId !== classId) continue;
    if (existingIds.has(sub.taskId)) continue;
    const snapshot = getBattleSubmissionSnapshot(sub);
    if (!snapshot || !snapshot.standardBank) continue;
    if (
      isCompositeOrAggregatePartCode(
        snapshot.standardBank.category,
        snapshot.standardBank.contentCode
      )
    ) {
      continue;
    }

    const prev = grouped.get(sub.taskId);
    if (!prev) {
      grouped.set(sub.taskId, {
        taskId: sub.taskId,
        title: sub.taskTitle || 'Thi đấu Realtime',
        completedAt: sub.completedAt || '',
        snapshot,
        totalCount: Math.max(1, sub.totalCount || snapshot.questionIds.length || 1),
      });
    } else if (
      sub.completedAt &&
      (!prev.completedAt || sub.completedAt < prev.completedAt)
    ) {
      prev.completedAt = sub.completedAt;
    }
  }

  if (grouped.size === 0) return [];

  const maxExistingOrderIndex = existingTasks.reduce(
    (max, t, idx) =>
      Math.max(
        max,
        typeof t.orderIndex === 'number' && Number.isFinite(t.orderIndex)
          ? t.orderIndex
          : idx + 1
      ),
    0
  );

  const sortedEntries = Array.from(grouped.values()).sort((a, b) =>
    a.completedAt.localeCompare(b.completedAt)
  );

  return sortedEntries.map((entry, idx) => {
    const std = entry.snapshot.standardBank!;
    const questionIds =
      entry.snapshot.questionIds.length > 0
        ? entry.snapshot.questionIds
        : Array.from({ length: entry.totalCount }, (_, i) => `battle_q_${i + 1}`);
    return {
      id: entry.taskId,
      classId,
      orderIndex: maxExistingOrderIndex + idx + 1,
      title: entry.title,
      description: 'Kết quả từ phòng Thi đấu Realtime (Bộ đề chuẩn · Chế độ Thi thử).',
      level: std.level,
      category: std.category,
      contentCode: std.contentCode,
      moduleFilter: entry.snapshot.moduleFilter,
      quizMode: 'exam',
      questionIds,
      estimatedMinutes: 5,
      requiredAttempts: 1,
      minScore: suggestDefaultMinScore(questionIds.length),
    };
  });
}

export interface BattleHistoryRow {
  submissionId: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  rank: number;
  correctCount: number;
  totalCount: number;
  score: number;
  durationSeconds: number;
  rewardedBreakMinutes: number;
  metMinScore: boolean;
  minScore: number;
}

export interface BattleHistoryEntry {
  taskId: string;
  roomId: string;
  title: string;
  completedAt: string;
  questionSetName: string;
  standardBank: {
    level: string;
    category: string;
    contentCode: string;
  } | null;
  countsTowardGradebook: boolean;
  participantCount: number;
  rows: BattleHistoryRow[];
}

/**
 * Gom nhóm các lượt nộp Thi đấu Realtime (lưu chung trong `student_task_submissions`)
 * thành danh sách từng trận đấu sắp xếp mới nhất trước để hiển thị ngay trong tab Thi đấu Realtime.
 */
export function groupBattleSubmissionHistory(
  classId: string,
  submissions: AdminTaskStatRecord[],
  students: StudentProfile[] = []
): BattleHistoryEntry[] {
  if (!classId || submissions.length === 0) return [];
  const studentMap = new Map(students.map((s) => [s.id, s]));
  const grouped = new Map<
    string,
    {
      taskId: string;
      roomId: string;
      title: string;
      completedAt: string;
      questionSetName: string;
      standardBank: BattleHistoryEntry['standardBank'];
      rows: BattleHistoryRow[];
    }
  >();

  for (const sub of submissions) {
    if (sub.classId !== classId) continue;
    if (!isBattleSubmission(sub)) continue;
    const snap = getBattleSubmissionSnapshot(sub);
    const st = studentMap.get(sub.studentId);
    const displayName =
      (st ? resolveStudentNameParts(st).fullName : resolveStudentNameParts({ fullName: sub.studentName }).fullName) ||
      sub.studentName;
    const displayCode = (st?.studentCode || sub.studentCode || '').trim();

    const row: BattleHistoryRow = {
      submissionId: sub.id,
      studentId: sub.studentId,
      studentName: displayName,
      studentCode: displayCode,
      rank: snap?.rank ?? 0,
      correctCount: sub.correctCount,
      totalCount: sub.totalCount,
      score: sub.score,
      durationSeconds: sub.durationSeconds,
      rewardedBreakMinutes: snap?.rewardedBreakMinutes ?? 0,
      metMinScore: sub.metMinScore,
      minScore: sub.minScore,
    };

    const existing = grouped.get(sub.taskId);
    if (!existing) {
      grouped.set(sub.taskId, {
        taskId: sub.taskId,
        roomId:
          snap?.roomId ||
          (isBattleTaskId(sub.taskId)
            ? sub.taskId.slice(BATTLE_SUBMISSION_TASK_PREFIX.length)
            : sub.taskId),
        title: sub.taskTitle || 'Thi đấu Realtime',
        completedAt: sub.completedAt || '',
        questionSetName: snap?.questionSetName ?? '',
        standardBank: snap?.standardBank ?? null,
        rows: [row],
      });
    } else {
      existing.rows.push(row);
      if (sub.completedAt && sub.completedAt > existing.completedAt) {
        existing.completedAt = sub.completedAt;
      }
      if (!existing.standardBank && snap?.standardBank) {
        existing.standardBank = snap.standardBank;
      }
      if (!existing.questionSetName && snap?.questionSetName) {
        existing.questionSetName = snap.questionSetName;
      }
    }
  }

  return Array.from(grouped.values())
    .map((entry) => {
      const sortedRows = [...entry.rows]
        .sort((a, b) => {
          if (a.rank > 0 && b.rank > 0 && a.rank !== b.rank) {
            return a.rank - b.rank;
          }
          if (b.score !== a.score) return b.score - a.score;
          if (a.durationSeconds !== b.durationSeconds) {
            return a.durationSeconds - b.durationSeconds;
          }
          return b.correctCount - a.correctCount;
        })
        .map((r, idx) => ({
          ...r,
          rank: r.rank > 0 ? r.rank : idx + 1,
        }));

      const countsTowardGradebook = Boolean(
        entry.standardBank &&
          !isCompositeOrAggregatePartCode(
            entry.standardBank.category,
            entry.standardBank.contentCode
          )
      );

      return {
        taskId: entry.taskId,
        roomId: entry.roomId,
        title: entry.title,
        completedAt: entry.completedAt,
        questionSetName: entry.questionSetName,
        standardBank: entry.standardBank,
        countsTowardGradebook,
        participantCount: sortedRows.length,
        rows: sortedRows,
      };
    })
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
}

export interface LiveActivitySnapshot {
  serverNow: string;
  submissions: AdminTaskStatRecord[];
  breakStates: StudentBreakState[];
  battleConfigs?: ClassBattleConfig[];
  battleRooms?: BattleRoomState[];
}

/**
 * Hợp nhất dữ liệu Realtime (/api/live-activity) vào state Admin mà không làm mất
 * tham chiếu hoặc thao tác đang nhập ở các phân hệ khác.
 * Chỉ ghi đè `battleConfigs` / `battleRooms` khi máy chủ trả về (tài khoản `master`).
 */
export function mergeLiveActivityIntoDatabase<
  T extends {
    serverNow?: string;
    submissions: AdminTaskStatRecord[];
    breakStates: StudentBreakState[];
    battleConfigs: ClassBattleConfig[];
    battleRooms: BattleRoomState[];
  }
>(prev: T | null, live: LiveActivitySnapshot): T | null {
  if (!prev) return prev;
  return {
    ...prev,
    serverNow: live.serverNow,
    submissions: live.submissions,
    breakStates: live.breakStates,
    ...(live.battleConfigs !== undefined
      ? { battleConfigs: live.battleConfigs }
      : {}),
    ...(live.battleRooms !== undefined
      ? { battleRooms: live.battleRooms }
      : {}),
  };
}
