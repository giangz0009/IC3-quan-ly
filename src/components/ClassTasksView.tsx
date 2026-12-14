import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  ChevronDown,
  ChevronUp,
  Eye,
  FileSpreadsheet,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AdminDatabase,
  AdminTaskStatRecord,
  ClassTaskConfig,
  ClassTaskItem,
  IC3Level,
  IC3Module,
  KnowledgeCategory,
  QuizMode,
} from '../types/ic3';
import { api, type SafeTeacher } from '../utils/api';
import {
  buildAutoTaskTitle,
  buildStudentTaskBestSubmissions,
  computeAuthoritativeNowMs,
  evaluateTaskCompletion,
  filterClassTaskSubmissions,
  findInactiveTaskPartError,
  formatDuration,
  formatSubmissionDateTime,
  getActiveCategoriesForModuleInTasks,
  getActiveKnowledgePartsForTasks,
  getActiveModulesForTasks,
  getActiveQuestionSetsForTasks,
  getCategoryAggregateQuestionsSorted,
  getPartQuestionsSorted,
  getStudentBreakDisplayInfo,
  getSubmissionDateKey,
  getSubmissionTaskFilterOptions,
  getTeacherPermissions,
  getVisibleSelectionState,
  moveClassTaskInList,
  orderClassTasksNewestFirst,
  pruneSelectedStudentIds,
  removeClassTaskAtIndex,
  resolveSchoolAndClassSelection,
  resolveStudentNameParts,
  sortStudentsVietnameseAlpha,
  suggestDefaultMinScore,
  summarizeClassTaskSubmissions,
  summarizeStudentTaskBestSubmissions,
  toggleSelectAllVisibleIds,
  toggleSelectAllVisibleStudents,
  toggleStudentSelection,
  type BestTaskSubmissionStatusFilter,
  type SubmissionSortBy,
  type SubmissionStatusFilter,
  type SubmissionViewMode,
} from '../utils/ic3Rules';
import {
  buildClassSubmissionHistoryExcelBuffer,
  buildStudentTaskBestExcelBuffer,
} from '../utils/ic3Excel';
import { ListSkeleton, TableSkeletonRows } from './TableSkeleton';

function slugifyExcelFilePart(raw: string): string {
  return (
    raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'lop'
  );
}

