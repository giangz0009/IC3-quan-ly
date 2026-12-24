import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AdminDatabase, BattleRoomState, ClassTaskConfig } from '../src/types/ic3';
import type { SafeTeacher } from '../src/utils/api';

let server: http.Server;
let baseUrl = '';
let masterToken = '';
let lv2Token = '';
let lv1Token = '';

const tmpDbDir = path.join(os.tmpdir(), 'ic3_admin_data');

async function apiFetch<T>(
  route: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers ?? {}),
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  const data = (text ? JSON.parse(text) : {}) as T;
  return { status: res.status, data };
}

before(async () => {
  // Isolate local store into os.tmpdir() (simulating Vercel serverless FS) and clear remote env vars
  process.env.VERCEL = '1';
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_ANON_KEY;
  delete process.env.VITE_SUPABASE_URL;
  delete process.env.VITE_SUPABASE_ANON_KEY;
  if (fs.existsSync(tmpDbDir)) {
    fs.rmSync(tmpDbDir, { recursive: true, force: true });
  }

  const { createApp } = await import('./app');
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      assert(addr && typeof addr !== 'string');
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  const masterLogin = await apiFetch<{ token: string; teacher: SafeTeacher }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: { email: 'admin@ic3master.edu.vn', password: 'admin123' },
    }
  );
  assert.equal(masterLogin.status, 200);
  assert(masterLogin.data.token);
  masterToken = masterLogin.data.token;

  const lv2Login = await apiFetch<{ token: string; teacher: SafeTeacher }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: { email: 'chuyenmon.lv2@ic3master.edu.vn', password: 'teacher123' },
    }
  );
  assert.equal(lv2Login.status, 200);
  assert(lv2Login.data.token);
  lv2Token = lv2Login.data.token;

  const lv1Login = await apiFetch<{ token: string; teacher: SafeTeacher }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: { email: 'giangday.lv1@ic3master.edu.vn', password: 'teacher123' },
    }
  );
  assert.equal(lv1Login.status, 200);
  assert(lv1Login.data.token);
  lv1Token = lv1Login.data.token;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  if (fs.existsSync(tmpDbDir)) {
    fs.rmSync(tmpDbDir, { recursive: true, force: true });
  }
});

test('health endpoint reports serverless/local persistence state cleanly', async () => {
  const { status, data } = await apiFetch<{
    ok: boolean;
    envConfigured: boolean;
    supabaseConfigured: boolean;
    persistence: string;
  }>('/api/health');
  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.envConfigured, false);
  assert.equal(data.supabaseConfigured, false);
  assert.equal(data.persistence, 'local');
});

test('authentication guards reject unauthenticated and invalid logins', async () => {
  const unauth = await apiFetch<{ error: string }>('/api/bootstrap');
  assert.equal(unauth.status, 401);

  const wrongPw = await apiFetch<{ error: string }>('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@ic3master.edu.vn', password: 'wrong-password' },
  });
  assert.equal(wrongPw.status, 401);
});

test('bootstrap scopes teachers to lv2/master (no hashes) and enforces LV1 read-only & LV2 view-only teachers', async () => {
  const masterRes = await apiFetch<
    Omit<AdminDatabase, 'teachers'> & {
      teachers: Array<SafeTeacher & { password?: string }>;
    }
  >('/api/bootstrap', { token: masterToken });
  assert.equal(masterRes.status, 200);
  assert(masterRes.data.teachers.length >= 3);
  for (const t of masterRes.data.teachers) {
    assert.equal(t.password, undefined);
  }

  const lv2Res = await apiFetch<
    Omit<AdminDatabase, 'teachers'> & {
      teachers: Array<SafeTeacher & { password?: string }>;
    }
  >('/api/bootstrap', { token: lv2Token });
  assert.equal(lv2Res.status, 200);
  assert(lv2Res.data.teachers.length >= 3);
  for (const t of lv2Res.data.teachers) {
    assert.equal(t.password, undefined);
  }

  const lv1Res = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: lv1Token,
  });
  assert.equal(lv1Res.status, 200);
  assert.equal(lv1Res.data.teachers.length, 0);

  // LV1 is strictly read-only across all mutation routes
  const lv1School = await apiFetch<{ error: string }>('/api/schools', {
    method: 'POST',
    token: lv1Token,
    body: { name: 'Forbidden School', district: 'Q1' },
  });
  assert.equal(lv1School.status, 403);

  const firstClass = lv1Res.data.classes[0];
  const firstStudent = lv1Res.data.students[0];
  assert(firstClass && firstStudent);

  const lv1Class = await apiFetch<{ error: string }>('/api/classes', {
    method: 'POST',
    token: lv1Token,
    body: { schoolId: firstClass.schoolId, name: '6Z9', grade: 'Khối 6' },
  });
  assert.equal(lv1Class.status, 403);

  const lv1Student = await apiFetch<{ error: string }>('/api/students', {
    method: 'POST',
    token: lv1Token,
    body: { classId: firstClass.id, lastName: 'Nguyễn', firstName: 'Test' },
  });
  assert.equal(lv1Student.status, 403);

  const lv1ResetBreak = await apiFetch<{ error: string }>(
    `/api/classes/${firstClass.id}/reset-break-times`,
    { method: 'POST', token: lv1Token, body: {} }
  );
  assert.equal(lv1ResetBreak.status, 403);

  const lv1Tasks = await apiFetch<{ error: string }>(
    `/api/class-tasks/${firstClass.id}`,
    {
      method: 'PUT',
      token: lv1Token,
      body: { assignmentTitle: 'Blocked', teacherName: 'LV1', breakRewardMinutes: 10, tasks: [] },
    }
  );
  assert.equal(lv1Tasks.status, 403);

  const lv1Submit = await apiFetch<{ error: string }>('/api/submissions', {
    method: 'POST',
    token: lv1Token,
    body: { studentId: firstStudent.id, taskId: 't1', correctCount: 1, totalCount: 1 },
  });
  assert.equal(lv1Submit.status, 403);

  const lv1Module = await apiFetch<{ error: string }>('/api/modules', {
    method: 'POST',
    token: lv1Token,
    body: { code: 'mod_forbidden', level: 'LV1', title: 'Test' },
  });
  assert.equal(lv1Module.status, 403);

  const lv1Supabase = await apiFetch<{ error: string }>('/api/supabase/test', {
    method: 'POST',
    token: lv1Token,
  });
  assert.equal(lv1Supabase.status, 403);

  const lv1Teacher = await apiFetch<{ error: string }>('/api/teachers', {
    method: 'POST',
    token: lv1Token,
    body: { fullName: 'X', email: 'x@ic3.vn', password: '123', role: 'teacher_lv1' },
  });
  assert.equal(lv1Teacher.status, 403);

  // LV2 has academic CRUD & view-only teachers, but CANNOT manage teachers, Supabase, or Realtime Battle
  const lv2TeacherCreate = await apiFetch<{ error: string }>('/api/teachers', {
    method: 'POST',
    token: lv2Token,
    body: { fullName: 'X', email: 'x@ic3.vn', password: '123', role: 'teacher_lv1' },
  });
  assert.equal(lv2TeacherCreate.status, 403);

  const lv2TeacherUpdate = await apiFetch<{ error: string }>(
    `/api/teachers/${masterRes.data.teachers[0].userId}`,
    {
      method: 'PUT',
      token: lv2Token,
      body: { fullName: 'Hack Name' },
    }
  );
  assert.equal(lv2TeacherUpdate.status, 403);

  const lv2TeacherDelete = await apiFetch<{ error: string }>(
    `/api/teachers/${masterRes.data.teachers[0].userId}`,
    {
      method: 'DELETE',
      token: lv2Token,
    }
  );
  assert.equal(lv2TeacherDelete.status, 403);

  const lv2TeacherSync = await apiFetch<{ error: string }>('/api/teachers/sync-supabase', {
    method: 'POST',
    token: lv2Token,
  });
  assert.equal(lv2TeacherSync.status, 403);

  const lv2TeacherPull = await apiFetch<{ error: string }>('/api/teachers/pull-supabase', {
    method: 'POST',
    token: lv2Token,
  });
  assert.equal(lv2TeacherPull.status, 403);

  const lv2SupabaseTest = await apiFetch<{ error: string }>('/api/supabase/test', {
    method: 'POST',
    token: lv2Token,
  });
  assert.equal(lv2SupabaseTest.status, 403);

  const lv2SupabaseSample = await apiFetch<{ error: string }>('/api/supabase/sample', {
    method: 'POST',
    token: lv2Token,
  });
  assert.equal(lv2SupabaseSample.status, 403);

  const lv2SupabaseSeed = await apiFetch<{ error: string }>('/api/supabase/seed', {
    method: 'POST',
    token: lv2Token,
  });
  assert.equal(lv2SupabaseSeed.status, 403);

  const lv2BattleCfg = await apiFetch<{ error: string }>(
    `/api/battle-configs/${firstClass.id}`,
    {
      method: 'PUT',
      token: lv2Token,
      body: { isEnabled: true, title: 'Blocked', questionSetId: 'qs1' },
    }
  );
  assert.equal(lv2BattleCfg.status, 403);

  const lv2BattleCreate = await apiFetch<{ error: string }>('/api/battle-rooms', {
    method: 'POST',
    token: lv2Token,
    body: { classId: firstClass.id },
  });
  assert.equal(lv2BattleCreate.status, 403);

  const lv2BattleJoin = await apiFetch<{ error: string }>('/api/battle-rooms/room-1/join', {
    method: 'POST',
    token: lv2Token,
    body: { studentId: firstStudent.id },
  });
  assert.equal(lv2BattleJoin.status, 403);

  const lv2BattleStart = await apiFetch<{ error: string }>('/api/battle-rooms/room-1/start', {
    method: 'POST',
    token: lv2Token,
  });
  assert.equal(lv2BattleStart.status, 403);

  const lv2BattleSim = await apiFetch<{ error: string }>(
    '/api/battle-rooms/room-1/simulate-step',
    { method: 'POST', token: lv2Token }
  );
  assert.equal(lv2BattleSim.status, 403);

  const lv2BattleFinish = await apiFetch<{ error: string }>('/api/battle-rooms/room-1/finish', {
    method: 'POST',
    token: lv2Token,
  });
  assert.equal(lv2BattleFinish.status, 403);

  const lv2BattleReset = await apiFetch<{ error: string }>('/api/battle-rooms/room-1/reset', {
    method: 'POST',
    token: lv2Token,
  });
  assert.equal(lv2BattleReset.status, 403);
});

test('SSRF protection blocks private Supabase URLs on test/seed endpoints (Master only)', async () => {
  const ssrfRes = await apiFetch<{ error?: string }>('/api/supabase/test', {
    method: 'POST',
    token: masterToken,
    headers: {
      'X-Supabase-Url': 'http://127.0.0.1:54321',
      'X-Supabase-Anon-Key': 'fake-anon-key',
    },
  });
  assert.equal(ssrfRes.status, 400);
  assert(ssrfRes.data.error);
});

test('Schools -> Classes -> Students full CRUD & cascade delete (authorized for LV2 and Master)', async () => {
  const schoolRes = await apiFetch<{ id: string; name: string }>('/api/schools', {
    method: 'POST',
    token: lv2Token,
    body: { name: 'THCS Kiểm Thử', district: 'Quận 1' },
  });
  assert.equal(schoolRes.status, 201);
  const schoolId = schoolRes.data.id;

  const classRes = await apiFetch<{
    id: string;
    schoolId: string;
    primaryLevels: string[];
  }>(
    '/api/classes',
    {
      method: 'POST',
      token: lv2Token,
      body: { schoolId, name: '6A9', grade: 'Khối 6' },
    }
  );
  assert.equal(classRes.status, 201);
  assert.deepEqual(classRes.data.primaryLevels, ['LV1']);
  const classId = classRes.data.id;

  // Reject empty or invalid primaryLevels on class update
  const badLevelsRes = await apiFetch<{ error: string }>(
    `/api/classes/${classId}`,
    {
      method: 'PUT',
      token: lv2Token,
      body: { primaryLevels: [] },
    }
  );
  assert.equal(badLevelsRes.status, 400);

  // Update class primaryLevels to multi-level ['LV1', 'LV2']
  const multiLevelClassRes = await apiFetch<{
    id: string;
    primaryLevels: string[];
  }>(`/api/classes/${classId}`, {
    method: 'PUT',
    token: lv2Token,
    body: { primaryLevels: ['LV2', 'LV1'] },
  });
  assert.equal(multiLevelClassRes.status, 200);
  assert.deepEqual(multiLevelClassRes.data.primaryLevels, ['LV1', 'LV2']);

  const batchClassRes = await apiFetch<{
    created: Array<{
      id: string;
      name: string;
      grade: string;
      primaryLevels: string[];
    }>;
    skipped: string[];
  }>('/api/classes/batch', {
    method: 'POST',
    token: lv2Token,
    body: {
      schoolId,
      rows: [
        { name: '6A9', grade: 'Khối 6' }, // duplicate
        { name: '7A5', grade: '7' },
        { name: '8A2', grade: '' },
        { name: '9A1', grade: 'Khối 9' },
      ],
    },
  });
  assert.equal(batchClassRes.status, 201);
  assert.deepEqual(batchClassRes.data.skipped, ['6A9']);
  assert.equal(batchClassRes.data.created.length, 3);
  assert.equal(batchClassRes.data.created[0].grade, 'Khối 7');
  assert.deepEqual(batchClassRes.data.created[0].primaryLevels, ['LV2']);
  assert.equal(batchClassRes.data.created[1].grade, 'Khối 8');
  assert.deepEqual(batchClassRes.data.created[1].primaryLevels, ['LV3']);
  assert.equal(batchClassRes.data.created[2].grade, 'Khối 9');
  assert.deepEqual(batchClassRes.data.created[2].primaryLevels, ['LV3']);

  const singleStudentRes = await apiFetch<{
    id: string;
    lastName: string;
    firstName: string;
    fullName: string;
    studentCode: string;
    passwordHash: string;
    studentRank: string | null;
  }>('/api/students', {
    method: 'POST',
    token: lv2Token,
    body: {
      classId,
      lastName: 'Hoàng Đức',
      firstName: 'Long',
      studentCode: '6A9-01',
    },
  });
  assert.equal(singleStudentRes.status, 201);
  assert.equal(singleStudentRes.data.lastName, 'Hoàng Đức');
  assert.equal(singleStudentRes.data.firstName, 'Long');
  assert.equal(singleStudentRes.data.fullName, 'Hoàng Đức Long');
  assert.equal(singleStudentRes.data.passwordHash, 'hoangduclong');
  assert.equal(singleStudentRes.data.studentRank, null);

  // Reject invalid studentRank
  const invalidRankRes = await apiFetch<{ error: string }>(
    `/api/students/${singleStudentRes.data.id}`,
    {
      method: 'PUT',
      token: lv2Token,
      body: { studentRank: 'Z' },
    }
  );
  assert.equal(invalidRankRes.status, 400);

  // Set inclusive Rank D then clear back to null
  const markRankDRes = await apiFetch<{
    id: string;
    studentRank: string | null;
  }>(`/api/students/${singleStudentRes.data.id}`, {
    method: 'PUT',
    token: lv2Token,
    body: { studentRank: 'D' },
  });
  assert.equal(markRankDRes.status, 200);
  assert.equal(markRankDRes.data.studentRank, 'D');

  const updatedStudentRes = await apiFetch<{
    id: string;
    lastName: string;
    firstName: string;
    fullName: string;
    passwordHash: string;
    studentRank: string | null;
  }>(`/api/students/${singleStudentRes.data.id}`, {
    method: 'PUT',
    token: lv2Token,
    body: {
      lastName: 'Hoàng Minh',
      firstName: 'Khôi',
      studentRank: null,
    },
  });
  assert.equal(updatedStudentRes.status, 200);
  assert.equal(updatedStudentRes.data.lastName, 'Hoàng Minh');
  assert.equal(updatedStudentRes.data.firstName, 'Khôi');
  assert.equal(updatedStudentRes.data.fullName, 'Hoàng Minh Khôi');
  assert.equal(updatedStudentRes.data.passwordHash, 'hoangminhkhoi');
  assert.equal(updatedStudentRes.data.studentRank, null);

  // Bulk sync student ranks endpoint: LV1 forbidden, foreign student rejected, LV2 succeeds
  const lv1SyncRes = await apiFetch<{ error: string }>(
    `/api/classes/${classId}/sync-student-ranks`,
    {
      method: 'POST',
      token: lv1Token,
      body: {
        entries: [{ studentId: singleStudentRes.data.id, studentRank: 'A' }],
      },
    }
  );
  assert.equal(lv1SyncRes.status, 403);

  const foreignSyncRes = await apiFetch<{ error: string }>(
    `/api/classes/${classId}/sync-student-ranks`,
    {
      method: 'POST',
      token: lv2Token,
      body: {
        entries: [{ studentId: 'st_not_in_class', studentRank: 'A' }],
      },
    }
  );
  assert.equal(foreignSyncRes.status, 400);

  const okSyncRes = await apiFetch<{ ok: boolean; updatedCount: number }>(
    `/api/classes/${classId}/sync-student-ranks`,
    {
      method: 'POST',
      token: lv2Token,
      body: {
        entries: [{ studentId: singleStudentRes.data.id, studentRank: 'A' }],
      },
    }
  );
  assert.equal(okSyncRes.status, 200);
  assert.equal(okSyncRes.data.ok, true);
  assert.equal(okSyncRes.data.updatedCount, 1);

  const dbAfterSync = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const syncedStudent = dbAfterSync.data.students.find(
    (s) => s.id === singleStudentRes.data.id
  );
  assert.equal(syncedStudent?.studentRank, 'A');

  const batchRes = await apiFetch<{
    created: Array<{
      id: string;
      lastName: string;
      firstName: string;
      fullName: string;
      studentCode: string;
      passwordHash: string;
      alwaysBreakReady: boolean;
    }>;
    skipped: string[];
  }>('/api/students/batch', {
    method: 'POST',
    token: lv2Token,
    body: {
      classId,
      rows: [
        { lastName: 'Nguyễn Minh', firstName: 'An', alwaysBreakReady: true },
        { fullName: 'Trần Thị Bình' },
      ],
    },
  });
  assert.equal(batchRes.status, 201);
  assert.equal(batchRes.data.created.length, 2);
  assert.equal(batchRes.data.created[0].studentCode, '6A9-02');
  assert.equal(batchRes.data.created[0].lastName, 'Nguyễn Minh');
  assert.equal(batchRes.data.created[0].firstName, 'An');
  assert.equal(batchRes.data.created[0].fullName, 'Nguyễn Minh An');
  assert.equal(batchRes.data.created[0].passwordHash, 'nguyenminhan');
  assert.equal(batchRes.data.created[0].alwaysBreakReady, false);
  assert.equal(batchRes.data.created[1].studentCode, '6A9-03');
  assert.equal(batchRes.data.created[1].lastName, 'Trần Thị');
  assert.equal(batchRes.data.created[1].firstName, 'Bình');
  assert.equal(batchRes.data.created[1].alwaysBreakReady, false);

  // Give custom passwords to batch-created students so we can verify selective vs full reset
  const s1Id = updatedStudentRes.data.id;
  const s2Id = batchRes.data.created[0].id;
  const s3Id = batchRes.data.created[1].id;
  const { getLocalDb, saveLocalDb } = await import('./localStore');
  const testDb = getLocalDb();
  for (const [sid, pw] of [
    [s1Id, 'custom1'],
    [s2Id, 'custom2'],
    [s3Id, 'custom3'],
  ] as const) {
    const rec = testDb.students.find((s) => s.id === sid);
    assert(rec);
    rec.passwordHash = pw;
    rec.isCustomPassword = true;
  }
  saveLocalDb();

  // Empty studentIds array is rejected with 400
  const emptyResetRes = await apiFetch<{ error: string }>(
    `/api/classes/${classId}/reset-passwords`,
    {
      method: 'POST',
      token: lv2Token,
      body: { studentIds: [] },
    }
  );
  assert.equal(emptyResetRes.status, 400);

  // Reset only selected subset [s1Id, s2Id]
  const partialResetRes = await apiFetch<{ ok: boolean; count: number }>(
    `/api/classes/${classId}/reset-passwords`,
    {
      method: 'POST',
      token: lv2Token,
      body: { studentIds: [s1Id, s2Id] },
    }
  );
  assert.equal(partialResetRes.status, 200);
  assert.equal(partialResetRes.data.count, 2);

  const dbAfterPartial = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const st1AfterPartial = dbAfterPartial.data.students.find((s) => s.id === s1Id);
  const st2AfterPartial = dbAfterPartial.data.students.find((s) => s.id === s2Id);
  const st3AfterPartial = dbAfterPartial.data.students.find((s) => s.id === s3Id);
  assert.equal(st1AfterPartial?.passwordHash, 'hoangminhkhoi');
  assert.equal(st1AfterPartial?.isCustomPassword, false);
  assert.equal(st2AfterPartial?.passwordHash, 'nguyenminhan');
  assert.equal(st2AfterPartial?.isCustomPassword, false);
  assert.equal(st3AfterPartial?.passwordHash, 'custom3');
  assert.equal(st3AfterPartial?.isCustomPassword, true);

  // Omit studentIds to reset the entire class
  const fullResetRes = await apiFetch<{ ok: boolean; count: number }>(
    `/api/classes/${classId}/reset-passwords`,
    {
      method: 'POST',
      token: lv2Token,
      body: {},
    }
  );
  assert.equal(fullResetRes.status, 200);
  assert.equal(fullResetRes.data.count, 3);

  const dbAfterFull = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const st3AfterFull = dbAfterFull.data.students.find((s) => s.id === s3Id);
  assert.equal(st3AfterFull?.passwordHash, 'tranthibinh');
  assert.equal(st3AfterFull?.isCustomPassword, false);

  const delSchool = await apiFetch<{ ok: boolean }>(`/api/schools/${schoolId}`, {
    method: 'DELETE',
    token: lv2Token,
  });
  assert.equal(delSchool.status, 200);

  const dbAfter = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  assert.equal(
    dbAfter.data.schools.some((s) => s.id === schoolId),
    false
  );
  assert.equal(
    dbAfter.data.classes.some((c) => c.id === classId),
    false
  );
});

