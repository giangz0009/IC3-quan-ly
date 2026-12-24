import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyQuestionSetToTaskDraft,
  areAllBattleParticipantsFinished,
  BATTLE_DISCONNECT_KICK_GRACE_MS,
  BATTLE_FINISHED_CLEANUP_GRACE_MS,
  BATTLE_LOBBY_IDLE_CLEANUP_MS,
  BATTLE_SUBMISSION_TASK_PREFIX,
  battleMinutesToSeconds,
  buildAdminTeachersSupabasePayload,
  buildAutoTaskTitle,
  buildBattlePresenceChannelName,
  buildBattleStandardBankLabel,
  buildBattleSubmissionId,
  buildBattleSubmissionRecordsForRoom,
  buildBattleTaskId,
  buildEarlyBattleSubmissionRecord,
  buildClassStudentGradebookReport,
  buildClassSubmissionExportRows,
  buildCombinedQuestionSetAutoTitle,
  buildExplanationInsertHtml,
  buildGradebookClipboardText,
  buildHotspotTargetFromPoints,
  buildQuestionBankExportPackage,
  buildQuestionBankSupabasePayload,
  buildQuestionPayloadWithImage,
  buildQuestionSetAutoTitle,
  buildStudentTaskBestSubmissions,
  buildQuestionPayloadWithoutImage,
  buildRandomQuestionSetPayload,
  buildReorderedPartUpdates,
  calculateIC3Score,
  canBatchToggleKnowledgeParts,
  canDeleteOrDemoteMaster,
  classifyStudentGradeRank,
  computeClassPersistedStudentRanks,
  collectHotspotStoragePathsToDelete,
  compareVietnameseStudentNames,
  composeExplanationContent,
  computeAuthoritativeNowMs,
  computeBattleBreakRewardState,
  computeBreakUnlockState,
  computeResetBreakState,
  convertClipboardHtmlToExplanation,
  convertSubmissionToScale10,
  diffRemovedExplanationStorageUrls,
  evaluateTaskCompletion,
  extractBase64ImageParts,
  extractExplanationImageUrls,
  extractExplanationPlainText,
  extractBattleExamTasksForGradebook,
  extractOnlineStudentIdsFromPresenceState,
  extractPromptPlainText,
  extractTaskAssignedDateKey,
  extractHotspotStoragePathFromUrl,
  extractImageFileFromClipboardData,
  extractQuestionSearchFields,
  extractQuestionStoragePaths,
  filterClassTaskSubmissions,
  filterClassesByGradeAndQuery,
  filterIC3ModulesByReadiness,
  filterKnowledgeCategoriesByReadiness,
  filterKnowledgePartsByReadiness,
  filterSchools,
  filterStudentsByStatusAndQuery,
  filterTeachers,
  filterUnreferencedStoragePaths,
  findBlockingLobbyBattleRoom,
  findDisconnectedLobbyParticipants,
  findEarlyAwardEligibleParticipants,
  findExpiredBattleRoomIds,
  findPlayingExpiredBattleRoomIds,
  findInactiveTaskPartError,
  findNewlyArrivedSubmissions,
  formatBattleTimeLimitMinutes,
  formatClassesToCsv,
  formatNewSubmissionsToast,
  formatQuestionBankToCsv,
  formatQuestionOrderSummary,
  formatStudentsToCsv,
  formatSubmissionDateTime,
  formatSubmissionsToCsv,
  formatSupabaseLoadingStatus,
  formatTaskTitleDate,
  generateNextStudentCode,
  getActiveCategoriesForModuleInTasks,
  getActiveKnowledgePartsForTasks,
  getActiveModuleLevelOptions,
  getActiveModuleLevels,
  getActiveModulesForTasks,
  getActiveQuestionSetFilterOptions,
  getActiveQuestionSetsForTasks,
  getCategoriesForModuleWithVirtuals,
  getClassPrimaryActivePartColumns,
  getDefaultActiveLevelsForClassGrade,
  getDefaultLevelsForClassGrade,
  getCombineCandidatePartsByLevel,
  getCategoryAggregateQuestionsSorted,
  getDefaultInstructionForQuestionType,
  getEligibleQuestionsForRandomSet,
  getFilteredQuestionOrderBounds,
  getHotspotTargetCenter,
  getHotspotTargets,
  getNextBattleMatchRoundOnReset,
  getNextTopicOrder,
  getObsoleteHotspotStoragePath,
  getObsoleteQuestionStoragePathsOnUpdate,
  getPartQuestionsSorted,
  getQuestionSetFilterQuestions,
  getStudentBreakDisplayInfo,
  getSubmissionDateKey,
  getSubmissionTaskFilterOptions,
  getTeacherPermissionDetails,
  getTeacherPermissions,
  getVisibleSelectionState,
  getBattleSubmissionSnapshot,
  groupBattleSubmissionHistory,
  gradeQuestion,
  isBattleRoomExpiredForCleanup,
  isBattleRoomPlayingExpired,
  isBattleSubmission,
  isBattleTaskId,
  isIC3ModuleEnabled,
  isKnowledgeCategoryEnabled,
  mergeBattleConfigPreservingMatchRound,
  isKnowledgePartEnabled,
  isPassingIC3Score,
  isSafeExplanationImageUrl,
  isSafeRemoteSupabaseUrl,
  sortStudentsVietnameseAlpha,
  isStudentBreakUnlocked,
  joinStudentFullName,
  mapGeminiErrorToVietnameseMessage,
  mapGroqErrorToVietnameseMessage,
  mapSupabaseRowToAdminTeacher,
  matchQuestionByKeyword,
  mergeLiveActivityIntoDatabase,
  mergeQuestionBankImport,
  mergeKnowledgePartsWithinLevel,
  mergeRemoteTeachersWithLocal,
  moveClassTaskInList,
  normalizeAdminRole,
  normalizeHotspotStoragePath,
  normalizeHotspotTargets,
  normalizeClassPrimaryLevels,
  normalizeParsedQuestionFromAiOutput,
  normalizeSchoolClassGrade,
  normalizeStudentDeleteIds,
  normalizeStudentRank,
  normalizeSubmissionDeleteIds,
  normalizeTeacherStatus,
  normalizeVietnamesePassword,
  orderClassTasksForDisplay,
  orderClassTasksNewestFirst,
  parseBattleStandardBankLabel,
  parseClassesCsv,
  parseClassesTabularRows,
  parseExplanationBlocks,
  parseExplanationInlineSegments,
  parsePromptLines,
  parseQuestionBankImportInput,
  parseRawJsonFromModelText,
  parseStudentsCsv,
  parseStudentsTabularRows,
  pickQuestionsBySelectedIds,
  pickRandomQuestions,
  pruneSelectedStudentIds,
  rankBattleParticipants,
  removeClassTaskAtIndex,
  removeExplanationImageUrl,
  removeStudentsAndRelatedRecords,
  removeSubmissionsByIds,
  replaceExplanationImageUrls,
  resolveBreakStateAtTime,
  resolveDefaultBankPartForModal,
  resolveQuestionAiProvider,
  resolveQuestionImageRemovePlan,
  resolveSchoolAndClassSelection,
  resolveBattleEarlyAwardEligibility,
  resolveBattleParticipantOnline,
  resolveStudentNameParts,
  resolveToastVariant,
  resolveUpdatedQuestionTips,
  sanitizeExplanationContent,
  sanitizePromptContent,
  searchQuestionsByKeyword,
  secondsToBattleMinutes,
  selectFilteredQuestionsByOrderRange,
  selectStudentsForBreakReset,
  shouldExpandExplanationByDefault,
  shouldUploadHotspotFileOnSave,
  shouldUploadQuestionImageOnSave,
  sliceQuestionsByOrderRange,
  splitExplanationRichTextAndImages,
  splitVietnameseFullName,
  suggestDefaultMinScore,
  summarizeClassStudentStats,
  summarizeClassTaskSubmissions,
  summarizeStudentTaskBestSubmissions,
  summarizeIC3ModuleReadiness,
  summarizeKnowledgeCategoryReadiness,
  summarizeKnowledgePartReadiness,
  summarizeSchoolHierarchyStats,
  summarizeTeachersByRole,
  summarizeTeacherStatuses,
  toggleSelectAllVisibleIds,
  toggleSelectAllVisibleStudents,
  toggleStudentSelection,
  validateStudentPassword,
} from './ic3Rules';
import type {
  AdminTaskStatRecord,
  BattleParticipant,
  ClassTaskItem,
  IC3Module,
  IC3ModuleRecord,
  KnowledgeCategoryRecord,
  KnowledgePart,
  Question,
  QuestionSet,
  StudentBreakState,
  StudentProfile,
  ClassBattleConfig,
} from '../types/ic3';

test('normalizeVietnamesePassword handles Đ/đ, accents, and spaces accurately', () => {
  assert.equal(normalizeVietnamesePassword('Đỗ Gia Huy'), 'dogiahuy');
  assert.equal(normalizeVietnamesePassword('Nguyễn Văn An'), 'nguyenvanan');
  assert.equal(normalizeVietnamesePassword('  Trần Thị Minh Thư  '), 'tranthiminhthu');
  assert.equal(normalizeVietnamesePassword('Lê Hoàng Phúc 01'), 'lehoangphuc01');
});

test('validateStudentPassword enforces length, no whitespace, and non-duplicate', () => {
  assert.equal(validateStudentPassword('abc').valid, false);
  assert.equal(validateStudentPassword('ab cd').valid, false);
  assert.equal(validateStudentPassword('dogiahuy', 'dogiahuy').valid, false);
  assert.equal(validateStudentPassword('huy2026', 'dogiahuy').valid, true);
});

test('calculateIC3Score, suggestDefaultMinScore, and passing threshold compute 10 points per correct answer', () => {
  assert.equal(calculateIC3Score(7, 10), 70);
  assert.equal(calculateIC3Score(10, 10), 100);
  assert.equal(calculateIC3Score(3, 5), 30);
  assert.equal(calculateIC3Score(120, 120), 1200);
  assert.equal(calculateIC3Score(9, 5), 50); // clamped to totalCount
  assert.equal(calculateIC3Score(0, 10), 0);
  assert.equal(calculateIC3Score(5, 0), 0);

  assert.equal(suggestDefaultMinScore(0), 0);
  assert.equal(suggestDefaultMinScore(3), 30);
  assert.equal(suggestDefaultMinScore(4), 30);
  assert.equal(suggestDefaultMinScore(5), 40);
  assert.equal(suggestDefaultMinScore(10), 70);
  assert.equal(suggestDefaultMinScore(120), 840);

  assert.equal(isPassingIC3Score(70), true);
  assert.equal(isPassingIC3Score(60), false);
  assert.equal(isPassingIC3Score(40, 5), true);
  assert.equal(isPassingIC3Score(30, 5), false);
});

test('gradeQuestion correctly evaluates all 5 IC3 question types', () => {
  const base = {
    module: 'computing_fundamentals' as const,
    level: 'LV1' as const,
    category: 'GM' as const,
    contentCode: 'GM1',
    topicOrder: 1,
    topic: 'Test',
    prompt: 'Prompt',
    explanation: '',
    createdAt: '',
    updatedAt: '',
  };

  const singleQ: Question = {
    ...base,
    id: 'q1',
    type: 'single',
    payload: {
      options: [
        { id: 'a', text: 'RAM' },
        { id: 'b', text: 'SSD' },
      ],
      correctOptionId: 'a',
    },
  };
  assert.equal(gradeQuestion(singleQ, 'a'), true);
  assert.equal(gradeQuestion(singleQ, 'b'), false);

  const multiQ: Question = {
    ...base,
    id: 'q2',
    type: 'multiple',
    payload: {
      options: [
        { id: 'a', text: '1' },
        { id: 'b', text: '2' },
        { id: 'c', text: '3' },
      ],
      correctOptionIds: ['a', 'c'],
    },
  };
  assert.equal(gradeQuestion(multiQ, ['c', 'a']), true);
  assert.equal(gradeQuestion(multiQ, ['a']), false);
  assert.equal(gradeQuestion(multiQ, ['a', 'b', 'c']), false);

  const tfQ: Question = {
    ...base,
    id: 'q3',
    type: 'true_false',
    payload: {
      statements: [
        { id: 's1', text: 'CPU là bộ xử lý', isTrue: true },
        { id: 's2', text: 'ROM ghi tự do', isTrue: false },
      ],
    },
  };
  assert.equal(gradeQuestion(tfQ, { s1: true, s2: false }), true);
  assert.equal(gradeQuestion(tfQ, { s1: true, s2: true }), false);

  const matchQ: Question = {
    ...base,
    id: 'q4',
    type: 'matching',
    payload: {
      matchingLeft: [
        { id: 'l1', text: 'Ctrl+C' },
        { id: 'l2', text: 'Ctrl+V' },
      ],
      matchingRight: [
        { id: 'r1', text: 'Dán' },
        { id: 'r2', text: 'Sao chép' },
      ],
      correctPairs: [
        { leftId: 'l1', rightId: 'r2' },
        { leftId: 'l2', rightId: 'r1' },
      ],
    },
  };
  assert.equal(gradeQuestion(matchQ, { l1: 'r2', l2: 'r1' }), true);
  assert.equal(gradeQuestion(matchQ, { l1: 'r1', l2: 'r2' }), false);

  const hotspotQ: Question = {
    ...base,
    id: 'q5',
    type: 'hotspot',
    payload: {
      hotspotType: 'word_ribbon',
      imageAlt: 'Word Ribbon',
      hotspotTarget: {
        label: 'In đậm (Bold)',
        minX: 20,
        minY: 30,
        maxX: 30,
        maxY: 45,
      },
    },
  };
  assert.equal(gradeQuestion(hotspotQ, { x: 25, y: 38 }), true);
  // Tolerance ±1.5%
  assert.equal(gradeQuestion(hotspotQ, { x: 18.8, y: 46.2 }), true);
  assert.equal(gradeQuestion(hotspotQ, { x: 15, y: 38 }), false);
});

test('evaluateTaskCompletion and isStudentBreakUnlocked enforce requiredAttempts and minScore', () => {
  const tasks: ClassTaskItem[] = [
    {
      id: 't1',
      classId: 'c1',
      orderIndex: 1,
      title: 'Task 1',
      description: '',
      level: 'LV1',
      category: 'GM',
      contentCode: 'GM1',
      moduleFilter: 'all',
      quizMode: 'practice',
      questionIds: ['q1'],
      estimatedMinutes: 10,
      requiredAttempts: 2,
      minScore: 70,
    },
  ];

  const subs: AdminTaskStatRecord[] = [
    {
      id: 's1',
      studentId: 'st1',
      studentName: 'A',
      studentCode: 'HS01',
      schoolId: 'sc1',
      classId: 'c1',
      taskId: 't1',
      taskTitle: 'Task 1',
      score: 60,
      correctCount: 6,
      totalCount: 10,
      durationSeconds: 120,
      completedAt: '2026-11-10T10:00:00Z',
      attemptNumber: 1,
      requiredAttempts: 2,
      minScore: 70,
      metMinScore: false,
    },
    {
      id: 's2',
      studentId: 'st1',
      studentName: 'A',
      studentCode: 'HS01',
      schoolId: 'sc1',
      classId: 'c1',
      taskId: 't1',
      taskTitle: 'Task 1',
      score: 80,
      correctCount: 8,
      totalCount: 10,
      durationSeconds: 110,
      completedAt: '2026-11-10T10:05:00Z',
      attemptNumber: 2,
      requiredAttempts: 2,
      minScore: 70,
      metMinScore: true,
    },
  ];

  const eval1 = evaluateTaskCompletion(subs, 'st1', tasks[0]);
  assert.equal(eval1.qualifyingAttempts, 1);
  assert.equal(eval1.completed, false);
  assert.equal(isStudentBreakUnlocked(tasks, subs, 'st1'), false);

  subs.push({
    ...subs[1],
    id: 's3',
    score: 90,
    correctCount: 9,
    attemptNumber: 3,
  });

  const eval2 = evaluateTaskCompletion(subs, 'st1', tasks[0]);
  assert.equal(eval2.qualifyingAttempts, 2);
  assert.equal(eval2.bestScore, 90);
  assert.equal(eval2.completed, true);
  assert.equal(isStudentBreakUnlocked(tasks, subs, 'st1'), true);
});

test('rankBattleParticipants sorts by score DESC then durationSeconds ASC and rewards Top X', () => {
  const baseParticipant = {
    roomId: 'r1',
    connected: true,
    answeredCount: 10,
    finished: true,
    shieldCharges: 0,
    pendingCardChoices: 0,
    attacksUsed: 0,
    defensesUsed: 0,
    attacksBlocked: 0,
    activeDebuffs: [],
    currentPairCount: 0,
    currentPairElapsedSeconds: 0,
    joinedAt: '',
  };

  const participants: BattleParticipant[] = [
    {
      ...baseParticipant,
      studentId: 'st2',
      studentName: 'Bình',
      studentCode: 'HS02',
      correctCount: 9,
      score: 900,
      durationSeconds: 140,
    },
    {
      ...baseParticipant,
      studentId: 'st1',
      studentName: 'An',
      studentCode: 'HS01',
      correctCount: 9,
      score: 900,
      durationSeconds: 95,
    },
    {
      ...baseParticipant,
      studentId: 'st3',
      studentName: 'Châu',
      studentCode: 'HS03',
      correctCount: 8,
      score: 800,
      durationSeconds: 80,
    },
  ];

  const ranked = rankBattleParticipants(participants, 10, 2, 15);
  assert.deepEqual(
    ranked.map((r) => [r.rank, r.studentName, r.rewardedBreakMinutes]),
    [
      [1, 'An', 15],
      [2, 'Bình', 15],
      [3, 'Châu', 0],
    ]
  );
});

test('parseStudentsCsv and formatSubmissionsToCsv handle Vietnamese data and auto-codes', () => {
  assert.equal(generateNextStudentCode('6A1', []), '6A1-01');
  assert.equal(
    generateNextStudentCode('6A1', ['6A1-01', '6A1-05', 'DEMO-BREAK']),
    '6A1-06'
  );

  const csv = 'Họ,Tên,Mã HS\nĐỗ Gia,Huy,MANUAL-99\nLê Minh,Anh,';
  const parsed = parseStudentsCsv(csv, '6A1', ['6A1-05']);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].lastName, 'Đỗ Gia');
  assert.equal(parsed.rows[0].firstName, 'Huy');
  assert.equal(parsed.rows[0].fullName, 'Đỗ Gia Huy');
  assert.equal(parsed.rows[0].studentCode, '6A1-06');
  assert.equal(parsed.rows[0].defaultPassword, 'dogiahuy');
  assert.equal(parsed.rows[0].alwaysBreakReady, false);
  assert.equal(parsed.rows[1].lastName, 'Lê Minh');
  assert.equal(parsed.rows[1].firstName, 'Anh');
  assert.equal(parsed.rows[1].fullName, 'Lê Minh Anh');
  assert.equal(parsed.rows[1].studentCode, '6A1-07');
  assert.equal(parsed.rows[1].defaultPassword, 'leminhanh');
  assert.equal(parsed.rows[1].alwaysBreakReady, false);

  const out = formatSubmissionsToCsv([], [], []);
  assert.equal(out.startsWith('\uFEFF'), true);
  assert.equal(out.includes('Điểm,Số câu đúng'), true);
});

test('part question ordering, range slicing, and reordering work accurately', () => {
  const mkQ = (id: string, contentCode: string, topicOrder: number): Question => ({
    id,
    module: 'computing_fundamentals',
    level: 'LV1',
    category: 'GM',
    contentCode,
    topicOrder,
    topic: 'Test',
    type: 'single',
    prompt: `Prompt ${id}`,
    payload: {
      options: [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
      ],
      correctOptionId: 'a',
    },
    explanation: '',
    createdAt: '2026-11-15T08:00:00Z',
    updatedAt: '2026-11-15T08:00:00Z',
  });

  const qs = [
    mkQ('q3', 'GM1', 3),
    mkQ('q1', 'GM1', 1),
    mkQ('q2', 'GM1', 2),
    mkQ('q_other', 'GM2', 1),
  ];

  const sorted = getPartQuestionsSorted(qs, 'computing_fundamentals', 'GM', 'GM1');
  assert.deepEqual(
    sorted.map((q) => q.id),
    ['q1', 'q2', 'q3']
  );

  assert.equal(
    getNextTopicOrder(qs, 'computing_fundamentals', 'GM', 'GM1'),
    4
  );
  assert.equal(
    getNextTopicOrder(qs, 'computing_fundamentals', 'GM', 'GM3'),
    1
  );

  const sliced = sliceQuestionsByOrderRange(
    qs,
    'computing_fundamentals',
    'GM',
    'GM1',
    2,
    3
  );
  assert.deepEqual(
    sliced.map((q) => q.id),
    ['q2', 'q3']
  );

  const updates = buildReorderedPartUpdates(
    qs,
    'computing_fundamentals',
    'GM',
    'GM1',
    'q2',
    -1
  );
  assert.deepEqual(updates, [
    { id: 'q2', topicOrder: 1 },
    { id: 'q1', topicOrder: 2 },
    { id: 'q3', topicOrder: 3 },
  ]);
});

test('buildQuestionBankSupabasePayload synthesizes missing FK parents and normalizes codes', () => {
  const payload = buildQuestionBankSupabasePayload({
    modules: [],
    knowledgeCategories: [],
    knowledgeParts: [],
    questions: [
      {
        id: 'q_custom',
        module: 'ai_literacy',
        level: 'lv4',
        category: 'th',
        contentCode: 'th1',
        topicOrder: 1,
        topic: 'Prompt AI',
        type: 'single',
        prompt: 'What is a prompt?',
        payload: {
          options: [
            { id: 'a', text: 'Câu lệnh hướng dẫn AI' },
            { id: 'b', text: 'Ổ cứng SSD' },
          ],
          correctOptionId: 'a',
        },
        explanation: '',
        createdAt: '2026-11-18T00:00:00Z',
        updatedAt: '2026-11-18T00:00:00Z',
      },
    ],
    questionSets: [
      {
        id: 'set_1',
        title: 'Bộ đề LV4',
        description: '',
        level: 'LV4',
        category: 'th',
        contentCode: 'th1',
        questionIds: ['q_custom'],
        createdAt: '2026-11-18T00:00:00Z',
        updatedAt: '2026-11-18T00:00:00Z',
      },
    ],
  });

  assert.equal(payload.modules.length, 1);
  assert.equal(payload.modules[0].code, 'ai_literacy');
  assert.equal(payload.modules[0].level, 'LV4');

  assert.equal(payload.categories.length, 1);
  assert.equal(payload.categories[0].module, 'ai_literacy');
  assert.equal(payload.categories[0].code, 'TH');

  assert.equal(payload.parts.length, 1);
  assert.equal(payload.parts[0].module, 'ai_literacy');
  assert.equal(payload.parts[0].category, 'TH');
  assert.equal(payload.parts[0].code, 'TH1');

  assert.equal(payload.questions[0].category, 'TH');
  assert.equal(payload.questions[0].content_code, 'TH1');
  assert.equal(payload.questionSets[0].category, 'TH');
});

test('multi-select helpers select all visible, pick non-contiguous in order, and format summary', () => {
  const mkQ = (id: string, topicOrder: number): Question => ({
    id,
    module: 'computing_fundamentals',
    level: 'LV1',
    category: 'GM',
    contentCode: 'GM1',
    topicOrder,
    topic: 'Test',
    type: 'single',
    prompt: `Q${topicOrder}`,
    payload: {
      options: [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
      ],
      correctOptionId: 'a',
    },
    explanation: '',
    createdAt: '2026-11-15T08:00:00Z',
    updatedAt: '2026-11-15T08:00:00Z',
  });

  const sorted = [mkQ('q1', 1), mkQ('q2', 2), mkQ('q3', 3), mkQ('q4', 4)];

  // Select all visible when partially selected
  assert.deepEqual(
    toggleSelectAllVisibleIds(['q1'], ['q1', 'q2', 'q3']),
    ['q1', 'q2', 'q3']
  );

  // Deselect all visible when all visible are already selected (preserve hidden selection q4)
  assert.deepEqual(
    toggleSelectAllVisibleIds(['q4', 'q1', 'q2', 'q3'], ['q1', 'q2', 'q3']),
    ['q4']
  );

  // Pick non-contiguous selected IDs in ascending topicOrder regardless of click order
  const picked = pickQuestionsBySelectedIds(sorted, ['q4', 'q1', 'q3']);
  assert.deepEqual(
    picked.map((q) => q.id),
    ['q1', 'q3', 'q4']
  );

  assert.equal(formatQuestionOrderSummary(picked), 'Câu 1, Câu 3, Câu 4');
  assert.equal(
    formatQuestionOrderSummary(picked, 2),
    'Câu 1, Câu 3 (+1 câu)'
  );
});

test('formatSupabaseLoadingStatus formats empty, single, and concurrent Supabase tasks', () => {
  assert.equal(formatSupabaseLoadingStatus([]), null);
  assert.equal(
    formatSupabaseLoadingStatus([{ id: 1, label: 'Đang lấy Ngân hàng Câu hỏi từ Supabase...' }]),
    'Đang lấy Ngân hàng Câu hỏi từ Supabase...'
  );
  assert.equal(
    formatSupabaseLoadingStatus([
      { id: 1, label: 'Đang kiểm tra kết nối Supabase...' },
      { id: 2, label: 'Đang đồng bộ Câu hỏi lên Supabase...' },
    ]),
    'Đang đồng bộ Câu hỏi lên Supabase... (2 tác vụ đang chờ Supabase...)'
  );
});

test('getDefaultInstructionForQuestionType returns expected instruction for all 5 question types and payload omits difficulty', () => {
  assert.equal(getDefaultInstructionForQuestionType('single'), 'Chọn một đáp án đúng nhất.');
  assert.equal(getDefaultInstructionForQuestionType('multiple'), 'Chọn TẤT CẢ đáp án đúng.');
  assert.equal(getDefaultInstructionForQuestionType('true_false'), 'Chọn Đúng hoặc Sai cho từng ý.');
  assert.equal(
    getDefaultInstructionForQuestionType('matching'),
    'Chọn cặp tương ứng giữa Cột A và Cột B.'
  );
  assert.equal(
    getDefaultInstructionForQuestionType('hotspot'),
    'Nhấp chuột trực tiếp vào vùng tương ứng trên hình.'
  );

  const payload = buildQuestionBankSupabasePayload({
    modules: [],
    knowledgeCategories: [],
    knowledgeParts: [],
    questions: [
      {
        id: 'q_default_inst',
        module: 'computing_fundamentals',
        level: 'LV1',
        category: 'GM',
        contentCode: 'GM1',
        topicOrder: 1,
        topic: 'Phần cứng',
        type: 'multiple',
        prompt: 'Chọn đáp án đúng',
        payload: {
          options: [
            { id: 'a', text: 'A' },
            { id: 'b', text: 'B' },
          ],
          correctOptionIds: ['a'],
        },
        explanation: '',
        createdAt: '2026-11-20T00:00:00Z',
        updatedAt: '2026-11-20T00:00:00Z',
      },
    ],
    questionSets: [],
  });

  assert.equal(payload.questions[0].instruction, 'Chọn TẤT CẢ đáp án đúng.');
  assert.equal('difficulty' in payload.questions[0], false);
});

test('hotspot helpers compute click box, drag region, center point, and grade uploaded image payloads', () => {
  const clicked = buildHotspotTargetFromPoints(
    { x: 50, y: 40 },
    { x: 50.4, y: 40.4 },
    'Nút Save'
  );
  assert.deepEqual(clicked, {
    label: 'Nút Save',
    minX: 46.2,
    maxX: 54.2,
    minY: 34.2,
    maxY: 46.2,
  });
  assert.deepEqual(getHotspotTargetCenter(clicked), { x: 50.2, y: 40.2 });

  const dragged = buildHotspotTargetFromPoints(
    { x: 30, y: 20 },
    { x: 10, y: 50 },
    ''
  );
  assert.deepEqual(dragged, {
    label: 'Điểm đáp án đúng',
    minX: 10,
    minY: 20,
    maxX: 30,
    maxY: 50,
  });

  const uploadedHotspotQ: Question = {
    id: 'q_hs_upload',
    module: 'computing_fundamentals',
    level: 'LV1',
    category: 'GM',
    contentCode: 'GM1',
    topicOrder: 1,
    topic: 'Test',
    type: 'hotspot',
    prompt: 'Nhấp vào nút Lưu trên ảnh',
    payload: {
      imageUrl: 'https://example.supabase.co/storage/v1/object/public/hotspot-images/q1.png',
      imageAlt: 'Ảnh chụp màn hình Word',
      hotspotTarget: clicked,
    },
    explanation: '',
    createdAt: '',
    updatedAt: '',
  };
  assert.equal(gradeQuestion(uploadedHotspotQ, { x: 50, y: 40 }), true);
  assert.equal(gradeQuestion(uploadedHotspotQ, { x: 10, y: 10 }), false);
});

test('extractImageFileFromClipboardData supports items, files fallback, and ignores non-image text', () => {
  const pastedImg = new File([new Uint8Array([137, 80, 78, 71])], 'screenshot.png', {
    type: 'image/png',
  });
  const fromItems = extractImageFileFromClipboardData({
    items: [
      { kind: 'string', type: 'text/plain', getAsFile: () => null },
      { kind: 'file', type: 'image/png', getAsFile: () => pastedImg },
    ],
    files: [],
  });
  assert.equal(fromItems, pastedImg);

  const fallbackImg = new File([new Uint8Array([1, 2, 3])], 'clip.webp', {
    type: 'image/webp',
  });
  const fromFiles = extractImageFileFromClipboardData({
    items: [],
    files: [fallbackImg],
  });
  assert.equal(fromFiles, fallbackImg);

  const textOnly = extractImageFileFromClipboardData({
    items: [{ kind: 'string', type: 'text/plain', getAsFile: () => null }],
    files: [],
  });
  assert.equal(textOnly, null);
  assert.equal(extractImageFileFromClipboardData(null), null);
});

test('shouldUploadHotspotFileOnSave only allows Storage upload on valid hotspot save', () => {
  assert.equal(
    shouldUploadHotspotFileOnSave({
      questionType: 'hotspot',
      hasPendingFile: true,
      supabaseConfigured: true,
      promptValid: true,
      hotspotImageReady: true,
      hotspotTargetReady: true,
    }),
    true
  );

  // Missing target point or missing prompt must NOT upload to Storage
  assert.equal(
    shouldUploadHotspotFileOnSave({
      questionType: 'hotspot',
      hasPendingFile: true,
      supabaseConfigured: true,
      promptValid: true,
      hotspotImageReady: true,
      hotspotTargetReady: false,
    }),
    false
  );
  assert.equal(
    shouldUploadHotspotFileOnSave({
      questionType: 'hotspot',
      hasPendingFile: true,
      supabaseConfigured: true,
      promptValid: false,
      hotspotImageReady: true,
      hotspotTargetReady: true,
    }),
    false
  );

  // Editing existing question without selecting/pasting new file must NOT re-upload
  assert.equal(
    shouldUploadHotspotFileOnSave({
      questionType: 'hotspot',
      hasPendingFile: false,
      supabaseConfigured: true,
      promptValid: true,
      hotspotImageReady: true,
      hotspotTargetReady: true,
    }),
    false
  );
});