interface ClassTasksViewProps {
  db: Omit<AdminDatabase, 'teachers'>;
  currentTeacher: SafeTeacher;
  serverSyncedPerfMs?: number;
  loading?: boolean;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const ClassTasksView: React.FC<ClassTasksViewProps> = ({
  db,
  currentTeacher,
  serverSyncedPerfMs,
  loading = false,
  onRefresh,
  onNotify,
}) => {
  const permissions = getTeacherPermissions(currentTeacher.role);
  const canEdit = permissions.canAssignClassTasks;
  const scopedClasses = db.classes;

  const [selectedSchoolId, setSelectedSchoolId] = useState(
    () =>
      db.schools.find((s) => s.id === scopedClasses[0]?.schoolId)?.id ??
      db.schools[0]?.id ??
      ''
  );
  const [selectedClassId, setSelectedClassId] = useState(
    scopedClasses[0]?.id ?? ''
  );

  const { effectiveSchoolId, schoolClasses, effectiveClassId } = useMemo(
    () =>
      resolveSchoolAndClassSelection(
        db.schools,
        scopedClasses,
        selectedSchoolId,
        selectedClassId
      ),
    [db.schools, scopedClasses, selectedSchoolId, selectedClassId]
  );

  const buildDraft = (classId: string): ClassTaskConfig => {
    const existing = db.classTaskConfigs.find((c) => c.classId === classId);
    if (existing) {
      return JSON.parse(JSON.stringify(existing)) as ClassTaskConfig;
    }
    const cls = db.classes.find((c) => c.id === classId);
    return {
      classId,
      assignmentTitle: `Nhiệm vụ Ôn tập — Lớp ${cls?.name ?? ''}`,
      teacherName: currentTeacher.fullName,
      breakRewardMinutes: 10,
      updatedAt: new Date().toISOString(),
      tasks: [],
    };
  };

  const [draft, setDraft] = useState<ClassTaskConfig>(() =>
    buildDraft(effectiveClassId)
  );
  const [saving, setSaving] = useState(false);

  // Modal 1: Edit Header Config Modal
  const [showHeaderModal, setShowHeaderModal] = useState(false);
  const [headerForm, setHeaderForm] = useState({
    assignmentTitle: '',
    teacherName: '',
    breakRewardMinutes: 10,
  });

  // Modal 2: Add / Edit Task Modal
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [editingTaskIdx, setEditingTaskIdx] = useState<number | null>(null);
  const [taskForm, setTaskForm] = useState<ClassTaskItem | null>(null);
  const [selectedSetId, setSelectedSetId] = useState<string>('');
  const [titleTouched, setTitleTouched] = useState<boolean>(false);
  const [minScoreTouched, setMinScoreTouched] = useState<boolean>(false);
  const [taskModalError, setTaskModalError] = useState<string | null>(null);

  // Modal 3: Confirm Delete Task Modal
  const [taskPendingDelete, setTaskPendingDelete] = useState<{
    index: number;
    task: ClassTaskItem;
  } | null>(null);
  const [deleteTaskError, setDeleteTaskError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(buildDraft(effectiveClassId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveClassId, db.classTaskConfigs]);

  const [submissionViewMode, setSubmissionViewMode] =
    useState<SubmissionViewMode>('attempts');
  const [submissionStatusFilter, setSubmissionStatusFilter] =
    useState<SubmissionStatusFilter>('all');
  const [submissionBestStatusFilter, setSubmissionBestStatusFilter] =
    useState<BestTaskSubmissionStatusFilter>('all');
  const [submissionStudentFilter, setSubmissionStudentFilter] =
    useState<string>('all');
  const [submissionTaskFilter, setSubmissionTaskFilter] =
    useState<string>('all');
  const [submissionSearchQuery, setSubmissionSearchQuery] =
    useState<string>('');
  const [submissionSortBy, setSubmissionSortBy] =
    useState<SubmissionSortBy>('newest');
  const [submissionDateFrom, setSubmissionDateFrom] = useState<string>('');
  const [submissionDateTo, setSubmissionDateTo] = useState<string>('');
  const [completionExpanded, setCompletionExpanded] = useState(true);
  const [submissionsExpanded, setSubmissionsExpanded] = useState(true);

  const [selectedBreakStudentIds, setSelectedBreakStudentIds] = useState<string[]>(
    []
  );
  const [breakResetModal, setBreakResetModal] = useState<{
    mode: 'class' | 'selected' | 'single';
    studentIds?: string[];
    studentName?: string;
  } | null>(null);
  const [breakResetBusy, setBreakResetBusy] = useState(false);
  const [breakResetError, setBreakResetError] = useState<string | null>(null);

  const [selectedSubmissionIds, setSelectedSubmissionIds] = useState<string[]>([]);
  const [submissionDeleteModal, setSubmissionDeleteModal] = useState<{
    mode: 'single' | 'batch';
    submissions: AdminTaskStatRecord[];
  } | null>(null);
  const [submissionDeleteBusy, setSubmissionDeleteBusy] = useState(false);
  const [submissionDeleteError, setSubmissionDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setSubmissionStudentFilter('all');
    setSubmissionTaskFilter('all');
    setSelectedBreakStudentIds([]);
    setBreakResetModal(null);
    setBreakResetError(null);
    setSelectedSubmissionIds([]);
    setSubmissionDeleteModal(null);
    setSubmissionDeleteError(null);
  }, [effectiveClassId]);

  const [nowTickPerfMs, setNowTickPerfMs] = useState<number>(() =>
    typeof performance !== 'undefined' ? performance.now() : 0
  );

  useEffect(() => {
    if (serverSyncedPerfMs !== undefined) {
      setNowTickPerfMs(serverSyncedPerfMs);
    }
  }, [serverSyncedPerfMs]);

  const syncedPerfBase = serverSyncedPerfMs ?? 0;
  const authoritativeNowMs = computeAuthoritativeNowMs(
    db.serverNow,
    syncedPerfBase,
    nowTickPerfMs
  );

  const classStudents = useMemo(
    () => db.students.filter((s) => s.classId === effectiveClassId),
    [db.students, effectiveClassId]
  );

  const classStudentById = useMemo(
    () => new Map(classStudents.map((s) => [s.id, s])),
    [classStudents]
  );

  const selectableBreakStudentIds = useMemo(
    () => classStudents.filter((s) => !s.alwaysBreakReady).map((s) => s.id),
    [classStudents]
  );

  useEffect(() => {
    setSelectedBreakStudentIds((prev) =>
      pruneSelectedStudentIds(prev, selectableBreakStudentIds)
    );
  }, [selectableBreakStudentIds]);

  const breakSelectionState = useMemo(
    () =>
      getVisibleSelectionState(
        selectedBreakStudentIds,
        selectableBreakStudentIds
      ),
    [selectedBreakStudentIds, selectableBreakStudentIds]
  );

  const breakStateByStudent = useMemo(
    () => new Map(db.breakStates.map((b) => [b.studentId, b])),
    [db.breakStates]
  );

  const hasActiveTimedBreak = useMemo(
    () =>
      classStudents.some((st) => {
        if (st.alwaysBreakReady) return false;
        const info = getStudentBreakDisplayInfo({
          student: st,
          tasks: draft.tasks,
          submissions: db.submissions,
          breakState: breakStateByStudent.get(st.id),
          breakRewardMinutes: draft.breakRewardMinutes,
          nowMs: authoritativeNowMs,
        });
        return info.mode === 'active' && Boolean(info.expiredAt);
      }),
    [
      classStudents,
      draft.tasks,
      draft.breakRewardMinutes,
      db.submissions,
      breakStateByStudent,
      authoritativeNowMs,
    ]
  );

  useEffect(() => {
    if (!hasActiveTimedBreak || typeof window === 'undefined') return;
    const timer = window.setInterval(() => {
      setNowTickPerfMs(
        typeof performance !== 'undefined' ? performance.now() : 0
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveTimedBreak]);

  const unlockedStudentCount = useMemo(
    () =>
      classStudents.filter((st) => {
        const info = getStudentBreakDisplayInfo({
          student: st,
          tasks: draft.tasks,
          submissions: db.submissions,
          breakState: breakStateByStudent.get(st.id),
          breakRewardMinutes: draft.breakRewardMinutes,
          nowMs: authoritativeNowMs,
        });
        return info.mode === 'demo' || info.mode === 'active';
      }).length,
    [
      classStudents,
      draft.tasks,
      draft.breakRewardMinutes,
      db.submissions,
      breakStateByStudent,
      authoritativeNowMs,
    ]
  );

  const allClassSubmissionsCount = useMemo(
    () => db.submissions.filter((s) => s.classId === effectiveClassId).length,
    [db.submissions, effectiveClassId]
  );

  const sortedClassStudentsForFilter = useMemo(
    () => sortStudentsVietnameseAlpha(classStudents),
    [classStudents]
  );

  const activeTaskIdSet = useMemo(
    () => new Set(draft.tasks.map((t) => t.id)),
    [draft.tasks]
  );

  const submissionTaskOptions = useMemo(
    () =>
      getSubmissionTaskFilterOptions(
        draft.tasks,
        db.submissions,
        effectiveClassId
      ),
    [draft.tasks, db.submissions, effectiveClassId]
  );

  const classSubmissions = useMemo(
    () =>
      filterClassTaskSubmissions(
        db.submissions,
        effectiveClassId,
        submissionStatusFilter,
        {
          studentId: submissionStudentFilter,
          taskId: submissionTaskFilter,
          searchQuery: submissionSearchQuery,
          sortBy: submissionSortBy,
          dateFrom: submissionDateFrom,
          dateTo: submissionDateTo,
        }
      ),
    [
      db.submissions,
      effectiveClassId,
      submissionStatusFilter,
      submissionStudentFilter,
      submissionTaskFilter,
      submissionSearchQuery,
      submissionSortBy,
      submissionDateFrom,
      submissionDateTo,
    ]
  );

  const submissionSummary = useMemo(
    () => summarizeClassTaskSubmissions(classSubmissions),
    [classSubmissions]
  );

  const allClassSubmissionIds = useMemo(
    () =>
      db.submissions
        .filter((s) => s.classId === effectiveClassId)
        .map((s) => s.id),
    [db.submissions, effectiveClassId]
  );

  useEffect(() => {
    setSelectedSubmissionIds((prev) =>
      pruneSelectedStudentIds(prev, allClassSubmissionIds)
    );
  }, [allClassSubmissionIds]);

  const visibleSubmissionIds = useMemo(
    () => classSubmissions.map((s) => s.id),
    [classSubmissions]
  );

  const submissionSelectionState = useMemo(
    () => getVisibleSelectionState(selectedSubmissionIds, visibleSubmissionIds),
    [selectedSubmissionIds, visibleSubmissionIds]
  );

  const selectedSubmissionsForDelete = useMemo(() => {
    if (selectedSubmissionIds.length === 0) return [];
    const idSet = new Set(selectedSubmissionIds);
    return db.submissions.filter(
      (s) => s.classId === effectiveClassId && idSet.has(s.id)
    );
  }, [db.submissions, effectiveClassId, selectedSubmissionIds]);

  const bestTaskSubmissions = useMemo(
    () =>
      buildStudentTaskBestSubmissions({
        classId: effectiveClassId,
        students: classStudents,
        tasks: draft.tasks,
        submissions: db.submissions,
        statusFilter: submissionBestStatusFilter,
        taskId: submissionTaskFilter,
        studentId: submissionStudentFilter,
        searchQuery: submissionSearchQuery,
        sortBy: submissionSortBy,
        dateFrom: submissionDateFrom,
        dateTo: submissionDateTo,
      }),
    [
      effectiveClassId,
      classStudents,
      draft.tasks,
      db.submissions,
      submissionBestStatusFilter,
      submissionTaskFilter,
      submissionStudentFilter,
      submissionSearchQuery,
      submissionSortBy,
      submissionDateFrom,
      submissionDateTo,
    ]
  );

  const bestTaskSummary = useMemo(
    () => summarizeStudentTaskBestSubmissions(bestTaskSubmissions),
    [bestTaskSubmissions]
  );

  const todayDateKey = useMemo(
    () => getSubmissionDateKey(new Date(authoritativeNowMs).toISOString()),
    [authoritativeNowMs]
  );

  const activeStatusValue =
    submissionViewMode === 'best_per_task'
      ? submissionBestStatusFilter
      : submissionStatusFilter;

  const hasActiveSubmissionFilters =
    activeStatusValue !== 'all' ||
    submissionStudentFilter !== 'all' ||
    submissionTaskFilter !== 'all' ||
    submissionSearchQuery.trim() !== '' ||
    submissionSortBy !== 'newest' ||
    submissionDateFrom !== '' ||
    submissionDateTo !== '';

  function resetSubmissionFilters() {
    setSubmissionStatusFilter('all');
    setSubmissionBestStatusFilter('all');
    setSubmissionStudentFilter('all');
    setSubmissionTaskFilter('all');
    setSubmissionSearchQuery('');
    setSubmissionSortBy('newest');
    setSubmissionDateFrom('');
    setSubmissionDateTo('');
  }

  function handleSelectSubmissionStatus(nextStatus: BestTaskSubmissionStatusFilter) {
    setSubmissionBestStatusFilter(nextStatus);
    if (nextStatus !== 'unattempted') {
      setSubmissionStatusFilter(nextStatus);
    } else {
      setSubmissionStatusFilter('all');
    }
  }

  function handleExportSubmissionsExcel() {
    if (!effectiveClassId) return;
    if (classStudents.length === 0 && classSubmissions.length === 0) {
      onNotify('Lớp này chưa có học sinh nào để xuất Excel.', true);
      return;
    }

    const activeCls = db.classes.find((c) => c.id === effectiveClassId);
    const activeSch = db.schools.find(
      (s) => s.id === (activeCls?.schoolId ?? effectiveSchoolId)
    );
    const className = activeCls?.name ?? effectiveClassId;
    const filterParts: string[] = [];
    if (submissionViewMode === 'best_per_task') {
      filterParts.push('Điểm cao nhất theo từng nhiệm vụ');
      if (submissionBestStatusFilter === 'pass') filterParts.push('Đạt điểm sàn');
      if (submissionBestStatusFilter === 'fail') filterParts.push('Chưa đạt');
      if (submissionBestStatusFilter === 'unattempted') filterParts.push('Chưa làm');
    } else {
      if (submissionStatusFilter === 'pass') filterParts.push('Đạt điểm sàn');
      if (submissionStatusFilter === 'fail') filterParts.push('Chưa đạt');
    }
    if (submissionTaskFilter !== 'all') {
      const tOpt = submissionTaskOptions.find(
        (t) => t.id === submissionTaskFilter
      );
      if (tOpt) filterParts.push(`Nhiệm vụ: ${tOpt.title}`);
    }
    if (submissionStudentFilter !== 'all') {
      const stOpt = classStudents.find((s) => s.id === submissionStudentFilter);
      if (stOpt) filterParts.push(`Học sinh: ${stOpt.fullName}`);
    }
    if (submissionDateFrom || submissionDateTo) {
      if (submissionDateFrom && submissionDateTo) {
        filterParts.push(
          submissionDateFrom === submissionDateTo
            ? `Ngày nộp: ${submissionDateFrom}`
            : `Từ ${submissionDateFrom} đến ${submissionDateTo}`
        );
      } else if (submissionDateFrom) {
        filterParts.push(`Từ ngày: ${submissionDateFrom}`);
      } else {
        filterParts.push(`Đến ngày: ${submissionDateTo}`);
      }
    }
    if (submissionSearchQuery.trim()) {
      filterParts.push(`Từ khóa: "${submissionSearchQuery.trim()}"`);
    }

    const bytes =
      submissionViewMode === 'best_per_task'
        ? buildStudentTaskBestExcelBuffer({
            rows: bestTaskSubmissions,
            className,
            schoolName: activeSch?.name ?? '',
            filterSummary:
              filterParts.join(' · ') || 'Điểm cao nhất theo từng nhiệm vụ',
          })
        : buildClassSubmissionHistoryExcelBuffer({
            students: classStudents,
            submissions: classSubmissions,
            activeTaskIds: activeTaskIdSet,
            className,
            schoolName: activeSch?.name ?? '',
            selectedStudentId: submissionStudentFilter,
            filterSummary: filterParts.join(' · ') || 'Tất cả lượt nộp của lớp',
          });

    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const dateSuffix =
      submissionDateFrom && submissionDateTo
        ? submissionDateFrom === submissionDateTo
          ? `-${submissionDateFrom}`
          : `-${submissionDateFrom}-den-${submissionDateTo}`
        : submissionDateFrom
          ? `-tu-${submissionDateFrom}`
          : submissionDateTo
            ? `-den-${submissionDateTo}`
            : '';
    const filePrefix =
      submissionViewMode === 'best_per_task'
        ? 'diem-cao-nhat-nhiem-vu-lop'
        : 'lich-su-nop-bai-lop';
    a.download = `${filePrefix}-${slugifyExcelFilePart(className)}${dateSuffix}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);

    onNotify(
      submissionViewMode === 'best_per_task'
        ? `Đã xuất Excel điểm cao nhất theo nhiệm vụ lớp ${className} (bao gồm học sinh chưa làm).`
        : `Đã xuất Excel lịch sử nộp bài lớp ${className} (bao gồm cả học sinh chưa làm bài).`
    );
  }

  const knowledgeContext = useMemo(
    () => ({
      modules: db.modules,
      knowledgeCategories: db.knowledgeCategories,
      knowledgeParts: db.knowledgeParts,
      questions: db.questions,
    }),
    [db.modules, db.knowledgeCategories, db.knowledgeParts, db.questions]
  );

  const activeParts = useMemo(
    () => getActiveKnowledgePartsForTasks(knowledgeContext),
    [knowledgeContext]
  );

  const activeModules = useMemo(
    () => getActiveModulesForTasks(activeParts, db.modules),
    [activeParts, db.modules]
  );

  const activeQuestionSets = useMemo(
    () =>
      getActiveQuestionSetsForTasks({
        ...knowledgeContext,
        questionSets: db.questionSets,
      }),
    [knowledgeContext, db.questionSets]
  );

  const partQuestionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const q of db.questions) {
      const mod = q.module.trim();
      const cat = q.category.trim().toUpperCase();
      const code = (q.contentCode || `${cat}1`).trim().toUpperCase();
      const key = `${mod}::${cat}::${code}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [db.questions]);

  function openHeaderEditModal() {
    if (!canEdit) return;
    setHeaderForm({
      assignmentTitle: draft.assignmentTitle,
      teacherName: draft.teacherName,
      breakRewardMinutes: draft.breakRewardMinutes,
    });
    setShowHeaderModal(true);
  }

  async function handleSaveHeaderModal(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit || !effectiveClassId) return;
    const nextConfig: ClassTaskConfig = {
      ...draft,
      assignmentTitle: headerForm.assignmentTitle.trim(),
      teacherName: headerForm.teacherName.trim(),
      breakRewardMinutes: Math.max(0, Math.min(120, Number(headerForm.breakRewardMinutes) || 0)),
      updatedAt: new Date().toISOString(),
    };
    setSaving(true);
    try {
      await api.saveClassTaskConfig(effectiveClassId, nextConfig);
      setDraft(nextConfig);
      await onRefresh();
      setShowHeaderModal(false);
      onNotify('Đã cập nhật thông tin chung của đợt bài tập lớp.');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Lỗi lưu thông tin đợt bài tập.',
        true
      );
    } finally {
      setSaving(false);
    }
  }

  function openAddTaskModal() {
    if (!canEdit) return;
    const firstPart = activeParts[0];
    const defaultSet = activeQuestionSets[0];

    let initialTitle = '';
    let initialLevel: IC3Level = firstPart?.level ?? '';
    let initialCategory: KnowledgeCategory = firstPart?.category ?? '';
    let initialCode = firstPart?.code ?? '';
    let initialModuleFilter: 'all' | IC3Module = firstPart?.module ?? 'all';
    let initialQuestionIds: string[] = firstPart
      ? getPartQuestionsSorted(
          db.questions,
          firstPart.module,
          firstPart.category,
          firstPart.code
        ).map((q) => q.id)
      : [];

    if (defaultSet) {
      const matchedMod = activeModules.find(
        (m) => m.level.toUpperCase() === (defaultSet.level ?? '').toUpperCase()
      );
      initialTitle = buildAutoTaskTitle(defaultSet.title);
      initialLevel = defaultSet.level ?? matchedMod?.level ?? initialLevel;
      initialCategory = defaultSet.category ?? initialCategory;
      initialCode = defaultSet.contentCode ?? initialCode;
      initialModuleFilter =
        initialCode.toUpperCase() === 'TỔNG HỢP'
          ? 'all'
          : matchedMod?.code ?? initialModuleFilter;
      initialQuestionIds = [...defaultSet.questionIds];
    } else if (firstPart) {
      initialTitle = buildAutoTaskTitle(
        `${firstPart.level} — ${firstPart.title} (${firstPart.code})`
      );
    }

    const nextTask: ClassTaskItem = {
      id: `task_${Date.now()}`,
      classId: effectiveClassId,
      orderIndex: draft.tasks.length + 1,
      title: initialTitle,
      description: 'Hoàn thành bài làm đạt điểm sàn quy định.',
      level: initialLevel,
      category: initialCategory,
      contentCode: initialCode,
      moduleFilter: initialModuleFilter,
      quizMode: 'practice',
      questionIds: initialQuestionIds,
      estimatedMinutes: 10,
      requiredAttempts: 1,
      minScore: suggestDefaultMinScore(initialQuestionIds.length),
    };
    setEditingTaskIdx(null);
    setSelectedSetId(defaultSet?.id ?? '');
    setTitleTouched(false);
    setMinScoreTouched(false);
    setTaskModalError(null);
    setTaskForm(nextTask);
    setShowTaskModal(true);
  }

  function openEditTaskModal(idx: number) {
    if (!canEdit) return;
    const target = draft.tasks[idx];
    if (!target) return;
    setEditingTaskIdx(idx);
    const matchingSet = activeQuestionSets.find(
      (qs) =>
        qs.contentCode === target.contentCode &&
        qs.questionIds.length === target.questionIds.length &&
        qs.questionIds.every((id, qIdx) => id === target.questionIds[qIdx])
    );
    setSelectedSetId(matchingSet?.id ?? '');
    setTitleTouched(true);
    setMinScoreTouched(true);
    setTaskModalError(null);
    setTaskForm({ ...target, questionIds: [...target.questionIds] });
    setShowTaskModal(true);
  }

  function handleSelectQuestionSetInModal(setId: string) {
    if (!taskForm) return;
    setSelectedSetId(setId);
    setTaskModalError(null);
    if (!setId) {
      const currentCodeUpper = taskForm.contentCode.trim().toUpperCase();
      if (
        currentCodeUpper === 'TỔNG HỢP' ||
        currentCodeUpper.endsWith('-NGẪU NHIÊN') ||
        currentCodeUpper.includes('+')
      ) {
        const currentMod =
          activeModules.find(
            (m) => m.level.toUpperCase() === taskForm.level.toUpperCase()
          ) ?? activeModules[0];
        if (currentMod) {
          const cats = getActiveCategoriesForModuleInTasks(
            currentMod.code,
            activeParts,
            db.knowledgeCategories
          );
          const matchedCat =
            cats.find((c) => c.code === taskForm.category.toUpperCase()) ??
            cats[0];
          const nextPart = activeParts.find(
            (p) => p.module === currentMod.code && p.category === matchedCat?.code
          );
          if (nextPart) {
            const qIds = getPartQuestionsSorted(
              db.questions,
              nextPart.module,
              nextPart.category,
              nextPart.code
            ).map((q) => q.id);
            setTaskForm({
              ...taskForm,
              level: nextPart.level,
              category: nextPart.category,
              contentCode: nextPart.code,
              moduleFilter: nextPart.module,
              questionIds: qIds,
              minScore: minScoreTouched
                ? taskForm.minScore
                : suggestDefaultMinScore(qIds.length),
              title: titleTouched
                ? taskForm.title
                : editingTaskIdx === null
                  ? buildAutoTaskTitle(
                      `${nextPart.level} — ${nextPart.title} (${nextPart.code})`
                    )
                  : `${nextPart.level} — ${nextPart.title} (${nextPart.code})`,
            });
          }
        }
      }
      return;
    }

    const set = activeQuestionSets.find((qs) => qs.id === setId);
    if (!set) return;
    const matchedMod = activeModules.find(
      (m) => m.level.toUpperCase() === (set.level ?? '').toUpperCase()
    );
    const nextCode = set.contentCode ?? taskForm.contentCode;
    setTitleTouched(false);
    setTaskForm({
      ...taskForm,
      title:
        editingTaskIdx === null ? buildAutoTaskTitle(set.title) : set.title,
      level: set.level ?? matchedMod?.level ?? taskForm.level,
      category: set.category ?? taskForm.category,
      contentCode: nextCode,
      moduleFilter:
        nextCode.trim().toUpperCase() === 'TỔNG HỢP'
          ? 'all'
          : matchedMod?.code ?? taskForm.moduleFilter,
      questionIds: [...set.questionIds],
      minScore: minScoreTouched
        ? taskForm.minScore
        : suggestDefaultMinScore(set.questionIds.length),
    });
  }

  function handleChangeLevelInModal(nextLevel: IC3Level) {
    if (!taskForm) return;
    setSelectedSetId('');
    setTaskModalError(null);
    const nextMod = activeModules.find(
      (m) => m.level.toUpperCase() === nextLevel.toUpperCase()
    );
    if (!nextMod) {
      setTaskForm({ ...taskForm, level: nextLevel });
      return;
    }
    const cats = getActiveCategoriesForModuleInTasks(
      nextMod.code,
      activeParts,
      db.knowledgeCategories
    );
    const nextCat = cats[0]?.code ?? '';
    const nextPart = activeParts.find(
      (p) => p.module === nextMod.code && p.category === nextCat
    );
    const nextQuestionIds = nextPart
      ? getPartQuestionsSorted(
          db.questions,
          nextMod.code,
          nextCat,
          nextPart.code
        ).map((q) => q.id)
      : [];

    setTaskForm({
      ...taskForm,
      level: nextMod.level,
      category: nextCat,
      contentCode: nextPart?.code ?? '',
      moduleFilter: nextMod.code,
      questionIds: nextQuestionIds,
      minScore: minScoreTouched
        ? taskForm.minScore
        : suggestDefaultMinScore(nextQuestionIds.length),
      title:
        !titleTouched && nextPart
          ? editingTaskIdx === null
            ? buildAutoTaskTitle(
                `${nextMod.level} — ${nextPart.title} (${nextPart.code})`
              )
            : `${nextMod.level} — ${nextPart.title} (${nextPart.code})`
          : taskForm.title,
    });
  }

  function handleChangeCategoryInModal(nextCat: KnowledgeCategory) {
    if (!taskForm) return;
    setSelectedSetId('');
    setTaskModalError(null);
    const currentMod = activeModules.find(
      (m) => m.level.toUpperCase() === taskForm.level.toUpperCase()
    );
    if (!currentMod) {
      setTaskForm({ ...taskForm, category: nextCat });
      return;
    }
    const nextPart = activeParts.find(
      (p) =>
        p.module === currentMod.code &&
        p.category === nextCat.trim().toUpperCase()
    );
    const nextQuestionIds = nextPart
      ? getPartQuestionsSorted(
          db.questions,
          currentMod.code,
          nextPart.category,
          nextPart.code
        ).map((q) => q.id)
      : [];

    setTaskForm({
      ...taskForm,
      category: nextCat,
      contentCode: nextPart?.code ?? '',
      moduleFilter: currentMod.code,
      questionIds: nextQuestionIds,
      minScore: minScoreTouched
        ? taskForm.minScore
        : suggestDefaultMinScore(nextQuestionIds.length),
      title:
        !titleTouched && nextPart
          ? editingTaskIdx === null
            ? buildAutoTaskTitle(
                `${currentMod.level} — ${nextPart.title} (${nextPart.code})`
              )
            : `${currentMod.level} — ${nextPart.title} (${nextPart.code})`
          : taskForm.title,
    });
  }

  function handleChangePartInModal(nextCode: string) {
    if (!taskForm) return;
    setSelectedSetId('');
    setTaskModalError(null);
    const currentMod = activeModules.find(
      (m) => m.level.toUpperCase() === taskForm.level.toUpperCase()
    );
    const cleanNextCode = nextCode.trim().toUpperCase();

    if (cleanNextCode === 'TỔNG HỢP' && currentMod) {
      const cleanCat = taskForm.category.trim().toUpperCase();
      const aggQuestions = getCategoryAggregateQuestionsSorted({
        module: currentMod.code,
        category: cleanCat,
        activeParts,
        questions: db.questions,
      });
      const catRec = db.knowledgeCategories?.find(
        (c) => c.module === currentMod.code && c.code.trim().toUpperCase() === cleanCat
      );
      setTaskForm({
        ...taskForm,
        contentCode: 'Tổng hợp',
        moduleFilter: currentMod.code,
        questionIds: aggQuestions.map((q) => q.id),
        minScore: minScoreTouched
          ? taskForm.minScore
          : suggestDefaultMinScore(aggQuestions.length),
        title: !titleTouched
          ? editingTaskIdx === null
            ? buildAutoTaskTitle(
                `${currentMod.level} — Tổng hợp ${catRec?.title || cleanCat} (${aggQuestions.length} câu)`
              )
            : `${currentMod.level} — Tổng hợp ${catRec?.title || cleanCat} (${aggQuestions.length} câu)`
          : taskForm.title,
      });
      return;
    }

    const nextPart = activeParts.find(
      (p) =>
        p.module === currentMod?.code &&
        p.category === taskForm.category.trim().toUpperCase() &&
        p.code === cleanNextCode
    );
    if (!currentMod || !nextPart) {
      setTaskForm({ ...taskForm, contentCode: nextCode });
      return;
    }
    const nextQuestionIds = getPartQuestionsSorted(
      db.questions,
      currentMod.code,
      nextPart.category,
      nextPart.code
    ).map((q) => q.id);

    setTaskForm({
      ...taskForm,
      contentCode: nextPart.code,
      moduleFilter: currentMod.code,
      questionIds: nextQuestionIds,
      minScore: minScoreTouched
        ? taskForm.minScore
        : suggestDefaultMinScore(nextQuestionIds.length),
      title: !titleTouched
        ? editingTaskIdx === null
          ? buildAutoTaskTitle(
              `${currentMod.level} — ${nextPart.title} (${nextPart.code})`
            )
          : `${currentMod.level} — ${nextPart.title} (${nextPart.code})`
        : taskForm.title,
    });
  }

  async function handleSaveTaskModal(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit || !effectiveClassId || !taskForm) return;

    const existingOriginal =
      editingTaskIdx !== null ? draft.tasks[editingTaskIdx] : null;
    const partChanged =
      !existingOriginal ||
      existingOriginal.level !== taskForm.level ||
      existingOriginal.category !== taskForm.category ||
      existingOriginal.contentCode !== taskForm.contentCode;

    if (partChanged) {
      const validationError = findInactiveTaskPartError(
        taskForm,
        knowledgeContext
      );
      if (validationError) {
        setTaskModalError(validationError);
        onNotify(validationError, true);
        return;
      }
    }

    const nextTasks = [...draft.tasks];
    if (editingTaskIdx === null) {
      nextTasks.push({
        ...taskForm,
        orderIndex: nextTasks.length + 1,
      });
    } else {
      nextTasks[editingTaskIdx] = {
        ...taskForm,
        orderIndex: editingTaskIdx + 1,
      };
    }
    const nextConfig: ClassTaskConfig = {
      ...draft,
      tasks: nextTasks.map((t, i) => ({ ...t, orderIndex: i + 1 })),
      updatedAt: new Date().toISOString(),
    };
    setSaving(true);
    setTaskModalError(null);
    try {
      await api.saveClassTaskConfig(effectiveClassId, nextConfig);
      setDraft(nextConfig);
      await onRefresh();
      setShowTaskModal(false);
      setTaskForm(null);
      setEditingTaskIdx(null);
      onNotify(
        editingTaskIdx === null
          ? 'Đã thêm nhiệm vụ mới và lưu cấu hình lớp.'
          : 'Đã cập nhật nhiệm vụ và lưu cấu hình lớp.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi lưu nhiệm vụ.';
      setTaskModalError(msg);
      onNotify(msg, true);
    } finally {
      setSaving(false);
    }
  }

  async function moveTask(idx: number, dir: -1 | 1) {
    if (!canEdit || !effectiveClassId || saving) return;
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= draft.tasks.length) return;
    const nextConfig: ClassTaskConfig = {
      ...draft,
      tasks: moveClassTaskInList(draft.tasks, idx, dir),
      updatedAt: new Date().toISOString(),
    };
    setSaving(true);
    try {
      const saved = await api.saveClassTaskConfig(effectiveClassId, nextConfig);
      setDraft(saved);
      await onRefresh();
      onNotify('Đã cập nhật thứ tự nhiệm vụ và lưu cấu hình lớp.');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Lỗi cập nhật thứ tự nhiệm vụ.',
        true
      );
    } finally {
      setSaving(false);
    }
  }