test('Question Bank 4-tier CRUD, QuestionSet membership & batch deletion', async () => {
  const modRes = await apiFetch<{ id: string; code: string }>('/api/modules', {
    method: 'POST',
    token: masterToken,
    body: {
      code: 'custom_test_mod',
      level: 'LV4',
      title: 'Test Module',
      description: 'Desc',
    },
  });
  assert.equal(modRes.status, 201);

  const catRes = await apiFetch<{
    id: string;
    code: string;
    isEnabled: boolean;
  }>('/api/knowledge-categories', {
    method: 'POST',
    token: masterToken,
    body: {
      module: 'custom_test_mod',
      code: 'TCAT',
      title: 'Test Cat',
      description: 'Cat desc',
      isEnabled: false,
    },
  });
  assert.equal(catRes.status, 201);
  assert.equal(catRes.data.isEnabled, false);

  // teacher_lv1 cannot toggle readiness
  const lv1Toggle = await apiFetch<{ error: string }>(
    `/api/knowledge-categories/${catRes.data.id}`,
    {
      method: 'PUT',
      token: lv1Token,
      body: { isEnabled: true },
    }
  );
  assert.equal(lv1Toggle.status, 403);

  // Master can toggle isEnabled on/off without re-sending title
  const enableCatRes = await apiFetch<{ id: string; isEnabled: boolean }>(
    `/api/knowledge-categories/${catRes.data.id}`,
    {
      method: 'PUT',
      token: masterToken,
      body: { isEnabled: true },
    }
  );
  assert.equal(enableCatRes.status, 200);
  assert.equal(enableCatRes.data.isEnabled, true);

  const disableCatRes = await apiFetch<{ id: string; isEnabled: boolean }>(
    `/api/knowledge-categories/${catRes.data.id}`,
    {
      method: 'PUT',
      token: masterToken,
      body: { isEnabled: false },
    }
  );
  assert.equal(disableCatRes.status, 200);
  assert.equal(disableCatRes.data.isEnabled, false);

  const partRes = await apiFetch<{ id: string; code: string }>(
    '/api/knowledge-parts',
    {
      method: 'POST',
      token: masterToken,
      body: {
        module: 'custom_test_mod',
        level: 'LV4',
        category: 'TCAT',
        code: 'TCAT1',
        title: 'Test Part 1',
        description: 'Part desc',
      },
    }
  );
  assert.equal(partRes.status, 201);

  const q1 = await apiFetch<{ id: string; topicOrder: number }>('/api/questions', {
    method: 'POST',
    token: masterToken,
    body: {
      module: 'custom_test_mod',
      level: 'LV4',
      category: 'TCAT',
      contentCode: 'TCAT1',
      type: 'single',
      prompt: 'Câu hỏi kiểm thử 1?',
      payload: {
        options: [
          { id: 'a', text: 'Đáp án A' },
          { id: 'b', text: 'Đáp án B' },
        ],
        correctOptionId: 'a',
      },
      explanation: 'Giải thích',
    },
  });
  assert.equal(q1.status, 201);
  assert.equal(q1.data.topicOrder, 1);

  const setRes = await apiFetch<{ id: string; questionIds: string[] }>(
    '/api/question-sets',
    {
      method: 'POST',
      token: masterToken,
      body: {
        title: 'Bộ đề kiểm thử',
        description: 'Mô tả',
        questionIds: [q1.data.id],
      },
    }
  );
  assert.equal(setRes.status, 201);

  const batchDel = await apiFetch<{ ok: boolean }>('/api/questions/batch-delete', {
    method: 'POST',
    token: masterToken,
    body: { ids: [q1.data.id] },
  });
  assert.equal(batchDel.status, 200);

  const dbAfter = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const setAfter = dbAfter.data.questionSets.find((s) => s.id === setRes.data.id);
  assert(setAfter);
  assert.deepEqual(setAfter.questionIds, []);

  // Clean up test records in dependency order
  await apiFetch(`/api/question-sets/${setRes.data.id}`, {
    method: 'DELETE',
    token: masterToken,
  });
  await apiFetch(`/api/knowledge-parts/${partRes.data.id}`, {
    method: 'DELETE',
    token: masterToken,
  });
  await apiFetch(`/api/knowledge-categories/${catRes.data.id}`, {
    method: 'DELETE',
    token: masterToken,
  });
  await apiFetch(`/api/modules/${modRes.data.id}`, {
    method: 'DELETE',
    token: masterToken,
  });
});

