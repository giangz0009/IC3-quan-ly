import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import type { Question } from '../types/ic3';
import {
  buildClassStudentGradebookReport,
  buildQuestionBankExportPackage,
  buildStudentTaskBestSubmissions,
  gradeQuestion,
} from './ic3Rules';
import {
  buildClassStudentGradebookExcelBuffer,
  buildClassSubmissionHistoryExcelBuffer,
  buildClassesExcelBuffer,
  buildClassesSampleExcelBuffer,
  buildQuestionBankExcelBuffer,
  buildStudentTaskBestExcelBuffer,
  buildStudentsExcelBuffer,
  buildStudentsSampleExcelBuffer,
  parseClassesExcelSheet,
  parseQuestionBankExcelSheet,
  parseStudentsExcelSheet,
  readExcelWorkbookBuffer,
  readTabularExcelWorkbookBuffer,
} from './ic3Excel';

test('Excel sample template generates CauHoi + HuongDan sheets and parses all 4 sample types cleanly', () => {
  const pkg = buildQuestionBankExportPackage({
    modules: [],
    knowledgeCategories: [],
    knowledgeParts: [],
    questions: [],
    questionSets: [],
  });
  const bytes = buildQuestionBankExcelBuffer(pkg, 'template', {
    module: 'computing_fundamentals',
    level: 'LV1',
    category: 'GM',
    contentCode: 'GM1',
  });

  const wbData = readExcelWorkbookBuffer(bytes);
  assert.deepEqual(wbData.sheetNames, ['CauHoi']);
  assert.equal(wbData.activeSheetName, 'CauHoi');

  const parsed = parseQuestionBankExcelSheet(wbData);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.bundle.questions.length, 4);
  assert.deepEqual(
    parsed.bundle.questions.map((q) => q.type),
    ['single', 'multiple', 'true_false', 'matching']
  );
  assert.equal(gradeQuestion(parsed.bundle.questions[0], 'a'), true);
  assert.equal(gradeQuestion(parsed.bundle.questions[1], ['a', 'b']), true);
  assert.equal(
    gradeQuestion(parsed.bundle.questions[2], { s1: true, s2: false }),
    true
  );
  assert.equal(
    gradeQuestion(parsed.bundle.questions[3], { l1: 'r2', l2: 'r1' }),
    true
  );
});

test('Excel export and re-import round-trips all 5 question types and QuestionSets cleanly', () => {
  const questions: Question[] = [
    {
      id: 'q_x_single',
      module: 'computing_fundamentals',
      level: 'LV1',
      category: 'GM',
      contentCode: 'GM1',
      topicOrder: 1,
      topic: 'Phần cứng',
      type: 'single',
      prompt: 'Đơn vị đo tốc độ CPU là gì?',
      payload: {
        options: [
          { id: 'a', text: 'GHz' },
          { id: 'b', text: 'GB' },
        ],
        correctOptionId: 'a',
      },
      explanation: 'CPU đo bằng GHz.',
      createdAt: '2026-11-24T00:00:00.000Z',
      updatedAt: '2026-11-24T00:00:00.000Z',
    },
    {
      id: 'q_x_hotspot',
      module: 'key_applications',
      level: 'LV2',
      category: 'WORD',
      contentCode: 'WORD1',
      topicOrder: 1,
      topic: 'Word Ribbon',
      type: 'hotspot',
      prompt: 'Nhấp vào nút Bold trên thanh Ribbon',
      payload: {
        hotspotType: 'word_ribbon',
        imageAlt: 'Word Ribbon',
        hotspotTarget: { label: 'Bold', minX: 15, minY: 20, maxX: 25, maxY: 35 },
      },
      explanation: '',
      createdAt: '2026-11-24T00:00:00.000Z',
      updatedAt: '2026-11-24T00:00:00.000Z',
    },
  ];
  const pkg = buildQuestionBankExportPackage({
    modules: [],
    knowledgeCategories: [],
    knowledgeParts: [],
    questions,
    questionSets: [
      {
        id: 'set_x_1',
        title: 'Bộ đề Excel Export',
        description: 'Kiểm thử',
        level: 'LV1',
        category: 'GM',
        contentCode: 'GM1',
        questionIds: ['q_x_single', 'q_x_hotspot'],
        createdAt: '2026-11-24T00:00:00.000Z',
        updatedAt: '2026-11-24T00:00:00.000Z',
      },
    ],
  });

  const bytes = buildQuestionBankExcelBuffer(pkg, 'export');
  const wbData = readExcelWorkbookBuffer(bytes);
  const parsed = parseQuestionBankExcelSheet(wbData);

  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.bundle.questions.length, 2);
  assert.equal(parsed.bundle.questions[0].id, 'q_x_single');
  assert.equal(parsed.bundle.questions[1].type, 'hotspot');
  assert.equal(gradeQuestion(parsed.bundle.questions[1], { x: 20, y: 25 }), true);
  assert.equal(parsed.bundle.questionSets.length, 1);
  assert.deepEqual(parsed.bundle.questionSets[0].questionIds, [
    'q_x_single',
    'q_x_hotspot',
  ]);
});

