import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../data/seedData';
import {
  buildFullDatabaseSupabasePayload,
  ensureSupabaseUuid,
  mapBattleConfigRowToDomain,
  mapBattleRoomsFromRows,
  mapBreakStateRowToDomain,
  mapClassRowToDomain,
  mapClassTaskConfigsFromRows,
  mapQuestionBankRowsToDomain,
  mapSchoolRowToDomain,
  mapStudentRowToDomain,
  mapSubmissionsFromRows,
} from './supabaseMappers';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

test('ensureSupabaseUuid preserves valid UUIDs and deterministically converts non-UUID strings', () => {
  const realUuid = '550e8400-e29b-41d4-a716-446655440000';
  assert.equal(ensureSupabaseUuid(realUuid), realUuid);

  const a1 = ensureSupabaseUuid('room_6a1_live');
  const a2 = ensureSupabaseUuid('room_6a1_live');
  const b = ensureSupabaseUuid('room_6a1_history_01');
  assert.equal(a1, a2);
  assert.notEqual(a1, b);
  assert.match(a1, UUID_PATTERN);
  assert.match(b, UUID_PATTERN);
});

test('buildFullDatabaseSupabasePayload maps all 17 tables cleanly with valid UUIDs and FK consistency', () => {
  const seed = createSeedDatabase();
  const payload = buildFullDatabaseSupabasePayload(seed);

  assert.equal(payload.schools.length, seed.schools.length);
  assert.equal(payload.classes.length, seed.classes.length);
  assert.equal(payload.students.length, seed.students.length);
  assert.equal(payload.adminTeachers.length, seed.teachers.length);
  assert.equal(payload.modules.length, seed.modules.length);
  assert.equal(payload.categories.length, seed.knowledgeCategories.length);
  assert.equal(payload.parts.length, seed.knowledgeParts.length);
  assert.equal(payload.questions.length, seed.questions.length);
  assert.equal(payload.questionSets.length, seed.questionSets.length);
  assert.equal(payload.classTaskConfigs.length, seed.classTaskConfigs.length);
  assert.equal(payload.submissions.length, seed.submissions.length);
  assert.equal(payload.breakStates.length, seed.breakStates.length);
  assert.equal(payload.battleConfigs.length, seed.battleConfigs.length);
  assert.equal(payload.battleRooms.length, seed.battleRooms.length);

  for (const sub of payload.submissions) {
    assert.match(sub.id, UUID_PATTERN);
  }
  for (const room of payload.battleRooms) {
    assert.match(room.id, UUID_PATTERN);
  }
  for (const p of payload.battleParticipants) {
    assert.match(p.room_id, UUID_PATTERN);
  }
  for (const ev of payload.battleEvents) {
    assert.match(ev.id, UUID_PATTERN);
    assert.match(ev.room_id, UUID_PATTERN);
  }
});

