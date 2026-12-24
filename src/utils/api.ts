import type {
  AdminDatabase,
  AdminRole,
  AdminTaskStatRecord,
  AdminTeacher,
  BattleRoomState,
  ClassBattleConfig,
  ClassTaskConfig,
  IC3Level,
  IC3Module,
  IC3ModuleRecord,
  KnowledgeCategory,
  KnowledgeCategoryRecord,
  KnowledgePart,
  Question,
  QuestionSet,
  QuestionType,
  School,
  SchoolClass,
  StudentBreakState,
  StudentProfile,
  StudentRank,
  TeacherAccountStatus,
} from '../types/ic3';
import type { NormalizedParsedQuestion } from './ic3Rules';

import { getSavedSupabaseSettings } from './supabaseClient';

export type SafeTeacher = Omit<AdminTeacher, 'password'>;

export interface SupabaseSyncStatus {
  configured: boolean;
  ok: boolean;
  error?: string;
  count?: number;
}

export interface SupabaseConfigInput {
  url?: string;
  anonKey?: string;
}

export interface ServerHealthStatus {
  ok: boolean;
  timestamp: string;
  persistence: 'supabase' | 'local';
  supabaseConfigured: boolean;
  envConfigured: boolean;
}

function toSupabaseBody(config?: SupabaseConfigInput) {
  if (!config?.url?.trim() || !config?.anonKey?.trim()) return {};
  return {
    supabaseUrl: config.url.trim(),
    supabaseAnonKey: config.anonKey.trim(),
  };
}

let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const authHeaders: Record<string, string> = memoryAuthToken
    ? { Authorization: `Bearer ${memoryAuthToken}` }
    : {};
  const savedSb = getSavedSupabaseSettings();
  const sbHeaders: Record<string, string> =
    savedSb.url.trim() && savedSb.anonKey.trim()
      ? {
          'X-Supabase-Url': savedSb.url.trim(),
          'X-Supabase-Anon-Key': savedSb.anonKey.trim(),
        }
      : {};
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...authHeaders,
      ...sbHeaders,
      ...(options?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) {
      memoryAuthToken = null;
    }
    throw new ApiError(
      data.error || `Lỗi máy chủ (${res.status})`,
      res.status
    );
  }
  return data as T;
}