test('Class tasks + student submission unlocks break state & battle room lifecycle works', async () => {
  const beforeBoot = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const firstClass = beforeBoot.data.classes[0];
  const firstStudent = beforeBoot.data.students.find(
    (s) => s.classId === firstClass.id
  );
  const firstSet = beforeBoot.data.questionSets[0];
  assert(firstClass && firstStudent && firstSet);

  const saveTaskRes = await apiFetch<{ classId: string }>(
    `/api/class-tasks/${firstClass.id}`,
    {
      method: 'PUT',
      token: lv2Token,
      body: {
        assignmentTitle: 'Kiểm tra nhanh',
        teacherName: 'Cô Test',
        breakRewardMinutes: 15,
        tasks: [
          {
            id: 'task_test_only',
            classId: firstClass.id,
            orderIndex: 1,
            title: 'Nhiệm vụ duy nhất',
            description: 'Mô tả',
            level: 'LV1',
            category: 'GM',
            contentCode: 'GM1',
            moduleFilter: 'computing_fundamentals',
            quizMode: 'practice',
            questionIds: beforeBoot.data.questions.slice(0, 2).map((q) => q.id),
            estimatedMinutes: 5,
            requiredAttempts: 1,
            minScore: 20,
          },
        ],
      },
    }
  );
  assert.equal(saveTaskRes.status, 200);

  const submitRes = await apiFetch<{
    score: number;
    metMinScore: boolean;
  }>('/api/submissions', {
    method: 'POST',
    token: lv2Token,
    body: {
      studentId: firstStudent.id,
      taskId: 'task_test_only',
      correctCount: 2,
      totalCount: 2,
      durationSeconds: 30,
    },
  });
  assert.equal(submitRes.status, 201);
  assert.equal(submitRes.data.score, 20);
  assert.equal(submitRes.data.metMinScore, true);

  const afterSubBoot = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const breakAfter = afterSubBoot.data.breakStates.find(
    (b) => b.studentId === firstStudent.id
  );
  assert(breakAfter);
  assert.equal(breakAfter.status, 'active');
  assert.equal(breakAfter.totalGrantedSeconds, 900);

  // Battle config + room lifecycle
  const cfgRes = await apiFetch<{ classId: string; isEnabled: boolean }>(
    `/api/battle-configs/${firstClass.id}`,
    {
      method: 'PUT',
      token: masterToken,
      body: {
        isEnabled: true,
        title: 'Đấu trường Test',
        questionSetId: firstSet.id,
        questionSetName: firstSet.title,
        teacherName: 'Master',
        moduleFilter: 'all',
        questionIds: firstSet.questionIds.slice(0, 3),
        fastComboWindowSeconds: 5,
        topRewardCount: 2,
        breakRewardMinutes: 20,
        timeLimitSeconds: 60,
      },
    }
  );
  assert.equal(cfgRes.status, 200);

  const createRoom = await apiFetch<{
    id: string;
    status: string;
    participants: Array<{ studentId: string }>;
    events: Array<{ id: string }>;
  }>('/api/battle-rooms', {
    method: 'POST',
    token: masterToken,
    body: { classId: firstClass.id },
  });
  assert.equal(createRoom.status, 201);
  assert.equal(createRoom.data.status, 'lobby');
  assert.equal(createRoom.data.participants.length, 0);
  assert.equal(createRoom.data.events.length, 0);

  const joinRoom = await apiFetch<{ participants: Array<{ studentId: string }> }>(
    `/api/battle-rooms/${createRoom.data.id}/join`,
    {
      method: 'POST',
      token: masterToken,
      body: { studentId: firstStudent.id },
    }
  );
  assert.equal(joinRoom.status, 200);
  assert(
    joinRoom.data.participants.some((p) => p.studentId === firstStudent.id)
  );

  const startRoom = await apiFetch<{
    status: string;
    events: Array<{ message: string }>;
  }>(`/api/battle-rooms/${createRoom.data.id}/start`, {
    method: 'POST',
    token: masterToken,
  });
  assert.equal(startRoom.status, 200);
  assert.equal(startRoom.data.status, 'playing');
  assert(
    startRoom.data.events.some((e) => e.message.includes('1 phút')),
    'Start event message should display battle time limit in minutes'
  );

  const simStep = await apiFetch<{
    status: string;
    events: Array<{ id: string; message: string }>;
    participants: Array<{ finished: boolean }>;
  }>(
    `/api/battle-rooms/${createRoom.data.id}/simulate-step`,
    { method: 'POST', token: masterToken }
  );
  assert.equal(simStep.status, 200);
  const simAutoFinished =
    simStep.data.participants.length > 0 &&
    simStep.data.participants.every((p) => p.finished);
  if (simAutoFinished) {
    assert.equal(simStep.data.status, 'finished');
    const bootAfterSimFinish = await apiFetch<AdminDatabase>('/api/bootstrap', {
      token: masterToken,
    });
    assert.equal(
      bootAfterSimFinish.data.submissions.filter(
        (s) => s.taskId === `battle:${createRoom.data.id}`
      ).length,
      1
    );
    const rewardedBreak = bootAfterSimFinish.data.breakStates.find(
      (b) => b.studentId === firstStudent.id
    );
    assert.ok(rewardedBreak?.expiredAt);
    // Calling finish again after sim auto-finish must be idempotent (no double break reward)
    const doubleFinishRes = await apiFetch(`/api/battle-rooms/${createRoom.data.id}/finish`, {
      method: 'POST',
      token: masterToken,
    });
    assert.equal(doubleFinishRes.status, 200);
    const bootAfterDouble = await apiFetch<AdminDatabase>('/api/bootstrap', {
      token: masterToken,
    });
    assert.equal(
      bootAfterDouble.data.breakStates.find((b) => b.studentId === firstStudent.id)
        ?.expiredAt,
      rewardedBreak?.expiredAt
    );
  }

  const finishRoom = await apiFetch<{
    status: string;
    rankedResults: Array<{ rank: number }>;
  }>(`/api/battle-rooms/${createRoom.data.id}/finish`, {
    method: 'POST',
    token: masterToken,
  });
  assert.equal(finishRoom.status, 200);
  assert.equal(finishRoom.data.status, 'finished');
  assert(finishRoom.data.rankedResults.length >= 1);

  // Verify battle result was immediately saved into student_task_submissions (Chi tiết Lịch sử Nộp bài)
  const bootAfterFinish = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const savedBattleSubs = bootAfterFinish.data.submissions.filter(
    (s) => s.taskId === `battle:${createRoom.data.id}`
  );
  assert.equal(savedBattleSubs.length, 1);
  assert.equal(savedBattleSubs[0].studentId, firstStudent.id);
  assert.equal(
    (savedBattleSubs[0].answersSnapshot as { source?: string; quizMode?: string } | undefined)
      ?.source,
    'battle_realtime'
  );
  assert.equal(
    (savedBattleSubs[0].answersSnapshot as { quizMode?: string } | undefined)?.quizMode,
    'exam'
  );

  const resetRoom = await apiFetch<{ status: string }>(
    `/api/battle-rooms/${createRoom.data.id}/reset`,
    { method: 'POST', token: masterToken }
  );
  assert.equal(resetRoom.status, 200);
  assert.equal(resetRoom.data.status, 'lobby');

  // Auto-cleanup: stale lobby room and expired playing room should be deleted; fresh lobby room stays
  // Expired playing room with a participant must persist its battle result into submissions before deletion
  const { getLocalDb } = await import('./localStore.js');
  const db = getLocalDb();
  const expiredRoomId = 'room_expired_cleanup_test';
  const staleLobbyId = 'room_stale_lobby_cleanup_test';
  const recentIdleLobbyId = 'room_recent_idle_lobby_keep';
  db.battleRooms.push(
    {
      id: expiredRoomId,
      classId: firstClass.id,
      questionIds: firstSet.questionIds.slice(0, 2),
      configSnapshot: {
        classId: firstClass.id,
        isEnabled: true,
        title: 'Expired Standard Battle',
        questionSetId: null,
        questionSetName: 'Bộ đề chuẩn · LV1 › OT › OT1',
        teacherName: 'Master',
        moduleFilter: 'computing_fundamentals',
        questionIds: firstSet.questionIds.slice(0, 2),
        fastComboWindowSeconds: 15,
        topRewardCount: 2,
        breakRewardMinutes: 10,
        timeLimitSeconds: 60,
        updatedAt: new Date(Date.now() - 120_000).toISOString(),
      },
      status: 'playing',
      startedAt: new Date(Date.now() - 120_000).toISOString(),
      endsAt: new Date(Date.now() - 5_000).toISOString(),
      participants: [
        {
          roomId: expiredRoomId,
          studentId: firstStudent.id,
          studentName: firstStudent.fullName,
          studentCode: firstStudent.studentCode,
          connected: true,
          answeredCount: 2,
          correctCount: 2,
          score: 20,
          durationSeconds: 30,
          finished: true,
          shieldCharges: 0,
          pendingCardChoices: 0,
          attacksUsed: 0,
          defensesUsed: 0,
          attacksBlocked: 0,
          activeDebuffs: [],
          currentPairCount: 0,
          currentPairElapsedSeconds: 0,
          joinedAt: new Date(Date.now() - 120_000).toISOString(),
        },
      ],
      events: [],
      rankedResults: [],
      createdAt: new Date(Date.now() - 120_000).toISOString(),
    },
    {
      id: recentIdleLobbyId,
      classId: firstClass.id,
      questionIds: firstSet.questionIds.slice(0, 2),
      configSnapshot: {
        classId: firstClass.id,
        isEnabled: true,
        title: 'Recent Idle Lobby (23h)',
        questionSetId: firstSet.id,
        questionSetName: firstSet.title,
        teacherName: 'Master',
        moduleFilter: 'all',
        questionIds: firstSet.questionIds.slice(0, 2),
        fastComboWindowSeconds: 15,
        topRewardCount: 2,
        breakRewardMinutes: 10,
        timeLimitSeconds: 300,
        updatedAt: new Date(Date.now() - 23 * 60 * 60_000).toISOString(),
      },
      status: 'lobby',
      participants: [],
      events: [],
      rankedResults: [],
      createdAt: new Date(Date.now() - 23 * 60 * 60_000).toISOString(),
    },
    {
      id: staleLobbyId,
      classId: firstClass.id,
      questionIds: firstSet.questionIds.slice(0, 2),
      configSnapshot: {
        classId: firstClass.id,
        isEnabled: true,
        title: 'Stale Lobby (25h)',
        questionSetId: firstSet.id,
        questionSetName: firstSet.title,
        teacherName: 'Master',
        moduleFilter: 'all',
        questionIds: firstSet.questionIds.slice(0, 2),
        fastComboWindowSeconds: 15,
        topRewardCount: 2,
        breakRewardMinutes: 10,
        timeLimitSeconds: 300,
        updatedAt: new Date(Date.now() - 25 * 60 * 60_000).toISOString(),
      },
      status: 'lobby',
      participants: [],
      events: [],
      rankedResults: [],
      createdAt: new Date(Date.now() - 25 * 60 * 60_000).toISOString(),
    }
  );

  // teacher_lv1 is forbidden from triggering cleanup
  const forbiddenCleanup = await apiFetch('/api/battle-rooms/cleanup', {
    method: 'POST',
    token: lv1Token,
  });
  assert.equal(forbiddenCleanup.status, 403);

  const cleanupRes = await apiFetch<{
    deletedCount: number;
    deletedIds: string[];
    autoFinishedCount?: number;
    autoFinishedIds?: string[];
  }>('/api/battle-rooms/cleanup', {
    method: 'POST',
    token: masterToken,
  });
  assert.equal(cleanupRes.status, 200);
  // Stale lobby deleted; expired playing room is auto-finished (NOT deleted immediately)
  assert(cleanupRes.data.deletedCount >= 1);
  assert.equal(cleanupRes.data.deletedCount, cleanupRes.data.deletedIds.length);
  assert(cleanupRes.data.deletedIds.includes(staleLobbyId));
  assert(!cleanupRes.data.deletedIds.includes(expiredRoomId));
  assert(!cleanupRes.data.deletedIds.includes(recentIdleLobbyId));
  assert(!cleanupRes.data.deletedIds.includes(createRoom.data.id));
  assert((cleanupRes.data.autoFinishedIds ?? []).includes(expiredRoomId));

  const autoFinishedRoom = db.battleRooms.find((r) => r.id === expiredRoomId);
  assert.equal(autoFinishedRoom?.status, 'finished');
  assert(Array.isArray(autoFinishedRoom?.rankedResults));
  assert.equal(autoFinishedRoom?.rankedResults?.[0]?.rewardedBreakMinutes, 10);

  // Expired battle room's result must be saved into submissions on auto-finish
  const preservedExpiredBattleSubs = db.submissions.filter(
    (s) => s.taskId === `battle:${expiredRoomId}`
  );
  assert.equal(preservedExpiredBattleSubs.length, 1);
  assert.equal(preservedExpiredBattleSubs[0].score, 20);
  assert.deepEqual(
    (preservedExpiredBattleSubs[0].answersSnapshot as { standardBank?: unknown }).standardBank,
    { level: 'LV1', category: 'OT', contentCode: 'OT1' }
  );

  // Calling finish again on an already-finished room must NOT stack break rewards twice
  const breakAfterAutoFinish = db.breakStates.find(
    (b) => b.studentId === firstStudent.id
  )?.expiredAt;
  assert.ok(breakAfterAutoFinish);
  const eventsCountBefore = autoFinishedRoom?.events.length ?? 0;
  const secondFinishRes = await apiFetch(`/api/battle-rooms/${expiredRoomId}/finish`, {
    method: 'POST',
    token: masterToken,
  });
  assert.equal(secondFinishRes.status, 200);
  const breakAfterDoubleFinish = db.breakStates.find(
    (b) => b.studentId === firstStudent.id
  )?.expiredAt;
  assert.equal(breakAfterDoubleFinish, breakAfterAutoFinish);
  assert.equal(autoFinishedRoom?.events.length, eventsCountBefore);

  // Reset must clear leftover pair progress fields on participants
  const targetResetRoom = db.battleRooms.find((r) => r.id === expiredRoomId);
  if (targetResetRoom?.participants[0]) {
    targetResetRoom.participants[0].currentPairCount = 2;
    targetResetRoom.participants[0].currentPairElapsedSeconds = 11;
  }
  const resetAfterFinishRes = await apiFetch<{
    participants: Array<{ currentPairCount: number; currentPairElapsedSeconds: number }>;
  }>(`/api/battle-rooms/${expiredRoomId}/reset`, {
    method: 'POST',
    token: masterToken,
  });
  // Clear any other blocking lobby room in the test class so reset runs cleanly
  if (resetAfterFinishRes.status === 409) {
    db.battleRooms = db.battleRooms.filter(
      (r) =>
        !(
          r.classId === firstClass.id &&
          r.status === 'lobby' &&
          r.id !== expiredRoomId
        )
    );
    const retryReset = await apiFetch<{
      participants: Array<{ currentPairCount: number; currentPairElapsedSeconds: number }>;
    }>(`/api/battle-rooms/${expiredRoomId}/reset`, {
      method: 'POST',
      token: masterToken,
    });
    assert.equal(retryReset.status, 200);
    assert.equal(retryReset.data.participants[0].currentPairCount, 0);
    assert.equal(retryReset.data.participants[0].currentPairElapsedSeconds, 0);
  } else {
    assert.equal(resetAfterFinishRes.status, 200);
    assert.equal(resetAfterFinishRes.data.participants[0].currentPairCount, 0);
    assert.equal(resetAfterFinishRes.data.participants[0].currentPairElapsedSeconds, 0);
  }
});

test('battle room creation blocks duplicate lobby room in same class, allows creating when playing, and guards reset', async () => {
  const boot = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  assert.equal(boot.status, 200);
  const firstClass = boot.data.classes[0];
  const secondClass = boot.data.classes[1];
  const firstSet = boot.data.questionSets[0];
  assert(firstClass && secondClass && firstSet);

  // Ensure a clean room slate for test classes
  const { getLocalDb, saveLocalDb } = await import('./localStore.js');
  const db = getLocalDb();
  db.battleRooms = db.battleRooms.filter(
    (r) => r.classId !== firstClass.id && r.classId !== secondClass.id
  );
  saveLocalDb();

  // Configure both classes
  for (const cls of [firstClass, secondClass]) {
    const cfgRes = await apiFetch(`/api/battle-configs/${cls.id}`, {
      method: 'PUT',
      token: masterToken,
      body: {
        isEnabled: true,
        title: `Trận lớp ${cls.name}`,
        questionSetId: firstSet.id,
        questionIds: firstSet.questionIds.slice(0, 2),
        timeLimitSeconds: 300,
        fastComboWindowSeconds: 15,
        topRewardCount: 1,
        breakRewardMinutes: 5,
      },
    });
    assert.equal(cfgRes.status, 200);
  }

  // 1) Create first lobby room in class 1 -> 201
  const r1 = await apiFetch<{ id: string; status: string }>('/api/battle-rooms', {
    method: 'POST',
    token: masterToken,
    body: { classId: firstClass.id },
  });
  assert.equal(r1.status, 201);
  assert.equal(r1.data.status, 'lobby');

  // 2) Creating a second room while room 1 is still lobby -> 409
  const r2Blocked = await apiFetch<{ error: string }>('/api/battle-rooms', {
    method: 'POST',
    token: masterToken,
    body: { classId: firstClass.id },
  });
  assert.equal(r2Blocked.status, 409);
  assert.match(r2Blocked.data.error, /phòng chờ/i);

  // 3) Creating a room in another class is NOT blocked -> 201
  const otherClassRoom = await apiFetch<{ id: string; status: string }>('/api/battle-rooms', {
    method: 'POST',
    token: masterToken,
    body: { classId: secondClass.id },
  });
  assert.equal(otherClassRoom.status, 201);

  // 4) Join a student into room 1, start room 1 (status -> playing), then creating room 2 in class 1 -> 201
  const firstStudent = boot.data.students.find((s) => s.classId === firstClass.id);
  assert(firstStudent);
  const joinR1 = await apiFetch(`/api/battle-rooms/${r1.data.id}/join`, {
    method: 'POST',
    token: masterToken,
    body: { studentId: firstStudent.id },
  });
  assert.equal(joinR1.status, 200);

  const startR1 = await apiFetch<{ id: string; status: string }>(
    `/api/battle-rooms/${r1.data.id}/start`,
    {
      method: 'POST',
      token: masterToken,
    }
  );
  assert.equal(startR1.status, 200);
  assert.equal(startR1.data.status, 'playing');

  const r2Allowed = await apiFetch<{ id: string; status: string }>('/api/battle-rooms', {
    method: 'POST',
    token: masterToken,
    body: { classId: firstClass.id },
  });
  assert.equal(r2Allowed.status, 201);
  assert.equal(r2Allowed.data.status, 'lobby');

  // 5) Resetting playing room 1 back to lobby while room 2 is lobby -> 409
  const resetBlocked = await apiFetch<{ error: string }>(
    `/api/battle-rooms/${r1.data.id}/reset`,
    {
      method: 'POST',
      token: masterToken,
    }
  );
  assert.equal(resetBlocked.status, 409);

  // 6) Creating a 3rd room while room 2 is still lobby -> 409
  const r3Blocked = await apiFetch<{ error: string }>('/api/battle-rooms', {
    method: 'POST',
    token: masterToken,
    body: { classId: firstClass.id },
  });
  assert.equal(r3Blocked.status, 409);

  // 7) DELETE RBAC & safety guards: teacher_lv1 gets 403, deleting playing room returns 409
  const lv1Delete = await apiFetch(`/api/battle-rooms/${r2Allowed.data.id}`, {
    method: 'DELETE',
    token: lv1Token,
  });
  assert.equal(lv1Delete.status, 403);

  const deletePlayingBlocked = await apiFetch<{ error: string }>(
    `/api/battle-rooms/${r1.data.id}`,
    {
      method: 'DELETE',
      token: masterToken,
    }
  );
  assert.equal(deletePlayingBlocked.status, 409);

  // 8) Deleting the unstarted lobby room succeeds and unlocks creating a new room
  const deleteLobbyOk = await apiFetch<{ ok: boolean; deletedId: string }>(
    `/api/battle-rooms/${r2Allowed.data.id}`,
    {
      method: 'DELETE',
      token: masterToken,
    }
  );
  assert.equal(deleteLobbyOk.status, 200);
  assert.equal(deleteLobbyOk.data.ok, true);
  assert.equal(deleteLobbyOk.data.deletedId, r2Allowed.data.id);

  // 9) Finish room 1 (round 1), reset -> matchRound bumps to 2, play & finish again -> BOTH matches kept in history
  const finishRound1 = await apiFetch(`/api/battle-rooms/${r1.data.id}/finish`, {
    method: 'POST',
    token: masterToken,
  });
  assert.equal(finishRound1.status, 200);

  const resetToRound2 = await apiFetch<{
    status: string;
    configSnapshot: { matchRound?: number };
  }>(`/api/battle-rooms/${r1.data.id}/reset`, {
    method: 'POST',
    token: masterToken,
  });
  assert.equal(resetToRound2.status, 200);
  assert.equal(resetToRound2.data.status, 'lobby');
  assert.equal(resetToRound2.data.configSnapshot.matchRound, 2);

  // Updating class battle config while the reset lobby room is open must keep matchRound = 2
  const updatedCfgRes = await apiFetch(`/api/battle-configs/${firstClass.id}`, {
    method: 'PUT',
    token: masterToken,
    body: {
      isEnabled: true,
      title: `Trận lớp ${firstClass.name} (Đã cập nhật lượt 2)`,
      questionSetId: firstSet.id,
      questionIds: firstSet.questionIds.slice(0, 2),
      timeLimitSeconds: 420,
      fastComboWindowSeconds: 15,
      topRewardCount: 1,
      breakRewardMinutes: 5,
    },
  });
  assert.equal(updatedCfgRes.status, 200);
  const lobbyAfterCfgUpdate = getLocalDb().battleRooms.find(
    (r) => r.id === r1.data.id
  );
  assert.equal(lobbyAfterCfgUpdate?.status, 'lobby');
  assert.equal(
    lobbyAfterCfgUpdate?.configSnapshot.title,
    `Trận lớp ${firstClass.name} (Đã cập nhật lượt 2)`
  );
  assert.equal(lobbyAfterCfgUpdate?.configSnapshot.timeLimitSeconds, 420);
  assert.equal(lobbyAfterCfgUpdate?.configSnapshot.matchRound, 2);

  const startRound2 = await apiFetch(`/api/battle-rooms/${r1.data.id}/start`, {
    method: 'POST',
    token: masterToken,
  });
  assert.equal(startRound2.status, 200);

  const finishRound2 = await apiFetch(`/api/battle-rooms/${r1.data.id}/finish`, {
    method: 'POST',
    token: masterToken,
  });
  assert.equal(finishRound2.status, 200);

  const afterBothRounds = getLocalDb().submissions.filter(
    (s) =>
      s.taskId === `battle:${r1.data.id}` ||
      s.taskId === `battle:${r1.data.id}:r2`
  );
  assert.equal(afterBothRounds.length, 2);
});

