import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Shuffle, X } from 'lucide-react';
import type {
  IC3Level,
  IC3Module,
  IC3ModuleRecord,
  KnowledgeCategory,
  KnowledgeCategoryRecord,
  KnowledgePart,
  Question,
  QuestionSet,
} from '../types/ic3';
import {
  buildRandomQuestionSetPayload,
  getCategoriesForModuleWithVirtuals,
  getEligibleQuestionsForRandomSet,
  isIC3ModuleEnabled,
  isKnowledgeCategoryEnabled,
  pickRandomQuestions,
} from '../utils/ic3Rules';

interface RandomQuestionSetModalProps {
  modules: IC3ModuleRecord[];
  knowledgeCategories: KnowledgeCategoryRecord[];
  knowledgeParts: KnowledgePart[];
  questions: Question[];
  initialModule?: IC3Module | null;
  initialCategory?: KnowledgeCategory | null;
  onClose: () => void;
  onCreateSet: (
    payload: Omit<QuestionSet, 'id' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
}

const PRESET_COUNTS = [5, 10, 15, 20, 30, 40];

function getDefaultLevelForModule(mod: IC3Module): IC3Level {
  if (mod === 'computing_fundamentals') return 'LV1';
  if (mod === 'key_applications') return 'LV2';
  if (mod === 'living_online') return 'LV3';
  return mod.toUpperCase();
}

export const RandomQuestionSetModal: React.FC<RandomQuestionSetModalProps> = ({
  modules,
  knowledgeCategories,
  knowledgeParts,
  questions,
  initialModule = null,
  initialCategory = null,
  onClose,
  onCreateSet,
}) => {
  const enabledModules = useMemo(
    () => modules.filter((m) => isIC3ModuleEnabled(m)),
    [modules]
  );

  // Choose sensible initial module (respect current drill-down if enabled, else first enabled module with eligible questions)
  const resolvedInitialModule = useMemo(() => {
    if (
      initialModule &&
      enabledModules.some((m) => m.code === initialModule)
    ) {
      return initialModule;
    }
    for (const mod of enabledModules) {
      const cats = getCategoriesForModuleWithVirtuals(
        mod.code,
        knowledgeCategories,
        knowledgeParts,
        questions
      ).filter((c) => isKnowledgeCategoryEnabled(c));
      const hasEligible = cats.some(
        (cat) =>
          getEligibleQuestionsForRandomSet({
            module: mod.code,
            category: cat.code,
            modules,
            knowledgeCategories,
            knowledgeParts,
            questions,
          }).eligibleQuestions.length > 0
      );
      if (hasEligible) return mod.code;
    }
    return enabledModules[0]?.code ?? '';
  }, [
    initialModule,
    enabledModules,
    modules,
    knowledgeCategories,
    knowledgeParts,
    questions,
  ]);

  const [selectedModule, setSelectedModule] = useState<IC3Module>(
    resolvedInitialModule
  );

  const categoriesForModule = useMemo(() => {
    if (!selectedModule) return [];
    return getCategoriesForModuleWithVirtuals(
      selectedModule,
      knowledgeCategories,
      knowledgeParts,
      questions
    );
  }, [selectedModule, knowledgeCategories, knowledgeParts, questions]);

  const enabledCategoriesForModule = useMemo(
    () => categoriesForModule.filter((c) => isKnowledgeCategoryEnabled(c)),
    [categoriesForModule]
  );

  const pickDefaultCategory = (
    mod: IC3Module,
    preferredCat?: KnowledgeCategory | null
  ): KnowledgeCategory => {
    const cats = getCategoriesForModuleWithVirtuals(
      mod,
      knowledgeCategories,
      knowledgeParts,
      questions
    ).filter((c) => isKnowledgeCategoryEnabled(c));
    if (
      preferredCat &&
      cats.some((c) => c.code.toUpperCase() === preferredCat.toUpperCase())
    ) {
      return preferredCat.toUpperCase();
    }
    for (const cat of cats) {
      const res = getEligibleQuestionsForRandomSet({
        module: mod,
        category: cat.code,
        modules,
        knowledgeCategories,
        knowledgeParts,
        questions,
      });
      if (res.eligibleQuestions.length > 0) return cat.code;
    }
    return cats[0]?.code ?? '';
  };

  const [selectedCategory, setSelectedCategory] = useState<KnowledgeCategory>(
    () => pickDefaultCategory(resolvedInitialModule, initialCategory)
  );

  useEffect(() => {
    if (!selectedModule) {
      setSelectedCategory('');
      return;
    }
    const stillValid = enabledCategoriesForModule.some(
      (c) => c.code.toUpperCase() === selectedCategory.toUpperCase()
    );
    if (!stillValid) {
      setSelectedCategory(pickDefaultCategory(selectedModule));
    }
  }, [selectedModule, enabledCategoriesForModule]);

  const eligibility = useMemo(() => {
    if (!selectedModule || !selectedCategory) {
      return {
        moduleEnabled: enabledModules.length > 0,
        categoryEnabled: enabledCategoriesForModule.length > 0,
        totalInScope: 0,
        excludedDisabledPartsCount: 0,
        eligibleQuestions: [] as Question[],
        enabledPartCodes: [] as string[],
        partBreakdown: [],
      };
    }
    return getEligibleQuestionsForRandomSet({
      module: selectedModule,
      category: selectedCategory,
      modules,
      knowledgeCategories,
      knowledgeParts,
      questions,
    });
  }, [
    selectedModule,
    selectedCategory,
    modules,
    knowledgeCategories,
    knowledgeParts,
    questions,
    enabledModules.length,
    enabledCategoriesForModule.length,
  ]);

  const eligibleCount = eligibility.eligibleQuestions.length;

  const [countInput, setCountInput] = useState<string>(() =>
    eligibleCount > 0 ? String(Math.min(10, eligibleCount)) : '0'
  );
  const [customTitle, setCustomTitle] = useState('');
  const [customDescription, setCustomDescription] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Sync suggested count whenever scope changes
  useEffect(() => {
    setErrorMsg(null);
    if (eligibleCount === 0) {
      setCountInput('0');
      return;
    }
    setCountInput(String(Math.min(10, eligibleCount)));
  }, [selectedModule, selectedCategory, eligibleCount]);

  const activeModuleRec = modules.find((m) => m.code === selectedModule);
  const activeCategoryRec = categoriesForModule.find(
    (c) => c.code.toUpperCase() === selectedCategory.toUpperCase()
  );
  const activeLevel =
    activeModuleRec?.level ||
    (selectedModule ? getDefaultLevelForModule(selectedModule) : 'LV1');

  const parsedCount = Number(countInput.trim());
  const previewCount =
    Number.isInteger(parsedCount) && parsedCount >= 1
      ? Math.min(parsedCount, Math.max(eligibleCount, 1))
      : Math.min(10, Math.max(eligibleCount, 1));
  const autoTitlePreview = selectedCategory
    ? `Đề ngẫu nhiên ${activeLevel} · ${selectedCategory.toUpperCase()} (${previewCount} câu)`
    : 'Đề ngẫu nhiên';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedModule || !activeModuleRec || !isIC3ModuleEnabled(activeModuleRec)) {
      setErrorMsg('Vui lòng chọn một Mô-đun đang ở trạng thái bật (enable).');
      return;
    }
    if (!selectedCategory || (activeCategoryRec && !isKnowledgeCategoryEnabled(activeCategoryRec))) {
      setErrorMsg('Vui lòng chọn một Nhóm kiến thức đang ở trạng thái bật (enable).');
      return;
    }
    if (eligibleCount === 0) {
      setErrorMsg(
        'Mô-đun và nhóm kiến thức này hiện không có câu hỏi nào ở trạng thái bật để tạo bộ đề.'
      );
      return;
    }
    if (!countInput.trim() || !Number.isInteger(parsedCount) || parsedCount < 1) {
      setErrorMsg('Số lượng câu hỏi phải là số nguyên tối thiểu là 1.');
      return;
    }
    if (parsedCount > eligibleCount) {
      setErrorMsg(
        `Số lượng yêu cầu (${parsedCount}) vượt quá số câu hỏi đang bật hiện có (${eligibleCount} câu).`
      );
      return;
    }

