import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AdminDatabase,
  ClassTaskConfig,
  ClassTaskItem,
  IC3Level,
  IC3Module,
  KnowledgeCategory,
  QuizMode,
} from '../types/ic3';
import { api, type SafeTeacher } from '../utils/api';
import {
  evaluateTaskCompletion,
  filterClassTaskSubmissions,
  findInactiveTaskPartError,
  formatDuration,
  getActiveCategoriesForModuleInTasks,
  getActiveKnowledgePartsForTasks,
  getActiveModulesForTasks,
  getActiveQuestionSetsForTasks,
  getCategoryAggregateQuestionsSorted,
  getPartQuestionsSorted,
  isStudentBreakUnlocked,
  suggestDefaultMinScore,
  type SubmissionStatusFilter,
} from '../utils/ic3Rules';
import { ListSkeleton, TableSkeletonRows } from './TableSkeleton';

interface ClassTasksViewProps {
  db: Omit<AdminDatabase, 'teachers'>;
  currentTeacher: SafeTeacher;
  loading?: boolean;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const ClassTasksView: React.FC<ClassTasksViewProps> = ({
  db,
  currentTeacher,
  loading = false,
  onRefresh,
  onNotify,
}) => {
  const scopedClasses = db.classes;

  const [selectedClassId, setSelectedClassId] = useState(
    scopedClasses[0]?.id ?? ''
  );

  const effectiveClassId = scopedClasses.some((c) => c.id === selectedClassId)
    ? selectedClassId
    : scopedClasses[0]?.id ?? '';

  const schoolMap = new Map(db.schools.map((s) => [s.id, s.name]));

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

  useEffect(() => {
    setDraft(buildDraft(effectiveClassId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveClassId, db.classTaskConfigs]);

  const [submissionStatusFilter, setSubmissionStatusFilter] =
    useState<SubmissionStatusFilter>('all');
  const [completionExpanded, setCompletionExpanded] = useState(true);
  const [submissionsExpanded, setSubmissionsExpanded] = useState(true);

  const classStudents = useMemo(
    () => db.students.filter((s) => s.classId === effectiveClassId),
    [db.students, effectiveClassId]
  );

  const unlockedStudentCount = useMemo(
    () =>
      classStudents.filter(
        (st) =>
          st.alwaysBreakReady ||
          isStudentBreakUnlocked(draft.tasks, db.submissions, st.id)
      ).length,
    [classStudents, draft.tasks, db.submissions]
  );

  const classSubmissions = useMemo(
    () =>
      filterClassTaskSubmissions(
        db.submissions,
        effectiveClassId,
        submissionStatusFilter
      ),
    [db.submissions, effectiveClassId, submissionStatusFilter]
  );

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
    setHeaderForm({
      assignmentTitle: draft.assignmentTitle,
      teacherName: draft.teacherName,
      breakRewardMinutes: draft.breakRewardMinutes,
    });
    setShowHeaderModal(true);
  }

  async function handleSaveHeaderModal(e: React.FormEvent) {
    e.preventDefault();
    if (!effectiveClassId) return;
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
      initialTitle = defaultSet.title;
      initialLevel = defaultSet.level ?? matchedMod?.level ?? initialLevel;
      initialCategory = defaultSet.category ?? initialCategory;
      initialCode = defaultSet.contentCode ?? initialCode;
      initialModuleFilter =
        initialCode.toUpperCase() === 'TỔNG HỢP'
          ? 'all'
          : matchedMod?.code ?? initialModuleFilter;
      initialQuestionIds = [...defaultSet.questionIds];
    } else if (firstPart) {
      initialTitle = `${firstPart.level} — ${firstPart.title} (${firstPart.code})`;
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
        currentCodeUpper.endsWith('-NGẪU NHIÊN')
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
      title: set.title,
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
          ? `${nextMod.level} — ${nextPart.title} (${nextPart.code})`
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
          ? `${currentMod.level} — ${nextPart.title} (${nextPart.code})`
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
          ? `${currentMod.level} — Tổng hợp ${catRec?.title || cleanCat} (${aggQuestions.length} câu)`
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
        ? `${currentMod.level} — ${nextPart.title} (${nextPart.code})`
        : taskForm.title,
    });
  }