test('security.verifyTeacherPassword safely rejects malformed scrypt hashes without throwing', async () => {
  const { verifyTeacherPassword, hashTeacherPassword } = await import(
    './security.js'
  );
  assert.equal(verifyTeacherPassword('any', ''), false);
  assert.equal(verifyTeacherPassword('any', 'scrypt$salt$'), false);
  assert.equal(verifyTeacherPassword('any', 'scrypt$salt$abc'), false);
  assert.equal(verifyTeacherPassword('any', 'scrypt$salt$zzzz'), false);
  const valid = hashTeacherPassword('matkhau123');
  assert.equal(verifyTeacherPassword('matkhau123', valid), true);
  assert.equal(verifyTeacherPassword('sai', valid), false);
});

test('Express JSON error middleware returns JSON instead of HTML 500 on malformed payloads', async () => {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"email": broken-json',
  });
  assert.equal(res.status, 400);
  const contentType = res.headers.get('content-type') || '';
  assert(contentType.includes('application/json'));
  const data = (await res.json()) as { error?: string };
  assert(data.error);
});

test('Supabase teacher created directly in admin_teachers (including schema fallback & custom user_id) logs in and bootstraps cleanly', async () => {
  const { getLocalDb, saveLocalDb } = await import('./localStore.js');
  const prevTeachers = getLocalDb().teachers.map((t) => ({ ...t }));
  const origFetch = globalThis.fetch;
  const customTeacherRow = {
    user_id: 'sb_custom_teacher_uid_01',
    full_name: 'Cô Giáo Supabase',
    email: 'admin@ic3master.edu.vn', // intentionally shares email with seed master to verify Supabase user_id wins
    password_hash: 'supabase_secret_pw',
    role: 'teacher_lv2',
    created_at: '2026-01-01T00:00:00.000Z',
  };

  globalThis.fetch = (async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    const urlStr =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    if (urlStr.startsWith('https://mock-ic3-project.supabase.co/')) {
      const parsed = new URL(urlStr);
      // Simulate schema lacking `status` column on explicit select, succeeding on `select=*`
      const selectParam = parsed.searchParams.get('select') || '';
      if (
        parsed.pathname === '/rest/v1/admin_teachers' &&
        selectParam.includes('status')
      ) {
        return new Response(
          JSON.stringify({
            code: '42703',
            message: 'column admin_teachers.status does not exist',
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (parsed.pathname === '/rest/v1/admin_teachers') {
        const isHead = (init?.method || 'GET').toUpperCase() === 'HEAD';
        return new Response(isHead ? null : JSON.stringify([customTeacherRow]), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Content-Range': '0-0/1',
          },
        });
      }

      if (parsed.pathname.startsWith('/rest/v1/')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Content-Range': '*/0',
          },
        });
      }

      return new Response(JSON.stringify({ error: 'Invalid credentials' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return origFetch(input, init);
  }) as typeof fetch;

  try {
    const sbHeaders = {
      'X-Supabase-Url': 'https://mock-ic3-project.supabase.co',
      'X-Supabase-Anon-Key': 'mock-anon-key',
    };

    const loginRes = await apiFetch<{
      token: string;
      teacher: SafeTeacher;
      authSource: string;
    }>('/api/auth/login', {
      method: 'POST',
      headers: sbHeaders,
      body: {
        email: 'ADMIN@IC3MASTER.EDU.VN',
        password: 'supabase_secret_pw',
      },
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.data.authSource, 'supabase');
    assert.equal(loginRes.data.teacher.userId, 'sb_custom_teacher_uid_01');
    assert.equal(loginRes.data.teacher.role, 'teacher_lv2');

    const bootRes = await apiFetch<AdminDatabase>('/api/bootstrap', {
      token: loginRes.data.token,
      headers: sbHeaders,
    });
    assert.equal(bootRes.status, 200);
  } finally {
    globalThis.fetch = origFetch;
    getLocalDb().teachers = prevTeachers;
    saveLocalDb();
  }
});

test('api/index normalizeApiUrl restores original /api/* routes across Vercel rewrite modes', async () => {
  const { normalizeApiUrl } = await import('../api/index.js');
  assert.equal(normalizeApiUrl('/api/index?__path=auth/login'), '/api/auth/login');
  assert.equal(
    normalizeApiUrl('/api/auth/login?__path=auth/login'),
    '/api/auth/login'
  );
  assert.equal(
    normalizeApiUrl('/api/index?__path=questions&module=computing_fundamentals'),
    '/api/questions?module=computing_fundamentals'
  );
  assert.equal(normalizeApiUrl('/api/index?__path='), '/api');
  assert.equal(normalizeApiUrl('/api/health'), '/api/health');
});

test('POST /api/question-bank/import-remote enforces role guard and supports merge vs replace modes', async () => {
  const beforeBoot = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const initialCount = beforeBoot.data.questions.length;
  assert(initialCount >= 1);

  const importedQ = {
    id: 'q_api_imported_01',
    module: 'ai_literacy',
    level: 'LV4',
    category: 'AI',
    contentCode: 'AI1',
    topicOrder: 1,
    topic: 'AI Import API',
    type: 'single' as const,
    prompt: 'Câu hỏi nhập qua API?',
    payload: {
      options: [
        { id: 'a', text: 'Đáp án đúng' },
        { id: 'b', text: 'Đáp án sai' },
      ],
      correctOptionId: 'a',
    },
    explanation: '',
    createdAt: '2026-11-24T00:00:00.000Z',
    updatedAt: '2026-11-24T00:00:00.000Z',
  };

  // Teacher LV1 is forbidden from importing Question Bank
  const forbiddenRes = await apiFetch<{ error: string }>(
    '/api/question-bank/import-remote',
    {
      method: 'POST',
      token: lv1Token,
      body: { questions: [importedQ], mode: 'merge' },
    }
  );
  assert.equal(forbiddenRes.status, 403);

  // Merge keeps existing questions and synthesizes new module/category/part
  const mergeRes = await apiFetch<{
    ok: boolean;
    counts: { questions: number; modules: number };
  }>('/api/question-bank/import-remote', {
    method: 'POST',
    token: masterToken,
    body: {
      questions: [importedQ],
      mode: 'merge',
    },
  });
  assert.equal(mergeRes.status, 200);
  assert.equal(mergeRes.data.ok, true);
  assert.equal(mergeRes.data.counts.questions, initialCount + 1);

  // Replace swaps questions cleanly with imported list
  const replaceRes = await apiFetch<{
    ok: boolean;
    counts: { questions: number; questionSets: number };
  }>('/api/question-bank/import-remote', {
    method: 'POST',
    token: masterToken,
    body: {
      modules: [
        {
          id: 'mod_ai_lit',
          code: 'ai_literacy',
          level: 'LV4',
          title: 'AI Literacy',
          description: '',
          orderIndex: 1,
          isEnabled: true,
        },
      ],
      knowledgeCategories: [
        {
          id: 'cat_ai_lit',
          module: 'ai_literacy',
          code: 'AI',
          title: 'AI Cơ bản',
          description: '',
          orderIndex: 1,
          isEnabled: true,
        },
      ],
      knowledgeParts: [
        {
          id: 'part_ai1',
          module: 'ai_literacy',
          level: 'LV4',
          category: 'AI',
          code: 'AI1',
          title: 'Khái niệm AI',
          description: '',
          orderIndex: 1,
          isEnabled: true,
        },
      ],
      questions: [importedQ],
      questionSets: [],
      mode: 'replace',
    },
  });
  assert.equal(replaceRes.status, 200);
  assert.equal(replaceRes.data.counts.questions, 1);
  assert.equal(replaceRes.data.counts.questionSets, 0);
});

test('knowledge parts API persists isEnabled on create, supports partial readiness toggle, and enforces RBAC', async () => {
  const createDisabledRes = await apiFetch<{
    id: string;
    code: string;
    isEnabled: boolean;
  }>('/api/knowledge-parts', {
    method: 'POST',
    token: masterToken,
    body: {
      module: 'ai_literacy',
      level: 'LV4',
      category: 'AI',
      code: 'OT9',
      title: 'Phần OT9 — Chuyên đề thử nghiệm',
      description: 'Chưa mở cho học sinh',
      isEnabled: false,
    },
  });
  assert.equal(createDisabledRes.status, 201);
  assert.equal(createDisabledRes.data.code, 'OT9');
  assert.equal(createDisabledRes.data.isEnabled, false);

  const createDefaultRes = await apiFetch<{
    id: string;
    code: string;
    isEnabled: boolean;
  }>('/api/knowledge-parts', {
    method: 'POST',
    token: masterToken,
    body: {
      module: 'ai_literacy',
      level: 'LV4',
      category: 'AI',
      code: 'OT10',
      title: 'Phần OT10 — Mặc định mở',
      description: '',
    },
  });
  assert.equal(createDefaultRes.status, 201);
  assert.equal(createDefaultRes.data.isEnabled, true);

  // Partial toggle without sending title
  const enableRes = await apiFetch<{
    id: string;
    title: string;
    isEnabled: boolean;
  }>(`/api/knowledge-parts/${createDisabledRes.data.id}`, {
    method: 'PUT',
    token: masterToken,
    body: { isEnabled: true },
  });
  assert.equal(enableRes.status, 200);
  assert.equal(enableRes.data.isEnabled, true);
  assert.equal(enableRes.data.title, 'Phần OT9 — Chuyên đề thử nghiệm');

  const disableRes = await apiFetch<{
    id: string;
    isEnabled: boolean;
  }>(`/api/knowledge-parts/${createDisabledRes.data.id}`, {
    method: 'PUT',
    token: masterToken,
    body: { isEnabled: false },
  });
  assert.equal(disableRes.status, 200);
  assert.equal(disableRes.data.isEnabled, false);

  // teacher_lv1 is read-only and must receive 403
  const forbiddenRes = await apiFetch<{ error: string }>(
    `/api/knowledge-parts/${createDisabledRes.data.id}`,
    {
      method: 'PUT',
      token: lv1Token,
      body: { isEnabled: true },
    }
  );
  assert.equal(forbiddenRes.status, 403);

  // Verify persisted via bootstrap
  const bootRes = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  assert.equal(bootRes.status, 200);
  const ot9 = bootRes.data.knowledgeParts.find((p) => p.code === 'OT9');
  const ot10 = bootRes.data.knowledgeParts.find((p) => p.code === 'OT10');
  assert.equal(ot9?.isEnabled, false);
  assert.equal(ot10?.isEnabled, true);
});

test('POST /api/knowledge-parts/batch-readiness toggles all parts in a category without affecting other categories and enforces RBAC', async () => {
  // Create a sibling category part that must stay untouched
  const otherCatPartRes = await apiFetch<{ id: string; isEnabled: boolean }>(
    '/api/knowledge-parts',
    {
      method: 'POST',
      token: masterToken,
      body: {
        module: 'ai_literacy',
        level: 'LV4',
        category: 'OTHER',
        code: 'OTH1',
        title: 'Phần nhóm khác',
        description: '',
        isEnabled: true,
      },
    }
  );
  assert.equal(otherCatPartRes.status, 201);

  // RBAC check: teacher_lv1 receives 403
  const lv1Res = await apiFetch<{ error: string }>(
    '/api/knowledge-parts/batch-readiness',
    {
      method: 'POST',
      token: lv1Token,
      body: {
        module: 'ai_literacy',
        level: 'LV4',
        category: 'AI',
        isEnabled: false,
      },
    }
  );
  assert.equal(lv1Res.status, 403);

  // Invalid body returns 400
  const badRes = await apiFetch<{ error: string }>(
    '/api/knowledge-parts/batch-readiness',
    {
      method: 'POST',
      token: masterToken,
      body: { module: 'ai_literacy', category: 'AI' },
    }
  );
  assert.equal(badRes.status, 400);

  // Disable all parts in ai_literacy / AI (including virtual part OT11)
  const disableAllRes = await apiFetch<{
    ok: boolean;
    updatedCount: number;
    isEnabled: boolean;
    parts: Array<{ code: string; isEnabled: boolean }>;
  }>('/api/knowledge-parts/batch-readiness', {
    method: 'POST',
    token: masterToken,
    body: {
      module: 'ai_literacy',
      level: 'LV4',
      category: 'AI',
      isEnabled: false,
      virtualParts: [{ code: 'OT11', title: 'Phần OT11 ảo' }],
    },
  });
  assert.equal(disableAllRes.status, 200);
  assert.equal(disableAllRes.data.ok, true);
  assert.equal(disableAllRes.data.isEnabled, false);
  assert.ok(disableAllRes.data.updatedCount >= 4);
  assert.equal(
    disableAllRes.data.parts.every((p) => p.isEnabled === false),
    true
  );

  // Enable all parts in ai_literacy / AI
  const enableAllRes = await apiFetch<{
    ok: boolean;
    updatedCount: number;
    isEnabled: boolean;
    parts: Array<{ code: string; isEnabled: boolean }>;
  }>('/api/knowledge-parts/batch-readiness', {
    method: 'POST',
    token: masterToken,
    body: {
      module: 'ai_literacy',
      level: 'LV4',
      category: 'AI',
      isEnabled: true,
    },
  });
  assert.equal(enableAllRes.status, 200);
  assert.equal(enableAllRes.data.isEnabled, true);
  assert.equal(
    enableAllRes.data.parts.every((p) => p.isEnabled === true),
    true
  );

  // Confirm OTHER category remained enabled after disable-all, and AI parts are enabled
  const bootRes = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  assert.equal(bootRes.status, 200);
  const aiParts = bootRes.data.knowledgeParts.filter(
    (p) => p.module === 'ai_literacy' && p.category === 'AI'
  );
  const otherPart = bootRes.data.knowledgeParts.find((p) => p.code === 'OTH1');
  assert.ok(aiParts.some((p) => p.code === 'OT11'));
  assert.equal(
    aiParts.every((p) => p.isEnabled === true),
    true
  );
  assert.equal(otherPart?.isEnabled, true);
});

test('modules API persists isEnabled on create, supports partial readiness toggle, and enforces RBAC', async () => {
  const createDisabledRes = await apiFetch<{
    id: string;
    code: string;
    level: string;
    isEnabled: boolean;
  }>('/api/modules', {
    method: 'POST',
    token: masterToken,
    body: {
      code: 'digital_citizenship',
      level: 'LV5',
      title: 'Công dân số (LV5)',
      description: 'Đang biên soạn',
      isEnabled: false,
    },
  });
  assert.equal(createDisabledRes.status, 201);
  assert.equal(createDisabledRes.data.level, 'LV5');
  assert.equal(createDisabledRes.data.isEnabled, false);

  const createDefaultRes = await apiFetch<{
    id: string;
    level: string;
    isEnabled: boolean;
  }>('/api/modules', {
    method: 'POST',
    token: masterToken,
    body: {
      code: 'cloud_basics',
      level: 'LV6',
      title: 'Điện toán đám mây (LV6)',
      description: '',
    },
  });
  assert.equal(createDefaultRes.status, 201);
  assert.equal(createDefaultRes.data.isEnabled, true);

  // Partial toggle without sending level/title
  const enableRes = await apiFetch<{
    id: string;
    title: string;
    isEnabled: boolean;
  }>(`/api/modules/${createDisabledRes.data.id}`, {
    method: 'PUT',
    token: masterToken,
    body: { isEnabled: true },
  });
  assert.equal(enableRes.status, 200);
  assert.equal(enableRes.data.isEnabled, true);
  assert.equal(enableRes.data.title, 'Công dân số (LV5)');

  const disableRes = await apiFetch<{
    id: string;
    isEnabled: boolean;
  }>(`/api/modules/${createDisabledRes.data.id}`, {
    method: 'PUT',
    token: masterToken,
    body: { isEnabled: false },
  });
  assert.equal(disableRes.status, 200);
  assert.equal(disableRes.data.isEnabled, false);

  // teacher_lv1 is read-only and must receive 403
  const forbiddenRes = await apiFetch<{ error: string }>(
    `/api/modules/${createDisabledRes.data.id}`,
    {
      method: 'PUT',
      token: lv1Token,
      body: { isEnabled: true },
    }
  );
  assert.equal(forbiddenRes.status, 403);

  // Verify persisted via bootstrap
  const bootRes = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  assert.equal(bootRes.status, 200);
  const lv5 = bootRes.data.modules.find((m) => m.level === 'LV5');
  const lv6 = bootRes.data.modules.find((m) => m.level === 'LV6');
  assert.equal(lv5?.isEnabled, false);
  assert.equal(lv6?.isEnabled, true);
});

test('PUT /api/class-tasks/:classId blocks newly added tasks from disabled knowledge parts while preserving existing tasks', async () => {
  const beforeBoot = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  assert.equal(beforeBoot.status, 200);

  const firstClass = beforeBoot.data.classes[0];
  assert(firstClass);

  // Create a dedicated test part under LV1 -> GM, initially enabled
  const createdPartRes = await apiFetch<{ id: string; code: string; isEnabled: boolean }>(
    '/api/knowledge-parts',
    {
      method: 'POST',
      token: masterToken,
      body: {
        module: 'computing_fundamentals',
        level: 'LV1',
        category: 'GM',
        code: 'GM99',
        title: 'Phần kiểm thử Active-Only',
        isEnabled: true,
      },
    }
  );
  assert.equal(createdPartRes.status, 201);

  const existingConfig = beforeBoot.data.classTaskConfigs.find(
    (c) => c.classId === firstClass.id
  );
  const baseTasks = existingConfig?.tasks ?? [];

  // Save a task while GM99 is enabled -> succeeds
  const addWhileEnabledRes = await apiFetch<ClassTaskConfig>(
    `/api/class-tasks/${firstClass.id}`,
    {
      method: 'PUT',
      token: lv2Token,
      body: {
        assignmentTitle: existingConfig?.assignmentTitle || 'Đợt kiểm thử',
        teacherName: existingConfig?.teacherName || 'GV Test',
        breakRewardMinutes: existingConfig?.breakRewardMinutes ?? 10,
        tasks: [
          ...baseTasks,
          {
            id: 'task_gm99_existing',
            classId: firstClass.id,
            orderIndex: baseTasks.length + 1,
            title: 'Nhiệm vụ GM99 hợp lệ',
            description: '',
            level: 'LV1',
            category: 'GM',
            contentCode: 'GM99',
            moduleFilter: 'computing_fundamentals',
            quizMode: 'practice',
            questionIds: [],
            estimatedMinutes: 5,
            requiredAttempts: 1,
            minScore: 700,
          },
        ],
      },
    }
  );
  assert.equal(addWhileEnabledRes.status, 200);

  // Now disable GM99
  const disablePartRes = await apiFetch<{ isEnabled: boolean }>(
    `/api/knowledge-parts/${createdPartRes.data.id}`,
    {
      method: 'PUT',
      token: masterToken,
      body: { isEnabled: false },
    }
  );
  assert.equal(disablePartRes.status, 200);
  assert.equal(disablePartRes.data.isEnabled, false);

  // Trying to ADD a NEW task targeting disabled GM99 must fail with 400
  const addNewDisabledRes = await apiFetch<{ error: string }>(
    `/api/class-tasks/${firstClass.id}`,
    {
      method: 'PUT',
      token: lv2Token,
      body: {
        assignmentTitle: addWhileEnabledRes.data.assignmentTitle,
        teacherName: addWhileEnabledRes.data.teacherName,
        breakRewardMinutes: addWhileEnabledRes.data.breakRewardMinutes,
        tasks: [
          ...addWhileEnabledRes.data.tasks,
          {
            id: 'task_gm99_new_blocked',
            classId: firstClass.id,
            orderIndex: addWhileEnabledRes.data.tasks.length + 1,
            title: 'Nhiệm vụ GM99 bị chặn',
            description: '',
            level: 'LV1',
            category: 'GM',
            contentCode: 'GM99',
            moduleFilter: 'computing_fundamentals',
            quizMode: 'practice',
            questionIds: [],
            estimatedMinutes: 5,
            requiredAttempts: 1,
            minScore: 700,
          },
        ],
      },
    }
  );
  assert.equal(addNewDisabledRes.status, 400);
  assert.match(addNewDisabledRes.data.error, /GM99|tạm tắt/i);

  // Updating settings of the already-existing GM99 task (same part, including minScore > 1000) still succeeds
  const updateExistingRes = await apiFetch<ClassTaskConfig>(
    `/api/class-tasks/${firstClass.id}`,
    {
      method: 'PUT',
      token: lv2Token,
      body: {
        assignmentTitle: addWhileEnabledRes.data.assignmentTitle,
        teacherName: addWhileEnabledRes.data.teacherName,
        breakRewardMinutes: addWhileEnabledRes.data.breakRewardMinutes,
        tasks: addWhileEnabledRes.data.tasks.map((t) =>
          t.id === 'task_gm99_existing' ? { ...t, minScore: 1200 } : t
        ),
      },
    }
  );
  assert.equal(updateExistingRes.status, 200);
  assert.equal(
    updateExistingRes.data.tasks.find((t) => t.id === 'task_gm99_existing')
      ?.minScore,
    1200
  );

  // Cleanup: restore baseTasks & delete test part
  await apiFetch(`/api/class-tasks/${firstClass.id}`, {
    method: 'PUT',
    token: lv2Token,
    body: {
      assignmentTitle: existingConfig?.assignmentTitle || 'Đợt kiểm thử',
      teacherName: existingConfig?.teacherName || 'GV Test',
      breakRewardMinutes: existingConfig?.breakRewardMinutes ?? 10,
      tasks: baseTasks,
    },
  });
  await apiFetch(`/api/knowledge-parts/${createdPartRes.data.id}`, {
    method: 'DELETE',
    token: masterToken,
  });
});

test('PUT /api/class-tasks/:classId supports category-scoped Tổng hợp across active parts and blocks disabled-part questions', async () => {
  const beforeBoot = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  assert.equal(beforeBoot.status, 200);

  const firstClass = beforeBoot.data.classes[0];
  assert(firstClass);
  const existingConfig = beforeBoot.data.classTaskConfigs.find(
    (c) => c.classId === firstClass.id
  );
  const baseTasks = existingConfig?.tasks ?? [];

  // Create category CATAGG under LV1 with 2 active parts (CATAGG1, CATAGG2) + 1 disabled part (CATAGG3)
  const catRes = await apiFetch<{ id: string }>('/api/knowledge-categories', {
    method: 'POST',
    token: masterToken,
    body: {
      module: 'computing_fundamentals',
      code: 'CATAGG',
      title: 'Nhóm Ôn tập Tổng hợp',
      isEnabled: true,
    },
  });
  assert.equal(catRes.status, 201);

  const p1Res = await apiFetch<{ id: string }>('/api/knowledge-parts', {
    method: 'POST',
    token: masterToken,
    body: {
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'CATAGG',
      code: 'CATAGG1',
      title: 'Phần CATAGG1',
      isEnabled: true,
    },
  });
  const p2Res = await apiFetch<{ id: string }>('/api/knowledge-parts', {
    method: 'POST',
    token: masterToken,
    body: {
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'CATAGG',
      code: 'CATAGG2',
      title: 'Phần CATAGG2',
      isEnabled: true,
    },
  });
  const p3Res = await apiFetch<{ id: string }>('/api/knowledge-parts', {
    method: 'POST',
    token: masterToken,
    body: {
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'CATAGG',
      code: 'CATAGG3',
      title: 'Phần CATAGG3 (tạm tắt)',
      isEnabled: false,
    },
  });
  assert.equal(p1Res.status, 201);
  assert.equal(p2Res.status, 201);
  assert.equal(p3Res.status, 201);

  const createQ = async (contentCode: string, prompt: string) =>
    apiFetch<{ id: string }>('/api/questions', {
      method: 'POST',
      token: masterToken,
      body: {
        module: 'computing_fundamentals',
        level: 'LV1',
        category: 'CATAGG',
        contentCode,
        type: 'single',
        prompt,
        payload: {
          options: [
            { id: 'a', text: 'Đúng' },
            { id: 'b', text: 'Sai' },
          ],
          correctOptionId: 'a',
        },
        explanation: '',
      },
    });

  const q1 = await createQ('CATAGG1', 'Câu hỏi CATAGG1?');
  const q2 = await createQ('CATAGG2', 'Câu hỏi CATAGG2?');
  const q3 = await createQ('CATAGG3', 'Câu hỏi CATAGG3 (disabled)?');
  assert.equal(q1.status, 201);
  assert.equal(q2.status, 201);
  assert.equal(q3.status, 201);

  // Saving a Tổng hợp task using questions from active parts CATAGG1 + CATAGG2 succeeds
  const validAggRes = await apiFetch<ClassTaskConfig>(
    `/api/class-tasks/${firstClass.id}`,
    {
      method: 'PUT',
      token: lv2Token,
      body: {
        assignmentTitle: existingConfig?.assignmentTitle || 'Đợt kiểm thử Tổng hợp',
        teacherName: existingConfig?.teacherName || 'GV Test',
        breakRewardMinutes: existingConfig?.breakRewardMinutes ?? 10,
        tasks: [
          ...baseTasks,
          {
            id: 'task_catagg_tong_hop_ok',
            classId: firstClass.id,
            orderIndex: baseTasks.length + 1,
            title: 'LV1 — Tổng hợp CATAGG (2 câu)',
            description: '',
            level: 'LV1',
            category: 'CATAGG',
            contentCode: 'Tổng hợp',
            moduleFilter: 'computing_fundamentals',
            quizMode: 'practice',
            questionIds: [q1.data.id, q2.data.id],
            estimatedMinutes: 10,
            requiredAttempts: 1,
            minScore: 700,
          },
        ],
      },
    }
  );
  assert.equal(validAggRes.status, 200);
  const savedTask = validAggRes.data.tasks.find(
    (t) => t.id === 'task_catagg_tong_hop_ok'
  );
  assert(savedTask);
  assert.equal(savedTask.contentCode, 'Tổng hợp');
  assert.deepEqual(savedTask.questionIds, [q1.data.id, q2.data.id]);

  // Saving a NEW Tổng hợp task that mixes in question q3 from disabled CATAGG3 must fail with 400
  const blockedDisabledQRes = await apiFetch<{ error: string }>(
    `/api/class-tasks/${firstClass.id}`,
    {
      method: 'PUT',
      token: lv2Token,
      body: {
        assignmentTitle: validAggRes.data.assignmentTitle,
        teacherName: validAggRes.data.teacherName,
        breakRewardMinutes: validAggRes.data.breakRewardMinutes,
        tasks: [
          ...validAggRes.data.tasks,
          {
            id: 'task_catagg_tong_hop_blocked',
            classId: firstClass.id,
            orderIndex: validAggRes.data.tasks.length + 1,
            title: 'LV1 — Tổng hợp lỗi chứa câu tạm tắt',
            description: '',
            level: 'LV1',
            category: 'CATAGG',
            contentCode: 'Tổng hợp',
            moduleFilter: 'computing_fundamentals',
            quizMode: 'practice',
            questionIds: [q1.data.id, q3.data.id],
            estimatedMinutes: 10,
            requiredAttempts: 1,
            minScore: 700,
          },
        ],
      },
    }
  );
  assert.equal(blockedDisabledQRes.status, 400);
  assert.match(blockedDisabledQRes.data.error, /tạm tắt/i);

  // Cleanup created test records
  await apiFetch(`/api/class-tasks/${firstClass.id}`, {
    method: 'PUT',
    token: lv2Token,
    body: {
      assignmentTitle: existingConfig?.assignmentTitle || 'Đợt kiểm thử',
      teacherName: existingConfig?.teacherName || 'GV Test',
      breakRewardMinutes: existingConfig?.breakRewardMinutes ?? 10,
      tasks: baseTasks,
    },
  });
  await apiFetch('/api/questions/batch-delete', {
    method: 'POST',
    token: masterToken,
    body: { ids: [q1.data.id, q2.data.id, q3.data.id] },
  });
  await apiFetch(`/api/knowledge-parts/${p1Res.data.id}`, {
    method: 'DELETE',
    token: masterToken,
  });
  await apiFetch(`/api/knowledge-parts/${p2Res.data.id}`, {
    method: 'DELETE',
    token: masterToken,
  });
  await apiFetch(`/api/knowledge-parts/${p3Res.data.id}`, {
    method: 'DELETE',
    token: masterToken,
  });
  await apiFetch(`/api/knowledge-categories/${catRes.data.id}`, {
    method: 'DELETE',
    token: masterToken,
  });
});

test('HttpOnly session cookie persists auth across reloads, enforces HTTPS iframe attributes & CSRF guard, and clears cleanly on logout', async () => {
  const {
    SESSION_COOKIE_NAME,
    buildClearSessionCookieHeader,
    buildSessionCookieHeader,
    isSameOriginHeaderMatch,
    parseCookies,
  } = await import('./security.js');

  // Unit checks for cookie formatting and origin matching
  const httpCookie = buildSessionCookieHeader('tok.abc', { secure: false });
  assert.match(httpCookie, /ic3_admin_session=tok\.abc/);
  assert.match(httpCookie, /HttpOnly/);
  assert.match(httpCookie, /SameSite=Lax/);
  assert.doesNotMatch(httpCookie, /Secure;/);

  const httpsCookie = buildSessionCookieHeader('tok.abc', { secure: true });
  assert.match(httpsCookie, /HttpOnly; Secure; SameSite=None; Partitioned/);

  const clearedHttps = buildClearSessionCookieHeader({ secure: true });
  assert.match(clearedHttps, /Max-Age=0/);
  assert.match(clearedHttps, /Secure; SameSite=None; Partitioned/);

  assert.equal(
    isSameOriginHeaderMatch('https://app.example.com', 'app.example.com'),
    true
  );
  assert.equal(
    isSameOriginHeaderMatch('https://evil.example.com', 'app.example.com'),
    false
  );
  assert.deepEqual(parseCookies('foo=bar; ic3_admin_session=tok%2E123'), {
    foo: 'bar',
    ic3_admin_session: 'tok.123',
  });

  // Unauthenticated session check returns 200 { authenticated: false, teacher: null }
  const anonSessionRes = await fetch(`${baseUrl}/api/auth/session`);
  assert.equal(anonSessionRes.status, 200);
  const anonData = (await anonSessionRes.json()) as {
    authenticated: boolean;
    teacher: SafeTeacher | null;
  };
  assert.equal(anonData.authenticated, false);
  assert.equal(anonData.teacher, null);

  // Login over simulated HTTPS proxy sets Secure; SameSite=None; Partitioned HttpOnly cookie
  const httpsLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Forwarded-Proto': 'https',
    },
    body: JSON.stringify({
      email: 'giangday.lv1@ic3master.edu.vn',
      password: 'teacher123',
    }),
  });
  assert.equal(httpsLoginRes.status, 200);
  const setCookieHeader = httpsLoginRes.headers.get('set-cookie') || '';
  assert.match(setCookieHeader, new RegExp(`^${SESSION_COOKIE_NAME}=`));
  assert.match(setCookieHeader, /HttpOnly/);
  assert.match(setCookieHeader, /Secure; SameSite=None; Partitioned/);

  const cookiePair = setCookieHeader.split(';')[0];
  assert(cookiePair);

  // Reload simulation: GET /api/auth/session with Cookie (no Bearer header) restores teacher
  const restoreRes = await fetch(`${baseUrl}/api/auth/session`, {
    headers: { Cookie: cookiePair },
  });
  assert.equal(restoreRes.status, 200);
  const restored = (await restoreRes.json()) as {
    authenticated: boolean;
    teacher: SafeTeacher | null;
  };
  assert.equal(restored.authenticated, true);
  assert.equal(restored.teacher?.email, 'giangday.lv1@ic3master.edu.vn');
  assert.equal(restored.teacher?.role, 'teacher_lv1');
  assert.equal('password' in (restored.teacher ?? {}), false);

  // Cookie-authenticated GET /api/bootstrap succeeds without Bearer header
  const bootWithCookie = await fetch(`${baseUrl}/api/bootstrap`, {
    headers: { Cookie: cookiePair },
  });
  assert.equal(bootWithCookie.status, 200);

  // Cookie-authenticated POST without X-Requested-With or matching Origin is blocked with 403
  const csrfBlockedRes = await fetch(`${baseUrl}/api/schools`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookiePair,
    },
    body: JSON.stringify({ name: 'Should fail CSRF', district: 'Q1' }),
  });
  assert.equal(csrfBlockedRes.status, 403);

  // Cookie-authenticated logout requires X-Requested-With or same-origin Origin, revokes token & clears cookie
  const logoutBlocked = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: cookiePair },
  });
  assert.equal(logoutBlocked.status, 403);

  const logoutOk = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: {
      Cookie: cookiePair,
      'X-Requested-With': 'XMLHttpRequest',
      'X-Forwarded-Proto': 'https',
    },
  });
  assert.equal(logoutOk.status, 200);
  const clearHeader = logoutOk.headers.get('set-cookie') || '';
  assert.match(clearHeader, /Max-Age=0/);
  assert.match(clearHeader, /Secure; SameSite=None; Partitioned/);

  // Reusing the revoked cookie fails both /api/auth/session and /api/bootstrap
  const afterLogoutSession = await fetch(`${baseUrl}/api/auth/session`, {
    headers: { Cookie: cookiePair },
  });
  assert.equal(afterLogoutSession.status, 200);
  const afterLogoutData = (await afterLogoutSession.json()) as {
    authenticated: boolean;
    teacher: SafeTeacher | null;
  };
  assert.equal(afterLogoutData.authenticated, false);
  assert.equal(afterLogoutData.teacher, null);

  const afterLogoutBoot = await fetch(`${baseUrl}/api/bootstrap`, {
    headers: { Cookie: cookiePair },
  });
  assert.equal(afterLogoutBoot.status, 401);
});