    setSubmitting(true);
    try {
      const picked = pickRandomQuestions(eligibility.eligibleQuestions, parsedCount);
      const payload = buildRandomQuestionSetPayload({
        module: selectedModule,
        level: activeLevel,
        moduleTitle: activeModuleRec.title,
        category: selectedCategory,
        categoryTitle: activeCategoryRec?.title,
        pickedQuestions: picked,
        customTitle,
        customDescription,
      });
      await onCreateSet(payload);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể tạo bộ đề ngẫu nhiên.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="random-set-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Shuffle className="w-4 h-4" />
            </div>
            <div>
              <h3
                id="random-set-modal-title"
                className="font-display text-base font-semibold text-slate-900 dark:text-white"
              >
                Tạo bộ đề ngẫu nhiên
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Chọn Mô-đun, Nhóm kiến thức và số câu hỏi đang bật (enable) để tạo bộ đề mới.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            disabled={submitting}
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-50 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="overflow-y-auto p-6 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              data-testid="random-set-error"
              className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Step 1: Select Module */}
          <div>
            <label
              htmlFor="random-set-module"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
            >
              1. Chọn Mô-đun (chỉ lấy mô-đun đang bật)
            </label>
            <select
              id="random-set-module"
              value={selectedModule}
              disabled={enabledModules.length === 0 || submitting}
              onChange={(e) => {
                const nextMod = e.target.value;
                setSelectedModule(nextMod);
                setSelectedCategory(pickDefaultCategory(nextMod));
              }}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
            >
              {modules.length === 0 ? (
                <option value="">Chưa có mô-đun nào</option>
              ) : (
                modules.map((mod) => {
                  const enabled = isIC3ModuleEnabled(mod);
                  return (
                    <option
                      key={mod.code}
                      value={mod.code}
                      disabled={!enabled}
                    >
                      {mod.level} — {mod.title}
                      {!enabled ? ' (Đang tạm tắt)' : ''}
                    </option>
                  );
                })
              )}
            </select>
            {enabledModules.length === 0 && (
              <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-400">
                Hiện tất cả mô-đun đều đang tạm tắt. Hãy bật ít nhất một mô-đun trước khi tạo bộ đề ngẫu nhiên.
              </p>
            )}
          </div>