  function requestRemoveTask(idx: number) {
    if (!canEdit) return;
    const target = draft.tasks[idx];
    if (!target || saving) return;
    setDeleteTaskError(null);
    setTaskPendingDelete({ index: idx, task: target });
  }

  async function confirmRemoveTask() {
    if (!canEdit || !effectiveClassId || !taskPendingDelete || saving) return;
    const { index, task } = taskPendingDelete;
    const nextConfig: ClassTaskConfig = {
      ...draft,
      tasks: removeClassTaskAtIndex(draft.tasks, index),
      updatedAt: new Date().toISOString(),
    };
    setSaving(true);
    setDeleteTaskError(null);
    try {
      const saved = await api.saveClassTaskConfig(effectiveClassId, nextConfig);
      setDraft(saved);
      await onRefresh();
      setTaskPendingDelete(null);
      onNotify(`Đã xóa nhiệm vụ "${task.title}" và lưu cấu hình lớp.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi xóa nhiệm vụ.';
      setDeleteTaskError(msg);
      onNotify(msg, true);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveAll() {
    if (!canEdit || !effectiveClassId) return;
    setSaving(true);
    try {
      const saved = await api.saveClassTaskConfig(effectiveClassId, draft);
      setDraft(saved);
      await onRefresh();
      onNotify('Đã lưu cấu hình Bài tập và Phần thưởng Giải lao cho lớp.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi lưu bài tập.', true);
    } finally {
      setSaving(false);
    }
  }

  function openBreakResetModal(target: {
    mode: 'class' | 'selected' | 'single';
    studentIds?: string[];
    studentName?: string;
  }) {
    if (!canEdit || !effectiveClassId || breakResetBusy) return;
    setBreakResetError(null);
    setBreakResetModal(target);
  }

  async function confirmResetBreakTimes() {
    if (!canEdit || !effectiveClassId || !breakResetModal || breakResetBusy) return;
    setBreakResetBusy(true);
    setBreakResetError(null);
    try {
      const targetIds =
        breakResetModal.mode === 'class'
          ? undefined
          : breakResetModal.studentIds;
      const res = await api.resetClassBreakTimes(effectiveClassId, targetIds);
      await onRefresh();
      if (breakResetModal.mode === 'selected') {
        setSelectedBreakStudentIds([]);
      } else if (breakResetModal.mode === 'single' && targetIds?.[0]) {
        setSelectedBreakStudentIds((prev) =>
          prev.filter((id) => id !== targetIds[0])
        );
      } else {
        setSelectedBreakStudentIds([]);
      }
      setBreakResetModal(null);

      if (res.resetCount > 0) {
        const demoNote =
          res.skippedDemoCount > 0
            ? ` (giữ nguyên ${res.skippedDemoCount} tài khoản Demo)`
            : '';
        onNotify(
          `Đã reset thời gian giải lao của ${res.resetCount} học sinh về 0 giây${demoNote}.`
        );
      } else {
        onNotify(
          'Đã đặt lại trạng thái về 0 giây (không có học sinh thường nào đang còn giờ giải lao hoạt động).'
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Lỗi reset thời gian giải lao học sinh.';
      setBreakResetError(msg);
      onNotify(msg, true);
    } finally {
      setBreakResetBusy(false);
    }
  }

  function openSubmissionDeleteModal(target: {
    mode: 'single' | 'batch';
    submissions: AdminTaskStatRecord[];
  }) {
    if (!canEdit || !effectiveClassId || submissionDeleteBusy) return;
    if (target.submissions.length === 0) return;
    setSubmissionDeleteError(null);
    setSubmissionDeleteModal(target);
  }

  async function confirmDeleteSubmissions() {
    if (
      !canEdit ||
      !effectiveClassId ||
      !submissionDeleteModal ||
      submissionDeleteBusy
    ) {
      return;
    }
    const targetIds = submissionDeleteModal.submissions.map((s) => s.id);
    if (targetIds.length === 0) return;

    setSubmissionDeleteBusy(true);
    setSubmissionDeleteError(null);
    try {
      let deletedCount = targetIds.length;
      if (submissionDeleteModal.mode === 'single') {
        await api.deleteSubmission(targetIds[0]);
        deletedCount = 1;
      } else {
        const res = await api.batchDeleteSubmissions(targetIds);
        deletedCount = res.deletedCount;
      }
      const deletedSet = new Set(targetIds);
      setSelectedSubmissionIds((prev) =>
        prev.filter((id) => !deletedSet.has(id))
      );
      await onRefresh();
      setSubmissionDeleteModal(null);
      onNotify(
        submissionDeleteModal.mode === 'single'
          ? 'Đã xóa 1 lượt nộp bài khỏi lịch sử.'
          : `Đã xóa ${deletedCount} lượt nộp bài khỏi lịch sử.`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Lỗi xóa lịch sử nộp bài của học sinh.';
      setSubmissionDeleteError(msg);
      onNotify(msg, true);
    } finally {
      setSubmissionDeleteBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {!canEdit && (
        <div
          role="status"
          data-testid="tasks-readonly-banner"
          className="px-4 py-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-300"
        >
          <Eye className="w-4 h-4 shrink-0" />
          <span>
            <strong>Chế độ Chỉ xem:</strong> Tài khoản{' '}
            <strong>{permissions.shortLabel}</strong> chỉ được xem danh sách nhiệm vụ, tiến độ hoàn thành và lịch sử nộp bài; không thể thêm, sửa, xóa nhiệm vụ hoặc reset giờ giải lao.
          </span>
        </div>
      )}

      {/* Class Selector (School -> Class) + Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="task-school-select"
              className="text-sm font-medium whitespace-nowrap"
            >
              Chọn trường:
            </label>
            <select
              id="task-school-select"
              data-testid="task-school-select"
              value={effectiveSchoolId}
              disabled={db.schools.length === 0}
              onChange={(e) => {
                const nextSchoolId = e.target.value;
                setSelectedSchoolId(nextSchoolId);
                const firstClassInSchool = scopedClasses.find(
                  (c) => c.schoolId === nextSchoolId
                );
                setSelectedClassId(firstClassInSchool?.id ?? '');
              }}
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium disabled:opacity-50"
            >
              {db.schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              {db.schools.length === 0 && (
                <option value="">Chưa có trường học</option>
              )}
            </select>
          </div>

          <span
            aria-hidden="true"
            className="text-slate-400 dark:text-slate-500 text-sm hidden sm:inline"
          >
            ›
          </span>

          <div className="flex items-center gap-2">
            <label
              htmlFor="task-class-select"
              className="text-sm font-medium whitespace-nowrap"
            >
              Chọn lớp:
            </label>
            <select
              id="task-class-select"
              data-testid="task-class-select"
              value={effectiveClassId}
              disabled={schoolClasses.length === 0}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium disabled:opacity-50"
            >
              {schoolClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  Lớp {c.name} ({c.grade})
                </option>
              ))}
              {schoolClasses.length === 0 && (
                <option value="">Trường chưa có lớp</option>
              )}
            </select>
          </div>
        </div>

        {canEdit && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!effectiveClassId}
              onClick={openAddTaskModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm Nhiệm vụ</span>
            </button>
            <button
              type="button"
              disabled={saving || !effectiveClassId}
              onClick={handleSaveAll}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Đang lưu...' : 'Lưu Cấu hình Lớp'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Assignment Header Summary Card */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 flex-1 min-w-[260px]">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Tiêu đề đợt bài tập
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white mt-1">
              {draft.assignmentTitle}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Giáo viên giao bài
            </div>
            <div className="text-sm font-medium text-slate-800 dark:text-slate-200 mt-1">
              {draft.teacherName}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Thưởng Giải lao khi đạt 100%
            </div>
            <div className="text-sm font-mono font-semibold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
              +{draft.breakRewardMinutes} phút
            </div>
          </div>
        </div>

        {canEdit && (
          <button
            type="button"
            disabled={!effectiveClassId}
            onClick={openHeaderEditModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Sửa Thông tin chung</span>
          </button>
        )}
      </section>

      {/* Tasks Summary Cards */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Danh sách Nhiệm vụ của Lớp ({draft.tasks.length})
          </h2>
          {draft.tasks.length > 1 && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Ưu tiên hiển thị nhiệm vụ mới nhất trước
            </span>
          )}
        </div>

        {loading ? (
          <ListSkeleton
            variant="questionCard"
            rows={3}
            ariaLabel="Đang tải danh sách nhiệm vụ của lớp..."
          />
        ) : (
          <>
            {(() => {
              const displayedTasks = orderClassTasksNewestFirst(draft.tasks);
              return (
                <div className="space-y-3" data-testid="class-tasks-list">
                  {displayedTasks.map(({ task, rawIndex }, displayIdx) => (
                    <article
                      key={task.id}
                      data-testid={`class-task-card-${task.id}`}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-start justify-between gap-4"
                    >
                      <div className="space-y-1.5 max-w-3xl">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          <span className="font-bold text-blue-600 dark:text-blue-400">
                            Nhiệm vụ #{rawIndex + 1}
                          </span>
                          {displayIdx === 0 && displayedTasks.length > 1 && (
                            <>
                              <span>·</span>
                              <span className="font-sans font-semibold text-emerald-700 dark:text-emerald-400">
                                Mới nhất
                              </span>
                            </>
                          )}
                          <span>·</span>
                          <span>
                            {task.level} · {task.category} · {task.contentCode}
                          </span>
                          <span>·</span>
                          <span>
                            {task.quizMode === 'exam' ? 'Thi thử (Exam)' : 'Luyện tập (Practice)'}
                          </span>
                          <span>·</span>
                          <span>{task.questionIds.length} câu hỏi</span>
                        </div>
                        <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
                          {task.title}
                        </h3>
                        {task.description && (
                          <p className="text-xs text-slate-600 dark:text-slate-400">
                            {task.description}
                          </p>
                        )}
                        <div className="text-xs text-slate-500 dark:text-slate-400 pt-1 tabular-nums">
                          Điểm sàn:{' '}
                          <strong className="text-slate-700 dark:text-slate-200 font-mono">
                            {task.questionIds.length > 0
                              ? `${task.minScore}/${task.questionIds.length * 10}`
                              : `${task.minScore} điểm`}
                          </strong>{' '}
                          · Số lượt yêu cầu:{' '}
                          <strong className="text-slate-700 dark:text-slate-200 font-mono">
                            {task.requiredAttempts}
                          </strong>{' '}
                          · Thời lượng dự kiến:{' '}
                          <strong className="text-slate-700 dark:text-slate-200 font-mono">
                            {task.estimatedMinutes} phút
                          </strong>
                        </div>
                      </div>

                      {canEdit && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            aria-label={`Di chuyển nhiệm vụ ${rawIndex + 1} lên`}
                            disabled={saving || displayIdx === 0}
                            onClick={() => void moveTask(rawIndex, 1)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Di chuyển nhiệm vụ ${rawIndex + 1} xuống`}
                            disabled={saving || displayIdx === displayedTasks.length - 1}
                            onClick={() => void moveTask(rawIndex, -1)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Sửa nhiệm vụ ${rawIndex + 1}`}
                            disabled={saving}
                            onClick={() => openEditTaskModal(rawIndex)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Sửa</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Xóa nhiệm vụ ${rawIndex + 1}`}
                            data-testid={`delete-task-btn-${task.id}`}
                            disabled={saving}
                            onClick={() => requestRemoveTask(rawIndex)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 disabled:opacity-40 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              );
            })()}

            {draft.tasks.length === 0 && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                {canEdit
                  ? 'Lớp này chưa có nhiệm vụ nào. Nhấn "Thêm Nhiệm vụ" để giao bài tập.'
                  : 'Lớp này chưa có nhiệm vụ nào.'}
              </div>
            )}
          </>
        )}
      </section>

      {/* Class Student Completion & Break Monitor */}
      <section
        data-testid="class-tasks-completion-section"
        className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 ${
          completionExpanded ? 'space-y-4' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Theo dõi Hoàn thành & Trạng thái Giải lao của Học sinh ({classStudents.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Chỉ tính các lượt nộp bài có điểm ≥ điểm sàn ({draft.tasks.length} nhiệm vụ ·{' '}
              <span className="font-mono tabular-nums">
                {unlockedStudentCount}/{classStudents.length}
              </span>{' '}
              HS mở giải lao).
            </p>
          </div>

          <button
            type="button"
            data-testid="toggle-completion-section-btn"
            aria-expanded={completionExpanded}
            aria-controls="class-tasks-completion-panel"
            onClick={() => setCompletionExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {completionExpanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Thu gọn</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Mở rộng</span>
              </>
            )}
          </button>
        </div>

        {completionExpanded && (
          <>
            {canEdit && !loading && classStudents.length > 0 && (
              <div
                data-testid="break-reset-toolbar"
                className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40"
              >
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  {selectedBreakStudentIds.length > 0 ? (
                    <>
                      <span>
                        Đã chọn{' '}
                        <strong className="font-mono text-slate-900 dark:text-white">
                          {selectedBreakStudentIds.length}
                        </strong>{' '}
                        học sinh
                      </span>
                      <button
                        type="button"
                        data-testid="clear-break-selection-btn"
                        onClick={() => setSelectedBreakStudentIds([])}
                        className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                      >
                        Bỏ chọn
                      </button>
                    </>
                  ) : (
                    <span>
                      Tích chọn học sinh để reset riêng, hoặc reset cả lớp về 0 giây.
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedBreakStudentIds.length > 0 && (
                    <button
                      type="button"
                      data-testid="reset-selected-break-btn"
                      disabled={breakResetBusy}
                      onClick={() =>
                        openBreakResetModal({
                          mode: 'selected',
                          studentIds: selectedBreakStudentIds,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>
                        Reset giải lao đã chọn ({selectedBreakStudentIds.length})
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="reset-class-break-btn"
                    disabled={breakResetBusy || selectableBreakStudentIds.length === 0}
                    onClick={() => openBreakResetModal({ mode: 'class' })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset giải lao cả lớp</span>
                  </button>
                </div>
              </div>
            )}

            <div
              id="class-tasks-completion-panel"
              className="overflow-x-auto overflow-y-auto max-h-[440px]"
            >
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 z-10 bg-white dark:bg-slate-900">
                  <tr className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    {canEdit && (
                      <th className="py-2 pr-3 w-8 font-medium">
                        <input
                          type="checkbox"
                          data-testid="select-all-break-students-checkbox"
                          aria-label="Chọn tất cả học sinh để reset giờ giải lao"
                          disabled={loading || selectableBreakStudentIds.length === 0}
                          checked={breakSelectionState.allVisibleSelected}
                          ref={(el) => {
                            if (el) {
                              el.indeterminate =
                                breakSelectionState.someVisibleSelected;
                            }
                          }}
                          onChange={() =>
                            setSelectedBreakStudentIds((prev) =>
                              toggleSelectAllVisibleStudents(
                                prev,
                                selectableBreakStudentIds
                              )
                            )
                          }
                          className="rounded border-slate-300 dark:border-slate-600 text-blue-600 cursor-pointer disabled:opacity-40"
                        />
                      </th>
                    )}
                    <th className="py-2 pr-4 font-medium">Mã HS</th>
                    <th className="py-2 pr-4 font-medium">Họ và tên</th>
                    <th className="py-2 pr-4 font-medium">Tiến độ nhiệm vụ</th>
                    <th className="py-2 pr-4 font-medium">Điểm cao nhất</th>
                    <th className="py-2 font-medium text-right">Khu vực Giải lao</th>
                  </tr>
                </thead>
                {loading ? (
                  <TableSkeletonRows
                    rows={6}
                    ariaLabel="Đang tải tiến độ hoàn thành nhiệm vụ của học sinh..."
                    columns={[
                      ...(canEdit
                        ? [{ variant: 'mono' as const, widths: ['w-4'], cellClassName: 'py-2 pr-3' }]
                        : []),
                      { variant: 'mono', widths: ['w-16', 'w-20'], cellClassName: 'py-2 pr-4' },
                      { variant: 'text', widths: ['w-36', 'w-44', 'w-32'], cellClassName: 'py-2 pr-4' },
                      { variant: 'mono', widths: ['w-24', 'w-28'], cellClassName: 'py-2 pr-4' },
                      { variant: 'mono', widths: ['w-16', 'w-20'], cellClassName: 'py-2 pr-4' },
                      { variant: 'text', align: 'right', widths: ['w-24', 'w-28'], cellClassName: 'py-2 text-right' },
                    ]}
                  />
                ) : (
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {classStudents.map((st) => {
                      const completedTasks = draft.tasks.filter(
                        (t) => evaluateTaskCompletion(db.submissions, st.id, t).completed
                      ).length;
                      const breakState = breakStateByStudent.get(st.id);
                      const breakInfo = getStudentBreakDisplayInfo({
                        student: st,
                        tasks: draft.tasks,
                        submissions: db.submissions,
                        breakState,
                        breakRewardMinutes: draft.breakRewardMinutes,
                        nowMs: authoritativeNowMs,
                      });
                      const bestScore = db.submissions
                        .filter((s) => s.studentId === st.id)
                        .reduce((max, s) => Math.max(max, s.score), 0);
                      const isDemo = Boolean(st.alwaysBreakReady);
                      const isChecked =
                        !isDemo && selectedBreakStudentIds.includes(st.id);

                      return (
                        <tr key={st.id} className="h-11">
                          {canEdit && (
                            <td className="py-2 pr-3">
                              <input
                                type="checkbox"
                                data-testid={`select-break-student-${st.id}`}
                                aria-label={`Chọn học sinh ${st.fullName} để reset giờ giải lao`}
                                disabled={isDemo || breakResetBusy}
                                title={
                                  isDemo
                                    ? 'Tài khoản Demo luôn mở giải lao'
                                    : `Chọn ${st.fullName}`
                                }
                                checked={isChecked}
                                onChange={() =>
                                  setSelectedBreakStudentIds((prev) =>
                                    toggleStudentSelection(prev, st.id)
                                  )
                                }
                                className="rounded border-slate-300 dark:border-slate-600 text-blue-600 cursor-pointer disabled:opacity-40"
                              />
                            </td>
                          )}
                          <td className="py-2 pr-4 font-mono text-xs text-slate-500">
                            {st.studentCode}
                          </td>
                          <td className="py-2 pr-4 font-medium">{st.fullName}</td>
                          <td className="py-2 pr-4 font-mono text-xs tabular-nums">
                            {completedTasks}/{draft.tasks.length} nhiệm vụ
                          </td>
                          <td className="py-2 pr-4 font-mono text-xs tabular-nums">
                            {bestScore > 0 ? `${bestScore} điểm` : '—'}
                          </td>
                          <td
                            className="py-2 text-right text-xs"
                            data-testid={`student-break-status-${st.id}`}
                          >
                            {breakInfo.mode === 'demo' ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                Luôn mở (Demo)
                              </span>
                            ) : breakInfo.mode === 'active' ? (
                              <div className="inline-flex items-center justify-end gap-2">
                                <span className="text-emerald-700 dark:text-emerald-400 font-medium tabular-nums">
                                  Đang mở ({formatDuration(breakInfo.remainingSeconds)})
                                </span>
                                {canEdit && (
                                  <button
                                    type="button"
                                    data-testid={`reset-student-break-btn-${st.id}`}
                                    aria-label={`Reset giờ giải lao của ${st.fullName} về 0`}
                                    disabled={breakResetBusy}
                                    onClick={() =>
                                      openBreakResetModal({
                                        mode: 'single',
                                        studentIds: [st.id],
                                        studentName: st.fullName,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 disabled:opacity-40 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Reset 0s</span>
                                  </button>
                                )}
                              </div>
                            ) : breakInfo.mode === 'expired' ? (
                              <span className="text-amber-700 dark:text-amber-400 font-medium">
                                Đã hết giờ giải lao
                              </span>
                            ) : (
                              <span className="text-slate-500 dark:text-slate-400">
                                Đang khóa
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {classStudents.length === 0 && (
                      <tr>
                        <td
                          colSpan={canEdit ? 6 : 5}
                          className="py-8 text-center text-sm text-slate-500"
                        >
                          Lớp này chưa có học sinh nào.
                        </td>
                      </tr>
                    )}
                  </tbody>
                )}
              </table>
            </div>
          </>
        )}
      </section>

      {/* Class Submission Details (moved from ReportsView) */}
      <section
        data-testid="class-tasks-submissions-section"
        className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 ${
          submissionsExpanded ? 'space-y-4' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {submissionViewMode === 'best_per_task'
                ? `Điểm cao nhất theo Nhiệm vụ (${bestTaskSubmissions.length})`
                : `Chi tiết Lịch sử Nộp bài (${
                    hasActiveSubmissionFilters
                      ? `${classSubmissions.length}/${allClassSubmissionsCount}`
                      : classSubmissions.length
                  })`}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {submissionViewMode === 'best_per_task'
                ? 'Lấy điểm cao nhất mỗi học sinh đạt được với từng nhiệm vụ (học sinh chưa làm vẫn hiển thị là Chưa làm).'
                : 'Lọc theo học sinh, nhiệm vụ, ngày nộp, trạng thái đạt điểm sàn và xuất Excel theo sĩ số lớp.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit &&
              submissionViewMode === 'attempts' &&
              selectedSubmissionsForDelete.length > 0 && (
                <button
                  type="button"
                  data-testid="batch-delete-submissions-btn"
                  disabled={submissionDeleteBusy}
                  onClick={() =>
                    openSubmissionDeleteModal({
                      mode: 'batch',
                      submissions: selectedSubmissionsForDelete,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    Xóa đã chọn ({selectedSubmissionsForDelete.length})
                  </span>
                </button>
              )}

            <button
              type="button"
              data-testid="export-submissions-excel-btn"
              onClick={handleExportSubmissionsExcel}
              disabled={
                !effectiveClassId ||
                (classStudents.length === 0 && classSubmissions.length === 0)
              }
              title={
                submissionViewMode === 'best_per_task'
                  ? 'Xuất Excel bảng điểm cao nhất theo từng nhiệm vụ (bao gồm học sinh chưa làm)'
                  : 'Xuất Excel theo danh sách học sinh của lớp (bao gồm học sinh chưa làm bài)'
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Xuất Excel</span>
            </button>

            <button
              type="button"
              data-testid="toggle-submissions-section-btn"
              aria-expanded={submissionsExpanded}
              aria-controls="class-tasks-submissions-panel"
              onClick={() => setSubmissionsExpanded((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {submissionsExpanded ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Thu gọn</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>Mở rộng</span>
                </>
              )}
            </button>
          </div>
        </div>

        {submissionsExpanded && (
          <>
            {/* Multi-criteria Filter Toolbar */}
            <div
              data-testid="submissions-filter-bar"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40"
            >
              <div className="sm:col-span-2 lg:col-span-12 flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80 dark:border-slate-700/70">
                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900/80">
                  <button
                    type="button"
                    data-testid="submissions-view-mode-attempts"
                    onClick={() => {
                      setSubmissionViewMode('attempts');
                      if (submissionBestStatusFilter === 'unattempted') {
                        setSubmissionBestStatusFilter('all');
                        setSubmissionStatusFilter('all');
                      }
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      submissionViewMode === 'attempts'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Tất cả lượt nộp
                  </button>
                  <button
                    type="button"
                    data-testid="submissions-view-mode-best"
                    onClick={() => setSubmissionViewMode('best_per_task')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      submissionViewMode === 'best_per_task'
                        ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Điểm cao nhất theo nhiệm vụ
                  </button>
                </div>

                <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900/80">
                  {[
                    {
                      id: 'all' as BestTaskSubmissionStatusFilter,
                      label:
                        submissionViewMode === 'best_per_task'
                          ? 'Tất cả'
                          : 'Tất cả lượt',
                    },
                    {
                      id: 'pass' as BestTaskSubmissionStatusFilter,
                      label: 'Đạt điểm sàn',
                    },
                    {
                      id: 'fail' as BestTaskSubmissionStatusFilter,
                      label: 'Chưa đạt',
                    },
                    ...(submissionViewMode === 'best_per_task'
                      ? [
                          {
                            id: 'unattempted' as BestTaskSubmissionStatusFilter,
                            label: 'Chưa làm',
                          },
                        ]
                      : []),
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      data-testid={`submissions-status-tab-${tab.id}`}
                      onClick={() => handleSelectSubmissionStatus(tab.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        activeStatusValue === tab.id
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="lg:col-span-4 relative">
                <label htmlFor="submissions-search-input" className="sr-only">
                  Tìm kiếm học sinh hoặc nhiệm vụ
                </label>
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="submissions-search-input"
                  data-testid="submissions-search-input"
                  type="search"
                  value={submissionSearchQuery}
                  onChange={(e) => setSubmissionSearchQuery(e.target.value)}
                  placeholder="Tìm tên, mã HS hoặc nhiệm vụ..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400"
                />
              </div>

              <div className="lg:col-span-3">
                <label htmlFor="submissions-student-filter" className="sr-only">
                  Lọc theo học sinh
                </label>
                <select
                  id="submissions-student-filter"
                  data-testid="submissions-student-filter"
                  value={submissionStudentFilter}
                  onChange={(e) => setSubmissionStudentFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                >
                  <option value="all">
                    Tất cả học sinh ({sortedClassStudentsForFilter.length})
                  </option>
                  {sortedClassStudentsForFilter.map((st) => {
                    const cleanName = resolveStudentNameParts(st).fullName;
                    const showCode =
                      st.studentCode &&
                      st.studentCode.trim().toLowerCase() !==
                        cleanName.trim().toLowerCase();
                    return (
                      <option key={st.id} value={st.id}>
                        {showCode ? `${st.studentCode} — ${cleanName}` : cleanName}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="lg:col-span-3">
                <label htmlFor="submissions-task-filter" className="sr-only">
                  Lọc theo nhiệm vụ
                </label>
                <select
                  id="submissions-task-filter"
                  data-testid="submissions-task-filter"
                  value={submissionTaskFilter}
                  onChange={(e) => setSubmissionTaskFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                >
                  <option value="all">
                    Tất cả nhiệm vụ ({submissionTaskOptions.length})
                  </option>
                  {submissionTaskOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {activeTaskIdSet.has(t.id) ? t.title : `${t.title} (đã xóa)`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2 flex items-center gap-1.5">
                <label htmlFor="submissions-sort-select" className="sr-only">
                  Sắp xếp danh sách nộp bài
                </label>
                <select
                  id="submissions-sort-select"
                  data-testid="submissions-sort-select"
                  value={submissionSortBy}
                  onChange={(e) =>
                    setSubmissionSortBy(e.target.value as SubmissionSortBy)
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                >
                  <option value="newest">Mới nhất</option>
                  <option value="name_asc">Tên A → Z</option>
                  <option value="name_desc">Tên Z → A</option>
                  <option value="score_desc">Điểm cao → thấp</option>
                  <option value="score_asc">Điểm thấp → cao</option>
                  <option value="duration_asc">Nhanh nhất</option>
                </select>

                {hasActiveSubmissionFilters && (
                  <button
                    type="button"
                    data-testid="submissions-reset-filters-btn"
                    title="Đặt lại bộ lọc"
                    aria-label="Xóa bộ lọc lịch sử nộp bài"
                    onClick={resetSubmissionFilters}
                    className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="sm:col-span-2 lg:col-span-12 flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-700/70">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 mr-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span>Ngày nộp:</span>
                </span>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <span>Từ</span>
                  <input
                    id="submissions-date-from"
                    data-testid="submissions-date-from"
                    aria-label="Lọc từ ngày nộp"
                    type="date"
                    value={submissionDateFrom}
                    max={submissionDateTo || undefined}
                    onChange={(e) => setSubmissionDateFrom(e.target.value)}
                    className="px-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <span>Đến</span>
                  <input
                    id="submissions-date-to"
                    data-testid="submissions-date-to"
                    aria-label="Lọc đến ngày nộp"
                    type="date"
                    value={submissionDateTo}
                    min={submissionDateFrom || undefined}
                    onChange={(e) => setSubmissionDateTo(e.target.value)}
                    className="px-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                  />
                </label>
                {todayDateKey && (
                  <button
                    type="button"
                    data-testid="submissions-date-today-btn"
                    onClick={() => {
                      const isToday =
                        submissionDateFrom === todayDateKey &&
                        submissionDateTo === todayDateKey;
                      if (isToday) {
                        setSubmissionDateFrom('');
                        setSubmissionDateTo('');
                      } else {
                        setSubmissionDateFrom(todayDateKey);
                        setSubmissionDateTo(todayDateKey);
                      }
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                      submissionDateFrom === todayDateKey &&
                      submissionDateTo === todayDateKey
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    Hôm nay
                  </button>
                )}
                {(submissionDateFrom || submissionDateTo) && (
                  <button
                    type="button"
                    data-testid="submissions-date-clear-btn"
                    onClick={() => {
                      setSubmissionDateFrom('');
                      setSubmissionDateTo('');
                    }}
                    className="px-2 py-1 text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Xóa ngày
                  </button>
                )}
              </div>
            </div>

            {/* Filtered Result Statistics Strip */}
            {submissionViewMode === 'best_per_task' ? (
              <div
                data-testid="submissions-summary-strip"
                className="grid grid-cols-2 lg:grid-cols-4 gap-3"
              >
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 bg-slate-50/40 dark:bg-slate-950/30">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Mức độ tham gia
                  </div>
                  <div className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                    {bestTaskSummary.submittedCount}/{bestTaskSummary.totalRows} đã làm
                    <span className="ml-1.5 text-xs font-normal font-sans text-slate-500 dark:text-slate-400">
                      ({bestTaskSummary.unattemptedCount} chưa làm)
                    </span>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 bg-slate-50/40 dark:bg-slate-950/30">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Đạt điểm sàn (trên tổng sĩ số)
                  </div>
                  <div className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {bestTaskSummary.passRate}%
                    <span className="ml-1.5 text-xs font-normal font-sans text-slate-500 dark:text-slate-400">
                      ({bestTaskSummary.passCount} đạt · {bestTaskSummary.failCount} chưa đạt)
                    </span>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 bg-slate-50/40 dark:bg-slate-950/30">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Điểm cao nhất TB / Đỉnh
                  </div>
                  <div className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                    {bestTaskSummary.submittedCount > 0
                      ? `${bestTaskSummary.avgBestScore} điểm`
                      : '—'}
                    {bestTaskSummary.submittedCount > 0 && (
                      <span className="ml-1.5 text-xs font-normal font-sans text-slate-500 dark:text-slate-400">
                        (Cao nhất: {bestTaskSummary.maxBestScore})
                      </span>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 bg-slate-50/40 dark:bg-slate-950/30">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Thời gian làm trung bình
                  </div>
                  <div className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                    {bestTaskSummary.submittedCount > 0
                      ? formatDuration(bestTaskSummary.avgDurationSeconds)
                      : '—'}
                  </div>
                </div>
              </div>
            ) : (
              <div
                data-testid="submissions-summary-strip"
                className="grid grid-cols-2 lg:grid-cols-4 gap-3"
              >
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 bg-slate-50/40 dark:bg-slate-950/30">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Lượt nộp phù hợp
                  </div>
                  <div className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                    {submissionSummary.totalCount} lượt
                    <span className="ml-1.5 text-xs font-normal font-sans text-slate-500 dark:text-slate-400">
                      ({submissionSummary.uniqueStudentCount} HS)
                    </span>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 bg-slate-50/40 dark:bg-slate-950/30">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Tỷ lệ đạt điểm sàn
                  </div>
                  <div className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {submissionSummary.passRate}%
                    <span className="ml-1.5 text-xs font-normal font-sans text-slate-500 dark:text-slate-400">
                      ({submissionSummary.passCount} đạt · {submissionSummary.failCount} chưa đạt)
                    </span>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 bg-slate-50/40 dark:bg-slate-950/30">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Điểm trung bình / Cao nhất
                  </div>
                  <div className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                    {submissionSummary.avgScore} điểm
                    <span className="ml-1.5 text-xs font-normal font-sans text-slate-500 dark:text-slate-400">
                      (Cao nhất: {submissionSummary.maxScore})
                    </span>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 bg-slate-50/40 dark:bg-slate-950/30">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Thời gian làm trung bình
                  </div>
                  <div className="mt-0.5 text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                    {submissionSummary.totalCount > 0
                      ? formatDuration(submissionSummary.avgDurationSeconds)
                      : '—'}
                  </div>
                </div>
              </div>
            )}

            <div
              id="class-tasks-submissions-panel"
              className="overflow-x-auto overflow-y-auto max-h-[440px]"
            >
              <table className="w-full text-left text-sm whitespace-nowrap">
                <thead className="sticky top-0 z-10 bg-white dark:bg-slate-900">
                  <tr className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    {canEdit && submissionViewMode === 'attempts' && (
                      <th className="py-2 pr-3 w-8 font-medium">
                        <input
                          type="checkbox"
                          data-testid="select-all-submissions-checkbox"
                          aria-label="Chọn tất cả lượt nộp đang hiển thị"
                          disabled={loading || visibleSubmissionIds.length === 0}
                          checked={submissionSelectionState.allVisibleSelected}
                          ref={(el) => {
                            if (el) {
                              el.indeterminate =
                                submissionSelectionState.someVisibleSelected;
                            }
                          }}
                          onChange={() =>
                            setSelectedSubmissionIds((prev) =>
                              toggleSelectAllVisibleIds(prev, visibleSubmissionIds)
                            )
                          }
                          className="rounded border-slate-300 dark:border-slate-600 text-blue-600 cursor-pointer disabled:opacity-40"
                        />
                      </th>
                    )}
                    <th className="py-2 pr-4 font-medium">Học sinh</th>
                    <th className="py-2 pr-4 font-medium">Nhiệm vụ</th>
                    <th className="py-2 pr-4 font-medium text-right">
                      {submissionViewMode === 'best_per_task' ? 'Số lượt' : 'Lần'}
                    </th>
                    <th className="py-2 pr-4 font-medium text-right">Đúng/Tổng</th>
                    <th className="py-2 pr-4 font-medium text-right">
                      {submissionViewMode === 'best_per_task'
                        ? 'Điểm cao nhất'
                        : 'Điểm'}
                    </th>
                    <th className="py-2 pr-4 font-medium text-right">Thời gian</th>
                    <th
                      className="py-2 pr-4 font-medium text-right"
                      data-testid="submissions-col-submitted-at"
                    >
                      Ngày nộp
                    </th>
                    <th
                      className={`py-2 font-medium text-right ${
                        canEdit && submissionViewMode === 'attempts' ? 'pr-4' : ''
                      }`}
                    >
                      Kết quả
                    </th>
                    {canEdit && submissionViewMode === 'attempts' && (
                      <th className="py-2 font-medium text-right w-14">Thao tác</th>
                    )}
                  </tr>
                </thead>
                {loading ? (
                  <TableSkeletonRows
                    rows={6}
                    rowHeightClass="h-10"
                    testId="class-tasks-submissions-skeleton"
                    ariaLabel="Đang tải chi tiết lịch sử nộp bài của lớp..."
                    columns={[
                      ...(canEdit && submissionViewMode === 'attempts'
                        ? [{ variant: 'mono' as const, widths: ['w-4'], cellClassName: 'py-2 pr-3' }]
                        : []),
                      { variant: 'text', widths: ['w-40', 'w-44', 'w-36'], cellClassName: 'py-2 pr-4' },
                      { variant: 'text', widths: ['w-32', 'w-44', 'w-36'], cellClassName: 'py-2 pr-4' },
                      { variant: 'mono', align: 'right', widths: ['w-10', 'w-12'], cellClassName: 'py-2 pr-4' },
                      { variant: 'mono', align: 'right', widths: ['w-12', 'w-14'], cellClassName: 'py-2 pr-4' },
                      { variant: 'mono', align: 'right', widths: ['w-10', 'w-12'], cellClassName: 'py-2 pr-4' },
                      { variant: 'mono', align: 'right', widths: ['w-14', 'w-16'], cellClassName: 'py-2 pr-4' },
                      { variant: 'mono', align: 'right', widths: ['w-28', 'w-32'], cellClassName: 'py-2 pr-4' },
                      {
                        variant: 'text',
                        align: 'right',
                        widths: ['w-20', 'w-24'],
                        cellClassName:
                          canEdit && submissionViewMode === 'attempts' ? 'py-2 pr-4' : 'py-2',
                      },
                      ...(canEdit && submissionViewMode === 'attempts'
                        ? [{ variant: 'mono' as const, align: 'right' as const, widths: ['w-7'], cellClassName: 'py-2 text-right' }]
                        : []),
                    ]}
                  />
                ) : submissionViewMode === 'best_per_task' ? (
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {bestTaskSubmissions.map((r) => (
                      <tr
                        key={r.key}
                        data-testid="submission-best-row"
                        className="h-10"
                      >
                        <td className="py-2 pr-4">
                          <span className="font-medium">{r.studentName}</span>
                          {r.studentCode &&
                            r.studentCode.trim().toLowerCase() !==
                              r.studentName.trim().toLowerCase() && (
                              <span className="text-xs text-slate-400 ml-1.5 font-mono">
                                {r.studentCode}
                              </span>
                            )}
                        </td>
                        <td className="py-2 pr-4 text-xs text-slate-600 dark:text-slate-300">
                          <span>{r.taskTitle}</span>
                          {r.isDeletedTask && (
                            <span className="ml-1.5 inline-block px-1.5 py-0.5 text-[10px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                              Đã xóa
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-4 font-mono text-xs tabular-nums text-right text-slate-600 dark:text-slate-300">
                          {r.hasSubmitted ? `${r.attemptCount} lượt` : '0'}
                        </td>
                        <td className="py-2 pr-4 font-mono text-xs tabular-nums text-right">
                          {r.hasSubmitted &&
                          r.correctCount !== null &&
                          r.totalCount !== null
                            ? `${r.correctCount}/${r.totalCount}`
                            : '—'}
                        </td>
                        <td className="py-2 pr-4 font-mono font-semibold tabular-nums text-right">
                          {r.hasSubmitted && r.score !== null ? (
                            r.score
                          ) : (
                            <span className="font-normal text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2 pr-4 font-mono text-xs tabular-nums text-right text-slate-500">
                          {r.hasSubmitted && r.durationSeconds !== null
                            ? formatDuration(r.durationSeconds)
                            : '—'}
                        </td>
                        <td
                          data-testid="submission-completed-at"
                          title={r.completedAt ?? undefined}
                          className="py-2 pr-4 font-mono text-xs tabular-nums text-right text-slate-600 dark:text-slate-300"
                        >
                          {r.hasSubmitted && r.completedAt
                            ? formatSubmissionDateTime(r.completedAt)
                            : '—'}
                        </td>
                        <td className="py-2 text-right text-xs font-medium">
                          {r.status === 'pass' ? (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              Đạt (≥{r.minScore})
                            </span>
                          ) : r.status === 'fail' ? (
                            <span className="text-red-600 dark:text-red-400">
                              Chưa đạt ({r.minScore})
                            </span>
                          ) : (
                            <span
                              data-testid="submission-unattempted-badge"
                              className="text-slate-500 dark:text-slate-400"
                            >
                              Chưa làm
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {bestTaskSubmissions.length === 0 && (
                      <tr>
                        <td
                          colSpan={8}
                          className="py-8 text-center text-sm text-slate-500"
                        >
                          {submissionTaskOptions.length === 0
                            ? 'Lớp này chưa có nhiệm vụ nào để tổng hợp điểm cao nhất.'
                            : 'Chưa có học sinh nào khớp bộ lọc đang chọn.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                ) : (
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {classSubmissions.map((s) => {
                      const isDeletedTask = !activeTaskIdSet.has(s.taskId);
                      const studentRecord = classStudentById.get(s.studentId);
                      const displayStudentName =
                        (studentRecord
                          ? resolveStudentNameParts(studentRecord).fullName
                          : resolveStudentNameParts({ fullName: s.studentName })
                              .fullName) || s.studentName;
                      const displayStudentCode = (
                        studentRecord?.studentCode ||
                        s.studentCode ||
                        ''
                      ).trim();
                      const isSelected = selectedSubmissionIds.includes(s.id);
                      return (
                        <tr
                          key={s.id}
                          data-testid="submission-attempt-row"
                          className={`h-10 ${
                            isSelected ? 'bg-red-50/40 dark:bg-red-950/15' : ''
                          }`}
                        >
                          {canEdit && (
                            <td className="py-2 pr-3">
                              <input
                                type="checkbox"
                                data-testid="submission-select-checkbox"
                                aria-label={`Chọn lượt nộp của ${displayStudentName} - ${s.taskTitle}`}
                                checked={isSelected}
                                onChange={() =>
                                  setSelectedSubmissionIds((prev) =>
                                    toggleStudentSelection(prev, s.id)
                                  )
                                }
                                className="rounded border-slate-300 dark:border-slate-600 text-blue-600 cursor-pointer"
                              />
                            </td>
                          )}
                          <td className="py-2 pr-4">
                            <span className="font-medium">
                              {displayStudentName}
                            </span>
                            {displayStudentCode &&
                              displayStudentCode.toLowerCase() !==
                                displayStudentName.trim().toLowerCase() && (
                                <span className="text-xs text-slate-400 ml-1.5 font-mono">
                                  {displayStudentCode}
                                </span>
                              )}
                          </td>
                          <td className="py-2 pr-4 text-xs text-slate-600 dark:text-slate-300">
                            <span>{s.taskTitle}</span>
                            {isDeletedTask && (
                              <span className="ml-1.5 inline-block px-1.5 py-0.5 text-[10px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                                Đã xóa
                              </span>
                            )}
                          </td>
                          <td className="py-2 pr-4 font-mono text-xs tabular-nums text-right">
                            {s.attemptNumber}/{s.requiredAttempts}
                          </td>
                          <td className="py-2 pr-4 font-mono text-xs tabular-nums text-right">
                            {s.correctCount}/{s.totalCount}
                          </td>
                          <td className="py-2 pr-4 font-mono font-semibold tabular-nums text-right">
                            {s.score}
                          </td>
                          <td className="py-2 pr-4 font-mono text-xs tabular-nums text-right text-slate-500">
                            {formatDuration(s.durationSeconds)}
                          </td>
                          <td
                            data-testid="submission-completed-at"
                            title={s.completedAt}
                            className="py-2 pr-4 font-mono text-xs tabular-nums text-right text-slate-600 dark:text-slate-300"
                          >
                            {formatSubmissionDateTime(s.completedAt)}
                          </td>
                          <td
                            className={`py-2 text-right text-xs font-medium ${
                              canEdit ? 'pr-4' : ''
                            }`}
                          >
                            {s.metMinScore ? (
                              <span className="text-emerald-700 dark:text-emerald-400">
                                Đạt (≥{s.minScore})
                              </span>
                            ) : (
                              <span className="text-red-600 dark:text-red-400">
                                Chưa đạt ({s.minScore})
                              </span>
                            )}
                          </td>
                          {canEdit && (
                            <td className="py-2 text-right">
                              <button
                                type="button"
                                data-testid="delete-submission-btn"
                                aria-label={`Xóa lượt nộp của ${displayStudentName} - ${s.taskTitle}`}
                                title="Xóa lượt nộp này"
                                disabled={submissionDeleteBusy}
                                onClick={() =>
                                  openSubmissionDeleteModal({
                                    mode: 'single',
                                    submissions: [
                                      { ...s, studentName: displayStudentName },
                                    ],
                                  })
                                }
                                className="inline-flex items-center justify-center p-1.5 rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                    {classSubmissions.length === 0 && (
                      <tr>
                        <td
                          colSpan={canEdit ? 10 : 8}
                          className="py-8 text-center text-sm text-slate-500"
                        >
                          {allClassSubmissionsCount === 0
                            ? 'Lớp này chưa có lượt nộp bài nào.'
                            : 'Chưa có lượt nộp bài nào khớp bộ lọc đang chọn.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                )}
              </table>
            </div>
          </>
        )}
      </section>

      {/* Modal 1: Chỉnh sửa Thông tin chung đợt bài tập */}
      {canEdit && showHeaderModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-header-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
          onClick={() => !saving && setShowHeaderModal(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <h3
                id="task-header-modal-title"
                className="font-display text-base font-semibold text-slate-900 dark:text-white"
              >
                Chỉnh sửa Thông tin chung Đợt bài tập
              </h3>
              <button
                type="button"
                aria-label="Đóng hộp thoại thông tin chung"
                disabled={saving}
                onClick={() => setShowHeaderModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveHeaderModal} className="p-6 space-y-4">
              <div>
                <label htmlFor="assign-title" className="block text-xs font-medium mb-1">
                  Tiêu đề đợt bài tập (hiển thị trên trang chủ học sinh)
                </label>
                <input
                  id="assign-title"
                  type="text"
                  required
                  value={headerForm.assignmentTitle}
                  onChange={(e) =>
                    setHeaderForm({ ...headerForm, assignmentTitle: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="assign-teacher" className="block text-xs font-medium mb-1">
                    Giáo viên giao bài
                  </label>
                  <input
                    id="assign-teacher"
                    type="text"
                    required
                    value={headerForm.teacherName}
                    onChange={(e) =>
                      setHeaderForm({ ...headerForm, teacherName: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label htmlFor="assign-break" className="block text-xs font-medium mb-1">
                    Thưởng Giải lao khi đạt 100% (phút)
                  </label>
                  <input
                    id="assign-break"
                    type="number"
                    min={0}
                    max={120}
                    value={headerForm.breakRewardMinutes}
                    onChange={(e) =>
                      setHeaderForm({
                        ...headerForm,
                        breakRewardMinutes: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setShowHeaderModal(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Đang lưu...' : 'Lưu thông tin'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Thêm / Sửa Nhiệm vụ */}
      {canEdit && showTaskModal && taskForm && (() => {
        const selectedActiveModule = activeModules.find(
          (m) => m.level.toUpperCase() === taskForm.level.toUpperCase()
        );
        const modalCategories = selectedActiveModule
          ? getActiveCategoriesForModuleInTasks(
              selectedActiveModule.code,
              activeParts,
              db.knowledgeCategories
            )
          : [];
        const modalParts = selectedActiveModule
          ? activeParts.filter(
              (p) =>
                p.module === selectedActiveModule.code &&
                p.category === taskForm.category.trim().toUpperCase()
            )
          : [];
        const aggregateCategoryQuestions = selectedActiveModule
          ? getCategoryAggregateQuestionsSorted({
              module: selectedActiveModule.code,
              category: taskForm.category,
              activeParts,
              questions: db.questions,
            })
          : [];

        const isEditing = editingTaskIdx !== null;
        const hasZeroActiveParts = activeParts.length === 0;
        const currentTaskError = findInactiveTaskPartError(
          taskForm,
          knowledgeContext
        );
        const existingTaskSamePart =
          isEditing &&
          draft.tasks[editingTaskIdx] &&
          draft.tasks[editingTaskIdx].level === taskForm.level &&
          draft.tasks[editingTaskIdx].category === taskForm.category &&
          draft.tasks[editingTaskIdx].contentCode === taskForm.contentCode;
        const isEditingLegacyInactive = Boolean(
          existingTaskSamePart && currentTaskError
        );
        const isSelectedCompositeSet = Boolean(
          (selectedSetId &&
            activeQuestionSets.some((qs) => qs.id === selectedSetId) &&
            (taskForm.contentCode.trim().toUpperCase() === 'TỔNG HỢP' ||
              taskForm.contentCode.trim().toUpperCase().endsWith('-NGẪU NHIÊN') ||
              taskForm.contentCode.includes('+'))) ||
            (isEditing &&
              !isEditingLegacyInactive &&
              taskForm.contentCode.includes('+'))
        );
        const hasCategoryAggregateOption =
          modalParts.length > 0 && !isSelectedCompositeSet;
        const isCategoryAggregateSelected =
          hasCategoryAggregateOption &&
          taskForm.contentCode.trim().toUpperCase() === 'TỔNG HỢP';
        const submitDisabled =
          saving || (!isEditing && (hasZeroActiveParts || Boolean(currentTaskError)));

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="task-item-modal-title"
            className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
            onClick={() => {
              if (!saving) {
                setShowTaskModal(false);
                setTaskForm(null);
                setTaskModalError(null);
              }
            }}
          >
            <div
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                <h3
                  id="task-item-modal-title"
                  className="font-display text-base font-semibold text-slate-900 dark:text-white"
                >
                  {editingTaskIdx === null
                    ? 'Thêm Nhiệm vụ mới cho lớp'
                    : `Chỉnh sửa Nhiệm vụ #${editingTaskIdx + 1}`}
                </h3>
                <button
                  type="button"
                  aria-label="Đóng hộp thoại nhiệm vụ"
                  disabled={saving}
                  onClick={() => {
                    setShowTaskModal(false);
                    setTaskForm(null);
                    setTaskModalError(null);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveTaskModal} className="overflow-y-auto p-6 space-y-4">
                {!isEditing && hasZeroActiveParts && (
                  <div
                    data-testid="task-no-active-parts-warning"
                    role="alert"
                    className="flex items-start gap-2.5 p-3.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <div>
                      <p className="font-semibold">
                        Hiện chưa có phần kiến thức nào đang bật (active)
                      </p>
                      <p className="mt-0.5 text-amber-800 dark:text-amber-300">
                        Vui lòng vào Ngân hàng Câu hỏi để bật ít nhất một Mô-đun, Nhóm kiến thức và Phần kiến thức trước khi thêm nhiệm vụ cho học sinh.
                      </p>
                    </div>
                  </div>
                )}

                {isEditingLegacyInactive && (
                  <div
                    data-testid="task-legacy-inactive-notice"
                    className="flex items-start gap-2.5 p-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <div>
                      Phần kiến thức của nhiệm vụ cũ này hiện đang tạm tắt trong Ngân hàng Câu hỏi. Bạn vẫn có thể cập nhật điểm sàn/số lượt hoặc chọn lại một phần kiến thức đang active bên dưới.
                    </div>
                  </div>
                )}

                {taskModalError && (
                  <div
                    data-testid="task-modal-error"
                    role="alert"
                    className="p-3 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300"
                  >
                    {taskModalError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="task-modal-title-input" className="block text-xs font-medium mb-1">
                      Tên nhiệm vụ
                    </label>
                    <input
                      id="task-modal-title-input"
                      type="text"
                      required
                      disabled={!isEditing && hasZeroActiveParts}
                      value={taskForm.title}
                      onChange={(e) => {
                        setTitleTouched(true);
                        setTaskForm({ ...taskForm, title: e.target.value });
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label htmlFor="task-modal-set-select" className="block text-xs font-medium mb-1">
                      Áp nhanh từ Bộ đề (đang active)
                    </label>
                    <select
                      id="task-modal-set-select"
                      disabled={activeQuestionSets.length === 0}
                      value={selectedSetId}
                      onChange={(e) => handleSelectQuestionSetInModal(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
                    >
                      <option value="">
                        {activeQuestionSets.length === 0
                          ? '-- Chưa có bộ đề active --'
                          : '-- Tự chọn theo Phần kiến thức --'}
                      </option>
                      {activeQuestionSets.map((qs) => (
                        <option key={qs.id} value={qs.id}>
                          {qs.title} ({qs.questionIds.length} câu)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="task-modal-mode" className="block text-xs font-medium mb-1">
                        Chế độ làm bài
                      </label>
                      <select
                        id="task-modal-mode"
                        value={taskForm.quizMode}
                        onChange={(e) =>
                          setTaskForm({ ...taskForm, quizMode: e.target.value as QuizMode })
                        }
                        className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="practice">Luyện tập</option>
                        <option value="exam">Thi thử</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="task-modal-level" className="block text-xs font-medium mb-1">
                        Cấp độ
                      </label>
                      <select
                        id="task-modal-level"
                        disabled={!isEditing && hasZeroActiveParts}
                        value={taskForm.level}
                        onChange={(e) =>
                          handleChangeLevelInModal(e.target.value as IC3Level)
                        }
                        className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
                      >
                        {activeModules.length === 0 && !isEditingLegacyInactive && (
                          <option value="">-- Không có --</option>
                        )}
                        {activeModules.map((m) => (
                          <option key={m.code} value={m.level}>
                            {m.level} — {m.title}
                          </option>
                        ))}
                        {isEditingLegacyInactive &&
                          taskForm.level &&
                          !activeModules.some(
                            (m) =>
                              m.level.toUpperCase() === taskForm.level.toUpperCase()
                          ) && (
                            <option value={taskForm.level}>
                              {taskForm.level} (Đang tạm tắt)
                            </option>
                          )}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="task-modal-cat" className="block text-xs font-medium mb-1">
                        Nhóm kiến thức
                      </label>
                      <select
                        id="task-modal-cat"
                        disabled={!isEditing && hasZeroActiveParts}
                        value={taskForm.category}
                        onChange={(e) =>
                          handleChangeCategoryInModal(
                            e.target.value as KnowledgeCategory
                          )
                        }
                        className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
                      >
                        {modalCategories.length === 0 && !isEditingLegacyInactive && (
                          <option value="">-- Không có --</option>
                        )}
                        {modalCategories.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.code} — {c.title}
                          </option>
                        ))}
                        {(isEditingLegacyInactive || isSelectedCompositeSet) &&
                          taskForm.category &&
                          !modalCategories.some(
                            (c) =>
                              c.code.toUpperCase() ===
                              taskForm.category.toUpperCase()
                          ) && (
                            <option value={taskForm.category}>
                              {taskForm.category}{' '}
                              {isSelectedCompositeSet ? '(Theo bộ đề)' : '(Đang tạm tắt)'}
                            </option>
                          )}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="task-modal-code" className="block text-xs font-medium mb-1">
                      Phần kiến thức (đang active)
                    </label>
                    <select
                      id="task-modal-code"
                      data-testid="task-modal-part-select"
                      disabled={!isEditing && hasZeroActiveParts}
                      value={taskForm.contentCode}
                      onChange={(e) => handleChangePartInModal(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
                    >
                      {modalParts.length === 0 &&
                        !isEditingLegacyInactive &&
                        !isSelectedCompositeSet && (
                          <option value="">-- Không có phần active --</option>
                        )}
                      {modalParts.map((p) => {
                        const qCount =
                          partQuestionCounts.get(
                            `${p.module}::${p.category}::${p.code}`
                          ) ?? 0;
                        return (
                          <option key={p.id} value={p.code}>
                            {p.code} — {p.title} ({qCount} câu)
                          </option>
                        );
                      })}
                      {hasCategoryAggregateOption && (
                        <option value="Tổng hợp">
                          Tổng hợp — Toàn bộ phần đang active (
                          {modalParts.map((p) => p.code).join(', ')} ·{' '}
                          {aggregateCategoryQuestions.length} câu)
                        </option>
                      )}
                      {isSelectedCompositeSet &&
                        taskForm.contentCode &&
                        !modalParts.some(
                          (p) =>
                            p.code.toUpperCase() ===
                            taskForm.contentCode.toUpperCase()
                        ) &&
                        !(
                          hasCategoryAggregateOption &&
                          taskForm.contentCode.trim().toUpperCase() === 'TỔNG HỢP'
                        ) && (
                          <option value={taskForm.contentCode}>
                            {taskForm.contentCode} (Theo bộ đề đang chọn)
                          </option>
                        )}
                      {isEditingLegacyInactive &&
                        taskForm.contentCode &&
                        !modalParts.some(
                          (p) =>
                            p.code.toUpperCase() ===
                            taskForm.contentCode.toUpperCase()
                        ) &&
                        !(
                          hasCategoryAggregateOption &&
                          taskForm.contentCode.trim().toUpperCase() === 'TỔNG HỢP'
                        ) && (
                          <option value={taskForm.contentCode}>
                            {taskForm.contentCode} (Đang tạm tắt)
                          </option>
                        )}
                    </select>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Chỉ hiển thị các Mô-đun, Nhóm và Phần kiến thức đang ở trạng thái bật (active) trong Ngân hàng Câu hỏi. Chọn <strong>Tổng hợp</strong> để gộp toàn bộ câu hỏi của các phần đang active trong nhóm.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="task-modal-attempts" className="block text-xs font-medium mb-1">
                      Số lượt yêu cầu
                    </label>
                    <input
                      id="task-modal-attempts"
                      type="number"
                      min={1}
                      max={20}
                      value={taskForm.requiredAttempts}
                      onChange={(e) =>
                        setTaskForm({
                          ...taskForm,
                          requiredAttempts: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label htmlFor="task-modal-score" className="block text-xs font-medium mb-1">
                      Điểm sàn (10đ/câu đúng)
                    </label>
                    <input
                      id="task-modal-score"
                      type="number"
                      min={0}
                      step={10}
                      value={taskForm.minScore}
                      onChange={(e) => {
                        setMinScoreTouched(true);
                        setTaskForm({ ...taskForm, minScore: Number(e.target.value) });
                      }}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label htmlFor="task-modal-minutes" className="block text-xs font-medium mb-1">
                      Dự kiến (phút)
                    </label>
                    <input
                      id="task-modal-minutes"
                      type="number"
                      min={1}
                      max={120}
                      value={taskForm.estimatedMinutes}
                      onChange={(e) =>
                        setTaskForm({
                          ...taskForm,
                          estimatedMinutes: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="task-modal-desc" className="block text-xs font-medium mb-1">
                      Mô tả hướng dẫn
                    </label>
                    <input
                      id="task-modal-desc"
                      type="text"
                      value={taskForm.description}
                      onChange={(e) =>
                        setTaskForm({ ...taskForm, description: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label htmlFor="task-modal-module" className="block text-xs font-medium mb-1">
                      Bộ lọc Mô-đun
                    </label>
                    <select
                      id="task-modal-module"
                      value={taskForm.moduleFilter}
                      onChange={(e) =>
                        setTaskForm({
                          ...taskForm,
                          moduleFilter: e.target.value as 'all' | IC3Module,
                        })
                      }
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="all">Tất cả mô-đun đang active</option>
                      {activeModules.map((m) => (
                        <option key={m.code} value={m.code}>
                          {m.title}
                        </option>
                      ))}
                      {isEditingLegacyInactive &&
                        taskForm.moduleFilter !== 'all' &&
                        !activeModules.some((m) => m.code === taskForm.moduleFilter) && (
                          <option value={taskForm.moduleFilter}>
                            {taskForm.moduleFilter} (Đang tạm tắt)
                          </option>
                        )}
                    </select>
                  </div>
                </div>

                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Số câu hỏi đang gắn với nhiệm vụ:{' '}
                  <strong className="font-mono text-slate-800 dark:text-slate-200">
                    {taskForm.questionIds.length} câu
                  </strong>
                  {' '}· Điểm tối đa:{' '}
                  <strong className="font-mono text-slate-800 dark:text-slate-200">
                    {taskForm.questionIds.length * 10} điểm
                  </strong>
                  {isCategoryAggregateSelected && (
                    <span className="ml-1.5 text-blue-600 dark:text-blue-400">
                      (Tổng hợp từ các phần active: {modalParts.map((p) => p.code).join(', ')})
                    </span>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setShowTaskModal(false);
                      setTaskForm(null);
                      setTaskModalError(null);
                    }}
                    className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={submitDisabled}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  >
                    {saving
                      ? 'Đang lưu...'
                      : editingTaskIdx === null
                        ? 'Thêm & Lưu Nhiệm vụ'
                        : 'Lưu thay đổi'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Modal 3: Xác nhận xóa nhiệm vụ */}
      {canEdit && taskPendingDelete && (() => {
        const linkedSubmissionsCount = db.submissions.filter(
          (s) => s.taskId === taskPendingDelete.task.id
        ).length;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="task-delete-modal-title"
            data-testid="delete-task-modal"
            className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
            onClick={() => {
              if (!saving) {
                setTaskPendingDelete(null);
                setDeleteTaskError(null);
              }
            }}
          >
            <div
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md shadow-xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                <h3
                  id="task-delete-modal-title"
                  className="font-display text-base font-semibold text-slate-900 dark:text-white"
                >
                  Xác nhận xóa nhiệm vụ
                </h3>
                <button
                  type="button"
                  aria-label="Đóng hộp thoại xác nhận xóa"
                  disabled={saving}
                  onClick={() => {
                    setTaskPendingDelete(null);
                    setDeleteTaskError(null);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-4 text-sm">
                <p className="text-slate-700 dark:text-slate-300">
                  Bạn có chắc chắn muốn xóa{' '}
                  <strong className="text-slate-900 dark:text-white">
                    Nhiệm vụ #{taskPendingDelete.index + 1}: {taskPendingDelete.task.title}
                  </strong>
                  ?
                </p>

                {linkedSubmissionsCount > 0 && (
                  <div className="flex items-start gap-2.5 p-3 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-xs text-blue-900 dark:text-blue-200">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                    <div>
                      Nhiệm vụ này hiện có{' '}
                      <strong className="font-mono">{linkedSubmissionsCount}</strong>{' '}
                      lượt nộp bài của học sinh. Khi xóa nhiệm vụ, lịch sử làm bài và điểm số của học sinh vẫn được{' '}
                      <strong>lưu giữ nguyên</strong> để phục vụ xếp hạng và theo dõi tiến độ.
                    </div>
                  </div>
                )}

                {deleteTaskError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300"
                  >
                    {deleteTaskError}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setTaskPendingDelete(null);
                      setDeleteTaskError(null);
                    }}
                    className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    data-testid="confirm-delete-task-btn"
                    disabled={saving}
                    onClick={() => void confirmRemoveTask()}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                  >
                    {saving ? 'Đang xóa...' : 'Xóa nhiệm vụ'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
      {/* Modal 4: Xác nhận reset thời gian giải lao về 0 */}
      {canEdit && breakResetModal && (() => {
        const targetIdSet =
          breakResetModal.mode === 'class'
            ? null
            : new Set(breakResetModal.studentIds ?? []);
        const targetStudents = classStudents.filter(
          (st) => !st.alwaysBreakReady && (!targetIdSet || targetIdSet.has(st.id))
        );
        const activeTargetCount = targetStudents.filter((st) => {
          const info = getStudentBreakDisplayInfo({
            student: st,
            tasks: draft.tasks,
            submissions: db.submissions,
            breakState: breakStateByStudent.get(st.id),
            breakRewardMinutes: draft.breakRewardMinutes,
            nowMs: authoritativeNowMs,
          });
          return info.mode === 'active' && info.remainingSeconds > 0;
        }).length;
        const demoInClassCount =
          breakResetModal.mode === 'class'
            ? classStudents.filter((st) => st.alwaysBreakReady).length
            : 0;
        const activeClassName =
          scopedClasses.find((c) => c.id === effectiveClassId)?.name ?? '';

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="break-reset-modal-title"
            data-testid="reset-break-confirm-modal"
            className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
            onClick={() => {
              if (!breakResetBusy) {
                setBreakResetModal(null);
                setBreakResetError(null);
              }
            }}
          >
            <div
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md shadow-xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                <h3
                  id="break-reset-modal-title"
                  className="font-display text-base font-semibold text-slate-900 dark:text-white"
                >
                  Xác nhận reset giờ giải lao về 0
                </h3>
                <button
                  type="button"
                  aria-label="Đóng hộp thoại reset giờ giải lao"
                  disabled={breakResetBusy}
                  onClick={() => {
                    setBreakResetModal(null);
                    setBreakResetError(null);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-4 text-sm">
                <p className="text-slate-700 dark:text-slate-300">
                  {breakResetModal.mode === 'class' ? (
                    <>
                      Bạn có chắc chắn muốn reset thời gian giải lao của{' '}
                      <strong className="text-slate-900 dark:text-white">
                        toàn bộ lớp {activeClassName}
                      </strong>{' '}
                      về <strong className="font-mono">0 giây</strong>?
                    </>
                  ) : breakResetModal.mode === 'single' ? (
                    <>
                      Bạn có chắc chắn muốn reset thời gian giải lao của học sinh{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {breakResetModal.studentName}
                      </strong>{' '}
                      về <strong className="font-mono">0 giây</strong>?
                    </>
                  ) : (
                    <>
                      Bạn có chắc chắn muốn reset thời gian giải lao của{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {targetStudents.length} học sinh đã chọn
                      </strong>{' '}
                      về <strong className="font-mono">0 giây</strong>?
                    </>
                  )}
                </p>

                <div className="flex items-start gap-2.5 p-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div className="space-y-1">
                    <div>
                      Hiện có{' '}
                      <strong className="font-mono">{activeTargetCount}</strong>{' '}
                      học sinh trong phạm vi chọn đang mở giờ giải lao. Sau khi reset, khu vực giải lao của các em sẽ chuyển ngay sang hết giờ và không thể tự mở lại bằng cách nộp lại bài cũ.
                    </div>
                    {demoInClassCount > 0 && (
                      <div className="text-amber-800 dark:text-amber-300">
                        Lưu ý: {demoInClassCount} tài khoản Demo giữ nguyên trạng thái luôn mở.
                      </div>
                    )}
                  </div>
                </div>

                {breakResetError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300"
                  >
                    {breakResetError}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={breakResetBusy}
                    onClick={() => {
                      setBreakResetModal(null);
                      setBreakResetError(null);
                    }}
                    className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    data-testid="confirm-reset-break-btn"
                    disabled={breakResetBusy}
                    onClick={() => void confirmResetBreakTimes()}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
                  >
                    {breakResetBusy ? 'Đang reset...' : 'Xác nhận Reset về 0'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal 5: Xác nhận xóa lịch sử nộp bài */}
      {canEdit && submissionDeleteModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="submission-delete-modal-title"
          data-testid="delete-submission-confirm-modal"
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
          onClick={() => {
            if (!submissionDeleteBusy) {
              setSubmissionDeleteModal(null);
              setSubmissionDeleteError(null);
            }
          }}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <h3
                id="submission-delete-modal-title"
                className="font-display text-base font-semibold text-slate-900 dark:text-white"
              >
                Xác nhận xóa lịch sử nộp bài
              </h3>
              <button
                type="button"
                aria-label="Đóng hộp thoại xác nhận xóa lịch sử nộp bài"
                disabled={submissionDeleteBusy}
                onClick={() => {
                  setSubmissionDeleteModal(null);
                  setSubmissionDeleteError(null);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm">
              {submissionDeleteModal.mode === 'single' &&
              submissionDeleteModal.submissions[0] ? (
                <div className="space-y-2">
                  <p className="text-slate-700 dark:text-slate-300">
                    Bạn có chắc chắn muốn xóa lượt nộp bài của{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {submissionDeleteModal.submissions[0].studentName}
                    </strong>
                    ?
                  </p>
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 text-xs space-y-1 text-slate-600 dark:text-slate-300">
                    <div>
                      Nhiệm vụ:{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {submissionDeleteModal.submissions[0].taskTitle}
                      </strong>
                    </div>
                    <div className="font-mono">
                      Điểm: {submissionDeleteModal.submissions[0].score} (
                      {submissionDeleteModal.submissions[0].correctCount}/
                      {submissionDeleteModal.submissions[0].totalCount}) · Ngày nộp:{' '}
                      {formatSubmissionDateTime(
                        submissionDeleteModal.submissions[0].completedAt
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-slate-700 dark:text-slate-300">
                    Bạn có chắc chắn muốn xóa{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {submissionDeleteModal.submissions.length} lượt nộp bài đã chọn
                    </strong>
                    ?
                  </p>
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 text-xs space-y-1 text-slate-600 dark:text-slate-300 max-h-36 overflow-y-auto">
                    {submissionDeleteModal.submissions.slice(0, 5).map((sub) => {
                      const stRec = classStudentById.get(sub.studentId);
                      const cleanName =
                        (stRec
                          ? resolveStudentNameParts(stRec).fullName
                          : resolveStudentNameParts({ fullName: sub.studentName })
                              .fullName) || sub.studentName;
                      return (
                        <div key={sub.id} className="truncate">
                          • <strong className="text-slate-900 dark:text-white">{cleanName}</strong> — {sub.taskTitle} ({sub.score} điểm)
                        </div>
                      );
                    })}
                    {submissionDeleteModal.submissions.length > 5 && (
                      <div className="text-slate-500 dark:text-slate-400">
                        ... và {submissionDeleteModal.submissions.length - 5} lượt khác
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-start gap-2.5 p-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div>
                  Hành động này sẽ xóa vĩnh viễn các lượt nộp đã chọn khỏi lịch sử và bảng tổng hợp điểm cao nhất. Không thể hoàn tác.
                </div>
              </div>

              {submissionDeleteError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300"
                >
                  {submissionDeleteError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={submissionDeleteBusy}
                  onClick={() => {
                    setSubmissionDeleteModal(null);
                    setSubmissionDeleteError(null);
                  }}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  data-testid="confirm-delete-submission-btn"
                  disabled={submissionDeleteBusy}
                  onClick={() => void confirmDeleteSubmissions()}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                >
                  {submissionDeleteBusy
                    ? 'Đang xóa...'
                    : submissionDeleteModal.mode === 'single'
                      ? 'Xóa lượt nộp'
                      : `Xóa ${submissionDeleteModal.submissions.length} lượt nộp`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