test('domain row mappers round-trip schools, classes, students, question bank, tasks, submissions, breaks, and battles', () => {
  const seed = createSeedDatabase();
  const payload = buildFullDatabaseSupabasePayload(seed);

  const schools = payload.schools.map((r) => mapSchoolRowToDomain(r as unknown as Record<string, unknown>));
  assert.deepEqual(schools, seed.schools);

  const classes = payload.classes.map((r) => mapClassRowToDomain(r as unknown as Record<string, unknown>));
  assert.deepEqual(classes, seed.classes);

  const students = payload.students.map((r) => mapStudentRowToDomain(r as unknown as Record<string, unknown>));
  assert.deepEqual(students, seed.students);

  const qb = mapQuestionBankRowsToDomain({
    moduleRows: payload.modules as unknown as Array<Record<string, unknown>>,
    categoryRows: payload.categories as unknown as Array<Record<string, unknown>>,
    partRows: payload.parts as unknown as Array<Record<string, unknown>>,
    questionRows: payload.questions as unknown as Array<Record<string, unknown>>,
    setRows: payload.questionSets as unknown as Array<Record<string, unknown>>,
  });
  assert.equal(qb.modules.length, seed.modules.length);
  assert.equal(qb.questions.length, seed.questions.length);
  assert.equal(qb.questionSets.length, seed.questionSets.length);

  const taskConfigs = mapClassTaskConfigsFromRows(
    payload.classTaskConfigs as unknown as Array<Record<string, unknown>>,
    payload.classTasks as unknown as Array<Record<string, unknown>>
  );
  assert.equal(taskConfigs.length, seed.classTaskConfigs.length);
  assert.equal(taskConfigs[0].tasks.length, seed.classTaskConfigs[0].tasks.length);

  const subs = mapSubmissionsFromRows(
    payload.submissions as unknown as Array<Record<string, unknown>>,
    students,
    taskConfigs
  );
  assert.equal(subs.length, seed.submissions.length);
  assert.equal(subs[0].studentName, seed.submissions[0].studentName);
  assert.equal(subs[0].taskTitle, seed.submissions[0].taskTitle);

  const breaks = payload.breakStates.map((r) =>
    mapBreakStateRowToDomain(r as unknown as Record<string, unknown>)
  );
  assert.equal(breaks.length, seed.breakStates.length);
  assert.equal(breaks[0].status, seed.breakStates[0].status);

  const bConfigs = payload.battleConfigs.map((r) =>
    mapBattleConfigRowToDomain(r as unknown as Record<string, unknown>)
  );
  assert.equal(bConfigs.length, seed.battleConfigs.length);

  const rooms = mapBattleRoomsFromRows(
    payload.battleRooms as unknown as Array<Record<string, unknown>>,
    payload.battleParticipants as unknown as Array<Record<string, unknown>>,
    payload.battleEvents as unknown as Array<Record<string, unknown>>
  );
  assert.equal(rooms.length, seed.battleRooms.length);
  assert.equal(rooms[0].participants.length, seed.battleRooms[0].participants.length);
  assert.equal(rooms[0].events.length, seed.battleRooms[0].events.length);

  const matrixQ = qb.questions.find((q) => q.type === 'matrix_choice');
  assert.ok(matrixQ);
  assert.ok('slots' in matrixQ.payload);
  assert.equal(matrixQ.payload.slots.length, 6);

  const mappedCats = mapQuestionBankRowsToDomain({
    moduleRows: [
      { id: 'm_legacy', code: 'computing_fundamentals', level: 'LV1', title: 'LV1' },
      {
        id: 'm_off',
        code: 'key_applications',
        level: 'LV2',
        title: 'LV2',
        is_enabled: false,
      },
    ],
    categoryRows: [
      { id: 'c_legacy', module: 'computing_fundamentals', code: 'GM', title: 'GM' },
      {
        id: 'c_off',
        module: 'computing_fundamentals',
        code: 'OT',
        title: 'OT',
        is_enabled: false,
      },
    ],
    partRows: [
      {
        id: 'p_legacy',
        module: 'computing_fundamentals',
        level: 'LV1',
        category: 'OT',
        code: 'OT1',
        title: 'OT1',
      },
      {
        id: 'p_off',
        module: 'computing_fundamentals',
        level: 'LV1',
        category: 'OT',
        code: 'OT2',
        title: 'OT2',
        is_enabled: false,
      },
    ],
    questionRows: [],
    setRows: [],
  });
  assert.equal(mappedCats.modules[0].isEnabled, true);
  assert.equal(mappedCats.modules[1].isEnabled, false);
  assert.equal(mappedCats.knowledgeCategories[0].isEnabled, true);
  assert.equal(mappedCats.knowledgeCategories[1].isEnabled, false);
  assert.equal(mappedCats.knowledgeParts[0].isEnabled, true);
  assert.equal(mappedCats.knowledgeParts[1].isEnabled, false);

  const legacyStudent = mapStudentRowToDomain({
    id: 'st_legacy_row',
    class_id: 'class_nd_6a1',
    full_name: 'Phạm Bảo Ngọc',
    student_code: '6A1-99',
    password_hash: 'phambaongoc',
    is_custom_password: false,
    always_break_ready: false,
    created_at: '2026-11-29T00:00:00.000Z',
  });
  assert.equal(legacyStudent.lastName, 'Phạm Bảo');
  assert.equal(legacyStudent.firstName, 'Ngọc');
  assert.equal(legacyStudent.fullName, 'Phạm Bảo Ngọc');
});