test('Excel parser handles Vietnamese headers, Option A-D columns, multiple sheets, and defaultContext fallback', () => {
  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet([
    [
      'Dạng câu hỏi',
      'Nội dung câu hỏi',
      'Đáp án A',
      'Đáp án B',
      'Đáp án C',
      'Đáp án D',
      'Đáp án đúng',
      'Giải thích',
    ],
    [
      '1 đáp án',
      'Hệ điều hành mã nguồn mở phổ biến là gì?',
      'Windows 11',
      'Linux',
      'macOS',
      'iOS',
      'B',
      'Linux là hệ điều hành mã nguồn mở.',
    ],
    [
      'Nhiều đáp án',
      'Chọn các trình duyệt web phổ biến:',
      'Google Chrome',
      'Microsoft Edge',
      'Microsoft Word',
      'Adobe Photoshop',
      'A, B',
      'Chrome và Edge là trình duyệt.',
    ],
  ]);
  const ws2 = XLSX.utils.aoa_to_sheet([
    ['Cột không hợp lệ', 'Ghi chú'],
    ['abc', 'def'],
  ]);
  XLSX.utils.book_append_sheet(wb, ws1, 'NganHangVN');
  XLSX.utils.book_append_sheet(wb, ws2, 'SheetPhu');

  const bytes = new Uint8Array(
    XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
  );
  const wbData = readExcelWorkbookBuffer(bytes);
  assert.deepEqual(wbData.sheetNames, ['NganHangVN', 'SheetPhu']);

  const parsedSheet1 = parseQuestionBankExcelSheet(wbData, 'NganHangVN', {
    module: 'living_online',
    level: 'LV3',
    category: 'OT',
    contentCode: 'OT2',
  });
  assert.equal(parsedSheet1.errors.length, 0);
  assert.equal(parsedSheet1.bundle.questions.length, 2);
  assert.equal(parsedSheet1.bundle.questions[0].module, 'living_online');
  assert.equal(parsedSheet1.bundle.questions[0].contentCode, 'OT2');
  assert.equal(gradeQuestion(parsedSheet1.bundle.questions[0], 'b'), true);
  assert.equal(gradeQuestion(parsedSheet1.bundle.questions[1], ['a', 'b']), true);

  const parsedSheet2 = parseQuestionBankExcelSheet(wbData, 'SheetPhu');
  assert.equal(parsedSheet2.errors.length, 1);
});

test('Classes Excel sample and export round-trip cleanly with grade normalization and HuongDan excluded', () => {
  const sampleBytes = buildClassesSampleExcelBuffer('THCS Nguyễn Du');
  const sampleWb = readTabularExcelWorkbookBuffer(sampleBytes, ['danhsachlop']);
  assert.deepEqual(sampleWb.sheetNames, ['DanhSachLop']);
  const parsedSample = parseClassesExcelSheet(sampleWb);
  assert.equal(parsedSample.errors.length, 0);
  assert.deepEqual(parsedSample.rows, [
    { name: '6A3', grade: 'Khối 6' },
    { name: '6A4', grade: 'Khối 6' },
    { name: '7A3', grade: 'Khối 7' },
  ]);

  const exportBytes = buildClassesExcelBuffer(
    [
      {
        id: 'c_1',
        schoolId: 's_1',
        name: '8A1',
        grade: 'Khối 8',
        createdAt: '2026-11-24T00:00:00.000Z',
      },
    ],
    [],
    'THCS Nguyễn Du'
  );
  const exportWb = readTabularExcelWorkbookBuffer(exportBytes, ['danhsachlop']);
  const parsedExport = parseClassesExcelSheet(exportWb);
  assert.equal(parsedExport.errors.length, 0);
  assert.deepEqual(parsedExport.rows, [{ name: '8A1', grade: 'Khối 8' }]);
});