test('Deleting a class task via PUT /api/class-tasks/:classId persists across bootstrap while preserving linked submissions and server timestamps', async () => {
  const beforeBoot = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const firstClass = beforeBoot.data.classes[0];
  const firstStudent = beforeBoot.data.students.find(
    (s) => s.classId === firstClass.id
  );
  assert(firstClass && firstStudent);

  const prevConfig = beforeBoot.data.classTaskConfigs.find(
    (c) => c.classId === firstClass.id
  );
  const sampleQIds = beforeBoot.data.questions.slice(0, 2).map((q) => q.id);
  const activePart = beforeBoot.data.knowledgeParts.find((p) => p.isEnabled !== false);
  assert(activePart && sampleQIds.length >= 1);

  // Seed 2 tasks on firstClass
  const seedTasks = [
    {
      id: 'task_del_keep',
      classId: firstClass.id,
      orderIndex: 1,
      title: 'Nhiệm vụ giữ lại',
      description: '',
      level: activePart.level,
      category: activePart.category,
      contentCode: activePart.code,
      moduleFilter: activePart.module,
      quizMode: 'practice',
      questionIds: sampleQIds,
      estimatedMinutes: 5,
      requiredAttempts: 1,
      minScore: 10,
    },
    {
      id: 'task_del_remove',
      classId: firstClass.id,
      orderIndex: 2,
      title: 'Nhiệm vụ sẽ bị xóa',
      description: '',
      level: activePart.level,
      category: activePart.category,
      contentCode: activePart.code,
      moduleFilter: activePart.module,
      quizMode: 'practice',
      questionIds: sampleQIds,
      estimatedMinutes: 5,
      requiredAttempts: 1,
      minScore: 10,
    },
  ];

  const putSeedRes = await apiFetch<ClassTaskConfig>(
    `/api/class-tasks/${firstClass.id}`,
    {
      method: 'PUT',
      token: lv2Token,
      body: {
        assignmentTitle: 'Kiểm thử xóa nhiệm vụ',
        teacherName: 'GV Test',
        breakRewardMinutes: 10,
        tasks: seedTasks,
      },
    }
  );
  assert.equal(putSeedRes.status, 200);
  assert.equal(putSeedRes.data.tasks.length, 2);

  // Submit attempts on both tasks (also pass a bogus client completedAt to ensure server ignores client clock)
  const submitStartMs = Date.now() - 2000;
  const subKeepRes = await apiFetch<{ id: string; completedAt: string }>('/api/submissions', {
    method: 'POST',
    token: lv2Token,
    body: {
      studentId: firstStudent.id,
      taskId: 'task_del_keep',
      correctCount: 1,
      totalCount: sampleQIds.length,
      durationSeconds: 20,
      completedAt: '1999-01-01T00:00:00.000Z',
    },
  });
  assert.equal(subKeepRes.status, 201);

  const subRemoveRes = await apiFetch<{ id: string; completedAt: string; taskTitle: string }>('/api/submissions', {
    method: 'POST',
    token: lv2Token,
    body: {
      studentId: firstStudent.id,
      taskId: 'task_del_remove',
      correctCount: 1,
      totalCount: sampleQIds.length,
      durationSeconds: 25,
      completedAt: '2099-12-31T23:59:59.000Z',
    },
  });
  assert.equal(subRemoveRes.status, 201);
  const submitEndMs = Date.now() + 2000;

  const removeCompletedMs = Date.parse(subRemoveRes.data.completedAt);
  assert(
    Number.isFinite(removeCompletedMs) &&
      removeCompletedMs >= submitStartMs &&
      removeCompletedMs <= submitEndMs,
    `Expected server-authoritative completedAt, got ${subRemoveRes.data.completedAt}`
  );

  // Delete task_del_remove via PUT /api/class-tasks/:classId
  const deletePutRes = await apiFetch<ClassTaskConfig>(
    `/api/class-tasks/${firstClass.id}`,
    {
      method: 'PUT',
      token: lv2Token,
      body: {
        assignmentTitle: 'Kiểm thử xóa nhiệm vụ',
        teacherName: 'GV Test',
        breakRewardMinutes: 10,
        tasks: [seedTasks[0]],
      },
    }
  );
  assert.equal(deletePutRes.status, 200);
  assert.deepEqual(
    deletePutRes.data.tasks.map((t) => ({ id: t.id, orderIndex: t.orderIndex })),
    [{ id: 'task_del_keep', orderIndex: 1 }]
  );

  // Verify persistence across GET /api/bootstrap & submission history preservation
  const afterDeleteBoot = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const reloadedCfg = afterDeleteBoot.data.classTaskConfigs.find(
    (c) => c.classId === firstClass.id
  );
  assert(reloadedCfg);
  assert.deepEqual(
    reloadedCfg.tasks.map((t) => t.id),
    ['task_del_keep']
  );

  const preservedSub = afterDeleteBoot.data.submissions.find(
    (s) => s.id === subRemoveRes.data.id
  );
  assert(preservedSub, 'Submission for deleted task must be preserved after task deletion');
  assert.equal(preservedSub.taskId, 'task_del_remove');
  assert.equal(preservedSub.taskTitle, 'Nhiệm vụ sẽ bị xóa');
  assert.equal(preservedSub.completedAt, subRemoveRes.data.completedAt);
  assert.equal(
    afterDeleteBoot.data.submissions.some((s) => s.id === subKeepRes.data.id),
    true
  );

  // Restore previous class task config
  await apiFetch(`/api/class-tasks/${firstClass.id}`, {
    method: 'PUT',
    token: lv2Token,
    body: {
      assignmentTitle: prevConfig?.assignmentTitle || 'Đợt kiểm thử',
      teacherName: prevConfig?.teacherName || 'GV Test',
      breakRewardMinutes: prevConfig?.breakRewardMinutes ?? 10,
      tasks: prevConfig?.tasks ?? [],
    },
  });
});