          {/* Step 2: Select Knowledge Category */}
          <div>
            <label
              htmlFor="random-set-category"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
            >
              2. Chọn Nhóm kiến thức (chỉ lấy nhóm đang bật)
            </label>
            <select
              id="random-set-category"
              value={selectedCategory}
              disabled={
                !selectedModule ||
                enabledCategoriesForModule.length === 0 ||
                submitting
              }
              onChange={(e) => {
                setSelectedCategory(e.target.value);
              }}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
            >
              {categoriesForModule.length === 0 ? (
                <option value="">Mô-đun này chưa có nhóm kiến thức</option>
              ) : (
                categoriesForModule.map((cat) => {
                  const enabled = isKnowledgeCategoryEnabled(cat);
                  const catStats = getEligibleQuestionsForRandomSet({
                    module: selectedModule,
                    category: cat.code,
                    modules,
                    knowledgeCategories,
                    knowledgeParts,
                    questions,
                  });
                  return (
                    <option
                      key={cat.code}
                      value={cat.code}
                      disabled={!enabled}
                    >
                      {cat.code} — {cat.title}
                      {!enabled
                        ? ' (Đang tạm tắt)'
                        : ` (${catStats.eligibleQuestions.length} câu đang bật)`}
                    </option>
                  );
                })
              )}
            </select>
            {selectedModule && enabledCategoriesForModule.length === 0 && (
              <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-400">
                Mô-đun này hiện không có nhóm kiến thức nào đang bật.
              </p>
            )}
          </div>

          {/* Availability Summary */}
          <div
            data-testid="random-set-availability"
            className={`rounded-xl border px-4 py-3 text-xs space-y-2 ${
              eligibleCount > 0
                ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 font-semibold whitespace-nowrap">
                {eligibleCount > 0 ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                <span>
                  Nguồn câu hỏi đang bật:{' '}
                  <strong className="font-mono tabular-nums">
                    {eligibleCount} câu hỏi
                  </strong>
                </span>
              </div>
              {eligibility.excludedDisabledPartsCount > 0 && (
                <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300 whitespace-nowrap">
                  Bỏ qua {eligibility.excludedDisabledPartsCount} câu phần tạm tắt
                </span>
              )}
            </div>

            {eligibility.partBreakdown.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {eligibility.partBreakdown.map((part) => (
                  <span
                    key={part.code}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-900/80 border border-emerald-200/80 dark:border-emerald-800/60 font-mono text-[11px] text-slate-700 dark:text-slate-200 tabular-nums"
                  >
                    <span className="font-semibold text-blue-700 dark:text-blue-400">
                      {part.code}
                    </span>
                    <span>· {part.questionCount} câu</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-[11px] opacity-90">
                Chưa có câu hỏi nào thuộc các phần đang bật trong lựa chọn này.
              </p>
            )}
          </div>

          {/* Step 3: Select Question Count */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="random-set-count"
                className="text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                3. Chọn số lượng câu hỏi lấy ngẫu nhiên
              </label>
              {eligibleCount > 0 && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Tối đa {eligibleCount} câu
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                id="random-set-count"
                type="number"
                min={eligibleCount > 0 ? 1 : 0}
                max={eligibleCount}
                step={1}
                required
                disabled={eligibleCount === 0 || submitting}
                value={countInput}
                onChange={(e) => {
                  setCountInput(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                className="w-28 px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />

              {eligibleCount > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {PRESET_COUNTS.filter((n) => n < eligibleCount).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setCountInput(String(preset));
                        setErrorMsg(null);
                      }}
                      className={`px-2.5 py-1.5 text-xs font-mono font-medium rounded-lg border transition-colors cursor-pointer ${
                        countInput === String(preset)
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {preset} câu
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setCountInput(String(eligibleCount));
                      setErrorMsg(null);
                    }}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      countInput === String(eligibleCount)
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    Tối đa ({eligibleCount})
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Optional Title & Description */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div>
              <label
                htmlFor="random-set-title"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Tên bộ đề (tùy chọn — để trống để tự đặt tên)
              </label>
              <input
                id="random-set-title"
                type="text"
                disabled={submitting}
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder={autoTitlePreview}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="random-set-desc"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Mô tả ngắn (tùy chọn)
              </label>
              <input
                id="random-set-desc"
                type="text"
                disabled={submitting}
                value={customDescription}
                onChange={(e) => setCustomDescription(e.target.value)}
                placeholder="Tự động ghi chú mô-đun, nhóm và các phần đã lấy câu hỏi..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting || eligibleCount === 0}
              data-testid="submit-random-set-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Shuffle className="w-3.5 h-3.5" />
              )}
              <span>{submitting ? 'Đang tạo bộ đề...' : 'Tạo bộ đề ngẫu nhiên'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