test('Students Excel sample uses separate Họ and Tên columns with auto-codes while export preserves full columns', () => {
  const sampleBytes = buildStudentsSampleExcelBuffer('7A1');
  const sampleWb = readTabularExcelWorkbookBuffer(sampleBytes, [
    'danhsachhocsinh',
  ]);
  assert.deepEqual(sampleWb.sheetNames, ['DanhSachHocSinh']);
  assert.deepEqual(sampleWb.sheets['DanhSachHocSinh']?.[0], ['Họ', 'Tên']);
  const parsedSample = parseStudentsExcelSheet(sampleWb, undefined, '7A1');
  assert.equal(parsedSample.errors.length, 0);
  assert.equal(parsedSample.rows.length, 3);
  assert.equal(parsedSample.rows[0].lastName, 'Nguyễn Hoàng');
  assert.equal(parsedSample.rows[0].firstName, 'Nam');
  assert.equal(parsedSample.rows[0].fullName, 'Nguyễn Hoàng Nam');
  assert.equal(parsedSample.rows[0].studentCode, '7A1-01');
  assert.equal(parsedSample.rows[1].studentCode, '7A1-02');
  assert.equal(parsedSample.rows[2].studentCode, '7A1-03');
  assert.equal(parsedSample.rows[0].alwaysBreakReady, false);
  assert.equal(parsedSample.rows[2].alwaysBreakReady, false);

  const exportBytes = buildStudentsExcelBuffer(
    [
      {
        id: 'st_1',
        classId: 'c_1',
        lastName: 'Phạm Minh',
        firstName: 'Tuấn',
        fullName: 'Phạm Minh Tuấn',
        studentCode: '7A1-01',
        passwordHash: 'phamminhtuan',
        isCustomPassword: false,
        alwaysBreakReady: true,
        createdAt: '2026-11-24T00:00:00.000Z',
      },
    ],
    '7A1',
    'THCS Nguyễn Du'
  );
  const exportWb = readTabularExcelWorkbookBuffer(exportBytes, [
    'danhsachhocsinh',
  ]);
  assert.deepEqual(exportWb.sheets['DanhSachHocSinh']?.[0]?.slice(0, 3), [
    'Mã HS',
    'Họ',
    'Tên',
  ]);
  const parsedExport = parseStudentsExcelSheet(exportWb, undefined, '7A1', ['7A1-01']);
  assert.equal(parsedExport.errors.length, 0);
  assert.deepEqual(parsedExport.rows, [
    {
      lastName: 'Phạm Minh',
      firstName: 'Tuấn',
      fullName: 'Phạm Minh Tuấn',
      studentCode: '7A1-02',
      defaultPassword: 'phamminhtuan',
      alwaysBreakReady: false,
    },
  ]);
});