export const api = {
  health() {
    return request<ServerHealthStatus>('/api/health');
  },

  testSupabase(supabaseConfig?: SupabaseConfigInput) {
    return request<{
      ok: boolean;
      message: string;
      latencyMs?: number;
      tablesChecked: number;
      readyTables: number;
      tableChecks: Array<{
        table: string;
        label: string;
        ok: boolean;
        remoteCount: number | null;
        localCount: number | null;
        error?: string;
      }>;
    }>('/api/supabase/test', {
      method: 'POST',
      body: JSON.stringify(toSupabaseBody(supabaseConfig)),
    });
  },

  fetchSupabaseSample(supabaseConfig?: SupabaseConfigInput) {
    return request<{
      ok: boolean;
      message: string;
      parts: Array<{
        id: string;
        level: string;
        category: string;
        code: string;
        title: string;
      }>;
      questions: Array<{
        id: string;
        level: string;
        category: string;
        content_code: string;
        topic_order: number;
        type: string;
        prompt: string;
      }>;
    }>('/api/supabase/sample', {
      method: 'POST',
      body: JSON.stringify(toSupabaseBody(supabaseConfig)),
    });
  },

  seedDatabaseToSupabase(
    options?: { useSeedSample?: boolean },
    supabaseConfig?: SupabaseConfigInput
  ) {
    return request<{
      ok: boolean;
      message: string;
      report?: {
        ok: boolean;
        message: string;
        latencyMs?: number;
        tablesChecked: number;
        readyTables: number;
        tableChecks: Array<{
          table: string;
          label: string;
          ok: boolean;
          remoteCount: number | null;
          localCount: number | null;
          error?: string;
        }>;
      };
    }>('/api/supabase/seed', {
      method: 'POST',
      body: JSON.stringify({
        useSeedSample: Boolean(options?.useSeedSample),
        ...toSupabaseBody(supabaseConfig),
      }),
    });
  },

  uploadHotspotImage(payload: {
    base64DataUrl: string;
    fileName?: string;
    mimeType?: string;
  }) {
    return request<{ ok: boolean; url?: string; message?: string }>(
      '/api/storage/hotspot-upload',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  deleteHotspotImages(payload: {
    urls?: string[];
    paths?: string[];
    excludeQuestionId?: string;
  }) {
    return request<{
      ok: boolean;
      deletedCount: number;
      deletedPaths: string[];
      skippedCount: number;
    }>('/api/storage/hotspot-delete', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  restoreSession() {
    return request<{
      authenticated: boolean;
      teacher: SafeTeacher | null;
      authSource?: 'supabase' | 'local';
    }>('/api/auth/session');
  },

  async login(
    email: string,
    password: string,
    supabaseConfig?: SupabaseConfigInput
  ) {
    const result = await request<{
      teacher: SafeTeacher;
      token: string;
      authSource?: 'supabase' | 'local';
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        ...toSupabaseBody(supabaseConfig),
      }),
    });
    setAuthToken(result.token);
    return result;
  },

  async logout() {
    try {
      await request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    } catch {
      // Vẫn xóa trạng thái cục bộ ngay cả khi phiên trên máy chủ đã hết hạn
    } finally {
      setAuthToken(null);
    }
  },

  bootstrap() {
    return request<Omit<AdminDatabase, 'teachers'> & { teachers: SafeTeacher[] }>(
      '/api/bootstrap'
    );
  },

  createTeacher(
    payload: {
      fullName: string;
      email: string;
      password: string;
      role: AdminRole;
      status?: TeacherAccountStatus;
    },
    supabaseConfig?: SupabaseConfigInput
  ) {
    return request<SafeTeacher & { supabaseSync?: SupabaseSyncStatus }>(
      '/api/teachers',
      {
        method: 'POST',
        body: JSON.stringify({ ...payload, ...toSupabaseBody(supabaseConfig) }),
      }
    );
  },

  updateTeacher(
    userId: string,
    payload: {
      fullName?: string;
      email?: string;
      password?: string;
      role?: AdminRole;
      status?: TeacherAccountStatus;
    },
    supabaseConfig?: SupabaseConfigInput
  ) {
    return request<SafeTeacher & { supabaseSync?: SupabaseSyncStatus }>(
      `/api/teachers/${userId}`,
      {
        method: 'PUT',
        body: JSON.stringify({ ...payload, ...toSupabaseBody(supabaseConfig) }),
      }
    );
  },

  deleteTeacher(userId: string, supabaseConfig?: SupabaseConfigInput) {
    return request<{ ok: boolean; supabaseSync?: SupabaseSyncStatus }>(
      `/api/teachers/${userId}`,
      {
        method: 'DELETE',
        body: JSON.stringify(toSupabaseBody(supabaseConfig)),
      }
    );
  },

  syncTeachersToSupabase(supabaseConfig?: SupabaseConfigInput) {
    return request<{ ok: boolean; count: number; message: string }>(
      '/api/teachers/sync-supabase',
      {
        method: 'POST',
        body: JSON.stringify(toSupabaseBody(supabaseConfig)),
      }
    );
  },

  pullTeachersFromSupabase(supabaseConfig?: SupabaseConfigInput) {
    return request<{
      ok: boolean;
      addedCount: number;
      updatedCount: number;
      total: number;
      teachers: SafeTeacher[];
      message: string;
    }>('/api/teachers/pull-supabase', {
      method: 'POST',
      body: JSON.stringify(toSupabaseBody(supabaseConfig)),
    });
  },

  createSchool(payload: { name: string; district: string }) {
    return request<School>('/api/schools', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateSchool(id: string, payload: { name: string; district: string }) {
    return request<School>(`/api/schools/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteSchool(id: string) {
    return request<{ ok: boolean }>(`/api/schools/${id}`, {
      method: 'DELETE',
    });
  },

  createClass(payload: {
    schoolId: string;
    name: string;
    grade: string;
    primaryLevels?: IC3Level[];
  }) {
    return request<SchoolClass>('/api/classes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateClass(
    id: string,
    payload: { name?: string; grade?: string; primaryLevels?: IC3Level[] }
  ) {
    return request<SchoolClass>(`/api/classes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteClass(id: string) {
    return request<{ ok: boolean }>(`/api/classes/${id}`, {
      method: 'DELETE',
    });
  },

  batchImportClasses(
    schoolId: string,
    rows: Array<{ name: string; grade: string }>
  ) {
    return request<{ created: SchoolClass[]; skipped: string[] }>(
      '/api/classes/batch',
      {
        method: 'POST',
        body: JSON.stringify({ schoolId, rows }),
      }
    );
  },

  createStudent(payload: {
    classId: string;
    lastName?: string;
    firstName?: string;
    fullName?: string;
    studentCode: string;
    alwaysBreakReady?: boolean;
    studentRank?: StudentRank | null;
  }) {
    return request<StudentProfile>('/api/students', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  batchImportStudents(
    classId: string,
    rows: Array<{
      lastName?: string;
      firstName?: string;
      fullName?: string;
      studentCode?: string;
    }>
  ) {
    return request<{ created: StudentProfile[]; skipped: string[] }>(
      '/api/students/batch',
      {
        method: 'POST',
        body: JSON.stringify({ classId, rows }),
      }
    );
  },

  updateStudent(
    id: string,
    payload: Partial<
      Pick<
        StudentProfile,
        | 'lastName'
        | 'firstName'
        | 'fullName'
        | 'studentCode'
        | 'alwaysBreakReady'
        | 'studentRank'
      >
    >
  ) {
    return request<StudentProfile>(`/api/students/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  syncClassStudentRanks(
    classId: string,
    entries: Array<{ studentId: string; studentRank: StudentRank | null }>
  ) {
    return request<{ ok: boolean; updatedCount: number }>(
      `/api/classes/${classId}/sync-student-ranks`,
      {
        method: 'POST',
        body: JSON.stringify({ entries }),
      }
    );
  },

  deleteStudent(id: string) {
    return request<{ ok: boolean }>(`/api/students/${id}`, {
      method: 'DELETE',
    });
  },

  batchDeleteStudents(ids: string[]) {
    return request<{ ok: boolean; deletedCount: number }>(
      '/api/students/batch-delete',
      {
        method: 'POST',
        body: JSON.stringify({ ids }),
      }
    );
  },

  resetStudentPassword(id: string) {
    return request<StudentProfile>(`/api/students/${id}/reset-password`, {
      method: 'POST',
    });
  },

  resetClassPasswords(classId: string, studentIds?: string[]) {
    return request<{ ok: boolean; count: number }>(
      `/api/classes/${classId}/reset-passwords`,
      {
        method: 'POST',
        body: JSON.stringify(
          Array.isArray(studentIds) ? { studentIds } : {}
        ),
      }
    );
  },

  createModule(
    payload: Omit<IC3ModuleRecord, 'id' | 'orderIndex' | 'isEnabled'> & {
      isEnabled?: boolean;
    }
  ) {
    return request<IC3ModuleRecord>('/api/modules', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateModule(
    id: string,
    payload: Partial<
      Pick<IC3ModuleRecord, 'level' | 'title' | 'description' | 'isEnabled'>
    >
  ) {
    return request<IC3ModuleRecord>(`/api/modules/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteModule(id: string) {
    return request<{ ok: boolean }>(`/api/modules/${id}`, {
      method: 'DELETE',
    });
  },

  createKnowledgeCategory(
    payload: Omit<KnowledgeCategoryRecord, 'id' | 'orderIndex' | 'isEnabled'> & {
      isEnabled?: boolean;
    }
  ) {
    return request<KnowledgeCategoryRecord>('/api/knowledge-categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateKnowledgeCategory(
    id: string,
    payload: Partial<
      Pick<KnowledgeCategoryRecord, 'title' | 'description' | 'isEnabled'>
    >
  ) {
    return request<KnowledgeCategoryRecord>(`/api/knowledge-categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteKnowledgeCategory(id: string) {
    return request<{ ok: boolean }>(`/api/knowledge-categories/${id}`, {
      method: 'DELETE',
    });
  },

  createKnowledgePart(
    payload: Omit<KnowledgePart, 'id' | 'orderIndex' | 'isEnabled'> & {
      isEnabled?: boolean;
    }
  ) {
    return request<KnowledgePart>('/api/knowledge-parts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateKnowledgePart(
    id: string,
    payload: Partial<Pick<KnowledgePart, 'title' | 'description' | 'isEnabled'>>
  ) {
    return request<KnowledgePart>(`/api/knowledge-parts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteKnowledgePart(id: string) {
    return request<{ ok: boolean }>(`/api/knowledge-parts/${id}`, {
      method: 'DELETE',
    });
  },

  batchToggleKnowledgePartsReadiness(payload: {
    module: IC3Module;
    level?: IC3Level;
    category: KnowledgeCategory;
    isEnabled: boolean;
    virtualParts?: Array<{
      code: string;
      title?: string;
      description?: string;
    }>;
  }) {
    return request<{
      ok: boolean;
      updatedCount: number;
      isEnabled: boolean;
      parts: KnowledgePart[];
    }>('/api/knowledge-parts/batch-readiness', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  createQuestion(payload: Omit<Question, 'id' | 'createdAt' | 'updatedAt'>) {
    return request<Question>('/api/questions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  reorderQuestions(updates: Array<{ id: string; topicOrder: number }>) {
    return request<{ ok: boolean }>('/api/questions/reorder', {
      method: 'POST',
      body: JSON.stringify({ updates }),
    });
  },

  updateQuestion(id: string, payload: Partial<Question>) {
    return request<Question>(`/api/questions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteQuestion(id: string) {
    return request<{ ok: boolean }>(`/api/questions/${id}`, {
      method: 'DELETE',
    });
  },

  batchDeleteQuestions(ids: string[]) {
    return request<{ ok: boolean; deletedCount: number }>('/api/questions/batch-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    });
  },

  parseQuestionFromImage(payload: {
    imageBase64DataUrl: string;
    provider?: 'groq' | 'gemini';
    suggestAnswers?: boolean;
    hintType?: QuestionType;
    contextInfo?: {
      level?: string;
      category?: string;
      contentCode?: string;
    };
  }) {
    return request<{
      ok: boolean;
      parsed: NormalizedParsedQuestion;
      model: string;
      provider: 'groq' | 'gemini';
    }>('/api/questions/parse-from-image', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  createQuestionSet(
    payload: Omit<QuestionSet, 'id' | 'createdAt' | 'updatedAt'>
  ) {
    return request<QuestionSet>('/api/question-sets', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateQuestionSet(id: string, payload: Partial<QuestionSet>) {
    return request<QuestionSet>(`/api/question-sets/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteQuestionSet(id: string) {
    return request<{ ok: boolean }>(`/api/question-sets/${id}`, {
      method: 'DELETE',
    });
  },

  importQuestionBankFromRemote(payload: {
    modules?: IC3ModuleRecord[];
    knowledgeCategories?: KnowledgeCategoryRecord[];
    knowledgeParts: KnowledgePart[];
    questions: Question[];
    questionSets?: QuestionSet[];
    mode?: 'merge' | 'replace';
  }) {
    return request<{
      ok: boolean;
      counts: {
        modules: number;
        knowledgeCategories: number;
        knowledgeParts: number;
        questions: number;
        questionSets: number;
      };
    }>('/api/question-bank/import-remote', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  saveClassTaskConfig(classId: string, payload: ClassTaskConfig) {
    return request<ClassTaskConfig>(`/api/class-tasks/${classId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteSubmission(id: string) {
    return request<{ ok: boolean }>(
      `/api/submissions/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    );
  },

  batchDeleteSubmissions(ids: string[]) {
    return request<{ ok: boolean; deletedCount: number }>(
      '/api/submissions/batch-delete',
      {
        method: 'POST',
        body: JSON.stringify({ ids }),
      }
    );
  },

  resetClassBreakTimes(classId: string, studentIds?: string[]) {
    return request<{
      ok: boolean;
      resetCount: number;
      updatedCount: number;
      targetedCount: number;
      skippedDemoCount: number;
      serverNow: string;
    }>(`/api/classes/${classId}/reset-break-times`, {
      method: 'POST',
      body: JSON.stringify(studentIds ? { studentIds } : {}),
    });
  },

  saveBattleConfig(classId: string, payload: ClassBattleConfig) {
    return request<ClassBattleConfig>(`/api/battle-configs/${classId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  createBattleRoom(classId: string) {
    return request<BattleRoomState>('/api/battle-rooms', {
      method: 'POST',
      body: JSON.stringify({ classId }),
    });
  },

  joinBattleRoom(roomId: string, studentId: string) {
    return request<BattleRoomState>(`/api/battle-rooms/${roomId}/join`, {
      method: 'POST',
      body: JSON.stringify({ studentId }),
    });
  },

  startBattleRoom(roomId: string) {
    return request<BattleRoomState>(`/api/battle-rooms/${roomId}/start`, {
      method: 'POST',
    });
  },

  simulateBattleStep(roomId: string) {
    return request<BattleRoomState>(`/api/battle-rooms/${roomId}/simulate-step`, {
      method: 'POST',
    });
  },

  evaluateBattleRoom(roomId: string) {
    return request<{
      room: BattleRoomState;
      didAutoFinish: boolean;
      earlyAwardedStudentIds: string[];
    }>(`/api/battle-rooms/${encodeURIComponent(roomId)}/evaluate`, {
      method: 'POST',
    });
  },

  finishBattleRoom(roomId: string) {
    return request<BattleRoomState>(`/api/battle-rooms/${roomId}/finish`, {
      method: 'POST',
    });
  },

  resetBattleRoom(roomId: string) {
    return request<BattleRoomState>(`/api/battle-rooms/${roomId}/reset`, {
      method: 'POST',
    });
  },

  deleteBattleRoom(roomId: string) {
    return request<{ ok: boolean; deletedId: string }>(
      `/api/battle-rooms/${roomId}`,
      { method: 'DELETE' }
    );
  },

  removeBattleParticipant(
    roomId: string,
    studentId: string,
    reason?: 'disconnected' | 'manual'
  ) {
    const query =
      reason === 'disconnected' ? '?reason=disconnected' : '';
    return request<{
      ok: boolean;
      roomId: string;
      studentId: string;
      removed: boolean;
    }>(
      `/api/battle-rooms/${encodeURIComponent(roomId)}/participants/${encodeURIComponent(studentId)}${query}`,
      { method: 'DELETE' }
    );
  },

  cleanupExpiredBattleRooms() {
    return request<{
      deletedIds: string[];
      deletedCount: number;
      autoFinishedIds?: string[];
      autoFinishedCount?: number;
    }>('/api/battle-rooms/cleanup', { method: 'POST' });
  },

  getSupabaseRealtimeConfig() {
    return request<{ configured: boolean; url: string; anonKey: string }>(
      '/api/supabase/realtime-config'
    );
  },

  getLiveActivity() {
    return request<{
      serverNow: string;
      submissions: AdminTaskStatRecord[];
      breakStates: StudentBreakState[];
      battleConfigs?: ClassBattleConfig[];
      battleRooms?: BattleRoomState[];
    }>('/api/live-activity');
  },
};