test('Break state writes wall-clock expiredAt, avoids resetting expiredAt on duplicate submissions, and resolves serverNow dynamically on bootstrap', async () => {
  const beforeBoot = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  assert(beforeBoot.data.serverNow);
  assert(!Number.isNaN(Date.parse(beforeBoot.data.serverNow)));

  const firstClass = beforeBoot.data.classes[0];
  const student = beforeBoot.data.students.find(
    (s) => s.classId === firstClass.id && !s.alwaysBreakReady
  );
  assert(firstClass && student);

  const prevConfig = beforeBoot.data.classTaskConfigs.find(
    (c) => c.classId === firstClass.id
  );
  const sampleQIds = beforeBoot.data.questions.slice(0, 2).map((q) => q.id);
  const activePart = beforeBoot.data.knowledgeParts.find((p) => p.isEnabled !== false);
  assert(activePart && sampleQIds.length >= 1);

  await apiFetch(`/api/class-tasks/${firstClass.id}`, {
    method: 'PUT',
    token: lv2Token,
    body: {
      assignmentTitle: 'Kiểm thử wall-clock break',
      teacherName: 'GV Test',
      breakRewardMinutes: 12,
      tasks: [
        {
          id: 'task_wallclock_break',
          classId: firstClass.id,
          orderIndex: 1,
          title: 'Nhiệm vụ wall-clock',
          description: '',
          level: activePart.level,
          category: activePart.category,
          contentCode: activePart.code,
          moduleFilter: activePart.module,
          quizMode: 'practice',
          questionIds: sampleQIds,
          estimatedMinutes: 5,
          requiredAttempts: 1,
          minScore: 10,
        },
      ],
    },
  });

  // First qualifying submission unlocks break with expiredAt = unlockedAt + 720s
  const sub1 = await apiFetch('/api/submissions', {
    method: 'POST',
    token: lv2Token,
    body: {
      studentId: student.id,
      taskId: 'task_wallclock_break',
      correctCount: 1,
      totalCount: sampleQIds.length,
      durationSeconds: 15,
    },
  });
  assert.equal(sub1.status, 201);

  const bootAfterUnlock = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const br1 = bootAfterUnlock.data.breakStates.find(
    (b) => b.studentId === student.id
  );
  assert(br1 && br1.unlockedAt && br1.expiredAt);
  assert.equal(br1.status, 'active');
  assert.equal(br1.totalGrantedSeconds, 720);
  const diffSec = Math.round(
    (Date.parse(br1.expiredAt) - Date.parse(br1.unlockedAt)) / 1000
  );
  assert.equal(diffSec, 720);
  assert.ok(br1.remainingSeconds > 700 && br1.remainingSeconds <= 720);

  // Re-submitting the same already-completed task must NOT extend or reset expiredAt
  await new Promise((r) => setTimeout(r, 25));
  const sub2 = await apiFetch('/api/submissions', {
    method: 'POST',
    token: lv2Token,
    body: {
      studentId: student.id,
      taskId: 'task_wallclock_break',
      correctCount: 1,
      totalCount: sampleQIds.length,
      durationSeconds: 12,
    },
  });
  assert.equal(sub2.status, 201);

  const bootAfterRepeat = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const br2 = bootAfterRepeat.data.breakStates.find(
    (b) => b.studentId === student.id
  );
  assert(br2);
  assert.equal(br2.expiredAt, br1.expiredAt);

  // Simulate an expired breakState in localStore and verify GET /api/bootstrap resolves it dynamically as expired
  const { getLocalDb } = await import('./localStore.js');
  const localBr = getLocalDb().breakStates.find((b) => b.studentId === student.id);
  assert(localBr);
  localBr.expiredAt = new Date(Date.now() - 5000).toISOString();

  const bootAfterExpire = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const brExpired = bootAfterExpire.data.breakStates.find(
    (b) => b.studentId === student.id
  );
  assert(brExpired);
  assert.equal(brExpired.status, 'expired');
  assert.equal(brExpired.remainingSeconds, 0);

  // Restore previous class task config
  await apiFetch(`/api/class-tasks/${firstClass.id}`, {
    method: 'PUT',
    token: lv2Token,
    body: {
      assignmentTitle: prevConfig?.assignmentTitle || 'Đợt kiểm thử',
      teacherName: prevConfig?.teacherName || 'GV Test',
      breakRewardMinutes: prevConfig?.breakRewardMinutes ?? 10,
      tasks: prevConfig?.tasks ?? [],
    },
  });
});

test('POST /api/classes/:id/reset-break-times enforces auth/validation and resets selected or full-class break times to 0', async () => {
  const beforeBoot = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const firstClass = beforeBoot.data.classes[0];
  const studentsInClass = beforeBoot.data.students.filter(
    (s) => s.classId === firstClass.id && !s.alwaysBreakReady
  );
  assert.ok(studentsInClass.length >= 2);
  const st1 = studentsInClass[0];
  const st2 = studentsInClass[1];
  const prevConfig = beforeBoot.data.classTaskConfigs.find(
    (c) => c.classId === firstClass.id
  );
  const sampleQIds = beforeBoot.data.questions.slice(0, 1).map((q) => q.id);
  const activePart = beforeBoot.data.knowledgeParts.find(
    (p) => p.isEnabled !== false
  );
  assert(activePart && sampleQIds.length >= 1);

  // Set up 1 task and unlock break for st1 & st2
  const putRes = await apiFetch(`/api/class-tasks/${firstClass.id}`, {
    method: 'PUT',
    token: lv2Token,
    body: {
      assignmentTitle: 'Kiểm thử Reset Giải lao',
      teacherName: 'GV Test',
      breakRewardMinutes: 10,
      tasks: [
        {
          id: 'task_reset_break_test',
          classId: firstClass.id,
          orderIndex: 1,
          title: 'Task Reset Break',
          description: '',
          level: activePart.level,
          category: activePart.category,
          contentCode: activePart.code,
          moduleFilter: activePart.module,
          quizMode: 'practice',
          questionIds: sampleQIds,
          estimatedMinutes: 5,
          requiredAttempts: 1,
          minScore: 10,
        },
      ],
    },
  });
  assert.equal(putRes.status, 200);

  const sub1Res = await apiFetch('/api/submissions', {
    method: 'POST',
    token: lv2Token,
    body: {
      studentId: st1.id,
      taskId: 'task_reset_break_test',
      correctCount: 1,
      totalCount: sampleQIds.length,
      durationSeconds: 15,
    },
  });
  assert.equal(sub1Res.status, 201);
  const sub2Res = await apiFetch('/api/submissions', {
    method: 'POST',
    token: lv2Token,
    body: {
      studentId: st2.id,
      taskId: 'task_reset_break_test',
      correctCount: 1,
      totalCount: sampleQIds.length,
      durationSeconds: 20,
    },
  });
  assert.equal(sub2Res.status, 201);

  // Unauthenticated request rejected
  const unauthRes = await apiFetch(
    `/api/classes/${firstClass.id}/reset-break-times`,
    { method: 'POST', body: {} }
  );
  assert.equal(unauthRes.status, 401);

  // Invalid empty studentIds array rejected
  const badRes = await apiFetch(
    `/api/classes/${firstClass.id}/reset-break-times`,
    { method: 'POST', token: lv2Token, body: { studentIds: [] } }
  );
  assert.equal(badRes.status, 400);

  // Cross-class student ID rejected
  const otherClassStudent = beforeBoot.data.students.find(
    (s) => s.classId !== firstClass.id
  );
  if (otherClassStudent) {
    const crossRes = await apiFetch(
      `/api/classes/${firstClass.id}/reset-break-times`,
      {
        method: 'POST',
        token: lv2Token,
        body: { studentIds: [otherClassStudent.id] },
      }
    );
    assert.equal(crossRes.status, 404);
  }

  // Targeted reset for st1 only -> st1 becomes expired 0s, st2 stays active
  const resetSt1 = await apiFetch<{
    ok: boolean;
    resetCount: number;
    updatedCount: number;
  }>(`/api/classes/${firstClass.id}/reset-break-times`, {
    method: 'POST',
    token: lv2Token,
    body: { studentIds: [st1.id] },
  });
  assert.equal(resetSt1.status, 200);
  assert.equal(resetSt1.data.ok, true);
  assert.equal(resetSt1.data.resetCount, 1);

  const bootAfterSt1 = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const br1 = bootAfterSt1.data.breakStates.find(
    (b) => b.studentId === st1.id
  );
  const br2 = bootAfterSt1.data.breakStates.find(
    (b) => b.studentId === st2.id
  );
  assert.equal(br1?.status, 'expired');
  assert.equal(br1?.remainingSeconds, 0);
  assert.equal(br1?.totalGrantedSeconds, 0);
  assert.equal(br2?.status, 'active');
  assert.ok((br2?.remainingSeconds ?? 0) > 500);

  // Re-submitting the already completed task must NOT grant break time back to st1
  await apiFetch('/api/submissions', {
    method: 'POST',
    token: lv2Token,
    body: {
      studentId: st1.id,
      taskId: 'task_reset_break_test',
      correctCount: 1,
      totalCount: sampleQIds.length,
      durationSeconds: 10,
    },
  });
  const bootAfterResubmit = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const br1AfterResubmit = bootAfterResubmit.data.breakStates.find(
    (b) => b.studentId === st1.id
  );
  assert.equal(br1AfterResubmit?.status, 'expired');
  assert.equal(br1AfterResubmit?.remainingSeconds, 0);

  // Full class reset resets st2 (and any other active students in class) to 0 as well
  const resetClass = await apiFetch<{
    ok: boolean;
    resetCount: number;
  }>(`/api/classes/${firstClass.id}/reset-break-times`, {
    method: 'POST',
    token: lv2Token,
    body: {},
  });
  assert.equal(resetClass.status, 200);
  assert.ok(resetClass.data.resetCount >= 1);

  const bootAfterClass = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const br2AfterClass = bootAfterClass.data.breakStates.find(
    (b) => b.studentId === st2.id
  );
  assert.equal(br2AfterClass?.status, 'expired');
  assert.equal(br2AfterClass?.remainingSeconds, 0);
  for (const st of studentsInClass) {
    const br = bootAfterClass.data.breakStates.find(
      (b) => b.studentId === st.id
    );
    if (br) {
      assert.notEqual(br.status, 'active');
      assert.equal(br.remainingSeconds, 0);
    }
  }

  // Restore previous class task config
  await apiFetch(`/api/class-tasks/${firstClass.id}`, {
    method: 'PUT',
    token: lv2Token,
    body: {
      assignmentTitle: prevConfig?.assignmentTitle || 'Đợt kiểm thử',
      teacherName: prevConfig?.teacherName || 'GV Test',
      breakRewardMinutes: prevConfig?.breakRewardMinutes ?? 10,
      tasks: prevConfig?.tasks ?? [],
    },
  });
});