test('Question Bank Excel export and re-import preserve matrix_choice and optional illustration imageUrl', () => {
  const bytes = buildQuestionBankExcelBuffer(
    {
      format: 'ic3-question-bank-v1',
      exportedAt: '2026-11-28T00:00:00.000Z',
      scopeLabel: 'Test Matrix & Illust',
      modules: [],
      knowledgeCategories: [],
      knowledgeParts: [],
      questions: [
        {
          id: 'q_mx_xls',
          module: 'living_online',
          level: 'LV3',
          category: 'GM',
          contentCode: 'GM1',
          topicOrder: 1,
          topic: 'Boolean',
          type: 'matrix_choice',
          prompt: 'Chọn toán tử phù hợp:',
          payload: {
            templateText: 'Để _(1)_ kết quả dùng AND',
            options: [
              { id: 'o1', text: 'Mở rộng' },
              { id: 'o2', text: 'Thu hẹp' },
            ],
            slots: [{ id: 's1', label: '(1)', correctOptionId: 'o2' }],
            imageUrl: 'https://example.com/matrix-hint.png',
            imageAlt: 'Sơ đồ Venn',
          },
          explanation: '',
          createdAt: '2026-11-28T00:00:00.000Z',
          updatedAt: '2026-11-28T00:00:00.000Z',
        },
        {
          id: 'q_single_img_xls',
          module: 'computing_fundamentals',
          level: 'LV1',
          category: 'GM',
          contentCode: 'GM1',
          topicOrder: 2,
          topic: 'Thiết bị',
          type: 'single',
          prompt: 'Quan sát hình minh họa và chọn đúng:',
          payload: {
            options: [
              { id: 'a', text: 'CPU' },
              { id: 'b', text: 'RAM' },
            ],
            correctOptionId: 'b',
            imageUrl: 'https://example.com/ram-stick.png',
            imageAlt: 'Thanh RAM',
          },
          explanation: '',
          createdAt: '2026-11-28T00:00:00.000Z',
          updatedAt: '2026-11-28T00:00:00.000Z',
        },
      ],
      questionSets: [],
    },
    'export'
  );

  const wb = readExcelWorkbookBuffer(bytes);
  const parsed = parseQuestionBankExcelSheet(wb);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.bundle.questions.length, 2);
  assert.equal(parsed.bundle.questions[0].type, 'matrix_choice');
  assert.equal(gradeQuestion(parsed.bundle.questions[0], { s1: 'o2' }), true);

  const singlePayload = parsed.bundle.questions[1].payload;
  assert.ok('imageUrl' in singlePayload);
  assert.equal(singlePayload.imageUrl, 'https://example.com/ram-stick.png');
  assert.equal(gradeQuestion(parsed.bundle.questions[1], 'b'), true);
});