test('Hotspot Storage path extraction and obsolete cleanup on edit/delete work accurately', () => {
  const oldUrl =
    'https://abcxyz.supabase.co/storage/v1/object/public/hotspot-images/questions/111_old.png';
  const newUrl =
    'https://abcxyz.supabase.co/storage/v1/object/public/hotspot-images/questions/222_new.webp?t=123';

  assert.equal(
    extractHotspotStoragePathFromUrl(oldUrl),
    'questions/111_old.png'
  );
  assert.equal(
    extractHotspotStoragePathFromUrl(newUrl),
    'questions/222_new.webp'
  );
  assert.equal(
    extractHotspotStoragePathFromUrl('data:image/webp;base64,AAA'),
    null
  );
  assert.equal(
    extractHotspotStoragePathFromUrl('blob:http://localhost:3000/123'),
    null
  );

  // Replacing with another image returns the old path for deletion
  assert.equal(
    getObsoleteHotspotStoragePath(oldUrl, newUrl),
    'questions/111_old.png'
  );
  // Keeping the same image returns null
  assert.equal(getObsoleteHotspotStoragePath(oldUrl, oldUrl), null);
  // Changing question type (newImageUrl = undefined) also deletes old image
  assert.equal(
    getObsoleteHotspotStoragePath(oldUrl, undefined),
    'questions/111_old.png'
  );

  const q1: Question = {
    id: 'q1',
    module: 'computing_fundamentals',
    level: 'LV1',
    category: 'GM',
    contentCode: 'GM1',
    topicOrder: 1,
    topic: 'Test',
    type: 'hotspot',
    prompt: 'Q1',
    payload: {
      imageUrl: oldUrl,
      imageAlt: 'Ảnh cũ',
      hotspotTarget: { label: 'A', minX: 10, minY: 10, maxX: 20, maxY: 20 },
    },
    explanation: '',
    createdAt: '',
    updatedAt: '',
  };
  const q2: Question = {
    ...q1,
    id: 'q2',
    payload: {
      imageUrl: newUrl,
      imageAlt: 'Ảnh mới',
      hotspotTarget: { label: 'B', minX: 10, minY: 10, maxX: 20, maxY: 20 },
    },
  };
  const q3SameAsQ1: Question = {
    ...q1,
    id: 'q3',
  };

  // Batch deleting q1 & q2 deletes both paths when no remaining question uses them
  assert.deepEqual(collectHotspotStoragePathsToDelete([q1, q2], []), [
    'questions/111_old.png',
    'questions/222_new.webp',
  ]);
  // If another remaining question still references oldUrl, keep oldUrl
  assert.deepEqual(
    collectHotspotStoragePathsToDelete([q1, q2], [q3SameAsQ1]),
    ['questions/222_new.webp']
  );
});

test('resolveToastVariant classifies success, warning, error, and info accurately', () => {
  assert.equal(
    resolveToastVariant('Đã thêm câu hỏi mới vào phần kiến thức.', false),
    'success'
  );
  assert.equal(
    resolveToastVariant('Đã tạm tắt tự động đồng bộ Supabase cho Ngân hàng Câu hỏi.', false),
    'info'
  );
  assert.equal(
    resolveToastVariant('Đã sao chép kịch bản PostgreSQL DDL vào bộ nhớ tạm.', false),
    'info'
  );
  assert.equal(
    resolveToastVariant('Đã lưu cục bộ Câu 1, nhưng lỗi đồng bộ Supabase: timeout', true),
    'warning'
  );
  assert.equal(
    resolveToastVariant('Vui lòng chọn ít nhất 1 câu hỏi để tạo bộ đề.', true),
    'warning'
  );
  assert.equal(
    resolveToastVariant('Không thể kết nối máy chủ Supabase.', true),
    'error'
  );
  assert.equal(resolveToastVariant('Thông báo tùy chỉnh', 'warning'), 'warning');
  assert.equal(resolveToastVariant('Thông báo tùy chỉnh', 'info'), 'info');
});

test('normalizeAdminRole and getTeacherPermissions enforce 3 cross-school tiers', () => {
  assert.equal(normalizeAdminRole('super_admin'), 'master');
  assert.equal(normalizeAdminRole('teacher'), 'teacher_lv1');
  assert.equal(normalizeAdminRole('teacher_lv2'), 'teacher_lv2');
  assert.equal(normalizeAdminRole('master'), 'master');

  const lv1 = getTeacherPermissions('teacher_lv1');
  assert.equal(lv1.canAccessAllSchools, true);
  assert.equal(lv1.canManageSchools, false);
  assert.equal(lv1.canManageClassesAndStudents, false);
  assert.equal(lv1.canViewTeachers, false);
  assert.equal(lv1.canManageTeachers, false);
  assert.equal(lv1.canEditQuestionBank, false);
  assert.equal(lv1.canAssignClassTasks, false);
  assert.equal(lv1.canHostBattle, false);
  assert.equal(lv1.canManageSupabase, false);

  const lv2 = getTeacherPermissions('teacher_lv2');
  assert.equal(lv2.canAccessAllSchools, true);
  assert.equal(lv2.canManageSchools, true);
  assert.equal(lv2.canManageClassesAndStudents, true);
  assert.equal(lv2.canViewTeachers, true);
  assert.equal(lv2.canManageTeachers, false);
  assert.equal(lv2.canEditQuestionBank, true);
  assert.equal(lv2.canAssignClassTasks, true);
  assert.equal(lv2.canHostBattle, false);
  assert.equal(lv2.canManageSupabase, false);

  const master = getTeacherPermissions('master');
  assert.equal(master.canAccessAllSchools, true);
  assert.equal(master.canManageSchools, true);
  assert.equal(master.canManageClassesAndStudents, true);
  assert.equal(master.canViewTeachers, true);
  assert.equal(master.canManageTeachers, true);
  assert.equal(master.canEditQuestionBank, true);
  assert.equal(master.canAssignClassTasks, true);
  assert.equal(master.canHostBattle, true);
  assert.equal(master.canManageSupabase, true);
});

test('canDeleteOrDemoteMaster protects the last Master account', () => {
  const oneMaster = [
    { userId: 'u1', role: 'master' },
    { userId: 'u2', role: 'teacher_lv2' },
  ];
  assert.equal(canDeleteOrDemoteMaster(oneMaster, 'u1').ok, false);
  assert.equal(canDeleteOrDemoteMaster(oneMaster, 'u1', 'teacher_lv2').ok, false);
  assert.equal(canDeleteOrDemoteMaster(oneMaster, 'u2').ok, true);

  const twoMasters = [
    { userId: 'u1', role: 'master' },
    { userId: 'u2', role: 'master' },
  ];
  assert.equal(canDeleteOrDemoteMaster(twoMasters, 'u1').ok, true);
  assert.equal(canDeleteOrDemoteMaster(twoMasters, 'u1', 'teacher_lv1').ok, true);
});

test('filterTeachers and summarizeTeachersByRole accurately count and filter across all 3 tiers', () => {
  const sample = [
    { userId: '1', fullName: 'Thầy Minh', email: 'minh@ic3.vn', role: 'master' },
    { userId: '2', fullName: 'Cô Lan', email: 'lan@ic3.vn', role: 'teacher_lv2' },
    { userId: '3', fullName: 'Cô Hà', email: 'ha@ic3.vn', role: 'teacher_lv1' },
    { userId: '4', fullName: 'Thầy Nam (cũ)', email: 'nam@ic3.vn', role: 'teacher' },
  ];

  const summary = summarizeTeachersByRole(sample);
  assert.deepEqual(summary, {
    teacher_lv1: 2,
    teacher_lv2: 1,
    master: 1,
    total: 4,
  });

  assert.equal(filterTeachers(sample, '', 'all').length, 4);
  assert.equal(filterTeachers(sample, '', 'teacher_lv1').length, 2);
  assert.equal(filterTeachers(sample, 'lan@', 'all').length, 1);
  assert.equal(filterTeachers(sample, 'minh', 'teacher_lv2').length, 0);
});

test('normalizeTeacherStatus, summarizeTeacherStatuses, status filter, and last-active-Master lock guard work accurately', () => {
  assert.equal(normalizeTeacherStatus(undefined), 'active');
  assert.equal(normalizeTeacherStatus('locked'), 'locked');

  const sample = [
    { userId: 'u1', fullName: 'Thầy Minh', email: 'm@ic3.vn', role: 'master', status: 'active' },
    { userId: 'u2', fullName: 'Cô Anh', email: 'a@ic3.vn', role: 'teacher_lv2', status: 'locked' },
    { userId: 'u3', fullName: 'Cô Hà', email: 'h@ic3.vn', role: 'teacher_lv1' },
  ];

  assert.deepEqual(summarizeTeacherStatuses(sample), {
    active: 2,
    locked: 1,
    total: 3,
  });

  assert.equal(filterTeachers(sample, '', 'all', 'active').length, 2);
  assert.equal(filterTeachers(sample, '', 'all', 'locked').length, 1);
  assert.equal(filterTeachers(sample, '', 'teacher_lv2', 'locked').length, 1);

  // Locking the only active Master account must be rejected
  assert.equal(canDeleteOrDemoteMaster(sample, 'u1', 'master', 'locked').ok, false);
  assert.equal(canDeleteOrDemoteMaster(sample, 'u2', 'teacher_lv2', 'active').ok, true);
});

test('getTeacherPermissionDetails returns accurate 7-item permission breakdown per role', () => {
  const lv1 = getTeacherPermissionDetails('teacher_lv1');
  const lv2 = getTeacherPermissionDetails('teacher_lv2');
  const master = getTeacherPermissionDetails('master');

  assert.equal(lv1.length, 7);
  assert.equal(lv1.filter((p) => p.allowed).length, 1);
  assert.equal(lv1.find((p) => p.key === 'reports_csv')?.allowed, true);
  assert.equal(lv2.filter((p) => p.allowed).length, 4);
  assert.equal(lv2.find((p) => p.key === 'manage_teachers')?.allowed, false);
  assert.equal(lv2.find((p) => p.key === 'realtime_battle')?.allowed, false);
  assert.equal(lv2.find((p) => p.key === 'manage_supabase')?.allowed, false);
  assert.equal(master.filter((p) => p.allowed).length, 7);
});