test('22. POST/PUT /api/questions preserves safe bold/italic/underline + images and strips XSS from explanation', async () => {
  const created = await apiFetch<{ id: string; explanation: string }>(
    '/api/questions',
    {
      method: 'POST',
      token: masterToken,
      body: {
        module: 'computing_fundamentals',
        level: 'LV1',
        category: 'GM',
        contentCode: 'GM1',
        type: 'single',
        prompt: 'Câu hỏi kiểm tra giải thích rich text?',
        payload: {
          options: [
            { id: 'a', text: 'Đúng' },
            { id: 'b', text: 'Sai' },
          ],
          correctOptionId: 'a',
        },
        explanation:
          '<strong>Ctrl + B</strong>, <em>nghiêng</em>, <u>gạch dưới</u><script>alert(1)</script>\n![Ảnh mẫu](https://example.com/exp.webp)\n![XSS](javascript:alert(1))',
      },
    }
  );
  assert.equal(created.status, 201);
  assert.equal(
    created.data.explanation,
    '<b>Ctrl + B</b>, <i>nghiêng</i>, <u>gạch dưới</u>\n![Ảnh mẫu](https://example.com/exp.webp)'
  );

  const updated = await apiFetch<{ id: string; explanation: string }>(
    `/api/questions/${created.data.id}`,
    {
      method: 'PUT',
      token: masterToken,
      body: {
        explanation: '<b>Cập nhật</b> với 5 < 10<img src=x onerror=alert(1)>',
      },
    }
  );
  assert.equal(updated.status, 200);
  assert.equal(updated.data.explanation, '<b>Cập nhật</b> với 5 < 10');

  const del = await apiFetch<{ ok: boolean }>(
    `/api/questions/${created.data.id}`,
    {
      method: 'DELETE',
      token: masterToken,
    }
  );
  assert.equal(del.status, 200);
});

test('23. POST /api/storage/hotspot-delete enforces teacher_lv2/master RBAC and Supabase config checks', async () => {
  const unauth = await apiFetch<{ error: string }>('/api/storage/hotspot-delete', {
    method: 'POST',
    body: { urls: ['https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/a.webp'] },
  });
  assert.equal(unauth.status, 401);

  const forbidden = await apiFetch<{ error: string }>('/api/storage/hotspot-delete', {
    method: 'POST',
    token: lv1Token,
    body: { urls: ['https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/a.webp'] },
  });
  assert.equal(forbidden.status, 403);

  const noSupabase = await apiFetch<{ error: string }>('/api/storage/hotspot-delete', {
    method: 'POST',
    token: masterToken,
    body: { urls: ['https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/a.webp'] },
  });
  assert.equal(noSupabase.status, 400);
  assert.match(noSupabase.data.error, /Supabase/i);
});

test('24. PUT /api/questions/:id updates, preserves on partial patch, and clears question tips', async () => {
  const created = await apiFetch<{ id: string; tips?: string }>('/api/questions', {
    method: 'POST',
    token: masterToken,
    body: {
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'GM',
      contentCode: 'GM1',
      type: 'single',
      prompt: 'Câu hỏi kiểm tra cập nhật Mẹo ghi nhớ?',
      payload: {
        options: [
          { id: 'a', text: 'A' },
          { id: 'b', text: 'B' },
        ],
        correctOptionId: 'a',
      },
      explanation: '',
      tips: '  Mẹo ban đầu  ',
    },
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.tips, 'Mẹo ban đầu');

  // 1. Update tips to a new value
  const updated = await apiFetch<{ id: string; tips?: string }>(
    `/api/questions/${created.data.id}`,
    {
      method: 'PUT',
      token: masterToken,
      body: {
        tips: '  Mẹo đã chỉnh sửa  ',
      },
    }
  );
  assert.equal(updated.status, 200);
  assert.equal(updated.data.tips, 'Mẹo đã chỉnh sửa');

  // 2. Partial update without tips preserves existing tips
  const partial = await apiFetch<{ id: string; tips?: string }>(
    `/api/questions/${created.data.id}`,
    {
      method: 'PUT',
      token: masterToken,
      body: {
        explanation: 'Cập nhật giải thích',
      },
    }
  );
  assert.equal(partial.status, 200);
  assert.equal(partial.data.tips, 'Mẹo đã chỉnh sửa');

  // 3. Clearing tips with empty string removes tips cleanly
  const cleared = await apiFetch<{ id: string; tips?: string }>(
    `/api/questions/${created.data.id}`,
    {
      method: 'PUT',
      token: masterToken,
      body: {
        tips: '   ',
      },
    }
  );
  assert.equal(cleared.status, 200);
  assert.equal(cleared.data.tips, undefined);

  const boot = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  assert.equal(boot.status, 200);
  const reloaded = boot.data.questions.find((q) => q.id === created.data.id);
  assert.ok(reloaded);
  assert.equal(reloaded.tips, undefined);

  const del = await apiFetch<{ ok: boolean }>(`/api/questions/${created.data.id}`, {
    method: 'DELETE',
    token: masterToken,
  });
  assert.equal(del.status, 200);
});

test('DELETE /api/submissions/:id and POST /api/submissions/batch-delete enforce RBAC and persist deletions', async () => {
  const boot0 = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  assert.equal(boot0.status, 200);
  const task = boot0.data.classTaskConfigs[0]?.tasks[0];
  const student = boot0.data.students.find((s) => s.classId === task?.classId);
  assert.ok(task && student);

  const sub1 = await apiFetch<{ id: string }>('/api/submissions', {
    method: 'POST',
    token: lv2Token,
    body: {
      studentId: student.id,
      taskId: task.id,
      correctCount: 3,
      totalCount: 5,
      durationSeconds: 45,
    },
  });
  const sub2 = await apiFetch<{ id: string }>('/api/submissions', {
    method: 'POST',
    token: lv2Token,
    body: {
      studentId: student.id,
      taskId: task.id,
      correctCount: 4,
      totalCount: 5,
      durationSeconds: 50,
    },
  });
  const sub3 = await apiFetch<{ id: string }>('/api/submissions', {
    method: 'POST',
    token: lv2Token,
    body: {
      studentId: student.id,
      taskId: task.id,
      correctCount: 5,
      totalCount: 5,
      durationSeconds: 35,
    },
  });
  assert.equal(sub1.status, 201);
  assert.equal(sub2.status, 201);
  assert.equal(sub3.status, 201);

  const lv1Single = await apiFetch(`/api/submissions/${sub1.data.id}`, {
    method: 'DELETE',
    token: lv1Token,
  });
  assert.equal(lv1Single.status, 403);

  const lv1Batch = await apiFetch('/api/submissions/batch-delete', {
    method: 'POST',
    token: lv1Token,
    body: { ids: [sub2.data.id, sub3.data.id] },
  });
  assert.equal(lv1Batch.status, 403);

  const emptyBatch = await apiFetch('/api/submissions/batch-delete', {
    method: 'POST',
    token: lv2Token,
    body: { ids: [] },
  });
  assert.equal(emptyBatch.status, 400);

  const singleDel = await apiFetch<{ ok: boolean }>(
    `/api/submissions/${sub1.data.id}`,
    {
      method: 'DELETE',
      token: lv2Token,
    }
  );
  assert.equal(singleDel.status, 200);
  assert.equal(singleDel.data.ok, true);

  const missingDel = await apiFetch(`/api/submissions/${sub1.data.id}`, {
    method: 'DELETE',
    token: lv2Token,
  });
  assert.equal(missingDel.status, 404);

  const batchDel = await apiFetch<{ ok: boolean; deletedCount: number }>(
    '/api/submissions/batch-delete',
    {
      method: 'POST',
      token: lv2Token,
      body: { ids: [sub2.data.id, sub3.data.id, 'nonexistent_sub'] },
    }
  );
  assert.equal(batchDel.status, 200);
  assert.equal(batchDel.data.ok, true);
  assert.equal(batchDel.data.deletedCount, 2);

  const bootAfter = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  assert.equal(bootAfter.status, 200);
  const remainingIds = new Set(bootAfter.data.submissions.map((s) => s.id));
  assert.equal(remainingIds.has(sub1.data.id), false);
  assert.equal(remainingIds.has(sub2.data.id), false);
  assert.equal(remainingIds.has(sub3.data.id), false);
});

test('POST /api/students/batch-delete enforces RBAC, deletes multiple students, and cascades submissions', async () => {
  const boot0 = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  assert.equal(boot0.status, 200);
  const targetClass = boot0.data.classes[0];
  assert.ok(targetClass);

  const batchCreate = await apiFetch<{
    created: Array<{ id: string; fullName: string; studentCode: string }>;
  }>('/api/students/batch', {
    method: 'POST',
    token: lv2Token,
    body: {
      classId: targetClass.id,
      rows: [
        { lastName: 'Phạm Minh', firstName: 'Tâm' },
        { lastName: 'Đinh Thị', firstName: 'Hương' },
        { lastName: 'Vũ Gia', firstName: 'Khang' },
      ],
    },
  });
  assert.equal(batchCreate.status, 201);
  assert.equal(batchCreate.data.created.length, 3);
  const [st1, st2, st3] = batchCreate.data.created;

  const task = boot0.data.classTaskConfigs.find(
    (c) => c.classId === targetClass.id
  )?.tasks[0];
  if (task) {
    const subRes = await apiFetch<{ id: string }>('/api/submissions', {
      method: 'POST',
      token: lv2Token,
      body: {
        studentId: st1.id,
        taskId: task.id,
        correctCount: 3,
        totalCount: 5,
        durationSeconds: 40,
      },
    });
    assert.equal(subRes.status, 201);
  }

  const lv1BatchDel = await apiFetch('/api/students/batch-delete', {
    method: 'POST',
    token: lv1Token,
    body: { ids: [st1.id, st2.id] },
  });
  assert.equal(lv1BatchDel.status, 403);

  const emptyBatchDel = await apiFetch('/api/students/batch-delete', {
    method: 'POST',
    token: lv2Token,
    body: { ids: [] },
  });
  assert.equal(emptyBatchDel.status, 400);

  const delRes = await apiFetch<{ ok: boolean; deletedCount: number }>(
    '/api/students/batch-delete',
    {
      method: 'POST',
      token: lv2Token,
      body: { ids: [st1.id, st2.id, st1.id, 'nonexistent_student'] },
    }
  );
  assert.equal(delRes.status, 200);
  assert.equal(delRes.data.ok, true);
  assert.equal(delRes.data.deletedCount, 2);

  const bootAfter = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  assert.equal(bootAfter.status, 200);
  const studentIdsAfter = new Set(bootAfter.data.students.map((s) => s.id));
  assert.equal(studentIdsAfter.has(st1.id), false);
  assert.equal(studentIdsAfter.has(st2.id), false);
  assert.equal(studentIdsAfter.has(st3.id), true);
  assert.equal(
    bootAfter.data.submissions.some((s) => s.studentId === st1.id || s.studentId === st2.id),
    false
  );
});

test('Live activity, Supabase realtime-config, SSE /api/live-events, and SQL schema realtime publication work cleanly', async () => {
  const { SUPABASE_SCHEMA_SQL } = await import('../src/data/seedData.js');
  for (const tbl of [
    'class_task_configs',
    'class_tasks',
    'student_task_submissions',
    'student_break_states',
    'class_battle_configs',
    'battle_rooms',
    'battle_participants',
    'battle_events',
  ]) {
    assert(
      SUPABASE_SCHEMA_SQL.includes(`alter table public.${tbl} replica identity full;`),
      `SUPABASE_SCHEMA_SQL must enable replica identity full for ${tbl}`
    );
    assert(
      SUPABASE_SCHEMA_SQL.includes(`'${tbl}'`),
      `SUPABASE_SCHEMA_SQL must configure realtime publication for ${tbl}`
    );
  }

  const unauthLive = await fetch(`${baseUrl}/api/live-activity`);
  assert.equal(unauthLive.status, 401);

  const unauthRtCfg = await fetch(`${baseUrl}/api/supabase/realtime-config`);
  assert.equal(unauthRtCfg.status, 401);

  const rtCfg = await apiFetch<{ configured: boolean; url: string; anonKey: string }>(
    '/api/supabase/realtime-config',
    { token: masterToken }
  );
  assert.equal(rtCfg.status, 200);
  assert.equal(typeof rtCfg.data.configured, 'boolean');

  const boot = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  assert.equal(boot.status, 200);
  const targetTaskCfg = boot.data.classTaskConfigs.find((c) => c.tasks.length > 0)!;
  const targetStudent = boot.data.students.find(
    (s) => s.classId === targetTaskCfg.classId
  )!;
  const targetTask = targetTaskCfg.tasks[0];

  const liveBefore = await apiFetch<{
    serverNow: string;
    submissions: Array<{ id: string }>;
    breakStates: Array<{ studentId: string }>;
  }>('/api/live-activity', { token: masterToken });
  assert.equal(liveBefore.status, 200);
  assert.ok(liveBefore.data.serverNow);
  const beforeCount = liveBefore.data.submissions.length;

  // Connect to /api/live-events SSE stream and verify submission triggers event: activity
  const sseController = new AbortController();
  const sseRes = await fetch(`${baseUrl}/api/live-events`, {
    headers: { Authorization: `Bearer ${masterToken}` },
    signal: sseController.signal,
  });
  assert.equal(sseRes.status, 200);
  const reader = sseRes.body!.getReader();
  const decoder = new TextDecoder();
  // Read initial ': connected' comment chunk
  await reader.read();

  const createdSub = await apiFetch<{ id: string }>('/api/submissions', {
    method: 'POST',
    token: masterToken,
    body: {
      studentId: targetStudent.id,
      taskId: targetTask.id,
      correctCount: 4,
      totalCount: 5,
      durationSeconds: 42,
    },
  });
  assert.equal(createdSub.status, 201);

  let sseText = '';
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline && !sseText.includes('event: activity')) {
    const chunk = await reader.read();
    if (chunk.done) break;
    sseText += decoder.decode(chunk.value, { stream: true });
  }
  sseController.abort();
  assert(
    sseText.includes('event: activity'),
    `Expected SSE stream to emit event: activity, got: ${sseText}`
  );

  const liveAfter = await apiFetch<{
    serverNow: string;
    submissions: Array<{ id: string }>;
    battleConfigs?: unknown[];
    battleRooms?: unknown[];
  }>('/api/live-activity', { token: masterToken });
  assert.equal(liveAfter.status, 200);
  assert.equal(liveAfter.data.submissions.length, beforeCount + 1);
  assert(liveAfter.data.submissions.some((s) => s.id === createdSub.data.id));
  assert(Array.isArray(liveAfter.data.battleConfigs));
  assert(Array.isArray(liveAfter.data.battleRooms));

  // teacher_lv1 must NOT receive battleConfigs / battleRooms in /api/live-activity
  const lv1Live = await apiFetch<{
    battleConfigs?: unknown[];
    battleRooms?: unknown[];
  }>('/api/live-activity', { token: lv1Token });
  assert.equal(lv1Live.status, 200);
  assert.equal(lv1Live.data.battleConfigs, undefined);
  assert.equal(lv1Live.data.battleRooms, undefined);

  // Verify battle mutation emits event: battle on /api/live-events SSE stream
  const battleSseController = new AbortController();
  const battleSseRes = await fetch(`${baseUrl}/api/live-events`, {
    headers: { Authorization: `Bearer ${masterToken}` },
    signal: battleSseController.signal,
  });
  assert.equal(battleSseRes.status, 200);
  const battleReader = battleSseRes.body!.getReader();
  const battleDecoder = new TextDecoder();
  let battleSseText = '';
  const battleReadPromise = (async () => {
    try {
      while (true) {
        const { value, done } = await battleReader.read();
        if (done) break;
        battleSseText += battleDecoder.decode(value, { stream: true });
        if (battleSseText.includes('event: battle')) break;
      }
    } catch {
      // Aborted after receiving expected event
    }
  })();

  await apiFetch(`/api/battle-configs/${targetTaskCfg.classId}`, {
    method: 'PUT',
    token: masterToken,
    body: {
      isEnabled: true,
      title: 'Kiểm tra Realtime SSE Battle',
      questionSetId: null,
      questionIds: targetTask.questionIds.slice(0, 1),
      timeLimitSeconds: 300,
      fastComboWindowSeconds: 15,
      topRewardCount: 1,
      breakRewardMinutes: 5,
    },
  });

  await Promise.race([
    battleReadPromise,
    new Promise((resolve) => setTimeout(resolve, 1500)),
  ]);
  battleSseController.abort();
  assert(
    battleSseText.includes('event: battle'),
    `Expected SSE stream to emit event: battle, got: ${battleSseText}`
  );
});