  async function handleSaveTaskModal(e: React.FormEvent) {
    e.preventDefault();
    if (!effectiveClassId || !taskForm) return;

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

  function moveTask(idx: number, dir: -1 | 1) {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= draft.tasks.length) return;
    const next = [...draft.tasks];
    [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
    setDraft((prev) => ({
      ...prev,
      tasks: next.map((t, i) => ({ ...t, orderIndex: i + 1 })),
    }));
  }

  function removeTask(idx: number) {
    setDraft((prev) => ({
      ...prev,
      tasks: prev.tasks
        .filter((_, i) => i !== idx)
        .map((t, i) => ({ ...t, orderIndex: i + 1 })),
    }));
  }

  async function handleSaveAll() {
    if (!effectiveClassId) return;
    setSaving(true);
    try {
      await api.saveClassTaskConfig(effectiveClassId, draft);
      await onRefresh();
      onNotify('Đã lưu cấu hình Bài tập và Phần thưởng Giải lao cho lớp.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Lỗi lưu bài tập.', true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Class Selector + Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <label htmlFor="task-class-select" className="text-sm font-medium">
            Chọn lớp giao bài:
          </label>
          <select
            id="task-class-select"
            value={effectiveClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium"
          >
            {scopedClasses.map((c) => (
              <option key={c.id} value={c.id}>
                Lớp {c.name} — {schoolMap.get(c.schoolId)}
              </option>
            ))}
          </select>
        </div>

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

        <button
          type="button"
          disabled={!effectiveClassId}
          onClick={openHeaderEditModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Pencil className="w-3.5 h-3.5" />
          <span>Sửa Thông tin chung</span>
        </button>
      </section>

      {/* Tasks Summary Cards */}
      <section className="space-y-4">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Danh sách Nhiệm vụ của Lớp ({draft.tasks.length})
        </h2>

        {loading ? (
          <ListSkeleton
            variant="questionCard"
            rows={3}
            ariaLabel="Đang tải danh sách nhiệm vụ của lớp..."
          />
        ) : (
          <>
            <div className="space-y-3">
              {draft.tasks.map((task, idx) => (
                <article
                  key={task.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-start justify-between gap-4"
                >
                  <div className="space-y-1.5 max-w-3xl">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      <span className="font-bold text-blue-600 dark:text-blue-400">
                        Nhiệm vụ #{idx + 1}
                      </span>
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

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      aria-label={`Di chuyển nhiệm vụ ${idx + 1} lên`}
                      disabled={idx === 0}
                      onClick={() => moveTask(idx, -1)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Di chuyển nhiệm vụ ${idx + 1} xuống`}
                      disabled={idx === draft.tasks.length - 1}
                      onClick={() => moveTask(idx, 1)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Sửa nhiệm vụ ${idx + 1}`}
                      onClick={() => openEditTaskModal(idx)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Sửa</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Xóa nhiệm vụ ${idx + 1}`}
                      onClick={() => removeTask(idx)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              ))}
            </div>

            {draft.tasks.length === 0 && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Lớp này chưa có nhiệm vụ nào. Nhấn "Thêm Nhiệm vụ" để giao bài tập.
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
          <div
            id="class-tasks-completion-panel"
            className="overflow-x-auto overflow-y-auto max-h-[440px]"
          >
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-white dark:bg-slate-900">
                <tr className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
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
                    const unlocked =
                      st.alwaysBreakReady ||
                      isStudentBreakUnlocked(draft.tasks, db.submissions, st.id);
                    const breakState = db.breakStates.find(
                      (b) => b.studentId === st.id
                    );
                    const bestScore = db.submissions
                      .filter((s) => s.studentId === st.id)
                      .reduce((max, s) => Math.max(max, s.score), 0);

                    return (
                      <tr key={st.id} className="h-11">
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
                        <td className="py-2 text-right text-xs">
                          {st.alwaysBreakReady ? (
                            <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                              Luôn mở (Demo)
                            </span>
                          ) : unlocked ? (
                            <span className="text-emerald-700 dark:text-emerald-400 font-medium tabular-nums">
                              Đang mở ({formatDuration(breakState?.remainingSeconds ?? draft.breakRewardMinutes * 60)})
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
                        colSpan={5}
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
              Chi tiết Lịch sử Nộp bài ({classSubmissions.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Hiển thị toàn bộ các lượt làm bài đã nộp của học sinh thuộc lớp đang chọn.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {submissionsExpanded && (
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
                {[
                  { id: 'all', label: 'Tất cả lượt' },
                  { id: 'pass', label: 'Đạt điểm sàn' },
                  { id: 'fail', label: 'Chưa đạt' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() =>
                      setSubmissionStatusFilter(tab.id as SubmissionStatusFilter)
                    }
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      submissionStatusFilter === tab.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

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
          <div
            id="class-tasks-submissions-panel"
            className="overflow-x-auto overflow-y-auto max-h-[440px]"
          >
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="sticky top-0 z-10 bg-white dark:bg-slate-900">
                <tr className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 pr-4 font-medium">Học sinh</th>
                  <th className="py-2 pr-4 font-medium">Nhiệm vụ</th>
                  <th className="py-2 pr-4 font-medium text-right">Lần</th>
                  <th className="py-2 pr-4 font-medium text-right">Đúng/Tổng</th>
                  <th className="py-2 pr-4 font-medium text-right">Điểm</th>
                  <th className="py-2 pr-4 font-medium text-right">Thời gian</th>
                  <th className="py-2 font-medium text-right">Kết quả</th>
                </tr>
              </thead>
              {loading ? (
                <TableSkeletonRows
                  rows={6}
                  rowHeightClass="h-10"
                  testId="class-tasks-submissions-skeleton"
                  ariaLabel="Đang tải chi tiết lịch sử nộp bài của lớp..."
                  columns={[
                    { variant: 'text', widths: ['w-40', 'w-44', 'w-36'], cellClassName: 'py-2 pr-4' },
                    { variant: 'text', widths: ['w-32', 'w-44', 'w-36'], cellClassName: 'py-2 pr-4' },
                    { variant: 'mono', align: 'right', widths: ['w-10', 'w-12'], cellClassName: 'py-2 pr-4' },
                    { variant: 'mono', align: 'right', widths: ['w-12', 'w-14'], cellClassName: 'py-2 pr-4' },
                    { variant: 'mono', align: 'right', widths: ['w-10', 'w-12'], cellClassName: 'py-2 pr-4' },
                    { variant: 'mono', align: 'right', widths: ['w-14', 'w-16'], cellClassName: 'py-2 pr-4' },
                    { variant: 'text', align: 'right', widths: ['w-20', 'w-24'], cellClassName: 'py-2' },
                  ]}
                />
              ) : (
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {classSubmissions.map((s) => (
                    <tr key={s.id} className="h-10">
                      <td className="py-2 pr-4">
                        <span className="font-medium">{s.studentName}</span>
                        <span className="text-xs text-slate-400 ml-1.5 font-mono">
                          {s.studentCode}
                        </span>
                      </td>
                      <td className="py-2 pr-4 text-xs text-slate-600 dark:text-slate-300">
                        {s.taskTitle}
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
                      <td className="py-2 text-right text-xs font-medium">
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
                    </tr>
                  ))}
                  {classSubmissions.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-8 text-center text-sm text-slate-500"
                      >
                        {submissionStatusFilter === 'all'
                          ? 'Lớp này chưa có lượt nộp bài nào.'
                          : 'Chưa có lượt nộp bài nào khớp bộ lọc.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              )}
            </table>
          </div>
        )}
      </section>

      {/* Modal 1: Chỉnh sửa Thông tin chung đợt bài tập */}
      {showHeaderModal && (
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
      {showTaskModal && taskForm && (() => {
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
          selectedSetId &&
            activeQuestionSets.some((qs) => qs.id === selectedSetId) &&
            (taskForm.contentCode.trim().toUpperCase() === 'TỔNG HỢP' ||
              taskForm.contentCode.trim().toUpperCase().endsWith('-NGẪU NHIÊN'))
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
    </div>
  );
};