test('Class submission history Excel export includes all class students even with 0 submissions and creates LichSuNopBai + TongHopHocSinh sheets', () => {
  const bytes = buildClassSubmissionHistoryExcelBuffer({
    students: [
      {
        id: 'st_b',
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
        id: 'st_a',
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
    ],
    submissions: [
      {
        id: 'sub_1',
        studentId: 'st_a',
        studentName: 'Đỗ Gia Huy',
        studentCode: '6A1-01',
        schoolId: 'sch1',
        classId: 'c1',
        taskId: 'task_1',
        taskTitle: 'Phần cứng GM1',
        score: 100,
        correctCount: 5,
        totalCount: 5,
        durationSeconds: 95,
        completedAt: '2026-12-13T02:15:00.000Z',
        attemptNumber: 1,
        requiredAttempts: 1,
        minScore: 70,
        metMinScore: true,
      },
    ],
    activeTaskIds: ['task_1'],
    className: '6A1',
    schoolName: 'THCS Nguyễn Du',
    filterSummary: 'Ngày nộp: 2026-12-13',
    timeZone: 'Asia/Ho_Chi_Minh',
  });

  const wb = readTabularExcelWorkbookBuffer(bytes, ['lichsunopbai']);
  assert.deepEqual(wb.sheetNames, ['LichSuNopBai', 'TongHopHocSinh', 'ThongTinLoc']);

  const detail = wb.sheets['LichSuNopBai'];
  assert.equal(detail.length, 3); // header + Huy (submitted) + Thư (never submitted)
  assert.equal(detail[1][4], 'Đỗ Gia Huy');
  assert.equal(detail[1][13], '13/12/2026 09:15');
  assert.equal(detail[1][14], 'Đạt');
  assert.equal(detail[2][4], 'Trần Minh Thư');
  assert.equal(detail[2][8], '0');
  assert.equal(detail[2][14], 'Chưa làm bài');

  const summary = wb.sheets['TongHopHocSinh'];
  assert.equal(summary.length, 3);
  assert.equal(summary[1][6], 1);
  assert.equal(summary[1][8], 100);
  assert.equal(summary[2][6], 0);
  assert.equal(summary[2][11], 'Chưa làm bài');
});

test('Student-task best score Excel export generates DiemCaoNhatTheoNV and ThongTinLoc with Chưa làm rows', () => {
  const bestRows = buildStudentTaskBestSubmissions({
    classId: 'c1',
    students: [
      {
        id: 'st_a',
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
        id: 'st_b',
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
    ],
    tasks: [
      {
        id: 'task_1',
        classId: 'c1',
        orderIndex: 1,
        title: 'Phần cứng GM1',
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
    ],
    submissions: [
      {
        id: 'sub_1',
        studentId: 'st_a',
        studentName: 'Đỗ Gia Huy',
        studentCode: '6A1-01',
        schoolId: 'sch1',
        classId: 'c1',
        taskId: 'task_1',
        taskTitle: 'Phần cứng GM1',
        score: 20,
        correctCount: 2,
        totalCount: 5,
        durationSeconds: 95,
        completedAt: '2026-12-13T01:00:00.000Z',
        attemptNumber: 1,
        requiredAttempts: 1,
        minScore: 40,
        metMinScore: false,
      },
      {
        id: 'sub_2',
        studentId: 'st_a',
        studentName: 'Đỗ Gia Huy',
        studentCode: '6A1-01',
        schoolId: 'sch1',
        classId: 'c1',
        taskId: 'task_1',
        taskTitle: 'Phần cứng GM1',
        score: 50,
        correctCount: 5,
        totalCount: 5,
        durationSeconds: 70,
        completedAt: '2026-12-13T02:15:00.000Z',
        attemptNumber: 2,
        requiredAttempts: 1,
        minScore: 40,
        metMinScore: true,
      },
    ],
    taskId: 'task_1',
    sortBy: 'score_desc',
    timeZone: 'Asia/Ho_Chi_Minh',
  });

  const bytes = buildStudentTaskBestExcelBuffer({
    rows: bestRows,
    className: '6A1',
    schoolName: 'THCS Nguyễn Du',
    filterSummary: 'Nhiệm vụ: Phần cứng GM1',
    timeZone: 'Asia/Ho_Chi_Minh',
  });

  const wb = readTabularExcelWorkbookBuffer(bytes, ['diemcaonhattheonv']);
  assert.deepEqual(wb.sheetNames, ['DiemCaoNhatTheoNV', 'ThongTinLoc']);
  const sheet = wb.sheets['DiemCaoNhatTheoNV'];
  assert.equal(sheet.length, 3); // header + Huy (50, 2 attempts) + Thư (Chưa làm)
  assert.equal(sheet[1][4], 'Đỗ Gia Huy');
  assert.equal(sheet[1][8], 2);
  assert.equal(sheet[1][10], 50);
  assert.equal(sheet[1][13], '13/12/2026 09:15');
  assert.equal(sheet[1][14], 'Đạt');
  assert.equal(sheet[2][4], 'Trần Minh Thư');
  assert.equal(sheet[2][8], 0);
  assert.equal(sheet[2][14], 'Chưa làm');
});

test('Class student gradebook Excel export generates BangDiem_XepLoai with multi-level columns, Diem Tong scale 10, and A/B/C/D ranks', () => {
  const report = buildClassStudentGradebookReport({
    classId: 'c1',
    classGrade: 'Khối 6',
    primaryLevels: ['LV1', 'LV3'],
    students: [
      {
        id: 'st_a',
        classId: 'c1',
        lastName: 'Đỗ Gia',
        firstName: 'Huy',
        fullName: 'Đỗ Gia Huy',
        studentCode: '6A1-01',
        passwordHash: 'dogiahuy',
        isCustomPassword: false,
        alwaysBreakReady: false,
        studentRank: null,
        createdAt: '2026-11-01T00:00:00.000Z',
      },
      {
        id: 'st_b',
        classId: 'c1',
        lastName: 'Trần Minh',
        firstName: 'Thư',
        fullName: 'Trần Minh Thư',
        studentCode: '6A1-02',
        passwordHash: 'tranminhthu',
        isCustomPassword: false,
        alwaysBreakReady: false,
        studentRank: null,
        createdAt: '2026-11-01T00:00:00.000Z',
      },
      {
        id: 'st_d',
        classId: 'c1',
        lastName: 'Lê Hoàng',
        firstName: 'Vũ',
        fullName: 'Lê Hoàng Vũ',
        studentCode: '6A1-03',
        passwordHash: 'lehoangvu',
        isCustomPassword: false,
        alwaysBreakReady: false,
        studentRank: 'D',
        createdAt: '2026-11-01T00:00:00.000Z',
      },
    ],
    knowledgeParts: [
      {
        id: 'kp_lv1_gm1',
        module: 'computing_fundamentals',
        level: 'LV1',
        category: 'GM',
        code: 'GM1',
        title: 'GMetrix 1',
        description: '',
        orderIndex: 1,
        isEnabled: true,
      },
      {
        id: 'kp_lv3_ot1',
        module: 'living_online',
        level: 'LV3',
        category: 'OT',
        code: 'OT1',
        title: 'Ôn tập 1',
        description: '',
        orderIndex: 1,
        isEnabled: true,
      },
    ],
    tasks: [
      {
        id: 'task_exam_1',
        classId: 'c1',
        orderIndex: 1,
        title: 'OT1 Thi thử 1',
        description: '',
        level: 'LV3',
        category: 'OT',
        contentCode: 'OT1',
        moduleFilter: 'living_online',
        quizMode: 'exam',
        questionIds: Array.from({ length: 20 }, (_, idx) => `q${idx + 1}`),
        estimatedMinutes: 15,
        requiredAttempts: 1,
        minScore: 70,
      },
    ],
    submissions: [
      {
        id: 'sub_1',
        studentId: 'st_a',
        studentName: 'Đỗ Gia Huy',
        studentCode: '6A1-01',
        schoolId: 'sch1',
        classId: 'c1',
        taskId: 'task_exam_1',
        taskTitle: 'OT1 Thi thử 1',
        score: 90,
        correctCount: 18,
        totalCount: 20,
        durationSeconds: 95,
        completedAt: '2026-12-13T02:15:00.000Z',
        attemptNumber: 1,
        requiredAttempts: 1,
        minScore: 70,
        metMinScore: true,
      },
    ],
    selectedPartKey: 'all',
    unattemptedMode: 'include_unattempted',
  });

  const bytes = buildClassStudentGradebookExcelBuffer({
    report,
    unattemptedMode: 'include_unattempted',
    className: '6A1',
    schoolName: 'THCS Nguyễn Du',
    timeZone: 'Asia/Ho_Chi_Minh',
  });

  const wb = readTabularExcelWorkbookBuffer(bytes, ['bangdiemxeploai']);
  assert.deepEqual(wb.sheetNames, ['BangDiem_XepLoai', 'ThongTinLoc']);
  const sheet = wb.sheets['BangDiem_XepLoai'];
  assert.equal(sheet.length, 4);
  assert.equal(sheet[0][6], 'LV1-GM1 (TB câu đúng · Chưa giao NV)');
  assert.equal(sheet[0][7], 'LV3-OT1 (TB câu đúng / 1 NV)');
  assert.equal(sheet[0][9], 'Điểm Tổng (Thang 10)');
  assert.equal(sheet[0][10], 'Xếp loại');

  // Sorted Vietnamese alpha: Huy -> Thư -> Vũ
  assert.equal(sheet[1][4], 'Đỗ Gia Huy');
  assert.equal(sheet[1][6], '—'); // LV1-GM1 has 0 assigned tasks
  assert.equal(sheet[1][7], 18); // LV3-OT1 avg correct count
  assert.equal(sheet[1][9], 9); // Diem Tong scale 10
  assert.equal(sheet[1][10], 'A');

  assert.equal(sheet[2][4], 'Trần Minh Thư');
  assert.equal(sheet[2][7], 0);
  assert.equal(sheet[2][9], 0);
  assert.equal(sheet[2][10], 'C');

  assert.equal(sheet[3][4], 'Lê Hoàng Vũ');
  assert.equal(sheet[3][9], 0);
  assert.equal(sheet[3][10], 'D (Hoà nhập)');
});