test('POST /api/questions/parse-from-image enforces RBAC, validates images, handles missing/expired GEMINI_API_KEY, and returns normalized parsed question', async () => {
  const sampleImageDataUrl = 'data:image/png;base64,' + 'A'.repeat(64);

  // 1. Unauthenticated -> 401
  const unauthRes = await apiFetch('/api/questions/parse-from-image', {
    method: 'POST',
    body: { imageBase64DataUrl: sampleImageDataUrl },
  });
  assert.equal(unauthRes.status, 401);

  // 2. teacher_lv1 is read-only -> 403
  const lv1Res = await apiFetch('/api/questions/parse-from-image', {
    method: 'POST',
    token: lv1Token,
    body: { imageBase64DataUrl: sampleImageDataUrl },
  });
  assert.equal(lv1Res.status, 403);

  // 3. Missing image -> 400
  const missingImgRes = await apiFetch<{ error: string }>(
    '/api/questions/parse-from-image',
    {
      method: 'POST',
      token: lv2Token,
      body: {},
    }
  );
  assert.equal(missingImgRes.status, 400);

  // 4. Missing API keys on default parser -> 503 with clear Vietnamese message for each provider
  const prevGroqKey = process.env.GROQ_API_KEY;
  const prevApiKey = process.env.GEMINI_API_KEY;
  const prevCustomApiKey = process.env.GEMINI_CUSTOM_API_KEY;
  delete process.env.GROQ_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_CUSTOM_API_KEY;
  try {
    const noGroqRes = await apiFetch<{ error: string }>(
      '/api/questions/parse-from-image',
      {
        method: 'POST',
        token: lv2Token,
        body: { imageBase64DataUrl: sampleImageDataUrl },
      }
    );
    assert.equal(noGroqRes.status, 503);
    assert.match(noGroqRes.data.error, /GROQ_API_KEY/);

    const noGeminiRes = await apiFetch<{ error: string }>(
      '/api/questions/parse-from-image',
      {
        method: 'POST',
        token: lv2Token,
        body: {
          imageBase64DataUrl: sampleImageDataUrl,
          provider: 'gemini',
        },
      }
    );
    assert.equal(noGeminiRes.status, 503);
    assert.match(noGeminiRes.data.error, /GEMINI_API_KEY/);
  } finally {
    if (prevGroqKey !== undefined) {
      process.env.GROQ_API_KEY = prevGroqKey;
    }
    if (prevApiKey !== undefined) {
      process.env.GEMINI_API_KEY = prevApiKey;
    }
    if (prevCustomApiKey !== undefined) {
      process.env.GEMINI_CUSTOM_API_KEY = prevCustomApiKey;
    }
  }

  // 5. Ephemeral Express server with injected parser verifies provider routing, success & error propagation
  const { createApp } = await import('./app');
  const { GeminiQuestionParseError } = await import('./geminiQuestionParser');
  const { normalizeParsedQuestionFromAiOutput } = await import(
    '../src/utils/ic3Rules'
  );

  let mode: 'success' | 'expired' = 'success';
  const mockedApp = createApp({
    parseQuestionFromImage: async (input) => {
      if (mode === 'expired') {
        throw new GeminiQuestionParseError(
          400,
          'GEMINI_API_KEY đã hết hạn hoặc không hợp lệ.'
        );
      }
      const chosenProvider = input.provider === 'gemini' ? 'gemini' : 'groq';
      return {
        provider: chosenProvider,
        model:
          chosenProvider === 'gemini'
            ? 'gemini-3.5-flash-lite'
            : 'qwen/qwen3.8-27b',
        parsed: normalizeParsedQuestionFromAiOutput({
          type: 'single',
          prompt: 'Phím tắt nào dùng để <u>sao chép</u> văn bản?',
          options: [
            { text: 'Ctrl + C', isCorrect: true },
            { text: 'Ctrl + V', isCorrect: false },
            { text: 'Ctrl + X', isCorrect: false },
          ],
          explanation: '<b>Ctrl + C</b> (Copy) dùng để sao chép.',
          tips: 'C = Copy',
        }),
      };
    },
  });

  const mockServer = await new Promise<http.Server>((resolve) => {
    const s = mockedApp.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const addr = mockServer.address();
    assert(addr && typeof addr !== 'string');
    const mockUrl = `http://127.0.0.1:${addr.port}`;

    // Default (omitted provider) routes to 'groq'
    const okGroqRes = await fetch(`${mockUrl}/api/questions/parse-from-image`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${lv2Token}`,
      },
      body: JSON.stringify({
        imageBase64DataUrl: sampleImageDataUrl,
        suggestAnswers: true,
        hintType: 'single',
        contextInfo: { level: 'LV1', category: 'GM', contentCode: 'GM1' },
      }),
    });
    assert.equal(okGroqRes.status, 200);
    const okGroqJson = (await okGroqRes.json()) as {
      ok: boolean;
      provider: string;
      model: string;
      parsed: {
        type: string;
        prompt: string;
        correctOptionId: string;
        options: Array<{ id: string; text: string }>;
        explanation: string;
        tips: string;
      };
    };
    assert.equal(okGroqJson.ok, true);
    assert.equal(okGroqJson.provider, 'groq');
    assert.equal(okGroqJson.model, 'qwen/qwen3.8-27b');
    assert.equal(okGroqJson.parsed.type, 'single');
    assert.equal(
      okGroqJson.parsed.prompt,
      'Phím tắt nào dùng để <u>sao chép</u> văn bản?'
    );
    assert.equal(okGroqJson.parsed.correctOptionId, 'opt_1');
    assert.equal(okGroqJson.parsed.options[0].text, 'Ctrl + C');
    assert.equal(okGroqJson.parsed.tips, 'C = Copy');

    // Explicit provider: 'gemini' routes to Gemini Flash-Lite
    const okGeminiRes = await fetch(`${mockUrl}/api/questions/parse-from-image`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${lv2Token}`,
      },
      body: JSON.stringify({
        imageBase64DataUrl: sampleImageDataUrl,
        provider: 'gemini',
      }),
    });
    assert.equal(okGeminiRes.status, 200);
    const okGeminiJson = (await okGeminiRes.json()) as {
      ok: boolean;
      provider: string;
      model: string;
    };
    assert.equal(okGeminiJson.provider, 'gemini');
    assert.equal(okGeminiJson.model, 'gemini-3.5-flash-lite');

    mode = 'expired';
    const expiredRes = await fetch(`${mockUrl}/api/questions/parse-from-image`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${masterToken}`,
      },
      body: JSON.stringify({
        imageBase64DataUrl: sampleImageDataUrl,
        provider: 'gemini',
      }),
    });
    assert.equal(expiredRes.status, 400);
    const expiredJson = (await expiredRes.json()) as { error: string };
    assert.match(expiredJson.error, /hết hạn/i);
  } finally {
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  }
});

test('DELETE /api/battle-rooms/:roomId/participants/:studentId enforces RBAC, lobby-only guard, and idempotent disconnect removal', async () => {
  const bootRes = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  assert.equal(bootRes.status, 200);
  const firstClass = bootRes.data.classes[0];
  assert.ok(firstClass);
  const classStudents = bootRes.data.students.filter(
    (s) => s.classId === firstClass.id
  );
  assert.ok(classStudents.length >= 2);
  const [st1, st2] = classStudents;

  // Ensure no lingering lobby room blocks creation in this class
  for (const r of bootRes.data.battleRooms) {
    if (r.classId === firstClass.id && r.status === 'lobby') {
      await apiFetch(`/api/battle-rooms/${r.id}`, {
        method: 'DELETE',
        token: masterToken,
      });
    }
  }

  const createRes = await apiFetch<BattleRoomState>('/api/battle-rooms', {
    method: 'POST',
    token: masterToken,
    body: { classId: firstClass.id },
  });
  assert.equal(createRes.status, 201);
  const roomId = createRes.data.id;

  const join1 = await apiFetch<BattleRoomState>(`/api/battle-rooms/${roomId}/join`, {
    method: 'POST',
    token: masterToken,
    body: { studentId: st1.id },
  });
  assert.equal(join1.status, 200);
  const join2 = await apiFetch<BattleRoomState>(`/api/battle-rooms/${roomId}/join`, {
    method: 'POST',
    token: masterToken,
    body: { studentId: st2.id },
  });
  assert.equal(join2.status, 200);

  // RBAC: teacher_lv1 cannot remove participants
  const forbidden = await apiFetch<{ error: string }>(
    `/api/battle-rooms/${roomId}/participants/${st1.id}`,
    {
      method: 'DELETE',
      token: lv1Token,
    }
  );
  assert.equal(forbidden.status, 403);

  // Remove st1 with ?reason=disconnected -> succeeds & logs disconnect message
  const removeDisconnect = await apiFetch<{
    ok: boolean;
    roomId: string;
    studentId: string;
    removed: boolean;
  }>(
    `/api/battle-rooms/${roomId}/participants/${st1.id}?reason=disconnected`,
    {
      method: 'DELETE',
      token: masterToken,
    }
  );
  assert.equal(removeDisconnect.status, 200);
  assert.equal(removeDisconnect.data.ok, true);
  assert.equal(removeDisconnect.data.removed, true);

  // Verify idempotent repeat call returns removed: false
  const removeAgain = await apiFetch<{
    ok: boolean;
    removed: boolean;
  }>(
    `/api/battle-rooms/${roomId}/participants/${st1.id}?reason=disconnected`,
    {
      method: 'DELETE',
      token: masterToken,
    }
  );
  assert.equal(removeAgain.status, 200);
  assert.equal(removeAgain.data.removed, false);

  const afterKickBoot = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  const roomAfterKick = afterKickBoot.data.battleRooms.find((r) => r.id === roomId);
  assert.ok(roomAfterKick);
  assert.deepEqual(
    roomAfterKick.participants.map((p) => p.studentId),
    [st2.id]
  );
  assert.match(roomAfterKick.events[0]?.message ?? '', /mất kết nối/i);

  // Start room -> removing st2 must be rejected with 409
  const startRes = await apiFetch<BattleRoomState>(`/api/battle-rooms/${roomId}/start`, {
    method: 'POST',
    token: masterToken,
  });
  assert.equal(startRes.status, 200);
  const kickWhilePlaying = await apiFetch<{ error: string }>(
    `/api/battle-rooms/${roomId}/participants/${st2.id}`,
    {
      method: 'DELETE',
      token: masterToken,
    }
  );
  assert.equal(kickWhilePlaying.status, 409);

  // Finish room -> removing st2 must also be rejected with 409
  const finishRes = await apiFetch<BattleRoomState>(`/api/battle-rooms/${roomId}/finish`, {
    method: 'POST',
    token: masterToken,
  });
  assert.equal(finishRes.status, 200);
  const kickWhileFinished = await apiFetch<{ error: string }>(
    `/api/battle-rooms/${roomId}/participants/${st2.id}`,
    {
      method: 'DELETE',
      token: masterToken,
    }
  );
  assert.equal(kickWhileFinished.status, 409);
});

test('POST /api/battle-rooms/:roomId/evaluate grants early max-score Top X break reward once and auto-finishes when last student completes', async () => {
  const { getLocalDb, saveLocalDb } = await import('./localStore.js');
  const bootRes = await apiFetch<AdminDatabase>('/api/bootstrap', {
    token: masterToken,
  });
  assert.equal(bootRes.status, 200);
  const firstClass = bootRes.data.classes[0];
  assert.ok(firstClass);
  const students = bootRes.data.students.filter((s) => s.classId === firstClass.id);
  assert.ok(students.length >= 2);
  const [stMax, stPartial] = students;

  // Clear blocking lobby rooms
  for (const r of bootRes.data.battleRooms) {
    if (r.classId === firstClass.id && r.status === 'lobby') {
      await apiFetch(`/api/battle-rooms/${r.id}`, {
        method: 'DELETE',
        token: masterToken,
      });
    }
  }

  // Configure topRewardCount = 1, breakRewardMinutes = 10
  await apiFetch(`/api/battle-configs/${firstClass.id}`, {
    method: 'PUT',
    token: masterToken,
    body: {
      isEnabled: true,
      title: 'Test Early Award',
      questionSetId: null,
      questionSetName: 'Bộ đề chuẩn · LV1 › OT › OT1',
      teacherName: 'Master',
      moduleFilter: 'computing_fundamentals',
      questionIds: ['q_e1', 'q_e2'],
      fastComboWindowSeconds: 15,
      topRewardCount: 1,
      breakRewardMinutes: 10,
      timeLimitSeconds: 300,
    },
  });

  const createRes = await apiFetch<BattleRoomState>('/api/battle-rooms', {
    method: 'POST',
    token: masterToken,
    body: { classId: firstClass.id },
  });
  assert.equal(createRes.status, 201);
  const roomId = createRes.data.id;

  await apiFetch(`/api/battle-rooms/${roomId}/join`, {
    method: 'POST',
    token: masterToken,
    body: { studentId: stMax.id },
  });
  await apiFetch(`/api/battle-rooms/${roomId}/join`, {
    method: 'POST',
    token: masterToken,
    body: { studentId: stPartial.id },
  });
  await apiFetch(`/api/battle-rooms/${roomId}/start`, {
    method: 'POST',
    token: masterToken,
  });

  // Reset baseline breakState for stMax and mark stMax finished with max score (2/2 = 20đ), stPartial still playing
  const db = getLocalDb();
  const room = db.battleRooms.find((r) => r.id === roomId)!;
  db.breakStates = db.breakStates.filter(
    (b) => b.studentId !== stMax.id && b.studentId !== stPartial.id
  );
  const pMax = room.participants.find((p) => p.studentId === stMax.id)!;
  pMax.answeredCount = 2;
  pMax.correctCount = 2;
  pMax.score = 20;
  pMax.durationSeconds = 40;
  pMax.finished = true;
  pMax.finishedAt = new Date().toISOString();
  saveLocalDb();

  // RBAC: teacher_lv1 gets 403
  const forbidden = await apiFetch(`/api/battle-rooms/${roomId}/evaluate`, {
    method: 'POST',
    token: lv1Token,
  });
  assert.equal(forbidden.status, 403);

  // First evaluate: room stays playing, stMax gets early reward (+10m = 600s)
  const eval1 = await apiFetch<{
    room: BattleRoomState;
    didAutoFinish: boolean;
    earlyAwardedStudentIds: string[];
  }>(`/api/battle-rooms/${roomId}/evaluate`, {
    method: 'POST',
    token: masterToken,
  });
  assert.equal(eval1.status, 200);
  assert.equal(eval1.data.didAutoFinish, false);
  assert.equal(eval1.data.room.status, 'playing');
  assert.deepEqual(eval1.data.earlyAwardedStudentIds, [stMax.id]);

  const brAfterEarly = getLocalDb().breakStates.find((b) => b.studentId === stMax.id);
  assert.ok(brAfterEarly?.expiredAt);
  const grantedAfterEarlyMs = Date.parse(brAfterEarly.expiredAt);

  // Second evaluate while still playing: idempotent, no duplicate reward
  const eval2 = await apiFetch<{
    didAutoFinish: boolean;
    earlyAwardedStudentIds: string[];
  }>(`/api/battle-rooms/${roomId}/evaluate`, {
    method: 'POST',
    token: masterToken,
  });
  assert.equal(eval2.data.didAutoFinish, false);
  assert.deepEqual(eval2.data.earlyAwardedStudentIds, []);

  // Last student finishes with partial score (1/2 = 10đ) -> auto-finish, NO double reward for stMax
  const db2 = getLocalDb();
  const room2 = db2.battleRooms.find((r) => r.id === roomId)!;
  const pPart = room2.participants.find((p) => p.studentId === stPartial.id)!;
  pPart.answeredCount = 2;
  pPart.correctCount = 1;
  pPart.score = 10;
  pPart.durationSeconds = 55;
  pPart.finished = true;
  pPart.finishedAt = new Date().toISOString();
  saveLocalDb();

  const evalFinal = await apiFetch<{
    room: BattleRoomState;
    didAutoFinish: boolean;
    earlyAwardedStudentIds: string[];
  }>(`/api/battle-rooms/${roomId}/evaluate`, {
    method: 'POST',
    token: masterToken,
  });
  assert.equal(evalFinal.status, 200);
  assert.equal(evalFinal.data.didAutoFinish, true);
  assert.equal(evalFinal.data.room.status, 'finished');

  // Verify stMax expiredAt did NOT increase by another +10 minutes!
  const brAfterFinish = getLocalDb().breakStates.find((b) => b.studentId === stMax.id);
  assert.ok(brAfterFinish?.expiredAt);
  assert.equal(Date.parse(brAfterFinish.expiredAt), grantedAfterEarlyMs);
  assert.equal(
    getLocalDb().breakStates.find((b) => b.studentId === stPartial.id),
    undefined
  );
});

