test('buildFullDatabaseSupabasePayload and mapSubmissionsFromRows preserve submissions and task_title after task deletion', () => {
  const seed = createSeedDatabase();
  const sampleStudent = seed.students[0];
  const sampleClass = seed.classes.find((c) => c.id === sampleStudent.classId)!;
  const deletedSub = {
    id: 'sub_deleted_task_01',
    studentId: sampleStudent.id,
    studentName: sampleStudent.fullName,
    studentCode: sampleStudent.studentCode,
    schoolId: sampleClass.schoolId,
    classId: sampleStudent.classId,
    taskId: 'task_already_deleted',
    taskTitle: 'Bài tập cũ đã xóa',
    score: 80,
    correctCount: 8,
    totalCount: 10,
    durationSeconds: 120,
    completedAt: '2026-12-10T08:30:00.000Z',
    attemptNumber: 1,
    requiredAttempts: 1,
    minScore: 60,
    metMinScore: true,
  };

  const payload = buildFullDatabaseSupabasePayload({
    ...seed,
    submissions: [deletedSub, ...seed.submissions],
  });

  const mappedRow = payload.submissions.find(
    (row) => row.task_id === 'task_already_deleted'
  );
  assert.ok(mappedRow, 'Submission for deleted task must remain in payload');
  assert.equal(mappedRow.task_title, 'Bài tập cũ đã xóa');

  const roundTripped = mapSubmissionsFromRows(
    [mappedRow as unknown as Record<string, unknown>],
    seed.students,
    seed.classTaskConfigs
  );
  assert.equal(roundTripped.length, 1);
  assert.equal(roundTripped[0].taskId, 'task_already_deleted');
  assert.equal(roundTripped[0].taskTitle, 'Bài tập cũ đã xóa');
  assert.equal(roundTripped[0].completedAt, '2026-12-10T08:30:00.000Z');
});

test('class primary_levels and student_rank round-trip cleanly and fall back safely on legacy rows', () => {
  const seed = createSeedDatabase();
  const customClass = {
    ...seed.classes[0],
    grade: 'Khối 6',
    primaryLevels: ['LV1', 'LV2'] as Array<'LV1' | 'LV2' | 'LV3'>,
  };
  const customStudent = {
    ...seed.students[0],
    studentRank: 'D' as const,
  };
  const payload = buildFullDatabaseSupabasePayload({
    ...seed,
    classes: [customClass],
    students: [customStudent],
  });

  assert.deepEqual(payload.classes[0].primary_levels, ['LV1', 'LV2']);
  assert.equal(payload.students[0].student_rank, 'D');

  const mappedClass = mapClassRowToDomain(
    payload.classes[0] as unknown as Record<string, unknown>
  );
  assert.deepEqual(mappedClass.primaryLevels, ['LV1', 'LV2']);

  const mappedStudent = mapStudentRowToDomain(
    payload.students[0] as unknown as Record<string, unknown>
  );
  assert.equal(mappedStudent.studentRank, 'D');

  // Legacy rows without primary_levels or student_rank
  const legacyClass = mapClassRowToDomain({
    id: 'cls_legacy',
    school_id: seed.schools[0].id,
    name: '8A9',
    grade: 'Khối 8',
    created_at: '2026-12-01T00:00:00.000Z',
  });
  assert.deepEqual(legacyClass.primaryLevels, ['LV3']);

  const legacyStudent = mapStudentRowToDomain({
    id: 'st_legacy',
    class_id: 'cls_legacy',
    full_name: 'Trần Văn Nam',
    student_code: '8A9-01',
    password_hash: 'tranvannam',
    is_custom_password: false,
    always_break_ready: false,
    created_at: '2026-12-01T00:00:00.000Z',
  });
  assert.equal(legacyStudent.studentRank, null);
});