test('buildAdminTeachersSupabasePayload, mapSupabaseRowToAdminTeacher, and mergeRemoteTeachersWithLocal sync teachers accurately', () => {
  const local = [
    {
      userId: 'teacher_admin_01',
      fullName: 'Nguyễn Quản Trị (Master)',
      email: 'ADMIN@ic3master.edu.vn ',
      password: 'scrypt$salt$hash',
      role: 'master' as const,
      status: 'active' as const,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  const payload = buildAdminTeachersSupabasePayload(local);
  assert.equal(payload.length, 1);
  assert.equal(payload[0].email, 'admin@ic3master.edu.vn');
  assert.equal(payload[0].password_hash, 'scrypt$salt$hash');
  assert.equal(payload[0].role, 'master');
  assert.equal(payload[0].status, 'active');

  const mapped = mapSupabaseRowToAdminTeacher({
    user_id: 'remote_u2',
    full_name: 'Cô Lan',
    email: 'lan@ic3.vn',
    password_hash: 'scrypt$s2$h2',
    role: 'teacher_lv2',
    status: 'locked',
    created_at: '2026-02-01T00:00:00.000Z',
  });
  assert.ok(mapped);
  assert.equal(mapped.role, 'teacher_lv2');
  assert.equal(mapped.status, 'locked');

  const { merged, addedCount, updatedCount } = mergeRemoteTeachersWithLocal(local, [
    {
      user_id: 'uuid-remote-admin',
      full_name: 'Nguyễn Quản Trị Cập Nhật',
      email: 'admin@ic3master.edu.vn',
      password_hash: '',
      role: 'master',
      status: 'active',
    },
    {
      user_id: 'remote_u2',
      full_name: 'Cô Lan',
      email: 'lan@ic3.vn',
      password_hash: 'scrypt$s2$h2',
      role: 'teacher_lv2',
      status: 'locked',
    },
  ]);

  assert.equal(addedCount, 1);
  assert.equal(updatedCount, 1);
  assert.equal(merged.length, 2);
  // Preserves local userId stability and local password hash when remote password_hash is empty
  assert.equal(merged[0].userId, 'teacher_admin_01');
  assert.equal(merged[0].password, 'scrypt$salt$hash');
  assert.equal(merged[0].fullName, 'Nguyễn Quản Trị Cập Nhật');
  assert.equal(merged[1].status, 'locked');
});

test('isSafeRemoteSupabaseUrl accepts public HTTPS URLs and blocks loopback or private network targets', () => {
  assert.equal(isSafeRemoteSupabaseUrl('https://xyzproject.supabase.co'), true);
  assert.equal(isSafeRemoteSupabaseUrl('http://localhost:54321'), false);
  assert.equal(isSafeRemoteSupabaseUrl('http://127.0.0.1:8000'), false);
  assert.equal(isSafeRemoteSupabaseUrl('http://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafeRemoteSupabaseUrl('http://10.0.0.5'), false);
  assert.equal(isSafeRemoteSupabaseUrl('http://192.168.1.10'), false);
  assert.equal(isSafeRemoteSupabaseUrl('http://172.16.0.1'), false);
  assert.equal(isSafeRemoteSupabaseUrl('javascript:alert(1)'), false);
  assert.equal(isSafeRemoteSupabaseUrl(''), false);
});

test('Schools -> Classes -> Students hierarchy summary and filter helpers work accurately', () => {
  const schools = [
    { id: 's1', name: 'THCS Nguyễn Du', district: 'Quận 1, TP.HCM', createdAt: '2026-01-01' },
    { id: 's2', name: 'THCS Lê Quý Đôn', district: 'Quận 3, TP.HCM', createdAt: '2026-01-01' },
  ];
  const classes = [
    { id: 'c1', schoolId: 's1', name: '6A1', grade: 'Khối 6', createdAt: '2026-01-01' },
    { id: 'c2', schoolId: 's1', name: '7A2', grade: 'Khối 7', createdAt: '2026-01-01' },
    { id: 'c3', schoolId: 's2', name: '8A1', grade: 'Khối 8', createdAt: '2026-01-01' },
  ];
  const students = [
    {
      id: 'st1',
      classId: 'c1',
      lastName: 'Đỗ Gia',
      firstName: 'Huy',
      fullName: 'Đỗ Gia Huy',
      studentCode: '6A1-01',
      passwordHash: 'dogiahuy',
      isCustomPassword: false,
      alwaysBreakReady: false,
      createdAt: '2026-01-01',
    },
    {
      id: 'st2',
      classId: 'c1',
      lastName: 'Lê Minh',
      firstName: 'Anh',
      fullName: 'Lê Minh Anh',
      studentCode: '6A1-02',
      passwordHash: 'custom123',
      isCustomPassword: true,
      alwaysBreakReady: true,
      createdAt: '2026-01-01',
    },
    {
      id: 'st3',
      classId: 'c3',
      lastName: 'Trần Bảo',
      firstName: 'An',
      fullName: 'Trần Bảo An',
      studentCode: '8A1-01',
      passwordHash: 'tranbaoan',
      isCustomPassword: false,
      alwaysBreakReady: false,
      createdAt: '2026-01-01',
    },
  ];

  assert.equal(filterSchools(schools, 'quận 3').length, 1);
  assert.equal(filterSchools(schools, 'nguyễn du')[0].id, 's1');

  const s1Stats = summarizeSchoolHierarchyStats('s1', classes, students);
  assert.deepEqual(s1Stats, {
    classCount: 2,
    studentCount: 2,
    classNames: ['6A1', '7A2'],
  });

  const s1Classes = classes.filter((c) => c.schoolId === 's1');
  assert.equal(filterClassesByGradeAndQuery(s1Classes, 'Khối 7', '').length, 1);
  assert.equal(filterClassesByGradeAndQuery(s1Classes, 'all', '6a').length, 1);

  const c1Stats = summarizeClassStudentStats('c1', students);
  assert.deepEqual(c1Stats, {
    studentCount: 2,
    customPasswordCount: 1,
    breakReadyCount: 1,
  });

  const c1Students = students.filter((st) => st.classId === 'c1');
  assert.equal(filterStudentsByStatusAndQuery(c1Students, 'default_pw', '').length, 1);
  assert.equal(filterStudentsByStatusAndQuery(c1Students, 'custom_pw', '').length, 1);
  assert.equal(filterStudentsByStatusAndQuery(c1Students, 'break_ready', '').length, 1);
  assert.equal(filterStudentsByStatusAndQuery(c1Students, 'all', '6a1-01').length, 1);
  assert.equal(filterStudentsByStatusAndQuery(c1Students, 'all', 'Đỗ Gia').length, 1);
  assert.equal(filterStudentsByStatusAndQuery(c1Students, 'all', 'Huy').length, 1);
});

test('Question Bank JSON/CSV export, RFC-4180 round-trip, simple CSV import, validation, and merge/replace work accurately', () => {
  const sampleModules = [
    {
      id: 'mod_cf',
      code: 'computing_fundamentals',
      level: 'LV1',
      title: 'Máy tính cơ bản',
      description: 'Desc CF',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'mod_ka',
      code: 'key_applications',
      level: 'LV2',
      title: 'Ứng dụng chính',
      description: 'Desc KA',
      orderIndex: 2,
      isEnabled: true,
    },
  ];
  const sampleCategories = [
    {
      id: 'cat_cf_gm',
      module: 'computing_fundamentals',
      code: 'GM',
      title: 'Phần cứng',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'cat_ka_word',
      module: 'key_applications',
      code: 'WORD',
      title: 'Soạn thảo',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
  ];
  const sampleParts = [
    {
      id: 'part_gm1',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'GM',
      code: 'GM1',
      title: 'Thiết bị lưu trữ',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'part_word1',
      module: 'key_applications',
      level: 'LV2',
      category: 'WORD',
      code: 'WORD1',
      title: 'Ribbon Word',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
  ];
  const sampleQuestions: Question[] = [
    {
      id: 'q_exp_1',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'GM',
      contentCode: 'GM1',
      topicOrder: 1,
      topic: 'Bộ nhớ',
      type: 'matching',
      prompt: 'Ghép cặp "A, B" đúng nhất:',
      instruction: 'Chọn cặp tương ứng',
      payload: {
        matchingLeft: [{ id: 'l1', text: 'CPU' }],
        matchingRight: [{ id: 'r1', text: 'Xử lý' }],
        correctPairs: [{ leftId: 'l1', rightId: 'r1' }],
      },
      explanation: 'Dòng 1\nDòng 2',
      createdAt: '2026-11-20T00:00:00.000Z',
      updatedAt: '2026-11-20T00:00:00.000Z',
    },
    {
      id: 'q_exp_2',
      module: 'key_applications',
      level: 'LV2',
      category: 'WORD',
      contentCode: 'WORD1',
      topicOrder: 1,
      topic: 'Word Ribbon',
      type: 'hotspot',
      prompt: 'Nhấn vào nút Bold trên thanh Ribbon',
      payload: {
        hotspotType: 'word_ribbon',
        imageAlt: 'Word Ribbon',
        hotspotTarget: { label: 'Bold', minX: 10, minY: 10, maxX: 20, maxY: 20 },
      },
      explanation: '',
      createdAt: '2026-11-20T00:00:00.000Z',
      updatedAt: '2026-11-20T00:00:00.000Z',
    },
  ];
  const sampleSets = [
    {
      id: 'set_gm1',
      title: 'Bộ đề GM1',
      description: '',
      level: 'LV1',
      category: 'GM',
      contentCode: 'GM1',
      questionIds: ['q_exp_1'],
      createdAt: '2026-11-20T00:00:00.000Z',
      updatedAt: '2026-11-20T00:00:00.000Z',
    },
  ];

  // Scoped export: module + category
  const scoped = buildQuestionBankExportPackage(
    {
      modules: sampleModules,
      knowledgeCategories: sampleCategories,
      knowledgeParts: sampleParts,
      questions: sampleQuestions,
      questionSets: sampleSets,
    },
    { module: 'computing_fundamentals', category: 'GM', contentCode: 'GM1' }
  );
  assert.equal(scoped.format, 'ic3-question-bank-v1');
  assert.equal(scoped.questions.length, 1);
  assert.equal(scoped.questions[0].id, 'q_exp_1');
  assert.equal(scoped.questionSets.length, 1);

  // Scoped export: questionSetId
  const bySet = buildQuestionBankExportPackage(
    {
      modules: sampleModules,
      knowledgeCategories: sampleCategories,
      knowledgeParts: sampleParts,
      questions: sampleQuestions,
      questionSets: sampleSets,
    },
    { questionSetId: 'set_gm1' }
  );
  assert.equal(bySet.questions.length, 1);
  assert.equal(bySet.modules.length, 1);

  // Full export -> CSV (BOM + quoted comma/newline preservation) -> re-import round-trip
  const fullPkg = buildQuestionBankExportPackage({
    modules: sampleModules,
    knowledgeCategories: sampleCategories,
    knowledgeParts: sampleParts,
    questions: sampleQuestions,
    questionSets: sampleSets,
  });
  const csvOut = formatQuestionBankToCsv(fullPkg.questions);
  assert.equal(csvOut.startsWith('\uFEFF'), true);

  const parsedCsv = parseQuestionBankImportInput(csvOut, 'export.csv');
  assert.equal(parsedCsv.errors.length, 0);
  assert.equal(parsedCsv.bundle.questions.length, 2);
  assert.equal(parsedCsv.bundle.questions[0].prompt, 'Ghép cặp "A, B" đúng nhất:');
  assert.equal(parsedCsv.bundle.questions[0].explanation, 'Dòng 1\nDòng 2');
  assert.equal(parsedCsv.bundle.questions[1].type, 'hotspot');
  assert.equal(parsedCsv.bundle.modules.length, 2);
  assert.equal(parsedCsv.bundle.knowledgeParts.length, 2);

  // Simplified CSV with `options` + `correctAnswer`
  const simpleCsv = [
    'module,level,category,contentCode,type,prompt,options,correctAnswer',
    'ai_literacy,LV4,TH,TH1,single,"AI là viết tắt của từ nào?","Artificial Intelligence | Auto Input | Applied Internet",a',
    'ai_literacy,LV4,TH,TH1,true_false,"Kiểm tra phát biểu","LLM sinh văn bản|ROM là RAM","Đúng|Sai"',
  ].join('\n');
  const parsedSimple = parseQuestionBankImportInput(simpleCsv, 'simple.csv');
  assert.equal(parsedSimple.errors.length, 0);
  assert.equal(parsedSimple.bundle.questions.length, 2);
  assert.equal(parsedSimple.bundle.modules[0].code, 'ai_literacy');
  assert.equal(parsedSimple.bundle.knowledgeParts[0].code, 'TH1');
  assert.equal(gradeQuestion(parsedSimple.bundle.questions[0], 'a'), true);
  assert.equal(
    gradeQuestion(parsedSimple.bundle.questions[1], { s1: true, s2: false }),
    true
  );

  // Validation error reporting
  const invalidJson = parseQuestionBankImportInput('{broken', 'bad.json');
  assert.equal(invalidJson.errors.length, 1);
  const invalidRows = parseQuestionBankImportInput(
    JSON.stringify([{ type: 'unknown_type', prompt: 'Hi' }])
  );
  assert.equal(invalidRows.errors.length, 1);

  // Merge vs Replace mode
  const merged = mergeQuestionBankImport(
    {
      modules: sampleModules,
      knowledgeCategories: sampleCategories,
      knowledgeParts: sampleParts,
      questions: sampleQuestions,
      questionSets: sampleSets,
    },
    parsedSimple.bundle,
    'merge'
  );
  assert.equal(merged.questions.length, 4);
  assert.equal(merged.modules.length, 3);
  assert.equal(merged.questionSets.length, 1);

  const replaced = mergeQuestionBankImport(
    {
      modules: sampleModules,
      knowledgeCategories: sampleCategories,
      knowledgeParts: sampleParts,
      questions: sampleQuestions,
      questionSets: sampleSets,
    },
    parsedSimple.bundle,
    'replace'
  );
  assert.equal(replaced.questions.length, 2);
  assert.equal(replaced.modules.length, 1);
  assert.equal(replaced.questionSets.length, 0);
});

test('normalizeSchoolClassGrade, parseClassesCsv, and formatClassesToCsv work accurately', () => {
  assert.equal(normalizeSchoolClassGrade('6'), 'Khối 6');
  assert.equal(normalizeSchoolClassGrade('k7'), 'Khối 7');
  assert.equal(normalizeSchoolClassGrade('khoi 8'), 'Khối 8');
  assert.equal(normalizeSchoolClassGrade('', '9A2'), 'Khối 9');

  const csv = '\uFEFFTên lớp,Khối\n6A1,6\n7A2,\n6a1,Khối 6';
  const parsed = parseClassesCsv(csv);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.rows.length, 2);
  assert.deepEqual(parsed.rows, [
    { name: '6A1', grade: 'Khối 6' },
    { name: '7A2', grade: 'Khối 7' },
  ]);
  assert.equal(parsed.warnings.length, 1);

  const tabParsed = parseClassesTabularRows([
    ['Lớp', 'Khối lớp'],
    ['8B1', 'Khối 8'],
  ]);
  assert.deepEqual(tabParsed.rows, [{ name: '8B1', grade: 'Khối 8' }]);

  const outCsv = formatClassesToCsv(
    [
      {
        id: 'c1',
        schoolId: 's1',
        name: '6A1',
        grade: 'Khối 6',
        createdAt: '2026-11-24T00:00:00Z',
      },
    ],
    [
      {
        id: 'st1',
        classId: 'c1',
        lastName: 'Đỗ Gia',
        firstName: 'Huy',
        fullName: 'Đỗ Gia Huy',
        studentCode: '6A1-01',
        passwordHash: 'dogiahuy',
        isCustomPassword: false,
        alwaysBreakReady: true,
        createdAt: '2026-11-24T00:00:00Z',
      },
    ],
    'THCS Nguyễn Du'
  );
  assert.equal(outCsv.startsWith('\uFEFF'), true);
  assert.equal(outCsv.includes('6A1,Khối 6,1,0,1,THCS Nguyễn Du'), true);
});

test('parseStudentsTabularRows and formatStudentsToCsv support separate Họ and Tên columns plus legacy single-column fallback', () => {
  const splitParsed = parseStudentsTabularRows(
    [
      ['Họ', 'Tên'],
      ['Nguyễn Hoàng', 'Nam'],
      ['Trần Ngọc', 'Hân'],
    ],
    '6A1',
    ['6A1-05']
  );
  assert.equal(splitParsed.errors.length, 0);
  assert.deepEqual(splitParsed.rows[0], {
    lastName: 'Nguyễn Hoàng',
    firstName: 'Nam',
    fullName: 'Nguyễn Hoàng Nam',
    studentCode: '6A1-06',
    defaultPassword: 'nguyenhoangnam',
    alwaysBreakReady: false,
  });
  assert.deepEqual(splitParsed.rows[1], {
    lastName: 'Trần Ngọc',
    firstName: 'Hân',
    fullName: 'Trần Ngọc Hân',
    studentCode: '6A1-07',
    defaultPassword: 'tranngochan',
    alwaysBreakReady: false,
  });

  const legacyParsed = parseStudentsTabularRows(
    [
      ['Mã HS', 'Họ và tên', 'Giải lao demo'],
      ['CUSTOM-1', 'Nguyễn Văn An', 'Có'],
      ['', 'Lê Thị Bình', 'Không'],
    ],
    '6A1',
    ['6A1-05', 'DEMO-BREAK']
  );
  assert.equal(legacyParsed.errors.length, 0);
  assert.equal(legacyParsed.warnings.length, 0);
  assert.equal(legacyParsed.rows.length, 2);
  assert.deepEqual(legacyParsed.rows[0], {
    lastName: 'Nguyễn Văn',
    firstName: 'An',
    fullName: 'Nguyễn Văn An',
    studentCode: '6A1-06',
    defaultPassword: 'nguyenvanan',
    alwaysBreakReady: false,
  });
  assert.deepEqual(legacyParsed.rows[1], {
    lastName: 'Lê Thị',
    firstName: 'Bình',
    fullName: 'Lê Thị Bình',
    studentCode: '6A1-07',
    defaultPassword: 'lethibinh',
    alwaysBreakReady: false,
  });

  const singleColParsed = parseStudentsTabularRows(
    [['1', 'Trần Ngọc Hân'], ['2', 'Phạm Minh Tuấn']],
    '6A1',
    ['6A1-06']
  );
  assert.equal(singleColParsed.errors.length, 0);
  assert.equal(singleColParsed.rows[0].studentCode, '6A1-07');
  assert.equal(singleColParsed.rows[0].lastName, 'Trần Ngọc');
  assert.equal(singleColParsed.rows[0].firstName, 'Hân');
  assert.equal(singleColParsed.rows[1].studentCode, '6A1-08');
  assert.equal(singleColParsed.rows[0].alwaysBreakReady, false);

  const csvOut = formatStudentsToCsv(
    [
      {
        id: 'st1',
        classId: 'c1',
        lastName: 'Đỗ Gia',
        firstName: 'Huy',
        fullName: 'Đỗ Gia Huy',
        studentCode: '6A1-01',
        passwordHash: 'custom123',
        isCustomPassword: true,
        alwaysBreakReady: true,
        createdAt: '2026-11-24T00:00:00Z',
      },
    ],
    '6A1',
    'THCS Nguyễn Du'
  );
  assert.equal(csvOut.startsWith('\uFEFF'), true);
  assert.equal(csvOut.includes('Mã HS,Họ,Tên,Mật khẩu hiện hành'), true);
  assert.equal(
    csvOut.includes('6A1-01,Đỗ Gia,Huy,custom123,Đã tự đổi,Có,6A1,THCS Nguyễn Du'),
    true
  );
});

test('gradeQuestion and instruction support matrix_choice including shared option reuse across slots', () => {
  assert.ok(getDefaultInstructionForQuestionType('matrix_choice').includes('chỗ trống'));

  const q: Question = {
    id: 'q_matrix_bool',
    module: 'living_online',
    level: 'LV3',
    category: 'GM',
    contentCode: 'GM1',
    topicOrder: 2,
    topic: 'Toán tử Boolean',
    type: 'matrix_choice',
    prompt: 'Hoàn thành các câu sử dụng toán tử tìm kiếm:',
    payload: {
      templateText:
        'Để _(1)_ kết quả tìm kiếm sử dụng _(2)_ với AND\nĐể _(3)_ kết quả tìm kiếm sử dụng _(4)_ với NOT',
      options: [
        { id: 'opt_expand', text: 'Mở rộng' },
        { id: 'opt_narrow', text: 'Thu hẹp' },
        { id: 'opt_combine', text: 'Kết hợp các thuật ngữ' },
        { id: 'opt_exclude', text: 'Loại trừ' },
      ],
      slots: [
        { id: 's1', label: '(1)', correctOptionId: 'opt_narrow' },
        { id: 's2', label: '(2)', correctOptionId: 'opt_combine' },
        { id: 's3', label: '(3)', correctOptionId: 'opt_narrow' },
        { id: 's4', label: '(4)', correctOptionId: 'opt_exclude' },
      ],
    },
    explanation: 'AND và NOT đều thu hẹp kết quả.',
    createdAt: '2026-11-28T00:00:00Z',
    updatedAt: '2026-11-28T00:00:00Z',
  };

  assert.equal(
    gradeQuestion(q, {
      s1: 'opt_narrow',
      s2: 'opt_combine',
      s3: 'opt_narrow',
      s4: 'opt_exclude',
    }),
    true
  );
  assert.equal(
    gradeQuestion(q, {
      s1: 'opt_expand',
      s2: 'opt_combine',
      s3: 'opt_narrow',
      s4: 'opt_exclude',
    }),
    false
  );
  assert.equal(
    gradeQuestion(q, {
      s1: 'opt_narrow',
      s2: 'opt_combine',
      s3: 'opt_narrow',
    }),
    false
  );
  assert.equal(gradeQuestion(q, ['opt_narrow']), false);
});

test('shouldUploadQuestionImageOnSave and Storage cleanup support optional illustration images on non-hotspot questions', () => {
  assert.equal(
    shouldUploadQuestionImageOnSave({
      questionType: 'single',
      hasPendingFile: true,
      supabaseConfigured: true,
      promptValid: true,
    }),
    true
  );
  assert.equal(
    shouldUploadQuestionImageOnSave({
      questionType: 'matrix_choice',
      hasPendingFile: true,
      supabaseConfigured: true,
      promptValid: false,
    }),
    false
  );
  assert.equal(
    shouldUploadQuestionImageOnSave({
      questionType: 'hotspot',
      hasPendingFile: true,
      supabaseConfigured: true,
      promptValid: true,
      hotspotImageReady: true,
      hotspotTargetReady: false,
    }),
    false
  );

  const oldUrl =
    'https://demo.supabase.co/storage/v1/object/public/hotspot-images/illust-old.webp';
  const newUrl =
    'https://demo.supabase.co/storage/v1/object/public/hotspot-images/illust-new.webp';

  assert.equal(getObsoleteHotspotStoragePath(oldUrl, undefined, []), 'illust-old.webp');
  assert.equal(getObsoleteHotspotStoragePath(oldUrl, newUrl, []), 'illust-old.webp');

  const singleWithImg: Question = {
    id: 'q_img_1',
    module: 'computing_fundamentals',
    level: 'LV1',
    category: 'GM',
    contentCode: 'GM1',
    topicOrder: 1,
    topic: 'Phần cứng',
    type: 'single',
    prompt: 'Thiết bị trong hình là gì?',
    payload: {
      options: [
        { id: 'a', text: 'Router' },
        { id: 'b', text: 'Switch' },
      ],
      correctOptionId: 'a',
      imageUrl: oldUrl,
      imageAlt: 'Router Wi-Fi',
    },
    explanation: '',
    createdAt: '2026-11-28T00:00:00Z',
    updatedAt: '2026-11-28T00:00:00Z',
  };
  assert.deepEqual(
    collectHotspotStoragePathsToDelete([singleWithImg], []),
    ['illust-old.webp']
  );
});

test('parseQuestionBankImportInput supports matrix_choice CSV/JSON and optional imageUrl column', () => {
  const csv = [
    'id,module,level,category,contentCode,topicOrder,topic,type,prompt,optionA,optionB,correctAnswer,imageUrl,imageAlt,payloadJson',
    'q_mx_1,living_online,LV3,GM,GM1,3,Boolean,matrix_choice,Hoàn thành câu,,,,,,"' +
      JSON.stringify({
        templateText: 'Để _(1)_',
        options: [
          { id: 'o1', text: 'Mở rộng' },
          { id: 'o2', text: 'Thu hẹp' },
        ],
        slots: [{ id: 's1', label: '(1)', correctOptionId: 'o2' }],
      }).replace(/"/g, '""') +
      '"',
    'q_s_img,computing_fundamentals,LV1,GM,GM1,4,Phần cứng,single,Nhìn ảnh chọn đúng,SSD,HDD,A,https://example.com/ssd.png,Ổ cứng SSD,',
  ].join('\n');

  const parsed = parseQuestionBankImportInput(csv);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.bundle.questions.length, 2);
  assert.equal(parsed.bundle.questions[0].type, 'matrix_choice');
  assert.equal(
    gradeQuestion(parsed.bundle.questions[0], { s1: 'o2' }),
    true
  );
  assert.equal(parsed.bundle.questions[1].type, 'single');
  const p2 = parsed.bundle.questions[1].payload;
  assert.ok('imageUrl' in p2);
  assert.equal(p2.imageUrl, 'https://example.com/ssd.png');
  assert.equal(p2.imageAlt, 'Ổ cứng SSD');
});

test('knowledge category readiness helpers summarize, filter, and preserve is_enabled in payloads', () => {
  const categories = [
    {
      id: 'cat_1',
      module: 'computing_fundamentals',
      code: 'GM',
      title: 'Nhóm GM — Chuẩn GMetrix',
      description: 'Chuẩn đề thi',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'cat_2',
      module: 'computing_fundamentals',
      code: 'OT',
      title: 'Nhóm OT — Chuyên đề Ôn tập',
      description: 'Đang biên soạn',
      orderIndex: 2,
      isEnabled: false,
    },
    {
      id: 'cat_3',
      module: 'computing_fundamentals',
      code: 'TH',
      title: 'Nhóm TH — Thực hành',
      description: 'Mặc định mở',
      orderIndex: 3,
      isEnabled: true,
    },
  ];

  assert.equal(isKnowledgeCategoryEnabled({ isEnabled: true }), true);
  assert.equal(isKnowledgeCategoryEnabled({ isEnabled: undefined }), true);
  assert.equal(isKnowledgeCategoryEnabled({ isEnabled: false }), false);

  assert.deepEqual(summarizeKnowledgeCategoryReadiness(categories), {
    total: 3,
    enabledCount: 2,
    disabledCount: 1,
  });

  assert.deepEqual(
    filterKnowledgeCategoriesByReadiness(categories, 'enabled').map((c) => c.code),
    ['GM', 'TH']
  );
  assert.deepEqual(
    filterKnowledgeCategoriesByReadiness(categories, 'disabled').map((c) => c.code),
    ['OT']
  );
  assert.deepEqual(
    filterKnowledgeCategoriesByReadiness(categories, 'all', 'thực hành').map(
      (c) => c.code
    ),
    ['TH']
  );

  const sbPayload = buildQuestionBankSupabasePayload({
    knowledgeCategories: categories,
    knowledgeParts: [],
    questions: [],
    questionSets: [],
  });
  assert.equal(sbPayload.categories.find((c) => c.code === 'GM')?.is_enabled, true);
  assert.equal(sbPayload.categories.find((c) => c.code === 'OT')?.is_enabled, false);
});

test('knowledge part readiness helpers summarize, filter, and preserve is_enabled in payloads', () => {
  const parts = [
    {
      id: 'part_ot1',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'OT',
      code: 'OT1',
      title: 'Phần OT1 — Thiết bị vào ra',
      description: 'Đã mở luyện tập',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'part_ot2',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'OT',
      code: 'OT2',
      title: 'Phần OT2 — Mạng cơ bản',
      description: 'Đang tạm tắt',
      orderIndex: 2,
      isEnabled: false,
    },
    {
      id: 'part_ot3',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'OT',
      code: 'OT3',
      title: 'Phần OT3 — Bảo mật',
      description: 'Mặc định mở',
      orderIndex: 3,
      isEnabled: true,
    },
  ];

  assert.equal(isKnowledgePartEnabled({ isEnabled: true }), true);
  assert.equal(isKnowledgePartEnabled({ isEnabled: undefined }), true);
  assert.equal(isKnowledgePartEnabled({ isEnabled: false }), false);

  assert.deepEqual(summarizeKnowledgePartReadiness(parts), {
    total: 3,
    enabledCount: 2,
    disabledCount: 1,
  });

  assert.deepEqual(
    filterKnowledgePartsByReadiness(parts, 'enabled').map((p) => p.code),
    ['OT1', 'OT3']
  );
  assert.deepEqual(
    filterKnowledgePartsByReadiness(parts, 'disabled').map((p) => p.code),
    ['OT2']
  );
  assert.deepEqual(
    filterKnowledgePartsByReadiness(parts, 'all', 'bảo mật').map((p) => p.code),
    ['OT3']
  );

  const sbPayload = buildQuestionBankSupabasePayload({
    knowledgeCategories: [],
    knowledgeParts: parts,
    questions: [],
    questionSets: [],
  });
  assert.equal(sbPayload.parts.find((p) => p.code === 'OT1')?.is_enabled, true);
  assert.equal(sbPayload.parts.find((p) => p.code === 'OT2')?.is_enabled, false);
});

test('canBatchToggleKnowledgeParts computes bulk enable/disable availability accurately', () => {
  assert.deepEqual(canBatchToggleKnowledgeParts([]), {
    canEnableAll: false,
    canDisableAll: false,
    partsToEnableCount: 0,
    partsToDisableCount: 0,
  });

  assert.deepEqual(
    canBatchToggleKnowledgeParts([
      { isEnabled: true },
      { isEnabled: undefined },
    ]),
    {
      canEnableAll: false,
      canDisableAll: true,
      partsToEnableCount: 0,
      partsToDisableCount: 2,
    }
  );

  assert.deepEqual(
    canBatchToggleKnowledgeParts([
      { isEnabled: true },
      { isEnabled: false },
      { isEnabled: true },
    ]),
    {
      canEnableAll: true,
      canDisableAll: true,
      partsToEnableCount: 1,
      partsToDisableCount: 2,
    }
  );

  assert.deepEqual(
    canBatchToggleKnowledgeParts([
      { isEnabled: false },
      { isEnabled: false },
    ]),
    {
      canEnableAll: true,
      canDisableAll: false,
      partsToEnableCount: 2,
      partsToDisableCount: 0,
    }
  );
});

test('IC3 module readiness helpers summarize, filter, and preserve is_enabled in payloads', () => {
  const modules = [
    {
      id: 'mod_lv1',
      code: 'computing_fundamentals',
      level: 'LV1',
      title: 'Máy tính căn bản (LV1)',
      description: 'Phần cứng, hệ điều hành',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'mod_lv2',
      code: 'key_applications',
      level: 'LV2',
      title: 'Ứng dụng chủ chốt (LV2)',
      description: 'Word, Excel, PowerPoint',
      orderIndex: 2,
      isEnabled: false,
    },
    {
      id: 'mod_lv3',
      code: 'living_online',
      level: 'LV3',
      title: 'Cuộc sống trực tuyến (LV3)',
      description: 'Internet và an toàn số',
      orderIndex: 3,
      isEnabled: true,
    },
  ];

  assert.equal(isIC3ModuleEnabled({ isEnabled: true }), true);
  assert.equal(isIC3ModuleEnabled({ isEnabled: undefined }), true);
  assert.equal(isIC3ModuleEnabled({ isEnabled: false }), false);

  assert.deepEqual(summarizeIC3ModuleReadiness(modules), {
    total: 3,
    enabledCount: 2,
    disabledCount: 1,
  });

  assert.deepEqual(
    filterIC3ModulesByReadiness(modules, 'enabled').map((m) => m.level),
    ['LV1', 'LV3']
  );
  assert.deepEqual(
    filterIC3ModulesByReadiness(modules, 'disabled').map((m) => m.level),
    ['LV2']
  );
  assert.deepEqual(
    filterIC3ModulesByReadiness(modules, 'all', 'excel').map((m) => m.level),
    ['LV2']
  );

  const sbPayload = buildQuestionBankSupabasePayload({
    modules,
    knowledgeCategories: [],
    knowledgeParts: [],
    questions: [],
    questionSets: [],
  });
  assert.equal(sbPayload.modules.find((m) => m.level === 'LV1')?.is_enabled, true);
  assert.equal(sbPayload.modules.find((m) => m.level === 'LV2')?.is_enabled, false);
});

test('random question set helpers filter enabled modules/categories/parts and sample uniquely', () => {
  const modules = [
    {
      id: 'mod_lv1',
      code: 'computing_fundamentals',
      level: 'LV1',
      title: 'Máy tính căn bản (LV1)',
      description: 'Phần cứng',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'mod_lv2',
      code: 'key_applications',
      level: 'LV2',
      title: 'Ứng dụng chủ chốt (LV2)',
      description: 'Word/Excel',
      orderIndex: 2,
      isEnabled: false,
    },
  ];
  const categories = [
    {
      id: 'cat_lv1_gm',
      module: 'computing_fundamentals',
      code: 'GM',
      title: 'Chuẩn GMetrix',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'cat_lv1_ot',
      module: 'computing_fundamentals',
      code: 'OT',
      title: 'Ôn tập',
      description: '',
      orderIndex: 2,
      isEnabled: false,
    },
    {
      id: 'cat_lv2_gm',
      module: 'key_applications',
      code: 'GM',
      title: 'Chuẩn GMetrix LV2',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
  ];
  const parts = [
    {
      id: 'p_gm1',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'GM',
      code: 'GM1',
      title: 'Phần GM1',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'p_gm2',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'GM',
      code: 'GM2',
      title: 'Phần GM2',
      description: '',
      orderIndex: 2,
      isEnabled: false,
    },
    {
      id: 'p_gm3',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'GM',
      code: 'GM3',
      title: 'Phần GM3',
      description: '',
      orderIndex: 3,
      isEnabled: true,
    },
  ];
  const makeQ = (
    id: string,
    mod: string,
    cat: string,
    contentCode: string,
    order: number
  ) => ({
    id,
    module: mod,
    level: mod === 'computing_fundamentals' ? 'LV1' : 'LV2',
    category: cat,
    contentCode,
    topicOrder: order,
    topic: `Topic ${contentCode}`,
    type: 'single' as const,
    prompt: `Prompt ${id}`,
    payload: {
      options: [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
      ],
      correctOptionId: 'a',
    },
    explanation: '',
    createdAt: '2026-11-29T00:00:00.000Z',
    updatedAt: '2026-11-29T00:00:00.000Z',
  });
  const questions = [
    makeQ('q1', 'computing_fundamentals', 'GM', 'GM1', 1),
    makeQ('q2', 'computing_fundamentals', 'GM', 'GM1', 2),
    makeQ('q3', 'computing_fundamentals', 'GM', 'GM2', 1), // part GM2 is disabled
    makeQ('q4', 'computing_fundamentals', 'GM', 'GM3', 1),
    makeQ('q5', 'computing_fundamentals', 'OT', 'OT1', 1), // category OT is disabled + virtual part
    makeQ('q6', 'key_applications', 'GM', 'GM1', 1), // module LV2 is disabled
  ];

  // Virtual category TH synthesized from parts/questions is preserved too
  const derivedCats = getCategoriesForModuleWithVirtuals(
    'computing_fundamentals',
    categories,
    parts,
    [...questions, makeQ('q7', 'computing_fundamentals', 'TH', 'TH1', 1)]
  );
  assert.deepEqual(
    derivedCats.map((c) => c.code),
    ['GM', 'OT', 'TH']
  );

  // Enabled module + enabled category excludes disabled part GM2
  const lv1Gm = getEligibleQuestionsForRandomSet({
    module: 'computing_fundamentals',
    category: 'GM',
    modules,
    knowledgeCategories: categories,
    knowledgeParts: parts,
    questions,
  });
  assert.equal(lv1Gm.moduleEnabled, true);
  assert.equal(lv1Gm.categoryEnabled, true);
  assert.equal(lv1Gm.totalInScope, 4);
  assert.equal(lv1Gm.excludedDisabledPartsCount, 1);
  assert.deepEqual(
    lv1Gm.eligibleQuestions.map((q) => q.id),
    ['q1', 'q2', 'q4']
  );
  assert.deepEqual(lv1Gm.enabledPartCodes, ['GM1', 'GM3']);

  // Disabled category returns zero eligible questions
  const lv1Ot = getEligibleQuestionsForRandomSet({
    module: 'computing_fundamentals',
    category: 'OT',
    modules,
    knowledgeCategories: categories,
    knowledgeParts: parts,
    questions,
  });
  assert.equal(lv1Ot.categoryEnabled, false);
  assert.equal(lv1Ot.eligibleQuestions.length, 0);

  // Disabled module returns zero eligible questions
  const lv2Gm = getEligibleQuestionsForRandomSet({
    module: 'key_applications',
    category: 'GM',
    modules,
    knowledgeCategories: categories,
    knowledgeParts: parts,
    questions,
  });
  assert.equal(lv2Gm.moduleEnabled, false);
  assert.equal(lv2Gm.eligibleQuestions.length, 0);

  // Deterministic unique random sampling
  let step = 0;
  const rng = () => {
    const seq = [0.4, 0.1, 0.8];
    const val = seq[step % seq.length];
    step += 1;
    return val;
  };
  const picked = pickRandomQuestions(lv1Gm.eligibleQuestions, 2, rng);
  assert.equal(picked.length, 2);
  assert.equal(new Set(picked.map((q) => q.id)).size, 2);
  assert.throws(() => pickRandomQuestions(lv1Gm.eligibleQuestions, 0));
  assert.throws(() => pickRandomQuestions(lv1Gm.eligibleQuestions, 4));

  const payload = buildRandomQuestionSetPayload({
    module: 'computing_fundamentals',
    level: 'LV1',
    moduleTitle: 'Máy tính căn bản (LV1)',
    category: 'GM',
    categoryTitle: 'Chuẩn GMetrix',
    pickedQuestions: picked,
  });
  assert.equal(payload.level, 'LV1');
  assert.equal(payload.category, 'GM');
  assert.equal(payload.questionIds.length, 2);
  assert.match(payload.title, /Đề ngẫu nhiên LV1 · GM \(2 câu\)/);

  const singlePartPayload = buildRandomQuestionSetPayload({
    module: 'computing_fundamentals',
    level: 'LV1',
    category: 'GM',
    pickedQuestions: [questions[0]],
    customTitle: 'Đề luyện nhanh GM1',
    customDescription: 'Mô tả riêng',
  });
  assert.equal(singlePartPayload.title, 'Đề luyện nhanh GM1');
  assert.equal(singlePartPayload.description, 'Mô tả riêng');
  assert.equal(singlePartPayload.contentCode, 'GM1');
});

test('extractQuestionSearchFields, matchQuestionByKeyword, and searchQuestionsByKeyword match prompt and answer texts across all 6 question types', () => {
  const qSingle: Question = {
    id: 'q_s1',
    module: 'computing_fundamentals',
    level: 'LV1',
    category: 'GM',
    contentCode: 'GM1',
    topicOrder: 1,
    topic: 'Phần cứng',
    type: 'single',
    prompt: 'Thiết bị nào dùng để lưu trữ tạm thời?',
    payload: {
      options: [
        { id: 'a', text: 'RAM (Bộ nhớ truy cập ngẫu nhiên)' },
        { id: 'b', text: 'Ổ cứng SSD' },
      ],
      correctOptionId: 'a',
    },
    explanation: '',
    createdAt: '2026-11-29T00:00:00.000Z',
    updatedAt: '2026-11-29T00:00:00.000Z',
  };

  const qMultiple: Question = {
    id: 'q_m1',
    module: 'computing_fundamentals',
    level: 'LV1',
    category: 'GM',
    contentCode: 'GM2',
    topicOrder: 1,
    topic: 'Hệ điều hành',
    type: 'multiple',
    prompt: 'Chọn các tổ hợp phím sao chép và dán văn bản.',
    payload: {
      options: [
        { id: 'a', text: 'Ctrl + C' },
        { id: 'b', text: 'Ctrl + V' },
        { id: 'c', text: 'Alt + F4' },
      ],
      correctOptionIds: ['a', 'b'],
    },
    explanation: '',
    createdAt: '2026-11-29T00:00:00.000Z',
    updatedAt: '2026-11-29T00:00:00.000Z',
  };

  const qTrueFalse: Question = {
    id: 'q_tf1',
    module: 'living_online',
    level: 'LV3',
    category: 'OT',
    contentCode: 'OT1',
    topicOrder: 1,
    topic: 'An toàn mạng',
    type: 'true_false',
    prompt: 'Đánh giá các phát biểu về bảo mật tài khoản:',
    payload: {
      statements: [
        { id: 's1', text: 'Nên bật xác thực hai yếu tố (2FA)', isTrue: true },
        { id: 's2', text: 'Chia sẻ mật khẩu qua email công cộng', isTrue: false },
      ],
    },
    explanation: '',
    createdAt: '2026-11-29T00:00:00.000Z',
    updatedAt: '2026-11-29T00:00:00.000Z',
  };

  const qMatching: Question = {
    id: 'q_match1',
    module: 'key_applications',
    level: 'LV2',
    category: 'GM',
    contentCode: 'GM1',
    topicOrder: 1,
    topic: 'Bảng tính Excel',
    type: 'matching',
    prompt: 'Ghép hàm Excel với chức năng tương ứng:',
    payload: {
      matchingLeft: [
        { id: 'l1', text: 'VLOOKUP' },
        { id: 'l2', text: 'SUMIF' },
      ],
      matchingRight: [
        { id: 'r1', text: 'Tra cứu dữ liệu theo cột' },
        { id: 'r2', text: 'Tính tổng có điều kiện' },
      ],
      correctPairs: [
        { leftId: 'l1', rightId: 'r1' },
        { leftId: 'l2', rightId: 'r2' },
      ],
    },
    explanation: '',
    createdAt: '2026-11-29T00:00:00.000Z',
    updatedAt: '2026-11-29T00:00:00.000Z',
  };

  const qMatrix: Question = {
    id: 'q_matrix1',
    module: 'living_online',
    level: 'LV3',
    category: 'GM',
    contentCode: 'GM1',
    topicOrder: 2,
    topic: 'Toán tử Boolean',
    type: 'matrix_choice',
    prompt: 'Hoàn thành câu về toán tử tìm kiếm:',
    payload: {
      templateText: 'Để _(1)_ kết quả dùng toán tử AND.',
      options: [
        { id: 'c1', text: 'Mở rộng' },
        { id: 'c2', text: 'Thu hẹp' },
      ],
      slots: [{ id: 'sl1', label: '(1)', correctOptionId: 'c2' }],
    },
    explanation: '',
    createdAt: '2026-11-29T00:00:00.000Z',
    updatedAt: '2026-11-29T00:00:00.000Z',
  };

  const qHotspot: Question = {
    id: 'q_hot1',
    module: 'key_applications',
    level: 'LV2',
    category: 'OT',
    contentCode: 'OT2',
    topicOrder: 1,
    topic: 'Giao diện Word',
    type: 'hotspot',
    prompt: 'Nhấp vào nút căn giữa đoạn văn bản.',
    payload: {
      imageUrl: 'https://example.com/ribbon.png',
      imageAlt: 'Thanh công cụ Word Ribbon',
      hotspotType: 'word_ribbon',
      hotspotTarget: {
        label: 'Nút Center Alignment',
        minX: 40,
        minY: 20,
        maxX: 45,
        maxY: 30,
      },
    },
    explanation: '',
    createdAt: '2026-11-29T00:00:00.000Z',
    updatedAt: '2026-11-29T00:00:00.000Z',
  };

  const bank = [qSingle, qMultiple, qTrueFalse, qMatching, qMatrix, qHotspot];

  // Field extraction checks
  const matrixFields = extractQuestionSearchFields(qMatrix);
  assert.equal(matrixFields.promptTexts.length, 2);
  assert.ok(matrixFields.promptTexts[1].includes('toán tử AND'));
  assert.ok(matrixFields.answerTexts.includes('Thu hẹp'));

  // Answer-only matches across types
  const ssdMatch = matchQuestionByKeyword(qSingle, 'ssd');
  assert.equal(ssdMatch.matched, true);
  assert.equal(ssdMatch.matchedInPrompt, false);
  assert.equal(ssdMatch.matchedInAnswer, true);
  assert.deepEqual(ssdMatch.matchedAnswerSnippets, ['Ổ cứng SSD']);

  const vlookupMatch = matchQuestionByKeyword(qMatching, 'VLOOKUP');
  assert.equal(vlookupMatch.matched, true);
  assert.equal(vlookupMatch.matchedInAnswer, true);
  assert.deepEqual(vlookupMatch.matchedAnswerSnippets, ['VLOOKUP']);

  const twoFaMatch = matchQuestionByKeyword(qTrueFalse, '2fa');
  assert.equal(twoFaMatch.matched, true);
  assert.equal(twoFaMatch.matchedInAnswer, true);

  const hotspotMatch = matchQuestionByKeyword(qHotspot, 'Center Alignment');
  assert.equal(hotspotMatch.matched, true);
  assert.equal(hotspotMatch.matchedInAnswer, true);

  // Prompt + templateText match
  const booleanMatch = matchQuestionByKeyword(qMatrix, 'AND');
  assert.equal(booleanMatch.matched, true);
  assert.equal(booleanMatch.matchedInPrompt, true);
  assert.equal(booleanMatch.matchedInAnswer, false);

  // Search across whole bank vs scoped by module/category/type
  assert.equal(searchQuestionsByKeyword(bank, '').length, 0);

  const ctrlHits = searchQuestionsByKeyword(bank, 'Ctrl + C');
  assert.deepEqual(
    ctrlHits.map((r) => r.question.id),
    ['q_m1']
  );

  const scopedLv1 = searchQuestionsByKeyword(bank, 'SSD', {
    module: 'computing_fundamentals',
    category: 'GM',
  });
  assert.equal(scopedLv1.length, 1);
  assert.equal(scopedLv1[0].question.id, 'q_s1');

  const wrongModuleScope = searchQuestionsByKeyword(bank, 'SSD', {
    module: 'living_online',
  });
  assert.equal(wrongModuleScope.length, 0);

  const typeOnlyFilter = searchQuestionsByKeyword(bank, '', {
    type: 'matrix_choice',
  });
  assert.deepEqual(
    typeOnlyFilter.map((r) => r.question.id),
    ['q_matrix1']
  );
});

test('splitVietnameseFullName, joinStudentFullName, and resolveStudentNameParts handle multi-word and single-word names', () => {
  assert.deepEqual(splitVietnameseFullName('  Đỗ   Gia   Huy  '), {
    lastName: 'Đỗ Gia',
    firstName: 'Huy',
  });
  assert.deepEqual(splitVietnameseFullName('Nam'), {
    lastName: '',
    firstName: 'Nam',
  });
  assert.equal(joinStudentFullName('Nguyễn Hoàng', 'Nam'), 'Nguyễn Hoàng Nam');
  assert.equal(joinStudentFullName('', 'Nam'), 'Nam');

  assert.deepEqual(
    resolveStudentNameParts({ lastName: 'Trần Ngọc', firstName: 'Hân' }),
    { lastName: 'Trần Ngọc', firstName: 'Hân', fullName: 'Trần Ngọc Hân' }
  );
  assert.deepEqual(resolveStudentNameParts({ fullName: 'Lê Hoàng Phúc' }), {
    lastName: 'Lê Hoàng',
    firstName: 'Phúc',
    fullName: 'Lê Hoàng Phúc',
  });

  // Deduplicates when both lastName and firstName contain the full name or overlap
  assert.deepEqual(
    resolveStudentNameParts({
      lastName: 'Nguyễn Văn An',
      firstName: 'Nguyễn Văn An',
      fullName: 'Nguyễn Văn An',
    }),
    { lastName: 'Nguyễn Văn', firstName: 'An', fullName: 'Nguyễn Văn An' }
  );
  assert.deepEqual(
    resolveStudentNameParts({
      lastName: 'Nguyễn Văn An',
      firstName: 'An',
      fullName: 'Nguyễn Văn An',
    }),
    { lastName: 'Nguyễn Văn', firstName: 'An', fullName: 'Nguyễn Văn An' }
  );
  assert.deepEqual(
    resolveStudentNameParts({
      lastName: 'Nguyễn Văn',
      firstName: 'Nguyễn Văn An',
    }),
    { lastName: 'Nguyễn Văn', firstName: 'An', fullName: 'Nguyễn Văn An' }
  );
  assert.deepEqual(
    resolveStudentNameParts({
      lastName: 'Nguyễn Văn An Nguyễn Văn An',
      firstName: 'Nguyễn Văn An Nguyễn Văn An',
      fullName: 'Nguyễn Văn An Nguyễn Văn An',
    }),
    { lastName: 'Nguyễn Văn', firstName: 'An', fullName: 'Nguyễn Văn An' }
  );
  // Preserves legitimate 2-word repeating surname+given name like Lê Lê
  assert.deepEqual(
    resolveStudentNameParts({
      lastName: 'Lê',
      firstName: 'Lê',
      fullName: 'Lê Lê',
    }),
    { lastName: 'Lê', firstName: 'Lê', fullName: 'Lê Lê' }
  );
});

test('student selection helpers toggle individual rows, select/deselect visible students, compute indeterminate state, and prune stale IDs', () => {
  let selected: string[] = [];
  selected = toggleStudentSelection(selected, 'st1');
  assert.deepEqual(selected, ['st1']);
  selected = toggleStudentSelection(selected, 'st2');
  assert.deepEqual(selected, ['st1', 'st2']);
  selected = toggleStudentSelection(selected, 'st1');
  assert.deepEqual(selected, ['st2']);

  assert.deepEqual(getVisibleSelectionState(['st2'], ['st1', 'st2', 'st3']), {
    selectedVisibleCount: 1,
    allVisibleSelected: false,
    someVisibleSelected: true,
  });

  // Select all visible merges missing visible IDs without duplicating st2
  selected = toggleSelectAllVisibleStudents(selected, ['st1', 'st2', 'st3']);
  assert.deepEqual(selected, ['st2', 'st1', 'st3']);
  assert.deepEqual(getVisibleSelectionState(selected, ['st1', 'st2', 'st3']), {
    selectedVisibleCount: 3,
    allVisibleSelected: true,
    someVisibleSelected: false,
  });

  // Clicking select-all again when all visible are selected deselects only visible IDs
  const withHidden = [...selected, 'st_hidden'];
  assert.deepEqual(
    toggleSelectAllVisibleStudents(withHidden, ['st1', 'st2', 'st3']),
    ['st_hidden']
  );

  // Empty visible list leaves state safe
  assert.deepEqual(getVisibleSelectionState(selected, []), {
    selectedVisibleCount: 0,
    allVisibleSelected: false,
    someVisibleSelected: false,
  });
  assert.deepEqual(toggleSelectAllVisibleStudents(['st1'], []), ['st1']);

  // Pruning removes deleted/other-class student IDs
  assert.deepEqual(
    pruneSelectedStudentIds(['st1', 'deleted_id', 'st3'], ['st1', 'st2', 'st3']),
    ['st1', 'st3']
  );
  assert.deepEqual(pruneSelectedStudentIds(['st1'], []), []);
});

test('multi-region hotspot supports normalization, grading, import validation, and keyword search', () => {
  const legacyPayload = {
    hotspotType: 'word_ribbon' as const,
    imageAlt: 'Word Ribbon',
    hotspotTarget: { label: 'Nút Paste', minX: 5, minY: 25, maxX: 15, maxY: 60 },
  };
  assert.deepEqual(getHotspotTargets(legacyPayload), [
    { label: 'Nút Paste', minX: 5, minY: 25, maxX: 15, maxY: 60 },
  ]);

  const normalized = normalizeHotspotTargets([
    { label: '  Cổng USB 3.0 trái  ', minX: 20, minY: 40, maxX: 10, maxY: 30 },
    { label: '', minX: 70, minY: 45, maxX: 105, maxY: 65 },
  ]);
  assert.deepEqual(normalized, [
    { label: 'Cổng USB 3.0 trái', minX: 10, minY: 30, maxX: 20, maxY: 40 },
    { label: 'Vùng đáp án 2', minX: 70, minY: 45, maxX: 100, maxY: 65 },
  ]);

  const multiHotspotQ: Question = {
    id: 'q_hs_multi',
    module: 'computing_fundamentals',
    level: 'LV1',
    category: 'GM',
    contentCode: 'GM1',
    topicOrder: 2,
    topic: 'Phần cứng',
    type: 'hotspot',
    prompt: 'Nhấp vào một trong hai cổng kết nối USB hoặc Ethernet trên hình.',
    payload: {
      hotspotType: 'pc_hardware_ports',
      imageAlt: 'Các cổng mặt sau máy tính',
      hotspotTarget: normalized[0],
      hotspotTargets: [
        normalized[0],
        { label: 'Cổng Ethernet RJ-45', minX: 55, minY: 35, maxX: 72, maxY: 62 },
      ],
    },
    explanation: '',
    createdAt: '',
    updatedAt: '',
  };

  assert.equal(getHotspotTargets(multiHotspotQ.payload).length, 2);

  // Region 1 click & outside
  assert.equal(gradeQuestion(multiHotspotQ, { x: 15, y: 35 }), true);
  // Region 2 click & ±1.5% tolerance edge
  assert.equal(gradeQuestion(multiHotspotQ, { x: 63, y: 48 }), true);
  assert.equal(gradeQuestion(multiHotspotQ, { x: 73.4, y: 63.4 }), true);
  // Outside all regions
  assert.equal(gradeQuestion(multiHotspotQ, { x: 35, y: 50 }), false);
  assert.equal(gradeQuestion(multiHotspotQ, { x: 75, y: 65 }), false);

  // Search extraction & matching across all hotspot target labels
  const fields = extractQuestionSearchFields(multiHotspotQ);
  assert.ok(fields.answerTexts.includes('Cổng USB 3.0 trái'));
  assert.ok(fields.answerTexts.includes('Cổng Ethernet RJ-45'));

  const matchRegion2 = matchQuestionByKeyword(multiHotspotQ, 'Ethernet RJ-45');
  assert.equal(matchRegion2.matched, true);
  assert.equal(matchRegion2.matchedInAnswer, true);

  // Import JSON validation accepts multi-region hotspot payload
  const importRes = parseQuestionBankImportInput(
    JSON.stringify({
      questions: [
        {
          id: 'q_imp_hs',
          module: 'computing_fundamentals',
          level: 'LV1',
          category: 'GM',
          contentCode: 'GM1',
          topicOrder: 1,
          topic: 'Phần cứng',
          type: 'hotspot',
          prompt: 'Chọn cổng mạng hoặc USB.',
          payload: {
            hotspotType: 'pc_hardware_ports',
            imageAlt: 'I/O Shield',
            hotspotTargets: [
              { label: 'USB 3.0', minX: 10, minY: 30, maxX: 20, maxY: 50 },
              { label: 'RJ-45', minX: 55, minY: 30, maxX: 72, maxY: 55 },
            ],
          },
        },
      ],
    })
  );
  assert.equal(importRes.errors.length, 0);
  assert.equal(importRes.bundle.questions.length, 1);
});

test('class task active-only helpers enforce 3-tier enabled checks across modules, categories, parts, and question sets', () => {
  const modules = [
    {
      id: 'mod_lv1',
      code: 'computing_fundamentals',
      level: 'LV1',
      title: 'Máy tính căn bản (LV1)',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'mod_lv2',
      code: 'key_applications',
      level: 'LV2',
      title: 'Ứng dụng chủ chốt (LV2)',
      description: '',
      orderIndex: 2,
      isEnabled: false, // Module disabled -> children must be inactive
    },
  ];

  const categories = [
    {
      id: 'cat_lv1_gm',
      module: 'computing_fundamentals',
      code: 'GM',
      title: 'Chuẩn GMetrix',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'cat_lv1_ot',
      module: 'computing_fundamentals',
      code: 'OT',
      title: 'Ôn tập',
      description: '',
      orderIndex: 2,
      isEnabled: false, // Category disabled -> children must be inactive
    },
    {
      id: 'cat_lv2_gm',
      module: 'key_applications',
      code: 'GM',
      title: 'Chuẩn GMetrix LV2',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
  ];

  const parts = [
    {
      id: 'part_gm1',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'GM',
      code: 'GM1',
      title: 'Phần cứng cơ bản',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'part_gm2',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'GM',
      code: 'GM2',
      title: 'Hệ điều hành',
      description: '',
      orderIndex: 2,
      isEnabled: false, // Part directly disabled
    },
    {
      id: 'part_ot1',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'OT',
      code: 'OT1',
      title: 'Ôn tập mạng',
      description: '',
      orderIndex: 1,
      isEnabled: true, // Enabled part inside disabled category -> inactive
    },
    {
      id: 'part_ka1',
      module: 'key_applications',
      level: 'LV2',
      category: 'GM',
      code: 'GM2',
      title: 'Word Ribbon',
      description: '',
      orderIndex: 1,
      isEnabled: true, // Enabled part inside disabled module -> inactive
    },
  ];

  const makeQ = (
    id: string,
    module: string,
    level: string,
    category: string,
    contentCode: string
  ): Question => ({
    id,
    module,
    level,
    category,
    contentCode,
    topicOrder: 1,
    topic: `Topic ${contentCode}`,
    type: 'single',
    prompt: `Prompt ${id}`,
    payload: {
      options: [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
      ],
      correctOptionId: 'a',
    },
    explanation: '',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  });

  const questions: Question[] = [
    makeQ('q_gm1_1', 'computing_fundamentals', 'LV1', 'GM', 'GM1'),
    makeQ('q_gm2_1', 'computing_fundamentals', 'LV1', 'GM', 'GM2'),
    makeQ('q_ot1_1', 'computing_fundamentals', 'LV1', 'OT', 'OT1'),
    makeQ('q_ka1_1', 'key_applications', 'LV2', 'GM', 'GM2'),
  ];

  const questionSets = [
    {
      id: 'set_active_gm1',
      title: 'Bộ đề GM1 đang mở',
      description: '',
      level: 'LV1',
      category: 'GM',
      contentCode: 'GM1',
      questionIds: ['q_gm1_1'],
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'set_mixed_inactive',
      title: 'Bộ đề chứa câu phần GM2 đã tắt',
      description: '',
      level: 'LV1',
      category: 'GM',
      contentCode: 'GM-Ngẫu nhiên',
      questionIds: ['q_gm1_1', 'q_gm2_1'],
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'set_disabled_mod',
      title: 'Bộ đề LV2 đã tắt',
      description: '',
      level: 'LV2',
      category: 'GM',
      contentCode: 'GM2',
      questionIds: ['q_ka1_1'],
      createdAt: '',
      updatedAt: '',
    },
  ];

  const ctx = {
    modules,
    knowledgeCategories: categories,
    knowledgeParts: parts,
    questions,
  };

  const activeParts = getActiveKnowledgePartsForTasks(ctx);
  assert.deepEqual(
    activeParts.map((p) => p.code),
    ['GM1']
  );

  const activeMods = getActiveModulesForTasks(activeParts, modules);
  assert.deepEqual(
    activeMods.map((m) => m.level),
    ['LV1']
  );

  const activeCatsLv1 = getActiveCategoriesForModuleInTasks(
    'computing_fundamentals',
    activeParts,
    categories
  );
  assert.deepEqual(
    activeCatsLv1.map((c) => c.code),
    ['GM']
  );

  const activeSets = getActiveQuestionSetsForTasks({
    ...ctx,
    questionSets,
  });
  assert.deepEqual(
    activeSets.map((s) => s.id),
    ['set_active_gm1']
  );

  // Validation: active part succeeds, inactive part / category / module / mixed questionIds fail
  assert.equal(
    findInactiveTaskPartError(
      {
        level: 'LV1',
        category: 'GM',
        contentCode: 'GM1',
        moduleFilter: 'computing_fundamentals',
        questionIds: ['q_gm1_1'],
      },
      ctx
    ),
    null
  );

  assert.match(
    findInactiveTaskPartError(
      {
        level: 'LV1',
        category: 'GM',
        contentCode: 'GM2',
        moduleFilter: 'computing_fundamentals',
        questionIds: ['q_gm2_1'],
      },
      ctx
    ) ?? '',
    /GM2.*tạm tắt/i
  );

  assert.match(
    findInactiveTaskPartError(
      {
        level: 'LV1',
        category: 'OT',
        contentCode: 'OT1',
        moduleFilter: 'computing_fundamentals',
        questionIds: ['q_ot1_1'],
      },
      ctx
    ) ?? '',
    /Ôn tập|OT.*tạm tắt/i
  );

  assert.match(
    findInactiveTaskPartError(
      {
        level: 'LV2',
        category: 'GM',
        contentCode: 'GM2',
        moduleFilter: 'key_applications',
        questionIds: ['q_ka1_1'],
      },
      ctx
    ) ?? '',
    /LV2|Ứng dụng chủ chốt.*tạm tắt/i
  );

  assert.match(
    findInactiveTaskPartError(
      {
        level: 'LV1',
        category: 'GM',
        contentCode: 'GM-Ngẫu nhiên',
        moduleFilter: 'computing_fundamentals',
        questionIds: ['q_gm1_1', 'q_gm2_1'],
      },
      ctx
    ) ?? '',
    /tạm tắt/i
  );

  // Zero active parts across entire bank returns clear error
  assert.match(
    findInactiveTaskPartError(
      {
        level: 'LV1',
        category: 'GM',
        contentCode: 'GM1',
        moduleFilter: 'computing_fundamentals',
        questionIds: ['q_gm1_1'],
      },
      {
        ...ctx,
        modules: modules.map((m) => ({ ...m, isEnabled: false })),
      }
    ) ?? '',
    /chưa có phần kiến thức nào đang bật/i
  );
});

test('getCategoryAggregateQuestionsSorted and findInactiveTaskPartError support category-scoped Tổng hợp across active parts only', () => {
  const modules = [
    {
      id: 'mod_lv1',
      code: 'computing_fundamentals',
      level: 'LV1',
      title: 'Máy tính căn bản (LV1)',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
  ];

  const categories = [
    {
      id: 'cat_lv1_ot',
      module: 'computing_fundamentals',
      code: 'OT',
      title: 'Chuyên đề Ôn tập',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'cat_lv1_th',
      module: 'computing_fundamentals',
      code: 'TH',
      title: 'Thực hành',
      description: '',
      orderIndex: 2,
      isEnabled: true,
    },
  ];

  const parts = [
    {
      id: 'part_ot1',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'OT',
      code: 'OT1',
      title: 'Ôn tập 1',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'part_ot2',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'OT',
      code: 'OT2',
      title: 'Ôn tập 2',
      description: '',
      orderIndex: 2,
      isEnabled: true,
    },
    {
      id: 'part_ot3',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'OT',
      code: 'OT3',
      title: 'Ôn tập 3 (đang tắt)',
      description: '',
      orderIndex: 3,
      isEnabled: false,
    },
    {
      id: 'part_th1',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'TH',
      code: 'TH1',
      title: 'Thực hành 1',
      description: '',
      orderIndex: 1,
      isEnabled: false,
    },
  ];

  const makeQ = (
    id: string,
    category: string,
    contentCode: string,
    topicOrder: number
  ): Question => ({
    id,
    module: 'computing_fundamentals',
    level: 'LV1',
    category,
    contentCode,
    topicOrder,
    topic: `Topic ${contentCode}`,
    type: 'single',
    prompt: `Prompt ${id}`,
    payload: {
      options: [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
      ],
      correctOptionId: 'a',
    },
    explanation: '',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  });

  const questions: Question[] = [
    makeQ('q_ot1_2', 'OT', 'OT1', 2),
    makeQ('q_ot1_1', 'OT', 'OT1', 1),
    makeQ('q_ot2_1', 'OT', 'OT2', 1),
    makeQ('q_ot3_1', 'OT', 'OT3', 1), // disabled part -> must be excluded
    makeQ('q_ot3_2', 'OT', 'OT3', 2),
    makeQ('q_th1_1', 'TH', 'TH1', 1),
  ];

  const ctx = {
    modules,
    knowledgeCategories: categories,
    knowledgeParts: parts,
    questions,
  };
  const activeParts = getActiveKnowledgePartsForTasks(ctx);
  assert.deepEqual(
    activeParts.map((p) => p.code),
    ['OT1', 'OT2']
  );

  // Aggregates OT1 + OT2 in part order -> topicOrder order, excluding disabled OT3
  const aggOT = getCategoryAggregateQuestionsSorted({
    module: 'computing_fundamentals',
    category: 'OT',
    activeParts,
    questions,
  });
  assert.deepEqual(
    aggOT.map((q) => q.id),
    ['q_ot1_1', 'q_ot1_2', 'q_ot2_1']
  );

  // Valid category-scoped Tổng hợp task using all active OT questions
  assert.equal(
    findInactiveTaskPartError(
      {
        level: 'LV1',
        category: 'OT',
        contentCode: 'Tổng hợp',
        moduleFilter: 'computing_fundamentals',
        questionIds: aggOT.map((q) => q.id),
      },
      ctx
    ),
    null
  );

  // Rejects if category-scoped Tổng hợp includes any question from disabled OT3
  assert.match(
    findInactiveTaskPartError(
      {
        level: 'LV1',
        category: 'OT',
        contentCode: 'Tổng hợp',
        moduleFilter: 'computing_fundamentals',
        questionIds: ['q_ot1_1', 'q_ot3_1'],
      },
      ctx
    ) ?? '',
    /tạm tắt/i
  );

  // Rejects if the targeted category TH has no active parts at all
  assert.match(
    findInactiveTaskPartError(
      {
        level: 'LV1',
        category: 'TH',
        contentCode: 'Tổng hợp',
        moduleFilter: 'computing_fundamentals',
        questionIds: [],
      },
      ctx
    ) ?? '',
    /không còn phần kiến thức nào đang bật/i
  );
});

test('filterClassTaskSubmissions filters by classId, statusFilter, and sorts newest first', () => {
  const subs: AdminTaskStatRecord[] = [
    {
      id: 'sub_old',
      studentId: 'st1',
      studentName: 'Nguyễn An',
      studentCode: '6A1-01',
      schoolId: 'sch1',
      classId: 'c1',
      taskId: 't1',
      taskTitle: 'Nhiệm vụ 1',
      score: 60,
      correctCount: 6,
      totalCount: 10,
      durationSeconds: 90,
      completedAt: '2026-12-01T08:00:00.000Z',
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 70,
      metMinScore: false,
    },
    {
      id: 'sub_other_class',
      studentId: 'st2',
      studentName: 'Trần Bình',
      studentCode: '6A2-01',
      schoolId: 'sch1',
      classId: 'c2',
      taskId: 't2',
      taskTitle: 'Nhiệm vụ 2',
      score: 90,
      correctCount: 9,
      totalCount: 10,
      durationSeconds: 60,
      completedAt: '2026-12-02T09:00:00.000Z',
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 70,
      metMinScore: true,
    },
    {
      id: 'sub_new_pass',
      studentId: 'st1',
      studentName: 'Nguyễn An',
      studentCode: '6A1-01',
      schoolId: 'sch1',
      classId: 'c1',
      taskId: 't1',
      taskTitle: 'Nhiệm vụ 1',
      score: 80,
      correctCount: 8,
      totalCount: 10,
      durationSeconds: 75,
      completedAt: '2026-12-02T08:30:00.000Z',
      attemptNumber: 2,
      requiredAttempts: 1,
      minScore: 70,
      metMinScore: true,
    },
  ];

  assert.deepEqual(
    filterClassTaskSubmissions(subs, 'c1', 'all').map((s) => s.id),
    ['sub_new_pass', 'sub_old']
  );
  assert.deepEqual(
    filterClassTaskSubmissions(subs, 'c1', 'pass').map((s) => s.id),
    ['sub_new_pass']
  );
  assert.deepEqual(
    filterClassTaskSubmissions(subs, 'c1', 'fail').map((s) => s.id),
    ['sub_old']
  );
  assert.deepEqual(filterClassTaskSubmissions(subs, '', 'all'), []);
});

test('removeClassTaskAtIndex and moveClassTaskInList cleanly update list and renumber orderIndex 1..N', () => {
  const makeTask = (id: string, orderIndex: number): ClassTaskItem => ({
    id,
    classId: 'c1',
    orderIndex,
    title: `Task ${id}`,
    description: '',
    level: 'LV1',
    category: 'GM',
    contentCode: 'GM1',
    moduleFilter: 'computing_fundamentals',
    quizMode: 'practice',
    questionIds: ['q1'],
    estimatedMinutes: 10,
    requiredAttempts: 1,
    minScore: 10,
  });

  const list = [makeTask('t1', 1), makeTask('t2', 2), makeTask('t3', 3)];

  // Remove middle item and renumber remaining
  const afterRemoveMiddle = removeClassTaskAtIndex(list, 1);
  assert.deepEqual(
    afterRemoveMiddle.map((t) => ({ id: t.id, orderIndex: t.orderIndex })),
    [
      { id: 't1', orderIndex: 1 },
      { id: 't3', orderIndex: 2 },
    ]
  );

  // Removing the last remaining task returns []
  const singleRemoved = removeClassTaskAtIndex([makeTask('t1', 1)], 0);
  assert.deepEqual(singleRemoved, []);

  // Out-of-bounds index leaves items intact and normalized
  const outOfBounds = removeClassTaskAtIndex(list, 9);
  assert.deepEqual(
    outOfBounds.map((t) => ({ id: t.id, orderIndex: t.orderIndex })),
    [
      { id: 't1', orderIndex: 1 },
      { id: 't2', orderIndex: 2 },
      { id: 't3', orderIndex: 3 },
    ]
  );

  // Move second task up (-1) and verify orderIndex renumbering
  const movedUp = moveClassTaskInList(list, 1, -1);
  assert.deepEqual(
    movedUp.map((t) => ({ id: t.id, orderIndex: t.orderIndex })),
    [
      { id: 't2', orderIndex: 1 },
      { id: 't1', orderIndex: 2 },
      { id: 't3', orderIndex: 3 },
    ]
  );

  // Moving past boundary is a safe no-op
  const noopBoundary = moveClassTaskInList(list, 0, -1);
  assert.deepEqual(
    noopBoundary.map((t) => ({ id: t.id, orderIndex: t.orderIndex })),
    [
      { id: 't1', orderIndex: 1 },
      { id: 't2', orderIndex: 2 },
      { id: 't3', orderIndex: 3 },
    ]
  );
});

test('wall-clock break timer helpers compute expiredAt, ignore tampered local PC clocks, and transition to expired cleanly', () => {
  const baseMs = Date.parse('2026-12-09T10:00:00.000Z');

  // 1. Unlock sets unlockedAt + expiredAt = base + 600s
  const unlocked = computeBreakUnlockState('st1', 600, baseMs);
  assert.equal(unlocked.status, 'active');
  assert.equal(unlocked.totalGrantedSeconds, 600);
  assert.equal(unlocked.remainingSeconds, 600);
  assert.equal(unlocked.unlockedAt, '2026-12-09T10:00:00.000Z');
  assert.equal(unlocked.expiredAt, '2026-12-09T10:10:00.000Z');

  // 2. After 240s elapsed (even if student closed tab), remainingSeconds is 360s
  const midResolved = resolveBreakStateAtTime(unlocked, baseMs + 240_000);
  assert.equal(midResolved.status, 'active');
  assert.equal(midResolved.remainingSeconds, 360);

  // 3. Past expiredAt -> auto transitions to expired with 0s remaining
  const pastResolved = resolveBreakStateAtTime(unlocked, baseMs + 605_000);
  assert.equal(pastResolved.status, 'expired');
  assert.equal(pastResolved.remainingSeconds, 0);

  // 4. Anti-cheat monotonic clock check: rolling back Date.now() by 1 day cannot rewind authoritative server time
  const tamperedFallbackDateNow = baseMs - 86_400_000;
  const authNowMs = computeAuthoritativeNowMs(
    '2026-12-09T10:00:00.000Z',
    1000, // syncedPerfMs
    61_000, // currentPerfMs (+60s elapsed monotonically)
    tamperedFallbackDateNow
  );
  assert.equal(authNowMs, baseMs + 60_000);
  assert.equal(resolveBreakStateAtTime(unlocked, authNowMs).remainingSeconds, 540);

  // 5. Battle reward extends active remaining time cleanly, and resets from 0 if prior break already expired
  const extendedActive = computeBattleBreakRewardState(
    unlocked,
    'st1',
    5,
    baseMs + 240_000
  );
  assert.equal(extendedActive.status, 'active');
  assert.equal(extendedActive.remainingSeconds, 360 + 300);
  assert.equal(extendedActive.unlockedAt, '2026-12-09T10:00:00.000Z');
  assert.equal(
    extendedActive.expiredAt,
    new Date(baseMs + 240_000 + 660_000).toISOString()
  );

  const extendedAfterExpiry = computeBattleBreakRewardState(
    unlocked,
    'st1',
    5,
    baseMs + 700_000
  );
  assert.equal(extendedAfterExpiry.status, 'active');
  assert.equal(extendedAfterExpiry.remainingSeconds, 300);
  assert.equal(extendedAfterExpiry.totalGrantedSeconds, 300);

  // 6. Legacy row without expiredAt preserves static remainingSeconds safely
  const legacyBreak: StudentBreakState = {
    studentId: 'st_legacy',
    status: 'active',
    totalGrantedSeconds: 600,
    remainingSeconds: 420,
    updatedAt: '2026-12-09T10:00:00.000Z',
  };
  assert.equal(resolveBreakStateAtTime(legacyBreak, baseMs + 999_000).remainingSeconds, 420);

  // 7. Display helper summarizes demo, active, expired, and locked accurately
  const displayActive = getStudentBreakDisplayInfo({
    student: { id: 'st1', alwaysBreakReady: false },
    tasks: [],
    submissions: [],
    breakState: unlocked,
    breakRewardMinutes: 10,
    nowMs: baseMs + 240_000,
  });
  assert.deepEqual(displayActive, {
    mode: 'active',
    remainingSeconds: 360,
    expiredAt: '2026-12-09T10:10:00.000Z',
  });

  const displayExpired = getStudentBreakDisplayInfo({
    student: { id: 'st1', alwaysBreakReady: false },
    tasks: [],
    submissions: [],
    breakState: unlocked,
    breakRewardMinutes: 10,
    nowMs: baseMs + 601_000,
  });
  assert.equal(displayExpired.mode, 'expired');
  assert.equal(displayExpired.remainingSeconds, 0);
});

test('filterClassTaskSubmissions supports student/task/search/sort filters and summarizeClassTaskSubmissions computes accurate stats', () => {
  const subs: AdminTaskStatRecord[] = [
    {
      id: 's1',
      studentId: 'st1',
      studentName: 'Đỗ Gia Huy',
      studentCode: '6A1-01',
      schoolId: 'sch1',
      classId: 'c1',
      taskId: 't1',
      taskTitle: 'Phần cứng GM1',
      score: 40,
      correctCount: 4,
      totalCount: 5,
      durationSeconds: 120,
      completedAt: '2026-12-01T08:00:00Z',
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 40,
      metMinScore: true,
    },
    {
      id: 's2',
      studentId: 'st2',
      studentName: 'Nguyễn Văn An',
      studentCode: '6A1-02',
      schoolId: 'sch1',
      classId: 'c1',
      taskId: 't1',
      taskTitle: 'Phần cứng GM1',
      score: 20,
      correctCount: 2,
      totalCount: 5,
      durationSeconds: 60,
      completedAt: '2026-12-01T09:00:00Z',
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 40,
      metMinScore: false,
    },
    {
      id: 's3',
      studentId: 'st1',
      studentName: 'Đỗ Gia Huy',
      studentCode: '6A1-01',
      schoolId: 'sch1',
      classId: 'c1',
      taskId: 't2',
      taskTitle: 'Word Ribbon GM2',
      score: 50,
      correctCount: 5,
      totalCount: 5,
      durationSeconds: 90,
      completedAt: '2026-12-01T10:00:00Z',
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 30,
      metMinScore: true,
    },
  ];

  // Filter by studentId + sort score_desc
  const st1Filtered = filterClassTaskSubmissions(subs, 'c1', 'all', {
    studentId: 'st1',
    sortBy: 'score_desc',
  });
  assert.deepEqual(
    st1Filtered.map((s) => s.id),
    ['s3', 's1']
  );

  // Filter by taskId + status
  const t1Fail = filterClassTaskSubmissions(subs, 'c1', 'fail', {
    taskId: 't1',
  });
  assert.deepEqual(
    t1Fail.map((s) => s.id),
    ['s2']
  );

  // Filter by search query (student code or name or task title)
  const searchByCode = filterClassTaskSubmissions(subs, 'c1', 'all', {
    searchQuery: '6a1-02',
  });
  assert.deepEqual(
    searchByCode.map((s) => s.id),
    ['s2']
  );

  // Sort fastest duration_asc
  const fastest = filterClassTaskSubmissions(subs, 'c1', 'all', {
    sortBy: 'duration_asc',
  });
  assert.deepEqual(
    fastest.map((s) => s.id),
    ['s2', 's3', 's1']
  );

  // Summary calculation across all 3 submissions
  assert.deepEqual(summarizeClassTaskSubmissions(subs), {
    totalCount: 3,
    uniqueStudentCount: 2,
    passCount: 2,
    failCount: 1,
    passRate: 67,
    avgScore: 37,
    maxScore: 50,
    minScore: 20,
    avgDurationSeconds: 90,
  });

  // Empty summary returns safe zeroes
  assert.deepEqual(summarizeClassTaskSubmissions([]), {
    totalCount: 0,
    uniqueStudentCount: 0,
    passCount: 0,
    failCount: 0,
    passRate: 0,
    avgScore: 0,
    maxScore: 0,
    minScore: 0,
    avgDurationSeconds: 0,
  });

  // Task filter options combine class tasks + historical submission tasks without duplicates
  const taskOpts = getSubmissionTaskFilterOptions(
    [
      {
        id: 't1',
        classId: 'c1',
        orderIndex: 1,
        title: 'Phần cứng GM1',
        description: '',
        level: 'LV1',
        category: 'GM',
        contentCode: 'GM1',
        moduleFilter: 'computing_fundamentals',
        quizMode: 'practice',
        questionIds: [],
        estimatedMinutes: 10,
        requiredAttempts: 1,
        minScore: 40,
      },
    ],
    subs,
    'c1'
  );
  assert.deepEqual(taskOpts, [
    { id: 't1', title: 'Phần cứng GM1' },
    { id: 't2', title: 'Word Ribbon GM2' },
  ]);
});

test('compareVietnameseStudentNames, sortStudentsVietnameseAlpha, and filterClassTaskSubmissions sort Vietnamese names A->Z and Z->A', () => {
  const unorderedStudents = [
    { id: 's_thu', fullName: 'Trần Minh Thư', studentCode: '6A1-03' },
    { id: 's_huy', fullName: 'Đỗ Gia Huy', studentCode: '6A1-01' },
    { id: 's_an_nguyen', fullName: 'Nguyễn Văn An', studentCode: '6A1-02' },
    { id: 's_an_le', fullName: 'Lê Hoàng An', studentCode: '6A1-04' },
  ];

  assert.equal(
    compareVietnameseStudentNames(unorderedStudents[2], unorderedStudents[1]) < 0,
    true
  );
  assert.deepEqual(
    sortStudentsVietnameseAlpha(unorderedStudents).map((s) => s.fullName),
    ['Lê Hoàng An', 'Nguyễn Văn An', 'Đỗ Gia Huy', 'Trần Minh Thư']
  );

  const subs = [
    {
      id: 'sub_huy_old',
      studentId: 's_huy',
      studentName: 'Đỗ Gia Huy',
      studentCode: '6A1-01',
      schoolId: 'school1',
      classId: 'c1',
      taskId: 't1',
      taskTitle: 'GM1',
      score: 80,
      correctCount: 8,
      totalCount: 10,
      durationSeconds: 100,
      completedAt: '2026-12-01T08:00:00Z',
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 70,
      metMinScore: true,
    },
    {
      id: 'sub_thu',
      studentId: 's_thu',
      studentName: 'Trần Minh Thư',
      studentCode: '6A1-03',
      schoolId: 'school1',
      classId: 'c1',
      taskId: 't1',
      taskTitle: 'GM1',
      score: 90,
      correctCount: 9,
      totalCount: 10,
      durationSeconds: 90,
      completedAt: '2026-12-01T09:00:00Z',
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 70,
      metMinScore: true,
    },
    {
      id: 'sub_an',
      studentId: 's_an_nguyen',
      studentName: 'Nguyễn Văn An',
      studentCode: '6A1-02',
      schoolId: 'school1',
      classId: 'c1',
      taskId: 't1',
      taskTitle: 'GM1',
      score: 60,
      correctCount: 6,
      totalCount: 10,
      durationSeconds: 120,
      completedAt: '2026-12-01T09:30:00Z',
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 70,
      metMinScore: false,
    },
    {
      id: 'sub_huy_new',
      studentId: 's_huy',
      studentName: 'Đỗ Gia Huy',
      studentCode: '6A1-01',
      schoolId: 'school1',
      classId: 'c1',
      taskId: 't2',
      taskTitle: 'GM2',
      score: 100,
      correctCount: 10,
      totalCount: 10,
      durationSeconds: 70,
      completedAt: '2026-12-01T10:00:00Z',
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 70,
      metMinScore: true,
    },
  ];

  // name_asc sorts An -> Huy (newest first) -> Thư
  assert.deepEqual(
    filterClassTaskSubmissions(subs, 'c1', 'all', { sortBy: 'name_asc' }).map(
      (s) => s.id
    ),
    ['sub_an', 'sub_huy_new', 'sub_huy_old', 'sub_thu']
  );

  // name_desc sorts Thư -> Huy (newest first) -> An
  assert.deepEqual(
    filterClassTaskSubmissions(subs, 'c1', 'all', { sortBy: 'name_desc' }).map(
      (s) => s.id
    ),
    ['sub_thu', 'sub_huy_new', 'sub_huy_old', 'sub_an']
  );
});

test('computeResetBreakState and selectStudentsForBreakReset reset selected or class break times to 0 while preserving locked and demo students', () => {
  const nowMs = Date.parse('2026-12-09T10:00:00.000Z');
  const students = [
    { id: 'st_active', classId: 'c1', alwaysBreakReady: false },
    { id: 'st_unlocked_no_row', classId: 'c1', alwaysBreakReady: false },
    { id: 'st_locked', classId: 'c1', alwaysBreakReady: false },
    { id: 'st_demo', classId: 'c1', alwaysBreakReady: true },
    { id: 'st_other_class', classId: 'c2', alwaysBreakReady: false },
  ];
  const tasks = [
    {
      id: 't1',
      classId: 'c1',
      orderIndex: 1,
      title: 'GM1',
      description: '',
      level: 'LV1' as const,
      category: 'GM',
      contentCode: 'GM1',
      moduleFilter: 'computing_fundamentals' as const,
      quizMode: 'practice' as const,
      questionIds: ['q1'],
      estimatedMinutes: 10,
      requiredAttempts: 1,
      minScore: 10,
    },
  ];
  const submissions = [
    {
      id: 'sub_1',
      studentId: 'st_unlocked_no_row',
      studentName: 'HS Unlocked',
      studentCode: '6A1-02',
      schoolId: 'sc1',
      classId: 'c1',
      taskId: 't1',
      taskTitle: 'GM1',
      score: 10,
      correctCount: 1,
      totalCount: 1,
      durationSeconds: 30,
      completedAt: '2026-12-09T09:50:00.000Z',
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 10,
      metMinScore: true,
    },
  ];
  const breakStates = [
    computeBreakUnlockState('st_active', 600, nowMs - 60_000),
    computeBreakUnlockState('st_other_class', 600, nowMs - 60_000),
  ];

  // Targeted reset for 1 active student
  const selectedRes = selectStudentsForBreakReset({
    students,
    classId: 'c1',
    targetStudentIds: ['st_active'],
    tasks,
    submissions,
    breakStates,
    nowMs,
  });
  assert.equal(selectedRes.activeResetCount, 1);
  assert.equal(selectedRes.skippedDemoCount, 0);
  assert.equal(selectedRes.nextBreakStates.length, 1);
  assert.equal(selectedRes.nextBreakStates[0].studentId, 'st_active');
  assert.equal(selectedRes.nextBreakStates[0].status, 'expired');
  assert.equal(selectedRes.nextBreakStates[0].remainingSeconds, 0);
  assert.equal(selectedRes.nextBreakStates[0].totalGrantedSeconds, 0);
  assert.equal(
    selectedRes.nextBreakStates[0].expiredAt,
    '2026-12-09T10:00:00.000Z'
  );

  // Full class reset updates both active breakState and unlocked-without-row student, leaves locked untouched, skips demo, ignores other class
  const classRes = selectStudentsForBreakReset({
    students,
    classId: 'c1',
    tasks,
    submissions,
    breakStates,
    nowMs,
  });
  assert.equal(classRes.activeResetCount, 2);
  assert.equal(classRes.skippedDemoCount, 1);
  assert.deepEqual(
    classRes.nextBreakStates.map((b) => b.studentId),
    ['st_active', 'st_unlocked_no_row']
  );

  // Even for st_unlocked_no_row (whose tasks are already completed), getStudentBreakDisplayInfo now reports 'expired' 0s
  const resetRow = classRes.nextBreakStates.find(
    (b) => b.studentId === 'st_unlocked_no_row'
  );
  const displayAfterReset = getStudentBreakDisplayInfo({
    student: students[1],
    tasks,
    submissions,
    breakState: resetRow,
    breakRewardMinutes: 10,
    nowMs,
  });
  assert.equal(displayAfterReset.mode, 'expired');
  assert.equal(displayAfterReset.remainingSeconds, 0);
});

test('resolveSchoolAndClassSelection filters classes by selected school and falls back cleanly', () => {
  const schools = [{ id: 'sch1' }, { id: 'sch2' }, { id: 'sch3' }];
  const classes = [
    { id: 'c1', schoolId: 'sch1' },
    { id: 'c2', schoolId: 'sch1' },
    { id: 'c3', schoolId: 'sch2' },
  ];

  // Valid pair
  const r1 = resolveSchoolAndClassSelection(schools, classes, 'sch1', 'c2');
  assert.equal(r1.effectiveSchoolId, 'sch1');
  assert.deepEqual(
    r1.schoolClasses.map((c) => c.id),
    ['c1', 'c2']
  );
  assert.equal(r1.effectiveClassId, 'c2');

  // Switch school -> auto picks first class in new school
  const r2 = resolveSchoolAndClassSelection(schools, classes, 'sch2', 'c2');
  assert.equal(r2.effectiveSchoolId, 'sch2');
  assert.deepEqual(
    r2.schoolClasses.map((c) => c.id),
    ['c3']
  );
  assert.equal(r2.effectiveClassId, 'c3');

  // School with 0 classes -> empty class list and empty effectiveClassId
  const r3 = resolveSchoolAndClassSelection(schools, classes, 'sch3', 'c3');
  assert.equal(r3.effectiveSchoolId, 'sch3');
  assert.deepEqual(r3.schoolClasses, []);
  assert.equal(r3.effectiveClassId, '');

  // Unknown school falls back to school of first class
  const r4 = resolveSchoolAndClassSelection(schools, classes, 'unknown', 'unknown');
  assert.equal(r4.effectiveSchoolId, 'sch1');
  assert.equal(r4.effectiveClassId, 'c1');
});

test('rich explanation helpers sanitize XSS, parse bold/italic/underline/images, and collect obsolete Storage paths', () => {
  // 1. URL safety
  assert.equal(
    isSafeExplanationImageUrl(
      'https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/exp1.webp'
    ),
    true
  );
  assert.equal(
    isSafeExplanationImageUrl('data:image/webp;base64,UklGRh4AAABXRUJQVlA4'),
    true
  );
  assert.equal(isSafeExplanationImageUrl('javascript:alert(1)'), false);
  assert.equal(
    isSafeExplanationImageUrl('data:image/svg+xml;base64,PHN2Zz4='),
    false
  );

  // 2. Sanitize preserves <b>, <i>, <u>, math "<", and valid images while stripping unsafe HTML/scripts
  const dirty =
    '<strong onclick="alert(1)">Nhấn Ctrl + B</strong> để <em>in đậm</em>, <ins>gạch dưới</ins> với 5 < 10.' +
    '<script>alert(1)</script><img src="x" onerror="alert(1)" />\n' +
    '![Minh họa Word](https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/exp-a.webp)\n' +
    '![Bad](javascript:alert(1))';
  const clean = sanitizeExplanationContent(dirty);
  assert.equal(
    clean,
    '<b>Nhấn Ctrl + B</b> để <i>in đậm</i>, <u>gạch dưới</u> với 5 < 10.\n' +
      '![Minh họa Word](https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/exp-a.webp)'
  );

  // 3. Inline parsing supports nested bold + italic + underline
  const inlineSegs = parseExplanationInlineSegments(
    'Thường <b>đậm <i>đậm+nghiêng <u>cả 3</u></i></b> xong'
  );
  assert.deepEqual(inlineSegs, [
    { text: 'Thường ', bold: false, italic: false, underline: false },
    { text: 'đậm ', bold: true, italic: false, underline: false },
    { text: 'đậm+nghiêng ', bold: true, italic: true, underline: false },
    { text: 'cả 3', bold: true, italic: true, underline: true },
    { text: ' xong', bold: false, italic: false, underline: false },
  ]);

  // 4. Split + compose + block parsing + plain text
  const split = splitExplanationRichTextAndImages(clean);
  assert.equal(
    split.richText,
    '<b>Nhấn Ctrl + B</b> để <i>in đậm</i>, <u>gạch dưới</u> với 5 < 10.'
  );
  assert.deepEqual(split.images, [
    {
      alt: 'Minh họa Word',
      url: 'https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/exp-a.webp',
    },
  ]);
  const recomposed = composeExplanationContent(split.richText, split.images);
  assert.equal(recomposed, clean);
  assert.equal(
    extractExplanationPlainText(clean),
    'Nhấn Ctrl + B để in đậm, gạch dưới với 5 < 10.'
  );
  assert.deepEqual(extractExplanationImageUrls(clean), [
    'https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/exp-a.webp',
  ]);

  const blocks = parseExplanationBlocks(clean);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].type, 'text');
  assert.equal(blocks[1].type, 'image');

  // 5. Storage path cleanup on question update and delete respects shared image URLs
  const sharedUrl =
    'https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/shared.webp';
  const oldExpUrl =
    'https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/old-exp.webp';
  const newExpUrl =
    'https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/new-exp.webp';

  const makeQ = (id: string, explanation: string, payloadImg?: string): Question => ({
    id,
    module: 'computing_fundamentals',
    level: 'LV1',
    category: 'GM',
    contentCode: 'GM1',
    topicOrder: 1,
    topic: 'Test',
    type: 'single',
    prompt: 'P',
    payload: {
      options: [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
      ],
      correctOptionId: 'a',
      ...(payloadImg ? { imageUrl: payloadImg } : {}),
    },
    explanation,
    createdAt: '',
    updatedAt: '',
  });

  const qOld = makeQ('q1', `Giải thích ![old](${oldExpUrl})\n![shared](${sharedUrl})`);
  const qNew = makeQ('q1', `Giải thích ![new](${newExpUrl})`);
  const qOther = makeQ('q2', `Câu khác dùng ![shared](${sharedUrl})`);

  assert.deepEqual(extractQuestionStoragePaths(qOld), [
    'questions/old-exp.webp',
    'questions/shared.webp',
  ]);
  // shared.webp is still referenced by qOther so only old-exp.webp is obsolete
  assert.deepEqual(
    getObsoleteQuestionStoragePathsOnUpdate(qOld, qNew, [qOther]),
    ['questions/old-exp.webp']
  );
  // Deleting qNew deletes new-exp.webp cleanly
  assert.deepEqual(collectHotspotStoragePathsToDelete([qNew], [qOther]), [
    'questions/new-exp.webp',
  ]);

  // 6. Word-like inline editor: blob URLs allowed only in-memory, replaced in-place preserving interleaved order
  const blobUrl1 = 'blob:http://localhost:3000/exp-1';
  const blobUrl2 = 'blob:http://localhost:3000/exp-2';
  assert.equal(isSafeExplanationImageUrl(blobUrl1), false);
  assert.equal(
    isSafeExplanationImageUrl(blobUrl1, { allowBlobUrls: true }),
    true
  );

  const interleavedDraft =
    `<b>Bước 1:</b> Nhấn vào biểu tượng\n` +
    `![Nút Lưu](${blobUrl1})\n` +
    `Sau đó chọn <i>Save As</i> như hình bên dưới:\n` +
    `![Hộp thoại Save As](${blobUrl2})\n` +
    `<u>Lưu ý:</u> Đặt tên tệp không dấu.`;

  // Default sanitize drops unreplaced blob URLs
  assert.equal(extractExplanationImageUrls(interleavedDraft).length, 0);
  // In-editor option preserves them
  assert.deepEqual(
    extractExplanationImageUrls(interleavedDraft, { allowBlobUrls: true }),
    [blobUrl1, blobUrl2]
  );

  const uploaded1 =
    'https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/step1.webp';
  const uploaded2 =
    'https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/step2.webp';
  const finalized = replaceExplanationImageUrls(interleavedDraft, {
    [blobUrl1]: uploaded1,
    [blobUrl2]: uploaded2,
  });

  const interleavedBlocks = parseExplanationBlocks(finalized);
  assert.equal(interleavedBlocks.length, 5);
  assert.equal(interleavedBlocks[0].type, 'text');
  assert.equal(interleavedBlocks[1].type, 'image');
  assert.equal(interleavedBlocks[1].url, uploaded1);
  assert.equal(interleavedBlocks[2].type, 'text');
  assert.equal(interleavedBlocks[3].type, 'image');
  assert.equal(interleavedBlocks[3].url, uploaded2);
  assert.equal(interleavedBlocks[4].type, 'text');
});

test('prompt underline helpers sanitize safely, parse lines, extract plain text, and support keyword search across <u> boundaries', () => {
  const dirtyPrompt =
    'Chọn phát biểu <ins onclick="alert(1)">KHÔNG</ins> đúng khi <b>a < b</b><script>alert(1)</script>\nDòng <u>nhấn mạnh thứ hai</u>.';
  const cleanPrompt = sanitizePromptContent(dirtyPrompt);
  assert.equal(
    cleanPrompt,
    'Chọn phát biểu <u>KHÔNG</u> đúng khi a < b\nDòng <u>nhấn mạnh thứ hai</u>.'
  );

  // Empty <u></u> is stripped and pure tag-only prompt evaluates to empty plain text
  assert.equal(extractPromptPlainText('<u>   </u>'), '');
  assert.equal(
    extractPromptPlainText(cleanPrompt),
    'Chọn phát biểu KHÔNG đúng khi a < b\nDòng nhấn mạnh thứ hai.'
  );

  const parsedLines = parsePromptLines(cleanPrompt);
  assert.equal(parsedLines.length, 2);
  assert.deepEqual(parsedLines[0], [
    { text: 'Chọn phát biểu ', underline: false },
    { text: 'KHÔNG', underline: true },
    { text: ' đúng khi a < b', underline: false },
  ]);
  assert.deepEqual(parsedLines[1], [
    { text: 'Dòng ', underline: false },
    { text: 'nhấn mạnh thứ hai', underline: true },
    { text: '.', underline: false },
  ]);

  const q: Question = {
    id: 'q_prompt_u_1',
    module: 'computing_fundamentals',
    level: 'LV1',
    category: 'GM',
    contentCode: 'GM1',
    topicOrder: 1,
    topic: 'Bảo mật',
    type: 'single',
    prompt: 'Thao tác nào <u>không được phép</u> thực hiện trên máy công cộng?',
    payload: {
      options: [
        { id: 'a', text: 'Lưu mật khẩu tự động' },
        { id: 'b', text: 'Đăng xuất sau khi dùng' },
      ],
      correctOptionId: 'a',
    },
    explanation: '',
    createdAt: '',
    updatedAt: '',
  };
  const match = matchQuestionByKeyword(q, 'không được phép');
  assert.equal(match.matchedInPrompt, true);
});

test('shouldExpandExplanationByDefault stays collapsed for empty/unsafe explanations and auto-expands for saved content', () => {
  assert.equal(shouldExpandExplanationByDefault(undefined), false);
  assert.equal(shouldExpandExplanationByDefault(''), false);
  assert.equal(shouldExpandExplanationByDefault('   \n  '), false);
  assert.equal(shouldExpandExplanationByDefault('<script>alert(1)</script>'), false);
  assert.equal(
    shouldExpandExplanationByDefault('Vì <b>Ctrl + C</b> là sao chép.'),
    true
  );
  assert.equal(
    shouldExpandExplanationByDefault(
      '![Minh họa](https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/exp.webp)'
    ),
    true
  );
});

test('immediate storage delete/replace helpers filter shared references, block traversal, and update payloads cleanly', () => {
  const sharedUrl =
    'https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/shared.webp';
  const oldIllustUrl =
    'https://abc.supabase.co/storage/v1/render/image/public/hotspot-images/questions/old-illust.webp?width=800';
  const newIllustUrl =
    'https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/new-illust.webp';
  const oldExpUrl =
    'https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/old-exp.webp';
  const keptExpUrl =
    'https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/kept-exp.webp';

  assert.equal(normalizeHotspotStoragePath('../etc/passwd'), null);
  assert.equal(normalizeHotspotStoragePath('https://evil.example/foo.png'), null);
  assert.equal(normalizeHotspotStoragePath(oldIllustUrl), 'questions/old-illust.webp');
  assert.equal(
    normalizeHotspotStoragePath('/questions/direct-key.webp'),
    'questions/direct-key.webp'
  );

  const otherQuestions: Question[] = [
    {
      id: 'q_other',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'GM',
      contentCode: 'GM1',
      topicOrder: 1,
      topic: 'T1',
      type: 'single',
      prompt: 'Other question using shared image',
      payload: {
        options: [
          { id: 'a', text: 'A' },
          { id: 'b', text: 'B' },
        ],
        correctOptionId: 'a',
        imageUrl: sharedUrl,
      },
      explanation: '',
      createdAt: '',
      updatedAt: '',
    },
  ];

  // Excludes shared image referenced by q_other while keeping unreferenced old-illust
  assert.deepEqual(
    filterUnreferencedStoragePaths(
      [sharedUrl, oldIllustUrl],
      otherQuestions,
      'q_editing'
    ),
    ['questions/old-illust.webp']
  );

  // Diffs removed explanation images & ignores blob: previews
  const prevExp = `Bước 1\n![Cũ](${oldExpUrl})\n![Giữ](${keptExpUrl})`;
  const nextExp = `Bước 1\n![Mới](blob:http://localhost:3000/tmp-1)\n![Giữ](${keptExpUrl})`;
  assert.deepEqual(diffRemovedExplanationStorageUrls(prevExp, nextExp), [
    oldExpUrl,
  ]);
  assert.equal(
    removeExplanationImageUrl(prevExp, oldExpUrl),
    `Bước 1\n![Giữ](${keptExpUrl})`
  );

  // Payload image strip & replace helpers preserve question payload integrity
  const basePayload = {
    options: [
      { id: 'a', text: 'A' },
      { id: 'b', text: 'B' },
    ],
    correctOptionId: 'a',
    imageUrl: oldIllustUrl,
    imageAlt: 'Ảnh cũ',
  };
  const cleared = buildQuestionPayloadWithoutImage(basePayload);
  assert.equal('imageUrl' in cleared, false);
  assert.equal('imageAlt' in cleared, false);

  const replaced = buildQuestionPayloadWithImage(
    cleared,
    newIllustUrl,
    'Ảnh mới'
  );
  assert.equal('imageUrl' in replaced && replaced.imageUrl, newIllustUrl);
  assert.equal('imageAlt' in replaced && replaced.imageAlt, 'Ảnh mới');
});

test('resolveUpdatedQuestionTips updates, trims, clears, and preserves tips accurately', () => {
  // Adding or updating tips trims whitespace
  assert.equal(
    resolveUpdatedQuestionTips({ tips: '  Nhớ phím Ctrl + S  ' }, undefined),
    'Nhớ phím Ctrl + S'
  );
  // Clearing tips via empty string, whitespace, or null removes existing tips
  assert.equal(resolveUpdatedQuestionTips({ tips: '' }, 'Mẹo cũ'), undefined);
  assert.equal(resolveUpdatedQuestionTips({ tips: '   ' }, 'Mẹo cũ'), undefined);
  assert.equal(resolveUpdatedQuestionTips({ tips: null }, 'Mẹo cũ'), undefined);
  // Partial update omitting tips preserves existing tips
  assert.equal(
    resolveUpdatedQuestionTips({ explanation: 'Cập nhật giải thích' }, 'Mẹo cũ'),
    'Mẹo cũ'
  );
});

test('convertClipboardHtmlToExplanation and buildExplanationInsertHtml preserve bold, italic, underline from Google Docs, Word, and web while stripping unsafe HTML', () => {
  // 1. Google Docs wrapper (<b style="font-weight:normal;">) must NOT make all text bold
  const googleDocsHtml =
    '<b style="font-weight:normal;" id="docs-internal-guid-123">' +
    '<p dir="ltr" style="line-height:1.38;">' +
    '<span style="font-weight:700;color:#111;">Phím tắt Ctrl + C</span>' +
    '<span style="font-weight:400;"> dùng để </span>' +
    '<span style="font-style:italic;text-decoration:underline;">sao chép</span>' +
    '<span style="font-weight:400;"> nội dung.</span>' +
    '</p></b>';
  assert.equal(
    convertClipboardHtmlToExplanation(googleDocsHtml),
    '<b>Phím tắt Ctrl + C</b> dùng để <i><u>sao chép</u></i> nội dung.'
  );

  // 2. Microsoft Word StartFragment/EndFragment, MsoNormal, comments, and mso-bidi-font-weight
  const wordHtml =
    '<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><style>p.MsoNormal{margin:0;}</style></head><body>' +
    '<!--StartFragment-->' +
    '<p class="MsoNormal"><strong>Bước 1:</strong> Chọn <span style="mso-bidi-font-weight:normal">tệp</span> rồi nhấn <u><i><b>F2</b></i></u>.<o:p></o:p></p>' +
    '<p class="MsoNormal">&nbsp;</p>' +
    '<p class="MsoNormal"><em>Bước 2:</em> Nhập tên mới với 5 &lt; 10.</p>' +
    '<!--EndFragment--></body></html>';
  assert.equal(
    convertClipboardHtmlToExplanation(wordHtml),
    '<b>Bước 1:</b> Chọn tệp rồi nhấn <b><i><u>F2</u></i></b>.\n\n<i>Bước 2:</i> Nhập tên mới với 5 < 10.'
  );

  // 3. Web/ChatGPT HTML with lists, inline styles, and XSS stripping
  const webHtml =
    '<div onclick="alert(1)"><script>alert(1)</script>' +
    '<p><b>Lưu ý:</b> Dòng <span style="text-decoration-line: underline; font-weight: 600">quan trọng</span>.</p>' +
    '<ul>\n  <li>Mục <em>một</em></li>\n  <li>Mục <ins>hai</ins></li>\n</ul>' +
    '</div>';
  const convertedWeb = convertClipboardHtmlToExplanation(webHtml);
  assert.equal(
    convertedWeb,
    '<b>Lưu ý:</b> Dòng <b><u>quan trọng</u></b>.\n<ul><li>Mục <i>một</i></li><li>Mục <u>hai</u></li></ul>'
  );

  // 4. Standalone copied image HTML yields empty rich text so clipboard image paste still triggers
  assert.equal(
    convertClipboardHtmlToExplanation('<img src="https://example.com/a.png" alt="Screenshot">'),
    ''
  );

  // 5. Safe HTML builder escapes special characters and keeps only <b>/<i>/<u>/<ul>/<ol>/<li>/<br>
  assert.equal(
    buildExplanationInsertHtml('<b>5 < 10</b> & <i><u>chú ý</u></i>\n<ul><li>Ý <b>đầu</b></li><li>Ý 2</li></ul>'),
    '<b>5 &lt; 10</b> &amp; <i><u>chú ý</u></i><ul><li>Ý <b>đầu</b></li><li>Ý 2</li></ul>'
  );
});

test('explanation list helpers support unordered (ul) and ordered (ol) lists across sanitize, Word/Docs paste, block parsing, and plain text extraction', () => {
  // 1. Sanitizer normalizes list tags, strips attributes & empty items, keeps valid formatting
  const dirtyList =
    '<b>Tổng kết:</b>\n' +
    '<ul class="abc" onclick="alert(1)">\n  <li><strong>Bước 1:</strong> Chọn <em>File</em></li>\n  <li>   </li>\n  <li><u>Lưu lại</u></li>\n</ul>\n' +
    '<ol style="color:red"><li>Mục 1</li><li>Mục 2</li></ol>';
  const cleanList = sanitizeExplanationContent(dirtyList);
  assert.equal(
    cleanList,
    '<b>Tổng kết:</b>\n<ul><li><b>Bước 1:</b> Chọn <i>File</i></li><li><u>Lưu lại</u></li></ul>\n<ol><li>Mục 1</li><li>Mục 2</li></ol>'
  );

  // 2. Block parser returns interleaved text + unordered list + ordered list blocks
  const blocks = parseExplanationBlocks(cleanList);
  assert.equal(blocks.length, 3);
  assert.equal(blocks[0].type, 'text');
  assert.equal(blocks[1].type, 'list');
  if (blocks[1].type === 'list') {
    assert.equal(blocks[1].ordered, false);
    assert.equal(blocks[1].items.length, 2);
    assert.deepEqual(blocks[1].items[0], [
      { text: 'Bước 1:', bold: true, italic: false, underline: false },
      { text: ' Chọn ', bold: false, italic: false, underline: false },
      { text: 'File', bold: false, italic: true, underline: false },
    ]);
  }
  assert.equal(blocks[2].type, 'list');
  if (blocks[2].type === 'list') {
    assert.equal(blocks[2].ordered, true);
    assert.equal(blocks[2].items.length, 2);
  }

  // 3. Plain text extractor formats bullets and numbers cleanly for search & CSV export
  assert.equal(
    extractExplanationPlainText(cleanList),
    'Tổng kết:\n• Bước 1: Chọn File\n• Lưu lại\n1. Mục 1\n2. Mục 2'
  );

  // 4. Microsoft Word MsoListParagraph & Google Docs <ol><li><p>...</p></li></ol> convert to clean lists
  const wordBulletAndNumberHtml =
    '<!--StartFragment-->' +
    '<p class="MsoListParagraphCxSpFirst" style="mso-list:l0 level1 lfo1"><!--[if !supportLists]--><span>·<span>&nbsp;&nbsp;</span></span><!--[endif]--><b>Ý thứ nhất</b></p>' +
    '<p class="MsoListParagraphCxSpLast" style="mso-list:l0 level1 lfo1"><!--[if !supportLists]--><span>·<span>&nbsp;&nbsp;</span></span><!--[endif]--><i>Ý thứ hai</i></p>' +
    '<ol><li><p>Bước <u>một</u></p></li><li><p>Bước hai</p></li></ol>' +
    '<!--EndFragment-->';
  assert.equal(
    convertClipboardHtmlToExplanation(wordBulletAndNumberHtml),
    '<ul><li><b>Ý thứ nhất</b></li><li><i>Ý thứ hai</i></li></ul>\n<ol><li>Bước <u>một</u></li><li>Bước hai</li></ol>'
  );
});

test('resolveQuestionImageRemovePlan distinguishes draft-only illustration removal from persisted Supabase Storage deletion', () => {
  const storageUrl =
    'https://abc.supabase.co/storage/v1/object/public/hotspot-images/questions/illust-saved.webp';

  // 1. Draft-only image on a new or imageless question -> clears draft only, no Storage/DB calls
  assert.deepEqual(
    resolveQuestionImageRemovePlan({
      savedImageUrl: '',
      hasPendingDraft: true,
      hasStorageBackend: true,
      persistedQuestionId: 'q_1',
    }),
    {
      clearDraftOnly: true,
      storageUrlsToDelete: [],
      shouldSyncDb: false,
    }
  );

  // 2. Removing an already-persisted Storage image while editing -> deletes from Storage and syncs DB
  assert.deepEqual(
    resolveQuestionImageRemovePlan({
      savedImageUrl: storageUrl,
      hasPendingDraft: false,
      hasStorageBackend: true,
      persistedQuestionId: 'q_1',
    }),
    {
      clearDraftOnly: false,
      storageUrlsToDelete: [storageUrl],
      shouldSyncDb: true,
    }
  );

  // 3. Removing a local data URL image -> never calls Storage delete or immediate DB sync
  assert.deepEqual(
    resolveQuestionImageRemovePlan({
      savedImageUrl: 'data:image/webp;base64,AAA',
      hasPendingDraft: false,
      hasStorageBackend: true,
      persistedQuestionId: 'q_1',
    }),
    {
      clearDraftOnly: false,
      storageUrlsToDelete: [],
      shouldSyncDb: false,
    }
  );
});

test('formatSubmissionDateTime formats server ISO timestamps cleanly in dd/MM/yyyy HH:mm and handles invalid input', () => {
  assert.equal(formatSubmissionDateTime(null), '—');
  assert.equal(formatSubmissionDateTime(undefined), '—');
  assert.equal(formatSubmissionDateTime(''), '—');
  assert.equal(formatSubmissionDateTime('not-a-date'), '—');
  assert.equal(
    formatSubmissionDateTime('2026-12-13T02:05:30.000Z', 'Asia/Ho_Chi_Minh'),
    '13/12/2026 09:05'
  );
  assert.equal(
    formatSubmissionDateTime('2026-12-13T17:00:00.000Z', 'Asia/Ho_Chi_Minh'),
    '14/12/2026 00:00'
  );
});

test('getSubmissionDateKey and filterClassTaskSubmissions filter by dateFrom/dateTo accurately including timezone boundaries', () => {
  assert.equal(
    getSubmissionDateKey('2026-12-13T17:05:00.000Z', 'Asia/Ho_Chi_Minh'),
    '2026-12-14'
  );
  assert.equal(getSubmissionDateKey('invalid-date'), '');

  const subs: AdminTaskStatRecord[] = [
    {
      id: 's1',
      studentId: 'st1',
      studentName: 'Nguyễn An',
      studentCode: '6A1-01',
      schoolId: 'sch1',
      classId: 'c1',
      taskId: 't1',
      taskTitle: 'GM1',
      score: 80,
      correctCount: 8,
      totalCount: 10,
      durationSeconds: 100,
      completedAt: '2026-12-10T03:00:00.000Z', // 10:00 VN on 2026-12-10
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 60,
      metMinScore: true,
    },
    {
      id: 's2',
      studentId: 'st2',
      studentName: 'Trần Bình',
      studentCode: '6A1-02',
      schoolId: 'sch1',
      classId: 'c1',
      taskId: 't1',
      taskTitle: 'GM1',
      score: 90,
      correctCount: 9,
      totalCount: 10,
      durationSeconds: 90,
      completedAt: '2026-12-12T17:30:00.000Z', // 00:30 VN on 2026-12-13
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 60,
      metMinScore: true,
    },
    {
      id: 's3',
      studentId: 'st1',
      studentName: 'Nguyễn An',
      studentCode: '6A1-01',
      schoolId: 'sch1',
      classId: 'c1',
      taskId: 't1',
      taskTitle: 'GM1',
      score: 100,
      correctCount: 10,
      totalCount: 10,
      durationSeconds: 80,
      completedAt: '2026-12-14T08:00:00.000Z', // 15:00 VN on 2026-12-14
      attemptNumber: 2,
      requiredAttempts: 1,
      minScore: 60,
      metMinScore: true,
    },
  ];

  // Single day filter
  assert.deepEqual(
    filterClassTaskSubmissions(subs, 'c1', 'all', {
      dateFrom: '2026-12-13',
      dateTo: '2026-12-13',
      timeZone: 'Asia/Ho_Chi_Minh',
    }).map((s) => s.id),
    ['s2']
  );

  // Range filter (also handles reversed inputs gracefully)
  assert.deepEqual(
    filterClassTaskSubmissions(subs, 'c1', 'all', {
      dateFrom: '2026-12-13',
      dateTo: '2026-12-10',
      timeZone: 'Asia/Ho_Chi_Minh',
    }).map((s) => s.id),
    ['s2', 's1']
  );

  // Open-ended dateFrom
  assert.deepEqual(
    filterClassTaskSubmissions(subs, 'c1', 'all', {
      dateFrom: '2026-12-13',
      timeZone: 'Asia/Ho_Chi_Minh',
    }).map((s) => s.id),
    ['s3', 's2']
  );
});

test('buildClassSubmissionExportRows includes every class student alphabetically even with zero submissions', () => {
  const students: StudentProfile[] = [
    {
      id: 'st_thu',
      classId: 'c1',
      lastName: 'Trần Minh',
      firstName: 'Thư',
      fullName: 'Trần Minh Thư',
      studentCode: '6A1-02',
      passwordHash: 'tranminhthu',
      isCustomPassword: false,
      alwaysBreakReady: false,
      createdAt: '2026-11-01T00:00:00.000Z',
    },
    {
      id: 'st_an',
      classId: 'c1',
      lastName: 'Nguyễn Văn',
      firstName: 'An',
      fullName: 'Nguyễn Văn An',
      studentCode: '6A1-01',
      passwordHash: 'nguyenvanan',
      isCustomPassword: false,
      alwaysBreakReady: false,
      createdAt: '2026-11-01T00:00:00.000Z',
    },
    {
      id: 'st_phuc',
      classId: 'c1',
      lastName: 'Lê Hoàng',
      firstName: 'Phúc',
      fullName: 'Lê Hoàng Phúc',
      studentCode: '6A1-03',
      passwordHash: 'lehoangphuc',
      isCustomPassword: false,
      alwaysBreakReady: false,
      createdAt: '2026-11-01T00:00:00.000Z',
    },
  ];
  const submissions: AdminTaskStatRecord[] = [
    {
      id: 'sub_1',
      studentId: 'st_thu',
      studentName: 'Trần Minh Thư',
      studentCode: '6A1-02',
      schoolId: 'sch1',
      classId: 'c1',
      taskId: 't_deleted',
      taskTitle: 'Nhiệm vụ cũ',
      score: 90,
      correctCount: 9,
      totalCount: 10,
      durationSeconds: 75,
      completedAt: '2026-12-13T03:00:00.000Z',
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 60,
      metMinScore: true,
    },
  ];

  const { detailRows, summaryRows } = buildClassSubmissionExportRows({
    students,
    submissions,
    activeTaskIds: ['t_active'],
    className: '6A1',
    timeZone: 'Asia/Ho_Chi_Minh',
  });

  // Sorted Vietnamese A->Z: An, Phúc (both 0 submissions), Thư (1 submission on deleted task)
  assert.deepEqual(
    detailRows.map((r) => [r.fullName, r.hasSubmitted, r.resultLabel, r.taskStatusLabel]),
    [
      ['Nguyễn Văn An', false, 'Chưa làm bài', '—'],
      ['Lê Hoàng Phúc', false, 'Chưa làm bài', '—'],
      ['Trần Minh Thư', true, 'Đạt', 'Đã xóa'],
    ]
  );
  assert.deepEqual(
    summaryRows.map((r) => [r.fullName, r.submissionCount, r.bestScore, r.statusLabel]),
    [
      ['Nguyễn Văn An', 0, '', 'Chưa làm bài'],
      ['Lê Hoàng Phúc', 0, '', 'Chưa làm bài'],
      ['Trần Minh Thư', 1, 90, 'Đã có lượt đạt'],
    ]
  );
});

test('buildStudentTaskBestSubmissions selects highest score per student per task and retains unattempted students as Chưa làm', () => {
  const students: StudentProfile[] = [
    {
      id: 'st_huy',
      classId: 'c1',
      lastName: 'Đỗ Gia',
      firstName: 'Huy',
      fullName: 'Đỗ Gia Huy',
      studentCode: '6A1-01',
      passwordHash: 'dogiahuy',
      isCustomPassword: false,
      alwaysBreakReady: false,
      createdAt: '2026-11-01T00:00:00.000Z',
    },
    {
      id: 'st_thu',
      classId: 'c1',
      lastName: 'Trần Minh',
      firstName: 'Thư',
      fullName: 'Trần Minh Thư',
      studentCode: '6A1-02',
      passwordHash: 'tranminhthu',
      isCustomPassword: false,
      alwaysBreakReady: false,
      createdAt: '2026-11-01T00:00:00.000Z',
    },
    {
      id: 'st_phuc',
      classId: 'c1',
      lastName: 'Lê Hoàng',
      firstName: 'Phúc',
      fullName: 'Lê Hoàng Phúc',
      studentCode: '6A1-03',
      passwordHash: 'lehoangphuc',
      isCustomPassword: false,
      alwaysBreakReady: false,
      createdAt: '2026-11-01T00:00:00.000Z',
    },
  ];

  const tasks: ClassTaskItem[] = [
    {
      id: 'task_gm1',
      classId: 'c1',
      orderIndex: 1,
      title: 'Máy tính cơ bản GM1',
      description: '',
      level: 'LV1',
      category: 'GM',
      contentCode: 'GM1',
      moduleFilter: 'all',
      quizMode: 'practice',
      questionIds: ['q1', 'q2', 'q3', 'q4', 'q5'],
      estimatedMinutes: 10,
      requiredAttempts: 1,
      minScore: 40,
    },
  ];

  const submissions: AdminTaskStatRecord[] = [
    // Huy attempted GM1 three times: fail 20 -> pass 50 (fastest tie) -> pass 40 -> pass 50 (slower)
    {
      id: 'sub_h1',
      studentId: 'st_huy',
      studentName: 'Đỗ Gia Huy',
      studentCode: '6A1-01',
      schoolId: 'sch1',
      classId: 'c1',
      taskId: 'task_gm1',
      taskTitle: 'Máy tính cơ bản GM1',
      score: 20,
      correctCount: 2,
      totalCount: 5,
      durationSeconds: 120,
      completedAt: '2026-12-10T02:00:00.000Z',
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 40,
      metMinScore: false,
    },
    {
      id: 'sub_h2',
      studentId: 'st_huy',
      studentName: 'Đỗ Gia Huy',
      studentCode: '6A1-01',
      schoolId: 'sch1',
      classId: 'c1',
      taskId: 'task_gm1',
      taskTitle: 'Máy tính cơ bản GM1',
      score: 50,
      correctCount: 5,
      totalCount: 5,
      durationSeconds: 65,
      completedAt: '2026-12-11T02:00:00.000Z',
      attemptNumber: 2,
      requiredAttempts: 1,
      minScore: 40,
      metMinScore: true,
    },
    {
      id: 'sub_h3',
      studentId: 'st_huy',
      studentName: 'Đỗ Gia Huy',
      studentCode: '6A1-01',
      schoolId: 'sch1',
      classId: 'c1',
      taskId: 'task_gm1',
      taskTitle: 'Máy tính cơ bản GM1',
      score: 50,
      correctCount: 5,
      totalCount: 5,
      durationSeconds: 90,
      completedAt: '2026-12-12T02:00:00.000Z',
      attemptNumber: 3,
      requiredAttempts: 1,
      minScore: 40,
      metMinScore: true,
    },
    // Thư attempted GM1 once and failed
    {
      id: 'sub_t1',
      studentId: 'st_thu',
      studentName: 'Trần Minh Thư',
      studentCode: '6A1-02',
      schoolId: 'sch1',
      classId: 'c1',
      taskId: 'task_gm1',
      taskTitle: 'Máy tính cơ bản GM1',
      score: 30,
      correctCount: 3,
      totalCount: 5,
      durationSeconds: 100,
      completedAt: '2026-12-11T03:00:00.000Z',
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 40,
      metMinScore: false,
    },
    // Historical submission on a deleted task by Huy
    {
      id: 'sub_old',
      studentId: 'st_huy',
      studentName: 'Đỗ Gia Huy',
      studentCode: '6A1-01',
      schoolId: 'sch1',
      classId: 'c1',
      taskId: 'task_deleted',
      taskTitle: 'Nhiệm vụ đã xóa',
      score: 80,
      correctCount: 8,
      totalCount: 10,
      durationSeconds: 85,
      completedAt: '2026-12-09T02:00:00.000Z',
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 60,
      metMinScore: true,
    },
  ];

  // Specific active task GM1: 3 students -> Huy (50, 3 attempts), Thư (30, 1 attempt), Phúc (unattempted)
  const gm1Rows = buildStudentTaskBestSubmissions({
    classId: 'c1',
    students,
    tasks,
    submissions,
    taskId: 'task_gm1',
    sortBy: 'score_desc',
    timeZone: 'Asia/Ho_Chi_Minh',
  });
  assert.deepEqual(
    gm1Rows.map((r) => [
      r.studentName,
      r.attemptCount,
      r.score,
      r.durationSeconds,
      r.status,
      r.bestSubmission?.id ?? null,
    ]),
    [
      ['Đỗ Gia Huy', 3, 50, 65, 'pass', 'sub_h2'],
      ['Trần Minh Thư', 1, 30, 100, 'fail', 'sub_t1'],
      ['Lê Hoàng Phúc', 0, null, null, 'unattempted', null],
    ]
  );

  // Status filter applied AFTER selecting best score: Huy is excluded from 'fail' despite attempt #1 having score 20
  const failOnly = buildStudentTaskBestSubmissions({
    classId: 'c1',
    students,
    tasks,
    submissions,
    taskId: 'task_gm1',
    statusFilter: 'fail',
  });
  assert.deepEqual(
    failOnly.map((r) => r.studentName),
    ['Trần Minh Thư']
  );

  // Status filter 'unattempted' & search by 'chưa làm'
  const unattemptedOnly = buildStudentTaskBestSubmissions({
    classId: 'c1',
    students,
    tasks,
    submissions,
    taskId: 'task_gm1',
    statusFilter: 'unattempted',
  });
  assert.deepEqual(
    unattemptedOnly.map((r) => [r.studentName, r.status, r.minScore]),
    [['Lê Hoàng Phúc', 'unattempted', 40]]
  );
  assert.equal(
    buildStudentTaskBestSubmissions({
      classId: 'c1',
      students,
      tasks,
      submissions,
      taskId: 'task_gm1',
      searchQuery: 'chưa làm',
    }).length,
    1
  );

  // Date filter applied BEFORE picking best score: only submissions on 2026-12-10 -> Huy's best is score 20 (fail), Thư & Phúc unattempted
  const dateFiltered = buildStudentTaskBestSubmissions({
    classId: 'c1',
    students,
    tasks,
    submissions,
    taskId: 'task_gm1',
    dateFrom: '2026-12-10',
    dateTo: '2026-12-10',
    timeZone: 'Asia/Ho_Chi_Minh',
    sortBy: 'name_asc',
  });
  assert.deepEqual(
    dateFiltered.map((r) => [r.studentName, r.score, r.status]),
    [
      ['Đỗ Gia Huy', 20, 'fail'],
      ['Lê Hoàng Phúc', null, 'unattempted'],
      ['Trần Minh Thư', null, 'unattempted'],
    ]
  );

  // All tasks (active GM1 + deleted task): 2 tasks x 3 students = 6 rows, deleted task marked properly
  const allRows = buildStudentTaskBestSubmissions({
    classId: 'c1',
    students,
    tasks,
    submissions,
  });
  assert.equal(allRows.length, 6);
  const deletedTaskRows = allRows.filter((r) => r.taskId === 'task_deleted');
  assert.equal(deletedTaskRows.length, 3);
  assert.equal(deletedTaskRows.every((r) => r.isDeletedTask), true);

  // Summary calculation
  const summary = summarizeStudentTaskBestSubmissions(gm1Rows);
  assert.deepEqual(summary, {
    totalRows: 3,
    submittedCount: 2,
    unattemptedCount: 1,
    passCount: 1,
    failCount: 1,
    passRate: 33,
    avgBestScore: 40,
    maxBestScore: 50,
    avgDurationSeconds: 83,
  });
});

test('formatTaskTitleDate and buildAutoTaskTitle append dd/MM/yyyy cleanly without duplicating', () => {
  assert.equal(
    formatTaskTitleDate('2026-12-13T18:30:00.000Z', 'Asia/Ho_Chi_Minh'),
    '14/12/2026'
  );
  assert.equal(
    formatTaskTitleDate('2026-12-13T10:00:00.000Z', 'Asia/Ho_Chi_Minh'),
    '13/12/2026'
  );
  assert.equal(
    buildAutoTaskTitle(
      'LV1 — Phần cứng, Bộ nhớ & Thiết bị ngoại vi (GM1)',
      '2026-12-13T10:00:00.000Z',
      'Asia/Ho_Chi_Minh'
    ),
    'LV1 — Phần cứng, Bộ nhớ & Thiết bị ngoại vi (GM1) — 13/12/2026'
  );
  assert.equal(
    buildAutoTaskTitle(
      'LV1 — GMetrix Nền tảng Phần cứng & Hệ điều hành — 13/12/2026',
      '2026-12-13T10:00:00.000Z',
      'Asia/Ho_Chi_Minh'
    ),
    'LV1 — GMetrix Nền tảng Phần cứng & Hệ điều hành — 13/12/2026'
  );
  assert.equal(buildAutoTaskTitle('   ', '2026-12-13T10:00:00.000Z'), '');
});

test('normalizeSubmissionDeleteIds and removeSubmissionsByIds sanitize and remove submission records cleanly', () => {
  assert.deepEqual(
    normalizeSubmissionDeleteIds([' sub_1 ', '', null, 'sub_2', 'sub_1', 123]),
    ['sub_1', 'sub_2', '123']
  );
  assert.deepEqual(normalizeSubmissionDeleteIds('sub_1'), []);

  const items = [{ id: 'sub_1' }, { id: 'sub_2' }, { id: 'sub_3' }];
  const res = removeSubmissionsByIds(items, ['sub_1', 'sub_3', 'missing']);
  assert.equal(res.deletedCount, 2);
  assert.deepEqual(
    res.remaining.map((r) => r.id),
    ['sub_2']
  );
});

test('getQuestionSetFilterQuestions, selectFilteredQuestionsByOrderRange, and buildQuestionSetAutoTitle enforce naming rules', () => {
  const mkQ = (
    id: string,
    level: 'LV1' | 'LV2',
    category: 'GM' | 'OT',
    contentCode: string,
    topicOrder: number
  ): Question => ({
    id,
    module: level === 'LV1' ? 'computing_fundamentals' : 'key_applications',
    level,
    category,
    contentCode,
    type: 'single',
    topic: `Topic ${contentCode}`,
    topicOrder,
    prompt: `Câu ${topicOrder}`,
    payload: {
      options: [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
      ],
      correctOptionId: 'a',
    },
    explanation: '',
    createdAt: `2026-12-0${topicOrder}T00:00:00.000Z`,
    updatedAt: `2026-12-0${topicOrder}T00:00:00.000Z`,
  });

  const questions: Question[] = [
    mkQ('q3', 'LV1', 'GM', 'GM1', 3),
    mkQ('q1', 'LV1', 'GM', 'GM1', 1),
    mkQ('q5', 'LV1', 'GM', 'GM1', 5),
    mkQ('q2', 'LV1', 'GM', 'GM1', 2),
    mkQ('q4', 'LV1', 'GM', 'GM1', 4),
    mkQ('q_other', 'LV2', 'OT', 'OT1', 1),
  ];

  const gm1 = getQuestionSetFilterQuestions({
    questions,
    level: 'LV1',
    category: 'GM',
    contentCode: 'GM1',
  });
  assert.deepEqual(
    gm1.map((q) => q.id),
    ['q1', 'q2', 'q3', 'q4', 'q5']
  );

  const bounds = getFilteredQuestionOrderBounds(gm1);
  assert.deepEqual(bounds, { minOrder: 1, maxOrder: 5, isSinglePart: true });

  const sliced = selectFilteredQuestionsByOrderRange(gm1, 2, 4);
  assert.deepEqual(
    sliced.map((q) => q.id),
    ['q2', 'q3', 'q4']
  );

  // Default 1..last -> no range suffix
  assert.equal(
    buildQuestionSetAutoTitle({
      level: 'LV1',
      category: 'GM',
      contentCode: 'GM1',
      selectionMode: 'range',
      selectedCount: 5,
      rangeFrom: 1,
      rangeTo: 5,
      defaultFrom: 1,
      defaultTo: 5,
    }),
    'LV1-GM-GM1'
  );

  // Limited range -> includes -(from-to)
  assert.equal(
    buildQuestionSetAutoTitle({
      level: 'LV1',
      category: 'GM',
      contentCode: 'GM1',
      selectionMode: 'range',
      selectedCount: 3,
      rangeFrom: 2,
      rangeTo: 4,
      defaultFrom: 1,
      defaultTo: 5,
    }),
    'LV1-GM-GM1-(2-4)'
  );

  // Random selection -> replaces range suffix with Ngẫu-nhiên-N-câu
  assert.equal(
    buildQuestionSetAutoTitle({
      level: 'LV1',
      category: 'GM',
      contentCode: 'GM1',
      selectionMode: 'random',
      selectedCount: 3,
    }),
    'LV1-GM-GM1-Ngẫu-nhiên-3-câu'
  );
});

test('getActiveQuestionSetFilterOptions and getQuestionSetFilterQuestions restrict Cấp độ > Nhóm > Mã chuyên đề to active parts only', () => {
  const mkQ = (
    id: string,
    module: IC3Module,
    level: string,
    category: string,
    contentCode: string,
    topicOrder: number
  ): Question => ({
    id,
    module,
    level,
    category,
    contentCode,
    type: 'single',
    topic: `Topic ${contentCode}`,
    topicOrder,
    prompt: `Câu ${topicOrder}`,
    payload: {
      options: [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
      ],
      correctOptionId: 'a',
    },
    explanation: '',
    createdAt: `2026-12-0${topicOrder}T00:00:00.000Z`,
    updatedAt: `2026-12-0${topicOrder}T00:00:00.000Z`,
  });

  const modules: IC3ModuleRecord[] = [
    {
      id: 'm1',
      code: 'computing_fundamentals',
      level: 'LV1',
      title: 'IC3 LV1',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'm2',
      code: 'key_applications',
      level: 'LV2',
      title: 'IC3 LV2 (Tắt)',
      description: '',
      orderIndex: 2,
      isEnabled: false,
    },
  ];

  const knowledgeCategories: KnowledgeCategoryRecord[] = [
    {
      id: 'c1',
      module: 'computing_fundamentals',
      code: 'GM',
      title: 'GMetrix',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'c2',
      module: 'computing_fundamentals',
      code: 'OT',
      title: 'Ôn tập (Tắt)',
      description: '',
      orderIndex: 2,
      isEnabled: false,
    },
    {
      id: 'c3',
      module: 'key_applications',
      code: 'GM',
      title: 'GMetrix LV2',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
  ];

  const knowledgeParts: KnowledgePart[] = [
    {
      id: 'p1',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'GM',
      code: 'GM1',
      title: 'Phần GM1',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'p2',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'GM',
      code: 'GM2',
      title: 'Phần GM2 (Tắt)',
      description: '',
      orderIndex: 2,
      isEnabled: false,
    },
    {
      id: 'p3',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'OT',
      code: 'OT1',
      title: 'Phần OT1 (Nhóm tắt)',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'p4',
      module: 'key_applications',
      level: 'LV2',
      category: 'GM',
      code: 'GM1',
      title: 'Phần LV2 GM1 (Module tắt)',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
  ];

  const questions: Question[] = [
    mkQ('q_gm1', 'computing_fundamentals', 'LV1', 'GM', 'GM1', 1),
    mkQ('q_gm2_off', 'computing_fundamentals', 'LV1', 'GM', 'GM2', 1),
    mkQ('q_ot1_off', 'computing_fundamentals', 'LV1', 'OT', 'OT1', 1),
    mkQ('q_lv2_off', 'key_applications', 'LV2', 'GM', 'GM1', 1),
  ];

  // Requesting disabled LV2 & disabled OT falls back cleanly to active LV1 > GM > GM1
  const opts = getActiveQuestionSetFilterOptions(
    { modules, knowledgeCategories, knowledgeParts, questions },
    'LV2',
    'OT'
  );
  assert.deepEqual(opts.levels, ['LV1']);
  assert.equal(opts.resolvedLevel, 'LV1');
  assert.deepEqual(opts.categories, ['GM']);
  assert.equal(opts.resolvedCategory, 'GM');
  assert.deepEqual(
    opts.parts.map((p) => p.code),
    ['GM1']
  );

  // When selecting "Tổng hợp" under LV1 > GM, inactive GM2 questions must be excluded
  const agg = getQuestionSetFilterQuestions({
    questions,
    level: 'LV1',
    category: 'GM',
    contentCode: 'Tổng hợp',
    activeParts: opts.activeParts,
  });
  assert.deepEqual(
    agg.map((q) => q.id),
    ['q_gm1']
  );
});

test('getCombineCandidatePartsByLevel, mergeKnowledgePartsWithinLevel, and buildCombinedQuestionSetAutoTitle combine same-level knowledge parts cleanly', () => {
  const mkQ = (
    id: string,
    module: IC3Module,
    level: string,
    category: string,
    contentCode: string,
    topicOrder: number
  ): Question => ({
    id,
    module,
    level,
    category,
    contentCode,
    type: 'single',
    topic: `Topic ${contentCode}`,
    topicOrder,
    prompt: `Câu ${topicOrder}`,
    payload: {
      options: [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
      ],
      correctOptionId: 'a',
    },
    explanation: '',
    createdAt: `2026-12-0${topicOrder}T00:00:00.000Z`,
    updatedAt: `2026-12-0${topicOrder}T00:00:00.000Z`,
  });

  const modules: IC3ModuleRecord[] = [
    {
      id: 'm1',
      code: 'computing_fundamentals',
      level: 'LV1',
      title: 'IC3 LV1',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'm3',
      code: 'living_online',
      level: 'LV3',
      title: 'IC3 LV3',
      description: '',
      orderIndex: 3,
      isEnabled: true,
    },
  ];

  const knowledgeCategories: KnowledgeCategoryRecord[] = [
    {
      id: 'c1',
      module: 'computing_fundamentals',
      code: 'GM',
      title: 'GMetrix',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'c3_ot',
      module: 'living_online',
      code: 'OT',
      title: 'Ôn tập LV3',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'c3_gm',
      module: 'living_online',
      code: 'GM',
      title: 'GMetrix LV3',
      description: '',
      orderIndex: 2,
      isEnabled: true,
    },
  ];

  const knowledgeParts: KnowledgePart[] = [
    {
      id: 'p_lv1_gm1',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'GM',
      code: 'GM1',
      title: 'GM1',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'p_lv3_ot3',
      module: 'living_online',
      level: 'LV3',
      category: 'OT',
      code: 'OT3',
      title: 'OT3',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'p_lv3_ot4',
      module: 'living_online',
      level: 'LV3',
      category: 'OT',
      code: 'OT4',
      title: 'OT4',
      description: '',
      orderIndex: 2,
      isEnabled: true,
    },
    {
      id: 'p_lv3_gm1',
      module: 'living_online',
      level: 'LV3',
      category: 'GM',
      code: 'GM1',
      title: 'GM1 LV3',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'p_lv3_ot_off',
      module: 'living_online',
      level: 'LV3',
      category: 'OT',
      code: 'OT5',
      title: 'OT5 (Tắt)',
      description: '',
      orderIndex: 3,
      isEnabled: false,
    },
  ];

  const questions: Question[] = [
    mkQ('q_lv1_1', 'computing_fundamentals', 'LV1', 'GM', 'GM1', 1),
    mkQ('q_ot3_1', 'living_online', 'LV3', 'OT', 'OT3', 1),
    mkQ('q_ot3_2', 'living_online', 'LV3', 'OT', 'OT3', 2),
    mkQ('q_ot4_1', 'living_online', 'LV3', 'OT', 'OT4', 1),
    mkQ('q_ot4_2', 'living_online', 'LV3', 'OT', 'OT4', 2),
    mkQ('q_lv3_gm1', 'living_online', 'LV3', 'GM', 'GM1', 1),
    mkQ('q_ot5_off', 'living_online', 'LV3', 'OT', 'OT5', 1),
  ];

  // Auto-picks LV3 because it has >= 2 active knowledge parts with questions; excludes inactive OT5 part and LV1 parts
  const candidates = getCombineCandidatePartsByLevel({
    modules,
    knowledgeCategories,
    knowledgeParts,
    questions,
  });
  assert.equal(candidates.resolvedLevel, 'LV3');
  assert.deepEqual(
    candidates.partsForLevel.map((item) => item.part.code),
    ['GM1', 'OT3', 'OT4']
  );

  // Merge OT4 + OT3 (even if passed in reverse order) -> natural OT3 then OT4 order and OT3+OT4
  const ot3Part = knowledgeParts[1];
  const ot4Part = knowledgeParts[2];
  const gm1Lv3Part = knowledgeParts[3];

  const mergedSameCat = mergeKnowledgePartsWithinLevel({
    selectedParts: [ot4Part, ot3Part],
    questions,
    level: 'LV3',
  });
  assert.equal(mergedSameCat.level, 'LV3');
  assert.equal(mergedSameCat.category, 'OT');
  assert.equal(mergedSameCat.contentCode, 'OT3+OT4');
  assert.equal(mergedSameCat.duplicateCount, 0);
  assert.deepEqual(
    mergedSameCat.uniqueQuestions.map((q) => q.id),
    ['q_ot3_1', 'q_ot3_2', 'q_ot4_1', 'q_ot4_2']
  );

  assert.equal(
    buildCombinedQuestionSetAutoTitle({
      level: mergedSameCat.level,
      category: mergedSameCat.category,
      contentCode: mergedSameCat.contentCode,
      selectionMode: 'all',
      selectedCount: mergedSameCat.uniqueQuestions.length,
    }),
    'LV3-OT-OT3+OT4'
  );
  assert.equal(
    buildCombinedQuestionSetAutoTitle({
      level: mergedSameCat.level,
      category: mergedSameCat.category,
      contentCode: mergedSameCat.contentCode,
      selectionMode: 'random',
      selectedCount: 3,
    }),
    'LV3-OT-OT3+OT4-Ngẫu-nhiên-3-câu'
  );

  // Cross-category within same LV3 (OT3 + GM1) -> category becomes Tổng hợp
  const mergedCrossCat = mergeKnowledgePartsWithinLevel({
    selectedParts: [ot3Part, gm1Lv3Part],
    questions,
    level: 'LV3',
  });
  assert.equal(mergedCrossCat.category, 'Tổng hợp');
  assert.equal(mergedCrossCat.contentCode, 'GM1+OT3');

  // Assigning combined OT3+OT4 set passes active task validation
  const taskError = findInactiveTaskPartError(
    {
      level: mergedSameCat.level,
      category: mergedSameCat.category,
      contentCode: mergedSameCat.contentCode,
      moduleFilter: 'living_online',
      questionIds: mergedSameCat.uniqueQuestions.map((q) => q.id),
    },
    { modules, knowledgeCategories, knowledgeParts, questions }
  );
  assert.equal(taskError, null);
});

test('orderClassTasksNewestFirst places newest tasks first while preserving rawIndex for move, edit, and delete', () => {
  const mkTask = (id: string, orderIndex: number, title: string): ClassTaskItem => ({
    id,
    classId: 'c1',
    orderIndex,
    title,
    description: '',
    level: 'LV1',
    category: 'GM',
    contentCode: 'GM1',
    moduleFilter: 'computing_fundamentals',
    quizMode: 'practice',
    questionIds: ['q1'],
    estimatedMinutes: 10,
    requiredAttempts: 1,
    minScore: 10,
  });

  const tasks = [
    mkTask('t_old', 1, 'Nhiệm vụ cũ — 10/12/2026'),
    mkTask('t_mid', 2, 'Nhiệm vụ giữa — 12/12/2026'),
    mkTask('t_new', 3, 'Nhiệm vụ mới nhất — 14/12/2026'),
  ];

  const ordered = orderClassTasksNewestFirst(tasks);
  assert.deepEqual(
    ordered.map((e) => ({ id: e.task.id, rawIndex: e.rawIndex })),
    [
      { id: 't_new', rawIndex: 2 },
      { id: 't_mid', rawIndex: 1 },
      { id: 't_old', rawIndex: 0 },
    ]
  );

  // Moving the visually middle item (t_mid at rawIndex=1) UP in newest-first view calls moveClassTaskInList(tasks, 1, 1)
  const afterMoveUp = moveClassTaskInList(tasks, 1, 1);
  const orderedAfterMove = orderClassTasksNewestFirst(afterMoveUp);
  assert.deepEqual(
    orderedAfterMove.map((e) => e.task.id),
    ['t_mid', 't_new', 't_old']
  );

  // Removing the visually top item (rawIndex=2) removes the newest item cleanly
  const afterDelete = removeClassTaskAtIndex(tasks, ordered[0].rawIndex);
  assert.deepEqual(
    orderClassTasksNewestFirst(afterDelete).map((e) => e.task.id),
    ['t_mid', 't_old']
  );
});

test('getDefaultLevelsForClassGrade, normalizeClassPrimaryLevels, convertSubmissionToScale10, and classifyStudentGradeRank follow new gradebook rules', () => {
  assert.deepEqual(getDefaultLevelsForClassGrade('Khối 6'), ['LV1']);
  assert.deepEqual(getDefaultLevelsForClassGrade('Khối 7'), ['LV2']);
  assert.deepEqual(getDefaultLevelsForClassGrade('Khối 8'), ['LV3']);
  assert.deepEqual(getDefaultLevelsForClassGrade('Khối 9'), ['LV3']);
  assert.deepEqual(getDefaultLevelsForClassGrade('6'), ['LV1']);
  assert.deepEqual(getDefaultLevelsForClassGrade('9'), ['LV3']);

  assert.deepEqual(normalizeClassPrimaryLevels(['LV3', 'LV1', 'LV3'], 'Khối 6'), ['LV1', 'LV3']);
  assert.deepEqual(normalizeClassPrimaryLevels([], 'Khối 7'), ['LV2']);
  assert.deepEqual(normalizeClassPrimaryLevels(undefined, 'Khối 9'), ['LV3']);

  // Active module level options reflect enabled Question Bank modules only
  const mixedModules: IC3ModuleRecord[] = [
    {
      id: 'm1',
      code: 'computing_fundamentals',
      level: 'LV1',
      title: 'Máy tính căn bản (LV1)',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'm2',
      code: 'key_applications',
      level: 'LV2',
      title: 'Ứng dụng chủ chốt (LV2)',
      description: '',
      orderIndex: 2,
      isEnabled: false,
    },
    {
      id: 'm3',
      code: 'living_online',
      level: 'LV3',
      title: 'Cuộc sống trực tuyến (LV3)',
      description: '',
      orderIndex: 3,
      isEnabled: true,
    },
    {
      id: 'm4',
      code: 'module_4',
      level: 'LV4',
      title: 'Chuyên đề mở rộng (LV4)',
      description: '',
      orderIndex: 4,
      isEnabled: true,
    },
  ];
  assert.deepEqual(getActiveModuleLevels(mixedModules), ['LV1', 'LV3', 'LV4']);
  assert.deepEqual(
    getActiveModuleLevelOptions(mixedModules).map((o) => o.title),
    ['Máy tính căn bản (LV1)', 'Cuộc sống trực tuyến (LV3)', 'Chuyên đề mở rộng (LV4)']
  );
  // Khối 7 defaults to LV2, which is disabled -> falls back to first active module (LV1)
  assert.deepEqual(getDefaultActiveLevelsForClassGrade('Khối 7', mixedModules), ['LV1']);
  assert.deepEqual(getDefaultActiveLevelsForClassGrade('Khối 8', mixedModules), ['LV3']);
  // All modules disabled -> []
  assert.deepEqual(
    getActiveModuleLevels(mixedModules.map((m) => ({ ...m, isEnabled: false }))),
    []
  );
  // Empty unseeded modules -> fallback to canonical LV1..LV3
  assert.deepEqual(getActiveModuleLevels([]), ['LV1', 'LV2', 'LV3']);

  assert.equal(convertSubmissionToScale10({ correctCount: 19, totalCount: 20, score: 190 }), 9.5);
  assert.equal(convertSubmissionToScale10({ correctCount: 5, totalCount: 5, score: 50 }), 10);
  assert.equal(convertSubmissionToScale10({ correctCount: 1, totalCount: 3, score: 10 }), 3.33);
  assert.equal(convertSubmissionToScale10({ correctCount: 0, totalCount: 0, score: 0 }, 10), 0);
  assert.equal(convertSubmissionToScale10({ correctCount: 3, totalCount: 0, score: 30 }, 10), 3);

  assert.equal(classifyStudentGradeRank(10), 'A');
  assert.equal(classifyStudentGradeRank(9), 'A');
  assert.equal(classifyStudentGradeRank(8.99), 'B');
  assert.equal(classifyStudentGradeRank(3), 'B');
  assert.equal(classifyStudentGradeRank(2.99), 'C');
  assert.equal(classifyStudentGradeRank(0), 'C');
  assert.equal(classifyStudentGradeRank(null), 'none');
  // Inclusive Rank D overrides score-based classification even with null or 10/10 score
  assert.equal(classifyStudentGradeRank(null, 'D'), 'D');
  assert.equal(classifyStudentGradeRank(10, 'D'), 'D');
  assert.equal(classifyStudentGradeRank(1.5, 'D'), 'D');
  // Non-D persisted values are recomputed from Diem Tong
  assert.equal(classifyStudentGradeRank(9.2, 'C'), 'A');
});

test('buildClassStudentGradebookReport merges active parts across class primary levels, computes average correct count + scale-10 Diem Tong, and handles Rank D inclusive students', () => {
  const mkStudent = (
    id: string,
    fullName: string,
    code: string,
    studentRank: StudentProfile['studentRank'] = null
  ): StudentProfile => {
    const idx = fullName.lastIndexOf(' ');
    return {
      id,
      classId: 'c1',
      lastName: idx > 0 ? fullName.slice(0, idx) : '',
      firstName: idx > 0 ? fullName.slice(idx + 1) : fullName,
      fullName,
      studentCode: code,
      passwordHash: '123456',
      isCustomPassword: false,
      alwaysBreakReady: false,
      studentRank,
      createdAt: '2026-12-01T00:00:00.000Z',
    };
  };

  const students = [
    mkStudent('st_an', 'Nguyễn Văn An', '6A1-01'),
    mkStudent('st_binh', 'Trần Thị Bình', '6A1-02'),
    mkStudent('st_chi', 'Lê Minh Chi', '6A1-03'),
    mkStudent('st_dung', 'Phạm Gia Dũng', '6A1-04', 'D'),
  ];

  const modules: IC3ModuleRecord[] = [
    {
      id: 'mod_lv1',
      code: 'computing_fundamentals',
      level: 'LV1',
      title: 'LV1',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'mod_lv2',
      code: 'key_applications',
      level: 'LV2',
      title: 'LV2',
      description: '',
      orderIndex: 2,
      isEnabled: true,
    },
    {
      id: 'mod_lv3',
      code: 'living_online',
      level: 'LV3',
      title: 'LV3',
      description: '',
      orderIndex: 3,
      isEnabled: true,
    },
  ];

  const knowledgeCategories: KnowledgeCategoryRecord[] = [
    {
      id: 'cat_lv1_ot',
      module: 'computing_fundamentals',
      code: 'OT',
      title: 'Ôn tập',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'cat_lv2_gm',
      module: 'key_applications',
      code: 'GM',
      title: 'GMetrix',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'cat_lv2_disabled',
      module: 'key_applications',
      code: 'OFFCAT',
      title: 'Danh mục tắt',
      description: '',
      orderIndex: 2,
      isEnabled: false,
    },
    {
      id: 'cat_lv3_ot',
      module: 'living_online',
      code: 'OT',
      title: 'Ôn tập',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
  ];

  const knowledgeParts: KnowledgePart[] = [
    {
      id: 'kp_lv1_ot1',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'OT',
      code: 'OT1',
      title: 'Ôn tập 1',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'kp_lv1_ot2',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'OT',
      code: 'OT2',
      title: 'Ôn tập 2',
      description: '',
      orderIndex: 2,
      isEnabled: true,
    },
    {
      id: 'kp_lv1_off',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'OT',
      code: 'OT3',
      title: 'Ôn tập 3 (Đã tắt)',
      description: '',
      orderIndex: 3,
      isEnabled: false,
    },
    {
      id: 'kp_lv2_gm1',
      module: 'key_applications',
      level: 'LV2',
      category: 'GM',
      code: 'GM1',
      title: 'GMetrix 1 (Chưa giao NV)',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
    {
      id: 'kp_lv2_offcat',
      module: 'key_applications',
      level: 'LV2',
      category: 'OFFCAT',
      code: 'GM9',
      title: 'Thuộc danh mục tắt',
      description: '',
      orderIndex: 2,
      isEnabled: true,
    },
    {
      id: 'kp_lv3_ot1',
      module: 'living_online',
      level: 'LV3',
      category: 'OT',
      code: 'OT1',
      title: 'LV3 Ôn tập 1 (Không thuộc Level lớp)',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
  ];

  const mkTask = (
    id: string,
    orderIndex: number,
    level: 'LV1' | 'LV2' | 'LV3',
    quizMode: 'practice' | 'exam',
    category: string,
    contentCode: string,
    questionCount = 10
  ): ClassTaskItem => ({
    id,
    classId: 'c1',
    orderIndex,
    title: `${level}-${contentCode} ${quizMode === 'exam' ? 'Thi thử' : 'Luyện'} #${orderIndex}`,
    description: '',
    level,
    category,
    contentCode,
    moduleFilter:
      level === 'LV1'
        ? 'computing_fundamentals'
        : level === 'LV2'
          ? 'key_applications'
          : 'living_online',
    quizMode,
    questionIds: Array.from({ length: questionCount }, (_, i) => `q_${id}_${i}`),
    estimatedMinutes: 15,
    requiredAttempts: 1,
    minScore: 70,
  });

  const tasks: ClassTaskItem[] = [
    mkTask('t_ot1_1_old', 1, 'LV1', 'exam', 'OT', 'OT1', 10),
    mkTask('t_ot1_2', 2, 'LV1', 'exam', 'OT', 'OT1', 10),
    mkTask('t_ot1_3', 3, 'LV1', 'exam', 'OT', 'OT1', 10),
    mkTask('t_ot1_4', 4, 'LV1', 'exam', 'OT', 'OT1', 20),
    mkTask('t_ot1_5', 5, 'LV1', 'exam', 'OT', 'OT1', 10),
    mkTask('t_ot1_6_new', 6, 'LV1', 'exam', 'OT', 'OT1', 10),
    mkTask('t_ot1_prac', 7, 'LV1', 'practice', 'OT', 'OT1', 10),
    mkTask('t_ot2_1', 8, 'LV1', 'exam', 'OT', 'OT2', 10),
    // Composite / aggregate / non-primary-level tasks must not become gradebook columns
    mkTask('t_combined', 9, 'LV1', 'exam', 'OT', 'OT1+OT2', 10),
    mkTask('t_aggregate', 10, 'LV1', 'exam', 'Tổng hợp', 'OT1+OT2', 10),
    mkTask('t_lv3_outside', 11, 'LV3', 'exam', 'OT', 'OT1', 10),
  ];

  const mkSub = (
    id: string,
    studentId: string,
    taskId: string,
    correctCount: number,
    totalCount: number,
    attemptNumber = 1
  ): AdminTaskStatRecord => ({
    id,
    studentId,
    studentName: studentId,
    studentCode: studentId,
    schoolId: 'sch1',
    classId: 'c1',
    taskId,
    taskTitle: taskId,
    score: correctCount * 10,
    correctCount,
    totalCount,
    durationSeconds: 60,
    completedAt: `2026-12-14T0${attemptNumber}:00:00.000Z`,
    attemptNumber,
    requiredAttempts: 1,
    minScore: 70,
    metMinScore: correctCount / totalCount >= 0.7,
  });

  const submissions: AdminTaskStatRecord[] = [
    mkSub('s1', 'st_an', 't_ot1_2', 4, 10, 1),
    mkSub('s2', 'st_an', 't_ot1_2', 10, 10, 2),
    mkSub('s3', 'st_an', 't_ot1_3', 10, 10, 1),
    mkSub('s4', 'st_an', 't_ot1_4', 19, 20, 1),
    mkSub('s5', 'st_an', 't_ot1_5', 10, 10, 1),
    mkSub('s6', 'st_an', 't_ot1_6_new', 10, 10, 1),
    mkSub('s_prac', 'st_an', 't_ot1_prac', 0, 10, 1),
    mkSub('s_old', 'st_an', 't_ot1_1_old', 0, 10, 1),
    mkSub('s_ot2_an', 'st_an', 't_ot2_1', 9, 10, 1),
    mkSub('s_comb', 'st_an', 't_combined', 1, 10, 1),
    mkSub('s_lv3', 'st_an', 't_lv3_outside', 1, 10, 1),
    mkSub('s7', 'st_binh', 't_ot1_6_new', 9, 10, 1),
    mkSub('s8', 'st_binh', 't_ot1_5', 8, 10, 1),
    mkSub('s9', 'st_binh', 't_ot1_1_old', 1, 10, 1),
    // Inclusive student Dung submitted low score, still stays Rank D
    mkSub('s_dung', 'st_dung', 't_ot1_6_new', 2, 10, 1),
  ];

  // Multi-level class: LV1 + LV2 -> merges active LV1-OT1, LV1-OT2, LV2-GM1 (even with 0 exam tasks)
  const cols = getClassPrimaryActivePartColumns({
    classGrade: 'Khối 6',
    primaryLevels: ['LV1', 'LV2'],
    modules,
    knowledgeCategories,
    knowledgeParts,
    tasks,
  });
  assert.deepEqual(
    cols.map((c) => ({
      columnCode: c.columnCode,
      total: c.totalExamTaskCount,
      recentIds: c.recentTasks.map((t) => t.id),
    })),
    [
      {
        columnCode: 'LV1-OT1',
        total: 6,
        recentIds: ['t_ot1_6_new', 't_ot1_5', 't_ot1_4', 't_ot1_3', 't_ot1_2'],
      },
      {
        columnCode: 'LV1-OT2',
        total: 1,
        recentIds: ['t_ot2_1'],
      },
      {
        columnCode: 'LV2-GM1',
        total: 0,
        recentIds: [],
      },
    ]
  );

  // Drill down into LV1-OT1
  const ot1IncludeZero = buildClassStudentGradebookReport({
    classId: 'c1',
    classGrade: 'Khối 6',
    primaryLevels: ['LV1', 'LV2'],
    students,
    modules,
    knowledgeCategories,
    knowledgeParts,
    tasks,
    submissions,
    selectedPartKey: 'LV1::OT::OT1',
    unattemptedMode: 'include_unattempted',
  });
  assert.equal(ot1IncludeZero.mode, 'part');
  assert.equal(ot1IncludeZero.recentTasks.length, 5);
  assert.deepEqual(
    ot1IncludeZero.rows.map((r) => ({
      id: r.studentId,
      avgCorrect: r.averageCorrectCount,
      diemTong: r.averageScale10,
      rank: r.rank,
      isInclusive: r.isInclusive,
    })),
    [
      { id: 'st_an', avgCorrect: 11.8, diemTong: 9.9, rank: 'A', isInclusive: false },
      { id: 'st_binh', avgCorrect: 3.4, diemTong: 3.4, rank: 'B', isInclusive: false },
      { id: 'st_chi', avgCorrect: 0, diemTong: 0, rank: 'C', isInclusive: false },
      { id: 'st_dung', avgCorrect: 0.4, diemTong: 0.4, rank: 'D', isInclusive: true },
    ]
  );

  // Attempted only: Binh = (9+8)/2 = 8.5 -> Rank B (< 9), Chi -> null / 'none', Dung -> 2 / 'D'
  const ot1AttemptedOnly = buildClassStudentGradebookReport({
    classId: 'c1',
    classGrade: 'Khối 6',
    primaryLevels: ['LV1', 'LV2'],
    students,
    modules,
    knowledgeCategories,
    knowledgeParts,
    tasks,
    submissions,
    selectedPartKey: 'LV1::OT::OT1',
    unattemptedMode: 'attempted_only',
  });
  assert.deepEqual(
    ot1AttemptedOnly.rows.map((r) => ({
      id: r.studentId,
      avgCorrect: r.averageCorrectCount,
      diemTong: r.averageScale10,
      rank: r.rank,
    })),
    [
      { id: 'st_an', avgCorrect: 11.8, diemTong: 9.9, rank: 'A' },
      { id: 'st_binh', avgCorrect: 8.5, diemTong: 8.5, rank: 'B' },
      { id: 'st_chi', avgCorrect: null, diemTong: null, rank: 'none' },
      { id: 'st_dung', avgCorrect: 2, diemTong: 2, rank: 'D' },
    ]
  );

  // All primary columns across LV1 + LV2:
  // LV2-GM1 has 0 tasks => averageScale10 is null and skipped from Diem Tong denominator.
  // An: (9.9 + 9.0) / 2 = 9.45 -> Rank A
  // Binh: (3.4 + 0) / 2 = 1.7 -> Rank C
  // Chi: (0 + 0) / 2 = 0 -> Rank C
  // Dung: Rank D (excluded from classAverageScale10!)
  const allCols = buildClassStudentGradebookReport({
    classId: 'c1',
    classGrade: 'Khối 6',
    primaryLevels: ['LV1', 'LV2'],
    students,
    modules,
    knowledgeCategories,
    knowledgeParts,
    tasks,
    submissions,
    selectedPartKey: 'all',
    unattemptedMode: 'include_unattempted',
    sortBy: 'score_desc',
  });
  assert.equal(allCols.mode, 'all_parts');
  assert.equal(allCols.partOptions.length, 3);
  assert.deepEqual(
    allCols.rows.map((r) => ({
      id: r.studentId,
      lv1Ot1: r.partCells[0].averageCorrectCount,
      lv1Ot2: r.partCells[1].averageCorrectCount,
      lv2Gm1: r.partCells[2].averageCorrectCount,
      diemTong: r.averageScale10,
      rank: r.rank,
    })),
    [
      { id: 'st_an', lv1Ot1: 11.8, lv1Ot2: 9, lv2Gm1: null, diemTong: 9.45, rank: 'A' },
      { id: 'st_binh', lv1Ot1: 3.4, lv1Ot2: 0, lv2Gm1: null, diemTong: 1.7, rank: 'C' },
      { id: 'st_chi', lv1Ot1: 0, lv1Ot2: 0, lv2Gm1: null, diemTong: 0, rank: 'C' },
      { id: 'st_dung', lv1Ot1: 0.4, lv1Ot2: 0, lv2Gm1: null, diemTong: 0.2, rank: 'D' },
    ]
  );
  // Class average excludes Rank D (0.2): (9.45 + 1.7 + 0) / 3 = 3.72
  assert.equal(allCols.summary.rankACount, 1);
  assert.equal(allCols.summary.rankBCount, 0);
  assert.equal(allCols.summary.rankCCount, 2);
  assert.equal(allCols.summary.rankDCount, 1);
  assert.equal(allCols.summary.classAverageScale10, 3.72);

  // Sync payload preserves Rank D and computes A/C for others
  const persistedEntries = computeClassPersistedStudentRanks({
    classId: 'c1',
    classGrade: 'Khối 6',
    primaryLevels: ['LV1', 'LV2'],
    students,
    modules,
    knowledgeCategories,
    knowledgeParts,
    tasks,
    submissions,
    unattemptedMode: 'include_unattempted',
  });
  assert.deepEqual(persistedEntries, [
    { studentId: 'st_an', studentRank: 'A' },
    { studentId: 'st_binh', studentRank: 'C' },
    { studentId: 'st_chi', studentRank: 'C' },
    { studentId: 'st_dung', studentRank: 'D' },
  ]);

  // Vertical Excel clipboard export tests (single column & all columns TSV)
  const copyTotal = buildGradebookClipboardText(
    allCols,
    { type: 'total_score' },
    'include_unattempted'
  );
  assert.equal(copyTotal.rowCount, 4);
  assert.equal(copyTotal.columnCount, 1);
  assert.equal(copyTotal.text, '9.45\n1.7\n0\n0.2');

  const copyRank = buildGradebookClipboardText(
    allCols,
    { type: 'rank' },
    'include_unattempted'
  );
  assert.equal(copyRank.text, 'A\nC\nC\nD');

  const copyPartOt1 = buildGradebookClipboardText(
    allCols,
    { type: 'part', partKey: 'LV1::OT::OT1' },
    'include_unattempted'
  );
  assert.equal(copyPartOt1.label, 'LV1-OT1');
  assert.equal(copyPartOt1.text, '11.8\n3.4\n0\n0.4');

  // Column with 0 assigned tasks produces blank cells so Excel keeps numeric alignment
  const copyEmptyPart = buildGradebookClipboardText(
    allCols,
    { type: 'part', partKey: 'LV2::GM::GM1' },
    'include_unattempted'
  );
  assert.equal(copyEmptyPart.text, '\n\n\n');

  const copyAllMulti = buildGradebookClipboardText(
    allCols,
    { type: 'all_scores_and_rank' },
    'include_unattempted'
  );
  assert.equal(copyAllMulti.rowCount, 4);
  assert.equal(copyAllMulti.columnCount, 5); // LV1-OT1, LV1-OT2, LV2-GM1, Diem Tong, Xep loai
  assert.equal(
    copyAllMulti.text,
    [
      '11.8\t9\t\t9.45\tA',
      '3.4\t0\t\t1.7\tC',
      '0\t0\t\t0\tC',
      '0.4\t0\t\t0.2\tD',
    ].join('\n')
  );

  // Drill-down ('part') mode with attempted_only preserves empty cells for unattempted tasks
  const copyPartAttempted = buildGradebookClipboardText(
    ot1AttemptedOnly,
    { type: 'all_scores_and_rank' },
    'attempted_only'
  );
  assert.equal(copyPartAttempted.rowCount, 4);
  assert.equal(copyPartAttempted.columnCount, 8); // 5 NV + TB dung + Diem Tong + Xep loai
  const attemptedLines = copyPartAttempted.text.split('\n');
  assert.equal(attemptedLines[0], '10\t10\t19\t10\t10\t11.8\t9.9\tA');
  assert.equal(attemptedLines[2], '\t\t\t\t\t\t\t'); // Chi unattempted -> blank cells
  assert.equal(attemptedLines[3], '2\t\t\t\t\t2\t2\tD');

  // sortBy defaults to 'original' and preserves the exact input list order as entered
  const customInputOrderStudents = [students[3], students[1], students[0], students[2]];
  const defaultOrderReport = buildClassStudentGradebookReport({
    classId: 'c1',
    classGrade: 'Khối 6',
    primaryLevels: ['LV1', 'LV2'],
    students: customInputOrderStudents,
    modules,
    knowledgeCategories,
    knowledgeParts,
    tasks,
    submissions,
    selectedPartKey: 'all',
    unattemptedMode: 'include_unattempted',
  });
  assert.deepEqual(
    defaultOrderReport.rows.map((r) => r.studentId),
    ['st_dung', 'st_binh', 'st_an', 'st_chi']
  );

  const originalOrderReport = buildClassStudentGradebookReport({
    classId: 'c1',
    classGrade: 'Khối 6',
    primaryLevels: ['LV1', 'LV2'],
    students: customInputOrderStudents,
    modules,
    knowledgeCategories,
    knowledgeParts,
    tasks,
    submissions,
    selectedPartKey: 'all',
    unattemptedMode: 'include_unattempted',
    sortBy: 'original',
  });
  assert.deepEqual(
    originalOrderReport.rows.map((r) => r.studentId),
    ['st_dung', 'st_binh', 'st_an', 'st_chi']
  );
  const copyOriginalTotal = buildGradebookClipboardText(
    originalOrderReport,
    { type: 'total_score' },
    'include_unattempted'
  );
  assert.equal(copyOriginalTotal.text, '0.2\n1.7\n9.45\n0');
});

test('normalizeStudentDeleteIds and removeStudentsAndRelatedRecords remove selected students and cascade submissions/break states cleanly', () => {
  assert.deepEqual(normalizeStudentDeleteIds(null), []);
  assert.deepEqual(
    normalizeStudentDeleteIds([' st_1 ', '', 'st_2', 'st_1', 123, null, undefined]),
    ['st_1', 'st_2', '123']
  );

  const initial = {
    students: [
      { id: 'st_1', fullName: 'Nguyễn An' },
      { id: 'st_2', fullName: 'Trần Bình' },
      { id: 'st_3', fullName: 'Lê Chi' },
    ],
    submissions: [
      { id: 'sub_1', studentId: 'st_1' },
      { id: 'sub_2', studentId: 'st_2' },
      { id: 'sub_3', studentId: 'st_3' },
    ],
    breakStates: [
      { studentId: 'st_1', unlockedUntil: '2026-01-01T00:00:00Z' },
      { studentId: 'st_3', unlockedUntil: '2026-01-01T00:00:00Z' },
    ],
  };

  const unchanged = removeStudentsAndRelatedRecords(initial, []);
  assert.equal(unchanged.deletedCount, 0);
  assert.equal(unchanged.students.length, 3);
  assert.equal(unchanged.submissions.length, 3);

  const result = removeStudentsAndRelatedRecords(initial, ['st_1', 'st_2', 'missing']);
  assert.equal(result.deletedCount, 2);
  assert.deepEqual(
    result.students.map((s) => s.id),
    ['st_3']
  );
  assert.deepEqual(
    result.submissions.map((s) => s.id),
    ['sub_3']
  );
  assert.deepEqual(
    result.breakStates.map((b) => b.studentId),
    ['st_3']
  );
});

test('applyQuestionSetToTaskDraft and resolveDefaultBankPartForModal cleanly switch task source between QuestionSet and default bank part', () => {
  const modules: IC3ModuleRecord[] = [
    {
      id: 'm1',
      code: 'computing_fundamentals',
      level: 'LV1',
      title: 'Máy tính căn bản',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
  ];
  const categories: KnowledgeCategoryRecord[] = [
    {
      id: 'c1',
      module: 'computing_fundamentals',
      code: 'OT',
      title: 'Ôn tập',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
  ];
  const parts: KnowledgePart[] = [
    {
      id: 'p1',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'OT',
      code: 'OT1',
      title: 'Phần OT1',
      description: '',
      orderIndex: 1,
      isEnabled: true,
    },
  ];
  const questions: Question[] = [
    {
      id: 'q1',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'OT',
      contentCode: 'OT1',
      topicOrder: 1,
      topic: 'OT1',
      type: 'single',
      prompt: 'Q1',
      payload: {
        options: [
          { id: 'a', text: 'A' },
          { id: 'b', text: 'B' },
        ],
        correctOptionId: 'a',
      },
      explanation: '',
      createdAt: '2026-12-16T00:00:00.000Z',
      updatedAt: '2026-12-16T00:00:00.000Z',
    },
    {
      id: 'q2',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'OT',
      contentCode: 'OT1',
      topicOrder: 2,
      topic: 'OT1',
      type: 'single',
      prompt: 'Q2',
      payload: {
        options: [
          { id: 'a', text: 'A' },
          { id: 'b', text: 'B' },
        ],
        correctOptionId: 'a',
      },
      explanation: '',
      createdAt: '2026-12-16T00:00:00.000Z',
      updatedAt: '2026-12-16T00:00:00.000Z',
    },
  ];
  const customSet: QuestionSet = {
    id: 'qs_combo',
    title: 'LV1 — Kết hợp OT1 + OT2 (1 câu)',
    description: '',
    level: 'LV1',
    category: 'OT',
    contentCode: 'OT1+OT2',
    questionIds: ['q1'],
    createdAt: '2026-12-16T00:00:00.000Z',
    updatedAt: '2026-12-16T00:00:00.000Z',
  };

  const baseDraft = {
    title: 'Initial',
    level: 'LV1',
    category: 'OT',
    contentCode: 'OT1',
    moduleFilter: 'computing_fundamentals' as const,
    questionIds: ['q1', 'q2'],
    minScore: 20,
  };

  const setDraft = applyQuestionSetToTaskDraft(baseDraft, customSet, modules, {
    isEditing: false,
    titleTouched: false,
    minScoreTouched: false,
  });
  assert.equal(setDraft.contentCode, 'OT1+OT2');
  assert.deepEqual(setDraft.questionIds, ['q1']);
  assert.equal(setDraft.minScore, 10);
  assert.ok(setDraft.title.startsWith('LV1 — Kết hợp OT1 + OT2'));

  // Switching back to default_bank resets composite OT1+OT2 cleanly to active OT1 with all 2 questions
  const bankDraft = resolveDefaultBankPartForModal(
    setDraft,
    {
      activeModules: modules,
      activeParts: parts,
      knowledgeCategories: categories,
      questions,
    },
    {
      isEditing: false,
      titleTouched: false,
      minScoreTouched: false,
    }
  );
  assert.equal(bankDraft.contentCode, 'OT1');
  assert.deepEqual(bankDraft.questionIds, ['q1', 'q2']);
  assert.equal(bankDraft.minScore, 20);
  assert.ok(bankDraft.title.startsWith('LV1 — Phần OT1 (OT1)'));
});

test('findNewlyArrivedSubmissions and formatNewSubmissionsToast detect new student submissions and format concise notifications', () => {
  const known = new Set(['sub_1', 'sub_2']);
  const next = [
    { id: 'sub_3', studentName: 'Nguyễn Minh An', taskTitle: 'OT1 Thực hành', score: 90 },
    { id: 'sub_2', studentName: 'Trần Bình', taskTitle: 'OT1 Thực hành', score: 70 },
    { id: 'sub_1', studentName: 'Lê Chi', taskTitle: 'OT1 Thực hành', score: 80 },
  ];

  const singleNew = findNewlyArrivedSubmissions(known, next);
  assert.deepEqual(
    singleNew.map((s) => s.id),
    ['sub_3']
  );
  assert.equal(
    formatNewSubmissionsToast(singleNew),
    'Nguyễn Minh An vừa hoàn thành "OT1 Thực hành" (90đ).'
  );

  const multiNew = findNewlyArrivedSubmissions(known, [
    { id: 'sub_4', studentName: 'Phạm Dũng', taskTitle: 'OT2', score: 100 },
    ...next,
  ]);
  assert.equal(multiNew.length, 2);
  assert.equal(
    formatNewSubmissionsToast(multiNew),
    'Vừa cập nhật 2 lượt làm bài mới từ học sinh.'
  );
  assert.equal(formatNewSubmissionsToast([]), '');
});

test('extractBase64ImageParts and parseRawJsonFromModelText validate images and extract fenced JSON safely', () => {
  const validPng =
    'data:image/png;base64,' + 'A'.repeat(48);
  const parts = extractBase64ImageParts(validPng);
  assert.deepEqual(parts, {
    mimeType: 'image/png',
    base64Data: 'A'.repeat(48),
  });

  const validJpgAlias = 'data:image/jpg;base64,' + 'B'.repeat(40);
  assert.equal(extractBase64ImageParts(validJpgAlias)?.mimeType, 'image/jpeg');

  assert.equal(extractBase64ImageParts('https://example.com/img.png'), null);
  assert.equal(extractBase64ImageParts('data:image/svg+xml;base64,PHN2Zz4='), null);
  assert.equal(extractBase64ImageParts('data:image/png;base64,short'), null);

  const fencedJson = '```json\n{"type":"single","prompt":"Câu 1"}\n```';
  assert.deepEqual(parseRawJsonFromModelText(fencedJson), {
    type: 'single',
    prompt: 'Câu 1',
  });

  const wrappedJson = 'Đây là kết quả:\n{"type":"true_false","prompt":"Đánh giá"}\nHết.';
  assert.deepEqual(parseRawJsonFromModelText(wrappedJson), {
    type: 'true_false',
    prompt: 'Đánh giá',
  });

  assert.throws(() => parseRawJsonFromModelText(''));
});

test('normalizeParsedQuestionFromAiOutput normalizes all 6 IC3 question types and sanitizes prompt/explanation', () => {
  // 1. Multiple-correct answers marked on "single" type automatically upgrade to "multiple"
  const multiUpgraded = normalizeParsedQuestionFromAiOutput({
    type: 'single',
    prompt: 'Chọn HAI thiết bị <u>nhập dữ liệu</u>.<script>alert(1)</script>',
    options: [
      { text: 'Bàn phím', isCorrect: true },
      { text: 'Màn hình', isCorrect: false },
      { text: 'Chuột', isCorrect: true },
    ],
    explanation: '<b>Bàn phím</b> và <i>Chuột</i> là thiết bị nhập.<img src="x" onerror="alert(1)"/>',
    tips: '  Nhớ thiết bị Input  ',
  });
  assert.equal(multiUpgraded.type, 'multiple');
  assert.equal(multiUpgraded.prompt, 'Chọn HAI thiết bị <u>nhập dữ liệu</u>.');
  assert.deepEqual(multiUpgraded.correctOptionIds, ['opt_1', 'opt_3']);
  assert.equal(
    multiUpgraded.explanation,
    '<b>Bàn phím</b> và <i>Chuột</i> là thiết bị nhập.'
  );
  assert.equal(multiUpgraded.tips, 'Nhớ thiết bị Input');

  // 2. True/False
  const tf = normalizeParsedQuestionFromAiOutput({
    type: 'true_false',
    prompt: 'Đánh giá phát biểu về đám mây:',
    statements: [
      { text: 'Google Drive lưu trên mây', isTrue: true },
      { text: 'USB là dịch vụ đám mây', isTrue: false },
    ],
  });
  assert.equal(tf.type, 'true_false');
  assert.equal(tf.statements.length, 2);
  assert.equal(tf.statements[0].isTrue, true);
  assert.equal(tf.statements[1].isTrue, false);

  // 3. Matching
  const matching = normalizeParsedQuestionFromAiOutput({
    type: 'matching',
    prompt: 'Ghép phím tắt với chức năng:',
    matchingLeft: ['Ctrl + C', 'Ctrl + V'],
    matchingRight: ['Dán', 'Sao chép'],
    matchingPairs: [
      { leftIndex: 0, rightIndex: 1 },
      { leftIndex: 1, rightIndex: 0 },
    ],
  });
  assert.equal(matching.type, 'matching');
  assert.deepEqual(matching.correctPairs, [
    { leftId: 'l1', rightId: 'r2' },
    { leftId: 'l2', rightId: 'r1' },
  ]);

  // 4. Matrix choice clamps out-of-range indices cleanly
  const matrix = normalizeParsedQuestionFromAiOutput({
    type: 'matrix_choice',
    prompt: 'Hoàn thành câu sau:',
    matrixTemplateText: 'Dùng _(1)_ để thu hẹp và _(2)_ để mở rộng',
    matrixOptions: ['AND', 'OR'],
    matrixSlots: [
      { label: '(1)', correctOptionIndex: 0 },
      { label: '(2)', correctOptionIndex: 99 },
    ],
  });
  assert.equal(matrix.type, 'matrix_choice');
  assert.equal(matrix.matrixSlots[0].correctOptionId, 'mopt_1');
  assert.equal(matrix.matrixSlots[1].correctOptionId, 'mopt_1');

  // 5. Hotspot
  const hotspot = normalizeParsedQuestionFromAiOutput({
    type: 'hotspot',
    prompt: 'Nhấp vào nút Bold trên thanh Ribbon Word.',
    hotspotAlt: 'Thanh Ribbon Word',
  });
  assert.equal(hotspot.type, 'hotspot');
  assert.equal(hotspot.hotspotAlt, 'Thanh Ribbon Word');
});

test('mapGeminiErrorToVietnameseMessage maps expired keys, permission errors, quota exhaustion, and JSON failures cleanly', () => {
  const expired = mapGeminiErrorToVietnameseMessage(
    new Error('API key expired. Please renew the API key. (API_KEY_INVALID)')
  );
  assert.equal(expired.status, 400);
  assert.match(expired.message, /hết hạn|không hợp lệ/i);

  const freeTierBlocked = mapGeminiErrorToVietnameseMessage({
    status: 403,
    message:
      '403 The Gemini API free tier is not available for this project. To use the Gemini API, please set up billing to upgrade to the paid tier at https://aistudio.google.com/billing.',
  });
  assert.equal(freeTierBlocked.status, 403);
  assert.match(freeTierBlocked.message, /Free Tier|Billing/i);

  const leaked = mapGeminiErrorToVietnameseMessage({
    status: 403,
    message: 'API key was reported as leaked',
  });
  assert.equal(leaked.status, 403);
  assert.match(leaked.message, /bị lộ|leaked/i);

  const denied = mapGeminiErrorToVietnameseMessage({
    status: 403,
    message: 'PERMISSION_DENIED',
  });
  assert.equal(denied.status, 403);
  assert.match(denied.message, /quyền truy cập|thu hồi/i);

  const quota = mapGeminiErrorToVietnameseMessage({
    status: 429,
    message: 'RESOURCE_EXHAUSTED quota exceeded',
  });
  assert.equal(quota.status, 429);
  assert.match(quota.message, /hạn mức|quota/i);

  const badJson = mapGeminiErrorToVietnameseMessage(
    new Error('Không phân tích được JSON kết quả từ AI.')
  );
  assert.equal(badJson.status, 502);
  assert.match(badJson.message, /cấu trúc câu hỏi/i);
});

test('resolveQuestionAiProvider defaults to groq and mapGroqErrorToVietnameseMessage maps Groq HTTP/JSON errors cleanly', () => {
  assert.equal(resolveQuestionAiProvider(undefined), 'groq');
  assert.equal(resolveQuestionAiProvider('unknown'), 'groq');
  assert.equal(resolveQuestionAiProvider('groq'), 'groq');
  assert.equal(resolveQuestionAiProvider('gemini'), 'gemini');

  const invalidKey = mapGroqErrorToVietnameseMessage(401, 'Invalid API Key');
  assert.equal(invalidKey.status, 400);
  assert.match(invalidKey.message, /GROQ_API_KEY/);

  const rateLimited = mapGroqErrorToVietnameseMessage(429, 'rate_limit_exceeded');
  assert.equal(rateLimited.status, 429);
  assert.match(rateLimited.message, /giới hạn|rate limit/i);

  const tooLarge = mapGroqErrorToVietnameseMessage(413, 'Request Entity Too Large');
  assert.equal(tooLarge.status, 400);
  assert.match(tooLarge.message, /dung lượng/i);

  const badJson = mapGroqErrorToVietnameseMessage(502, 'Invalid JSON from model');
  assert.equal(badJson.status, 502);
  assert.match(badJson.message, /Gemini/i);

  const missingModel = mapGroqErrorToVietnameseMessage(404, 'model_not_found');
  assert.equal(missingModel.status, 502);
  assert.match(missingModel.message, /Groq Vision/);

  const genericErr = mapGroqErrorToVietnameseMessage(500, 'Internal error');
  assert.equal(genericErr.status, 502);
  assert.match(genericErr.message, /HTTP 500/);
});

test('battle minutes conversion and standard bank label helpers round-trip cleanly', () => {
  assert.equal(secondsToBattleMinutes(300), 5);
  assert.equal(secondsToBattleMinutes(45), 1);
  assert.equal(secondsToBattleMinutes(0), 5);
  assert.equal(secondsToBattleMinutes(90), 2);
  assert.equal(battleMinutesToSeconds(5), 300);
  assert.equal(battleMinutesToSeconds(0), 60);
  assert.equal(battleMinutesToSeconds(1.6), 120);

  assert.equal(formatBattleTimeLimitMinutes(0), '0 phút');
  assert.equal(formatBattleTimeLimitMinutes(45), '45 giây');
  assert.equal(formatBattleTimeLimitMinutes(300), '5 phút');
  assert.equal(formatBattleTimeLimitMinutes(95), '1 phút 35 giây');

  const label = buildBattleStandardBankLabel('lv1', 'ot', 'ot1');
  assert.equal(label, 'Bộ đề chuẩn · LV1 › OT › OT1');
  assert.deepEqual(parseBattleStandardBankLabel(label), {
    level: 'LV1',
    category: 'OT',
    contentCode: 'OT1',
  });
  assert.deepEqual(
    parseBattleStandardBankLabel('Bộ đề chuẩn · LV2 › WORD › TỔNG HỢP'),
    {
      level: 'LV2',
      category: 'WORD',
      contentCode: 'TỔNG HỢP',
    }
  );
  assert.equal(parseBattleStandardBankLabel('Đề kiểm tra GV tự tạo'), null);
});

test('isBattleRoomExpiredForCleanup and findExpiredBattleRoomIds clean up expired playing, finished, and stale lobby rooms accurately', () => {
  const now = Date.parse('2026-12-20T10:00:00.000Z');
  const isoOffset = (deltaMs: number) => new Date(now + deltaMs).toISOString();

  const rooms = [
    {
      id: 'playing_active',
      status: 'playing' as const,
      startedAt: isoOffset(-60_000),
      endsAt: isoOffset(240_000),
      configSnapshot: { timeLimitSeconds: 300 },
    },
    {
      id: 'playing_expired_by_endsAt',
      status: 'playing' as const,
      startedAt: isoOffset(-360_000),
      endsAt: isoOffset(-1_000),
      configSnapshot: { timeLimitSeconds: 300 },
    },
    {
      id: 'playing_expired_by_startedAt',
      status: 'playing' as const,
      startedAt: isoOffset(-310_000),
      configSnapshot: { timeLimitSeconds: 300 },
    },
    {
      id: 'finished_recent',
      status: 'finished' as const,
      finishedAt: isoOffset(-(BATTLE_FINISHED_CLEANUP_GRACE_MS - 60_000)),
    },
    {
      id: 'finished_old',
      status: 'finished' as const,
      finishedAt: isoOffset(-(BATTLE_FINISHED_CLEANUP_GRACE_MS + 1_000)),
    },
    {
      id: 'lobby_fresh',
      status: 'lobby' as const,
      createdAt: isoOffset(-(BATTLE_LOBBY_IDLE_CLEANUP_MS - 60_000)),
    },
    {
      id: 'lobby_stale',
      status: 'lobby' as const,
      createdAt: isoOffset(-(BATTLE_LOBBY_IDLE_CLEANUP_MS + 1_000)),
    },
  ];

  assert.equal(BATTLE_LOBBY_IDLE_CLEANUP_MS, 24 * 60 * 60 * 1000);
  assert.equal(BATTLE_FINISHED_CLEANUP_GRACE_MS, 24 * 60 * 60 * 1000);

  // Playing rooms that ran out of time are auto-finished (keep podium 1 day), NOT deleted immediately
  assert.equal(isBattleRoomPlayingExpired(rooms[0], now), false);
  assert.equal(isBattleRoomPlayingExpired(rooms[1], now), true);
  assert.equal(isBattleRoomPlayingExpired(rooms[2], now), true);
  assert.equal(isBattleRoomPlayingExpired(rooms[3], now), false);
  assert.deepEqual(findPlayingExpiredBattleRoomIds(rooms, now), [
    'playing_expired_by_endsAt',
    'playing_expired_by_startedAt',
  ]);

  assert.equal(isBattleRoomExpiredForCleanup(rooms[0], now), false);
  assert.equal(isBattleRoomExpiredForCleanup(rooms[1], now), false);
  assert.equal(isBattleRoomExpiredForCleanup(rooms[2], now), false);
  assert.equal(isBattleRoomExpiredForCleanup(rooms[3], now), false);
  assert.equal(isBattleRoomExpiredForCleanup(rooms[4], now), true);
  assert.equal(isBattleRoomExpiredForCleanup(rooms[5], now), false);
  assert.equal(isBattleRoomExpiredForCleanup(rooms[6], now), true);

  assert.deepEqual(findExpiredBattleRoomIds(rooms, now), [
    'finished_old',
    'lobby_stale',
  ]);
});

test('battle submissions use Thi thử (exam) mode, persist deterministic IDs, and count toward gradebook ONLY for standard non-composite bank parts', () => {
  const baseTime = '2026-12-20T08:00:00.000Z';
  const standardRoom = {
    id: 'room_std_1',
    classId: 'c1',
    status: 'finished' as const,
    questionIds: ['q1', 'q2'],
    configSnapshot: {
      classId: 'c1',
      isEnabled: true,
      title: 'Đấu trường OT1',
      questionSetId: null,
      questionSetName: 'Bộ đề chuẩn · LV1 › OT › OT1',
      teacherName: 'Master',
      moduleFilter: 'computing_fundamentals' as const,
      questionIds: ['q1', 'q2'],
      fastComboWindowSeconds: 15,
      topRewardCount: 1,
      breakRewardMinutes: 15,
      timeLimitSeconds: 300,
      updatedAt: baseTime,
    },
    finishedAt: baseTime,
    participants: [
      {
        roomId: 'room_std_1',
        studentId: 'st1',
        studentName: 'An',
        studentCode: '6A1-01',
        connected: true,
        answeredCount: 2,
        correctCount: 2,
        score: 20,
        durationSeconds: 40,
        finished: true,
        shieldCharges: 0,
        pendingCardChoices: 0,
        attacksUsed: 0,
        defensesUsed: 0,
        attacksBlocked: 0,
        activeDebuffs: [],
        currentPairCount: 0,
        currentPairElapsedSeconds: 0,
        joinedAt: baseTime,
      },
    ],
    events: [],
    createdAt: baseTime,
  };

  const stdSubs = buildBattleSubmissionRecordsForRoom({
    room: standardRoom,
    schoolId: 'sc1',
    completedAt: baseTime,
  });
  assert.equal(stdSubs.length, 1);
  assert.equal(stdSubs[0].id, buildBattleSubmissionId('room_std_1', 'st1'));
  assert.equal(stdSubs[0].taskId, `${BATTLE_SUBMISSION_TASK_PREFIX}room_std_1`);
  assert.equal(isBattleTaskId(stdSubs[0].taskId), true);
  assert.equal(isBattleSubmission(stdSubs[0]), true);
  assert.equal(stdSubs[0].score, 20);
  assert.equal(stdSubs[0].metMinScore, true);

  const stdSnap = getBattleSubmissionSnapshot(stdSubs[0]);
  assert.ok(stdSnap);
  assert.equal(stdSnap.source, 'battle_realtime');
  assert.equal(stdSnap.quizMode, 'exam');
  assert.deepEqual(stdSnap.standardBank, {
    level: 'LV1',
    category: 'OT',
    contentCode: 'OT1',
  });

  // Custom question set battle saves into history but does NOT become a gradebook exam task
  const customRoom = {
    ...standardRoom,
    id: 'room_custom_1',
    configSnapshot: {
      ...standardRoom.configSnapshot,
      title: 'Đấu trường đề tự tạo',
      questionSetId: 'set_1',
      questionSetName: 'Đề ôn tự tạo',
    },
  };
  const customSubs = buildBattleSubmissionRecordsForRoom({
    room: customRoom,
    schoolId: 'sc1',
    completedAt: baseTime,
  });
  assert.equal(customSubs.length, 1);
  assert.equal(getBattleSubmissionSnapshot(customSubs[0])?.standardBank, null);

  // Composite standard bank battle ("TỔNG HỢP") saves into history but does NOT affect gradebook columns
  const aggRoom = {
    ...standardRoom,
    id: 'room_agg_1',
    configSnapshot: {
      ...standardRoom.configSnapshot,
      title: 'Đấu trường tổng hợp',
      questionSetName: 'Bộ đề chuẩn · LV1 › OT › TỔNG HỢP',
    },
  };
  const aggSubs = buildBattleSubmissionRecordsForRoom({
    room: aggRoom,
    schoolId: 'sc1',
    completedAt: baseTime,
  });

  const allSubs = [...stdSubs, ...customSubs, ...aggSubs];
  const syntheticTasks = extractBattleExamTasksForGradebook('c1', allSubs, []);
  assert.equal(syntheticTasks.length, 1);
  assert.equal(syntheticTasks[0].id, 'battle:room_std_1');
  assert.equal(syntheticTasks[0].quizMode, 'exam');
  assert.equal(syntheticTasks[0].level, 'LV1');
  assert.equal(syntheticTasks[0].contentCode, 'OT1');

  // Verify buildClassStudentGradebookReport automatically incorporates standard-bank battle score!
  const report = buildClassStudentGradebookReport({
    classId: 'c1',
    classGrade: 'Khối 6',
    primaryLevels: ['LV1'],
    students: [
      {
        id: 'st1',
        classId: 'c1',
        lastName: 'Nguyễn',
        firstName: 'An',
        fullName: 'Nguyễn An',
        studentCode: '6A1-01',
        passwordHash: 'nguyenan',
        isCustomPassword: false,
        alwaysBreakReady: false,
        createdAt: baseTime,
      },
    ],
    modules: [
      {
        id: 'm1',
        code: 'computing_fundamentals',
        level: 'LV1',
        title: 'CF',
        description: '',
        orderIndex: 1,
        isEnabled: true,
      },
    ],
    knowledgeCategories: [
      {
        id: 'cat1',
        module: 'computing_fundamentals',
        code: 'OT',
        title: 'Ôn tập',
        description: '',
        orderIndex: 1,
        isEnabled: true,
      },
    ],
    knowledgeParts: [
      {
        id: 'p1',
        module: 'computing_fundamentals',
        level: 'LV1',
        category: 'OT',
        code: 'OT1',
        title: 'OT1',
        description: '',
        orderIndex: 1,
        isEnabled: true,
      },
    ],
    questions: [
      {
        id: 'q1',
        module: 'computing_fundamentals',
        level: 'LV1',
        category: 'OT',
        contentCode: 'OT1',
        topicOrder: 1,
        topic: 'T',
        type: 'single',
        prompt: 'Q1',
        payload: {
          options: [
            { id: 'a', text: 'A' },
            { id: 'b', text: 'B' },
          ],
          correctOptionId: 'a',
        },
        explanation: '',
        createdAt: baseTime,
        updatedAt: baseTime,
      },
    ],
    tasks: [],
    submissions: allSubs,
  });

  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0].averageScale10, 10);
  assert.equal(report.rows[0].rank, 'A');
  assert.equal(report.partOptions[0].recentTasks.length, 1);
  assert.equal(report.partOptions[0].recentTasks[0].id, 'battle:room_std_1');
});

test('groupBattleSubmissionHistory groups matches newest-first, ranks participants, and marks gradebook eligibility accurately', () => {
  const olderTime = '2026-12-19T08:00:00.000Z';
  const newerTime = '2026-12-20T09:00:00.000Z';
  const history = groupBattleSubmissionHistory('c1', [
    {
      id: 'sub_battle_old_st1',
      studentId: 'st1',
      studentName: 'An',
      studentCode: '6A1-01',
      schoolId: 'sc1',
      classId: 'c1',
      taskId: 'battle:old',
      taskTitle: '[Thi đấu] Trận cũ',
      score: 10,
      correctCount: 1,
      totalCount: 2,
      durationSeconds: 50,
      completedAt: olderTime,
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 20,
      metMinScore: false,
      answersSnapshot: {
        source: 'battle_realtime',
        quizMode: 'exam',
        roomId: 'old',
        rank: 1,
        rewardedBreakMinutes: 10,
        questionSetId: 'set1',
        questionSetName: 'Đề GV tự tạo',
        moduleFilter: 'all',
        standardBank: null,
        questionIds: ['q1', 'q2'],
      },
    },
    {
      id: 'sub_battle_new_st2',
      studentId: 'st2',
      studentName: 'Bình',
      studentCode: '6A1-02',
      schoolId: 'sc1',
      classId: 'c1',
      taskId: 'battle:new',
      taskTitle: '[Thi đấu] Trận mới (LV1-OT1)',
      score: 20,
      correctCount: 2,
      totalCount: 2,
      durationSeconds: 45,
      completedAt: newerTime,
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 20,
      metMinScore: true,
      answersSnapshot: {
        source: 'battle_realtime',
        quizMode: 'exam',
        roomId: 'new',
        rank: 2,
        rewardedBreakMinutes: 15,
        questionSetId: null,
        questionSetName: 'Bộ đề chuẩn · LV1 › OT › OT1',
        moduleFilter: 'computing_fundamentals',
        standardBank: { level: 'LV1', category: 'OT', contentCode: 'OT1' },
        questionIds: ['q1', 'q2'],
      },
    },
    {
      id: 'sub_battle_new_st1',
      studentId: 'st1',
      studentName: 'An',
      studentCode: '6A1-01',
      schoolId: 'sc1',
      classId: 'c1',
      taskId: 'battle:new',
      taskTitle: '[Thi đấu] Trận mới (LV1-OT1)',
      score: 20,
      correctCount: 2,
      totalCount: 2,
      durationSeconds: 30,
      completedAt: newerTime,
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 20,
      metMinScore: true,
      answersSnapshot: {
        source: 'battle_realtime',
        quizMode: 'exam',
        roomId: 'new',
        rank: 1,
        rewardedBreakMinutes: 15,
        questionSetId: null,
        questionSetName: 'Bộ đề chuẩn · LV1 › OT › OT1',
        moduleFilter: 'computing_fundamentals',
        standardBank: { level: 'LV1', category: 'OT', contentCode: 'OT1' },
        questionIds: ['q1', 'q2'],
      },
    },
    // Non-battle submission must be ignored
    {
      id: 'sub_regular_1',
      studentId: 'st1',
      studentName: 'An',
      studentCode: '6A1-01',
      schoolId: 'sc1',
      classId: 'c1',
      taskId: 'task_1',
      taskTitle: 'Bài tập thường',
      score: 100,
      correctCount: 10,
      totalCount: 10,
      durationSeconds: 60,
      completedAt: newerTime,
      attemptNumber: 1,
      requiredAttempts: 1,
      minScore: 70,
      metMinScore: true,
    },
  ]);

  assert.equal(history.length, 2);
  assert.equal(history[0].roomId, 'new');
  assert.equal(history[0].countsTowardGradebook, true);
  assert.equal(history[0].participantCount, 2);
  assert.deepEqual(
    history[0].rows.map((r) => [r.rank, r.studentName]),
    [
      [1, 'An'],
      [2, 'Bình'],
    ]
  );
  assert.equal(history[1].roomId, 'old');
  assert.equal(history[1].countsTowardGradebook, false);
});

test('findBlockingLobbyBattleRoom blocks duplicate lobby room per class but allows creating when existing rooms are playing or finished', () => {
  const rooms = [
    { id: 'r_playing', classId: 'c1', status: 'playing' },
    { id: 'r_finished', classId: 'c1', status: 'finished' },
    { id: 'r_other_lobby', classId: 'c2', status: 'lobby' },
  ];

  // Only playing/finished in c1 -> allowed
  assert.equal(findBlockingLobbyBattleRoom(rooms, 'c1'), null);
  // Another class c2 has a lobby -> blocks c2
  assert.equal(findBlockingLobbyBattleRoom(rooms, 'c2')?.id, 'r_other_lobby');
  // Empty classId -> null
  assert.equal(findBlockingLobbyBattleRoom(rooms, ''), null);

  // Add a lobby room in c1 -> blocks create and reset of other rooms
  const withLobby = [...rooms, { id: 'r_c1_lobby', classId: 'c1', status: 'lobby' }];
  assert.equal(findBlockingLobbyBattleRoom(withLobby, 'c1')?.id, 'r_c1_lobby');
  // Excluding the lobby room itself allows self-reference
  assert.equal(
    findBlockingLobbyBattleRoom(withLobby, 'c1', 'r_c1_lobby'),
    null
  );
  // Excluding a different playing room still detects the lobby room
  assert.equal(
    findBlockingLobbyBattleRoom(withLobby, 'c1', 'r_playing')?.id,
    'r_c1_lobby'
  );
});

test('matchRound preserves battle history across finished room resets without breaking round-1 IDs', () => {
  assert.equal(buildBattleTaskId('room1'), 'battle:room1');
  assert.equal(buildBattleTaskId('room1', 1), 'battle:room1');
  assert.equal(buildBattleTaskId('room1', 2), 'battle:room1:r2');

  assert.equal(buildBattleSubmissionId('room1', 'st1'), 'sub_battle_room1_st1');
  assert.equal(
    buildBattleSubmissionId('room1', 'st1', 2),
    'sub_battle_room1_r2_st1'
  );

  // Resetting playing or lobby room keeps current round; resetting finished increments round
  assert.equal(getNextBattleMatchRoundOnReset('playing', { matchRound: 1 }), 1);
  assert.equal(getNextBattleMatchRoundOnReset('lobby', { matchRound: 2 }), 2);
  assert.equal(getNextBattleMatchRoundOnReset('finished', undefined), 2);
  assert.equal(getNextBattleMatchRoundOnReset('finished', { matchRound: 2 }), 3);

  const baseConfig: ClassBattleConfig = {
    classId: 'c1',
    isEnabled: true,
    title: 'Đấu trường tuần 1',
    questionSetId: 'qs1',
    questionSetName: 'Bộ đề GV',
    teacherName: 'Master',
    moduleFilter: 'all',
    questionIds: ['q1', 'q2'],
    fastComboWindowSeconds: 15,
    topRewardCount: 1,
    breakRewardMinutes: 10,
    timeLimitSeconds: 300,
    updatedAt: '2026-12-20T08:00:00.000Z',
  };
  const participant = {
    roomId: 'room_multi',
    studentId: 'st1',
    studentName: 'An',
    studentCode: '6A1-01',
    connected: true,
    answeredCount: 2,
    correctCount: 1,
    score: 10,
    durationSeconds: 40,
    finished: true,
    shieldCharges: 0,
    pendingCardChoices: 0,
    attacksUsed: 0,
    defensesUsed: 0,
    attacksBlocked: 0,
    activeDebuffs: [],
    currentPairCount: 0,
    currentPairElapsedSeconds: 0,
    joinedAt: '2026-12-20T08:00:00.000Z',
  };

  const r1Recs = buildBattleSubmissionRecordsForRoom({
    room: {
      id: 'room_multi',
      classId: 'c1',
      status: 'finished',
      questionIds: ['q1', 'q2'],
      configSnapshot: baseConfig,
      participants: [participant],
      events: [],
      createdAt: '2026-12-20T08:00:00.000Z',
      finishedAt: '2026-12-20T08:05:00.000Z',
    },
    schoolId: 'sc1',
  });
  const r2Recs = buildBattleSubmissionRecordsForRoom({
    room: {
      id: 'room_multi',
      classId: 'c1',
      status: 'finished',
      questionIds: ['q1', 'q2'],
      configSnapshot: { ...baseConfig, matchRound: 2 },
      participants: [{ ...participant, correctCount: 2, score: 20 }],
      events: [],
      createdAt: '2026-12-20T08:00:00.000Z',
      finishedAt: '2026-12-20T08:15:00.000Z',
    },
    schoolId: 'sc1',
  });

  assert.equal(r1Recs[0].id, 'sub_battle_room_multi_st1');
  assert.equal(r1Recs[0].taskId, 'battle:room_multi');
  assert.equal(r2Recs[0].id, 'sub_battle_room_multi_r2_st1');
  assert.equal(r2Recs[0].taskId, 'battle:room_multi:r2');
  assert.match(r2Recs[0].taskTitle, /Lượt 2/);

  const grouped = groupBattleSubmissionHistory('c1', [...r1Recs, ...r2Recs]);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].taskId, 'battle:room_multi:r2');
  assert.equal(grouped[1].taskId, 'battle:room_multi');

  // Updating config while lobby is open preserves matchRound >= 2 and strips redundant round 1
  const updatedRound2 = mergeBattleConfigPreservingMatchRound(
    { ...baseConfig, title: 'Đấu trường tuần 2 — Đã sửa' },
    { matchRound: 2 }
  );
  assert.equal(updatedRound2.title, 'Đấu trường tuần 2 — Đã sửa');
  assert.equal(updatedRound2.matchRound, 2);

  const updatedRound1 = mergeBattleConfigPreservingMatchRound(
    { ...baseConfig, title: 'Đấu trường mới' },
    undefined
  );
  assert.equal(updatedRound1.title, 'Đấu trường mới');
  assert.equal(updatedRound1.matchRound, undefined);
});

test('mergeLiveActivityIntoDatabase merges battle data when provided and preserves prior state when omitted', () => {
  const prev = {
    serverNow: '2026-12-21T00:00:00.000Z',
    submissions: [],
    breakStates: [],
    battleConfigs: [
      {
        classId: 'c1',
        isEnabled: false,
        title: 'Cũ',
        questionSetId: null,
        questionSetName: '',
        teacherName: 'Master',
        moduleFilter: 'all' as const,
        questionIds: [],
        fastComboWindowSeconds: 15,
        topRewardCount: 1,
        breakRewardMinutes: 5,
        timeLimitSeconds: 300,
        updatedAt: '2026-12-21T00:00:00.000Z',
      },
    ],
    battleRooms: [],
    unrelated: { keep: true },
  };

  assert.equal(
    mergeLiveActivityIntoDatabase(null, {
      serverNow: '2026-12-21T00:01:00.000Z',
      submissions: [],
      breakStates: [],
    }),
    null
  );

  // Non-master live snapshot omits battle fields -> preserve existing arrays by reference
  const nonMasterMerged = mergeLiveActivityIntoDatabase(prev, {
    serverNow: '2026-12-21T00:01:00.000Z',
    submissions: [],
    breakStates: [],
  });
  assert.equal(nonMasterMerged?.serverNow, '2026-12-21T00:01:00.000Z');
  assert.equal(nonMasterMerged?.battleConfigs, prev.battleConfigs);
  assert.equal(nonMasterMerged?.battleRooms, prev.battleRooms);
  assert.equal(nonMasterMerged?.unrelated, prev.unrelated);

  // Master live snapshot includes battle fields -> replace cleanly
  const newBattleConfigs = [
    { ...prev.battleConfigs[0], isEnabled: true, title: 'Mới' },
  ];
  const masterMerged = mergeLiveActivityIntoDatabase(prev, {
    serverNow: '2026-12-21T00:02:00.000Z',
    submissions: [],
    breakStates: [],
    battleConfigs: newBattleConfigs,
    battleRooms: [],
  });
  assert.equal(masterMerged?.battleConfigs, newBattleConfigs);
  assert.equal(masterMerged?.battleConfigs[0].isEnabled, true);
  assert.equal(masterMerged?.unrelated, prev.unrelated);
});

test('battle Presence helpers detect disconnected lobby students without kicking manual adds or active matches', () => {
  assert.equal(BATTLE_DISCONNECT_KICK_GRACE_MS, 8_000);
  assert.equal(
    buildBattlePresenceChannelName(' room_abc '),
    'battle-presence:room_abc'
  );

  const onlineIds = extractOnlineStudentIdsFromPresenceState({
    key1: [{ student_id: 'stu_1' }],
    key2: [{ studentId: ' stu_2 ' }, null, 'invalid'],
    key3: 'not-array',
  });
  assert.deepEqual(Array.from(onlineIds).sort(), ['stu_1', 'stu_2']);

  const participants = [
    { studentId: 'stu_1', connected: true }, // online via Presence
    { studentId: 'stu_3', connected: true }, // was seen in Presence, now left
    { studentId: 'stu_manual', connected: true }, // never seen in Presence (manual add)
    { studentId: 'stu_offline_db', connected: false }, // DB connected=false
  ];
  const seenInPresenceIds = new Set(['stu_1', 'stu_3']);

  assert.equal(
    resolveBattleParticipantOnline(participants[0], {
      onlineStudentIds: onlineIds,
      seenInPresenceIds,
    }),
    true
  );
  assert.equal(
    resolveBattleParticipantOnline(participants[1], {
      onlineStudentIds: onlineIds,
      seenInPresenceIds,
    }),
    false
  );
  assert.equal(
    resolveBattleParticipantOnline(participants[2], {
      onlineStudentIds: onlineIds,
      seenInPresenceIds,
    }),
    true
  );
  assert.equal(
    resolveBattleParticipantOnline(participants[3], {
      onlineStudentIds: onlineIds,
      seenInPresenceIds,
    }),
    false
  );

  // In lobby: kick DB-disconnected and Presence-left students only
  const toKickLobby = findDisconnectedLobbyParticipants('lobby', participants, {
    onlineStudentIds: onlineIds,
    seenInPresenceIds,
  });
  assert.deepEqual(
    toKickLobby.map((p) => p.studentId),
    ['stu_3', 'stu_offline_db']
  );

  // In playing / finished: never auto-kick
  assert.deepEqual(
    findDisconnectedLobbyParticipants('playing', participants, {
      onlineStudentIds: onlineIds,
      seenInPresenceIds,
    }),
    []
  );
  assert.deepEqual(
    findDisconnectedLobbyParticipants('finished', participants, {
      onlineStudentIds: onlineIds,
      seenInPresenceIds,
    }),
    []
  );
});

test('extractTaskAssignedDateKey parses valid date tokens and ignores invalid ones', () => {
  assert.equal(extractTaskAssignedDateKey('LV1 · OT · OT1 — 23/12/2026'), 20261223);
  assert.equal(extractTaskAssignedDateKey('Ôn tập (9/12/2026)'), 20261209);
  assert.equal(extractTaskAssignedDateKey('Bài 1 (01/12/2026) — 05/01/2027'), 20270105);
  assert.equal(extractTaskAssignedDateKey('Bộ đề — 2026-12-20'), 20261220);
  assert.equal(extractTaskAssignedDateKey('Ngày không hợp lệ — 31/02/2026'), null);
  assert.equal(extractTaskAssignedDateKey('Nhiệm vụ không có ngày'), null);
});

test('orderClassTasksForDisplay sorts by date desc, knowledge group asc (OT1 > OT2), then practice before exam', () => {
  const mkTask = (
    id: string,
    orderIndex: number,
    title: string,
    level: string,
    category: string,
    contentCode: string,
    quizMode: 'practice' | 'exam'
  ): ClassTaskItem => ({
    id,
    classId: 'c1',
    orderIndex,
    title,
    description: '',
    level,
    category,
    contentCode,
    moduleFilter: 'computing_fundamentals',
    quizMode,
    questionIds: ['q1'],
    estimatedMinutes: 10,
    requiredAttempts: 1,
    minScore: 10,
  });

  const tasks: ClassTaskItem[] = [
    mkTask('old_ot1_prac', 1, 'OT1 — 20/12/2026', 'LV1', 'OT', 'OT1', 'practice'),
    mkTask('no_date', 2, 'Bài cũ không ngày', 'LV1', 'OT', 'OT1', 'practice'),
    mkTask('new_ot2_prac', 3, 'OT2 — 23/12/2026', 'LV1', 'OT', 'OT2', 'practice'),
    mkTask('new_ot10_prac', 4, 'OT10 — 23/12/2026', 'LV1', 'OT', 'OT10', 'practice'),
    mkTask('new_ot1_exam', 5, 'OT1 — 23/12/2026', 'LV1', 'OT', 'OT1', 'exam'),
    mkTask('new_ot1_prac', 6, 'OT1 — 23/12/2026', 'LV1', 'OT', 'OT1', 'practice'),
    mkTask('new_ot_agg', 7, 'OT Tổng hợp — 23/12/2026', 'LV1', 'OT', 'Tổng hợp', 'practice'),
    mkTask('new_gm1_prac', 8, 'GM1 — 23/12/2026', 'LV1', 'GM', 'GM1', 'practice'),
    mkTask('new_lv2_ot1', 9, 'LV2 OT1 — 23/12/2026', 'LV2', 'OT', 'OT1', 'practice'),
    mkTask('newer_year_ot2', 10, 'OT2 — 02/01/2027', 'LV1', 'OT', 'OT2', 'exam'),
  ];

  const ordered = orderClassTasksForDisplay(tasks);
  assert.deepEqual(
    ordered.map((e) => e.task.id),
    [
      'newer_year_ot2', // 2027-01-02 (most recent date)
      'new_gm1_prac',   // 2026-12-23, LV1 GM GM1
      'new_ot1_prac',   // 2026-12-23, LV1 OT OT1 practice (before exam)
      'new_ot1_exam',   // 2026-12-23, LV1 OT OT1 exam
      'new_ot2_prac',   // 2026-12-23, LV1 OT OT2 (natural numeric before OT10)
      'new_ot10_prac',  // 2026-12-23, LV1 OT OT10
      'new_ot_agg',     // 2026-12-23, LV1 OT Tổng hợp (after single parts)
      'new_lv2_ot1',    // 2026-12-23, LV2 OT OT1
      'old_ot1_prac',   // 2026-12-20
      'no_date',        // undated last
    ]
  );

  // Verify rawIndex maps back accurately to original array
  assert.equal(ordered[0].rawIndex, 9);
  assert.equal(ordered[2].rawIndex, 5);
  assert.equal(ordered[ordered.length - 1].rawIndex, 1);
});

test('battle early max-score Top X reward helpers qualify guaranteed winners only and preserve earlyAwarded', () => {
  const mkP = (
    studentId: string,
    overrides: Partial<{
      answeredCount: number;
      correctCount: number;
      score: number;
      durationSeconds: number;
      finished: boolean;
      finishedAt: string;
    }>
  ) => ({
    roomId: 'room_early',
    studentId,
    studentName: studentId,
    studentCode: studentId,
    connected: true,
    answeredCount: overrides.answeredCount ?? 5,
    correctCount: overrides.correctCount ?? 5,
    score: overrides.score ?? 50,
    durationSeconds: overrides.durationSeconds ?? 60,
    finished: overrides.finished ?? false,
    finishedAt: overrides.finishedAt,
    shieldCharges: 0,
    pendingCardChoices: 0,
    attacksUsed: 0,
    defensesUsed: 0,
    attacksBlocked: 0,
    activeDebuffs: [],
    currentPairCount: 0,
    currentPairElapsedSeconds: 0,
    joinedAt: '2026-12-24T00:00:00.000Z',
  });

  const participants = [
    mkP('s_max_fast', { score: 50, correctCount: 5, durationSeconds: 45, finished: true, finishedAt: '2026-12-24T00:00:45.000Z' }),
    mkP('s_max_2nd', { score: 50, correctCount: 5, durationSeconds: 55, finished: true, finishedAt: '2026-12-24T00:00:55.000Z' }),
    mkP('s_max_3rd', { score: 50, correctCount: 5, durationSeconds: 70, finished: true, finishedAt: '2026-12-24T00:01:10.000Z' }),
    mkP('s_partial_fast', { score: 40, correctCount: 4, durationSeconds: 30, finished: true, finishedAt: '2026-12-24T00:00:30.000Z' }),
    mkP('s_playing', { answeredCount: 2, correctCount: 2, score: 20, durationSeconds: 50, finished: false }),
  ];

  assert.equal(areAllBattleParticipantsFinished(participants), false);
  assert.equal(
    areAllBattleParticipantsFinished(participants.map((p) => ({ ...p, finished: true }))),
    true
  );

  // Top 2 reward: s_max_fast (#1) and s_max_2nd (#2) qualify; s_max_3rd (#3) & s_partial_fast do NOT
  assert.deepEqual(
    resolveBattleEarlyAwardEligibility(participants[0], participants, 5, 2),
    { eligible: true, isMaxScore: true, rank: 1 }
  );
  assert.deepEqual(
    resolveBattleEarlyAwardEligibility(participants[1], participants, 5, 2),
    { eligible: true, isMaxScore: true, rank: 2 }
  );
  assert.deepEqual(
    resolveBattleEarlyAwardEligibility(participants[2], participants, 5, 2),
    { eligible: false, isMaxScore: true, rank: 3 }
  );
  assert.deepEqual(
    resolveBattleEarlyAwardEligibility(participants[3], participants, 5, 2),
    { eligible: false, isMaxScore: false, rank: null }
  );

  const room: Parameters<typeof findEarlyAwardEligibleParticipants>[0] = {
    id: 'room_early',
    classId: 'cls_1',
    status: 'playing',
    questionIds: ['q1', 'q2', 'q3', 'q4', 'q5'],
    configSnapshot: {
      classId: 'cls_1',
      isEnabled: true,
      title: 'Đấu trường 6A1',
      questionSetId: null,
      questionSetName: 'Bộ đề chuẩn · LV1 › OT › OT1',
      teacherName: 'GV Master',
      moduleFilter: 'computing_fundamentals',
      questionIds: ['q1', 'q2', 'q3', 'q4', 'q5'],
      fastComboWindowSeconds: 15,
      topRewardCount: 2,
      breakRewardMinutes: 10,
      timeLimitSeconds: 300,
      updatedAt: '2026-12-24T00:00:00.000Z',
    },
    participants,
    events: [],
    createdAt: '2026-12-24T00:00:00.000Z',
  };

  assert.deepEqual(
    findEarlyAwardEligibleParticipants(room).map((e) => e.participant.studentId),
    ['s_max_fast', 's_max_2nd']
  );
  assert.deepEqual(
    findEarlyAwardEligibleParticipants(room, new Set(['s_max_fast'])).map(
      (e) => e.participant.studentId
    ),
    ['s_max_2nd']
  );

  const earlyRec = buildEarlyBattleSubmissionRecord({
    room,
    participant: participants[0],
    schoolId: 'sch_1',
    rank: 1,
  });
  assert.equal(earlyRec.score, 50);
  assert.equal(
    (earlyRec.answersSnapshot as { earlyAwarded?: boolean }).earlyAwarded,
    true
  );

  const finalRecs = buildBattleSubmissionRecordsForRoom({
    room,
    schoolId: 'sch_1',
    earlyAwardedStudentIds: new Set(['s_max_fast']),
  });
  const finalFast = finalRecs.find((r) => r.studentId === 's_max_fast');
  assert.equal(
    (finalFast?.answersSnapshot as { earlyAwarded?: boolean }).earlyAwarded,
    true
  );
});




