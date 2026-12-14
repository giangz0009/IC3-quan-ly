import React, { useMemo, useState } from 'react';
import { Layers, Loader2, RotateCcw, Shuffle, X } from 'lucide-react';
import type {
  IC3Level,
  IC3ModuleRecord,
  KnowledgeCategoryRecord,
  KnowledgePart,
  Question,
  QuestionSet,
} from '../types/ic3';
import { QUESTION_TYPE_LABELS } from '../types/ic3';
import {
  buildCombinedQuestionSetAutoTitle,
  getCombineCandidatePartsByLevel,
  mergeKnowledgePartsWithinLevel,
  pickRandomQuestions,
} from '../utils/ic3Rules';
import { PromptContent } from './PromptContent';

interface CombineQuestionSetsModalProps {
  modules: IC3ModuleRecord[];
  knowledgeCategories: KnowledgeCategoryRecord[];
  knowledgeParts: KnowledgePart[];
  questions: Question[];
  questionSets?: QuestionSet[];
  initialLevel?: IC3Level | null;
  onClose: () => void;
  onCreateSet: (
    payload: Omit<QuestionSet, 'id' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
}

export const CombineQuestionSetsModal: React.FC<CombineQuestionSetsModalProps> = ({
  modules,
  knowledgeCategories,
  knowledgeParts,
  questions,
  initialLevel = null,
  onClose,
  onCreateSet,
}) => {
  const initialCandidates = useMemo(
    () =>
      getCombineCandidatePartsByLevel(
        {
          modules,
          knowledgeCategories,
          knowledgeParts,
          questions,
        },
        initialLevel
      ),
    [modules, knowledgeCategories, knowledgeParts, questions, initialLevel]
  );

  const [selectedLevel, setSelectedLevel] = useState<IC3Level>(
    initialCandidates.resolvedLevel
  );

  const levelCandidates = useMemo(
    () =>
      getCombineCandidatePartsByLevel(
        {
          modules,
          knowledgeCategories,
          knowledgeParts,
          questions,
        },
        selectedLevel
      ),
    [modules, knowledgeCategories, knowledgeParts, questions, selectedLevel]
  );

  const [selectedPartKeys, setSelectedPartKeys] = useState<string[]>([]);
  const [selectionMode, setSelectionMode] = useState<'all' | 'random'>('all');
  const [randomCountInput, setRandomCountInput] = useState<string>('10');
  const [chosenQuestionIds, setChosenQuestionIds] = useState<string[]>([]);
  const [customTitle, setCustomTitle] = useState<string>('');
  const [titleTouched, setTitleTouched] = useState<boolean>(false);
  const [customDescription, setCustomDescription] = useState<string>('');
  const [descTouched, setDescTouched] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const selectedItems = useMemo(() => {
    const keySet = new Set(selectedPartKeys);
    return levelCandidates.partsForLevel.filter((item) => keySet.has(item.key));
  }, [levelCandidates.partsForLevel, selectedPartKeys]);

  const selectedParts = useMemo(
    () => selectedItems.map((item) => item.part),
    [selectedItems]
  );

  const merged = useMemo(
    () =>
      mergeKnowledgePartsWithinLevel({
        selectedParts,
        questions,
        level: selectedLevel,
      }),
    [selectedParts, questions, selectedLevel]
  );

  const chosenIdSet = useMemo(
    () => new Set(chosenQuestionIds),
    [chosenQuestionIds]
  );

  function syncDraftFromMerged(
    nextSelectedParts: KnowledgePart[],
    nextMode: 'all' | 'random',
    nextRandomRaw?: string,
    preserveTitle = titleTouched,
    preserveDesc = descTouched
  ) {
    const nextMerged = mergeKnowledgePartsWithinLevel({
      selectedParts: nextSelectedParts,
      questions,
      level: selectedLevel,
    });

    let picked = nextMerged.uniqueQuestions;
    if (nextMode === 'random' && nextMerged.uniqueQuestions.length > 0) {
      const parsed = Number.parseInt(
        nextRandomRaw ?? randomCountInput,
        10
      );
      const count = Math.max(
        1,
        Math.min(
          nextMerged.uniqueQuestions.length,
          Number.isFinite(parsed) ? parsed : 1
        )
      );
      picked = pickRandomQuestions(nextMerged.uniqueQuestions, count);
      setRandomCountInput(String(picked.length));
    } else if (nextMode === 'all') {
      const suggested = Math.min(
        10,
        Math.max(1, nextMerged.uniqueQuestions.length)
      );
      if (nextMerged.uniqueQuestions.length > 0) {
        setRandomCountInput(String(suggested));
      }
    }

    const nextIds = picked.map((q) => q.id);
    setChosenQuestionIds(nextIds);

    if (!preserveTitle) {
      if (nextSelectedParts.length > 0) {
        setCustomTitle(
          buildCombinedQuestionSetAutoTitle({
            level: nextMerged.level,
            category: nextMerged.category,
            contentCode: nextMerged.contentCode,
            selectionMode: nextMode,
            selectedCount: nextIds.length,
          })
        );
      } else {
        setCustomTitle('');
      }
    }

    if (!preserveDesc) {
      if (nextSelectedParts.length > 0) {
        const partCodes = [...nextSelectedParts]
          .sort((a, b) =>
            (a.code || '').localeCompare(b.code || '', 'vi', {
              numeric: true,
              sensitivity: 'base',
            })
          )
          .map((p) => p.code);
        setCustomDescription(
          `Kết hợp các phần ${partCodes.join(' + ')} (${nextMerged.level})`
        );
      } else {
        setCustomDescription('');
      }
    }
  }

  function handleLevelChange(nextLevel: IC3Level) {
    setSelectedLevel(nextLevel);
    setSelectedPartKeys([]);
    setSelectionMode('all');
    setChosenQuestionIds([]);
    setTitleTouched(false);
    setCustomTitle('');
    setDescTouched(false);
    setCustomDescription('');
    setErrorMsg(null);
  }

  function handleTogglePart(partKey: string) {
    setErrorMsg(null);
    const exists = selectedPartKeys.includes(partKey);
    const nextKeys = exists
      ? selectedPartKeys.filter((k) => k !== partKey)
      : [...selectedPartKeys, partKey];
    setSelectedPartKeys(nextKeys);

    const keySet = new Set(nextKeys);
    const nextSelectedParts = levelCandidates.partsForLevel
      .filter((item) => keySet.has(item.key))
      .map((item) => item.part);
    syncDraftFromMerged(nextSelectedParts, selectionMode);
  }

  function handleModeChange(nextMode: 'all' | 'random') {
    setErrorMsg(null);
    setSelectionMode(nextMode);
    syncDraftFromMerged(selectedParts, nextMode);
  }

  function handleRandomPick() {
    setErrorMsg(null);
    setSelectionMode('random');
    syncDraftFromMerged(selectedParts, 'random', randomCountInput);
  }

  function handleApplyAutoTitle() {
    setTitleTouched(false);
    if (selectedParts.length === 0) {
      setCustomTitle('');
      return;
    }
    setCustomTitle(
      buildCombinedQuestionSetAutoTitle({
        level: merged.level,
        category: merged.category,
        contentCode: merged.contentCode,
        selectionMode,
        selectedCount: chosenQuestionIds.length,
      })
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedLevel) {
      setErrorMsg('Hiện chưa có Cấp độ nào đang hoạt động để kết hợp bộ đề.');
      return;
    }
    if (selectedParts.length < 2) {
      setErrorMsg(
        'Vui lòng chọn ít nhất 2 phần kiến thức trong cùng Cấp độ để kết hợp.'
      );
      return;
    }
    if (chosenQuestionIds.length === 0) {
      setErrorMsg('Bộ đề kết hợp cần có ít nhất 1 câu hỏi.');
      return;
    }
    const cleanTitle = customTitle.trim();
    if (!cleanTitle) {
      setErrorMsg('Vui lòng nhập tên cho bộ đề kết hợp.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreateSet({
        title: cleanTitle,
        description: customDescription.trim(),
        level: merged.level,
        category: merged.category,
        contentCode: merged.contentCode,
        questionIds: chosenQuestionIds,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể tạo bộ đề kết hợp.'
      );
      setSubmitting(false);
    }
  }

  const activeNonEmptyPartCount = levelCandidates.partsForLevel.filter(
    (item) => item.questions.length > 0
  ).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="combine-set-modal-title"
      data-testid="combine-sets-modal"
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h3
              id="combine-set-modal-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-white"
            >
              Kết hợp nhiều Phần kiến thức (cùng Cấp độ)
            </h3>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            disabled={submitting}
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          id="combine-sets-form"
          onSubmit={handleSubmit}
          className="overflow-y-auto p-6 space-y-4 flex-1 min-h-0"
        >
          {errorMsg && (
            <div
              role="alert"
              data-testid="combine-set-error"
              className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300"
            >
              {errorMsg}
            </div>
          )}

          {/* 1. Chọn Cấp độ */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label
                htmlFor="combine-set-level"
                className="block text-xs font-medium mb-1"
              >
                Cấp độ áp dụng
              </label>
              <select
                id="combine-set-level"
                value={selectedLevel}
                disabled={levelCandidates.levels.length === 0}
                onChange={(e) => handleLevelChange(e.target.value as IC3Level)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
              >
                {levelCandidates.levels.length === 0 ? (
                  <option value="">Không có cấp độ active</option>
                ) : (
                  levelCandidates.levels.map((lv) => (
                    <option key={lv} value={lv}>
                      {lv}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="sm:col-span-2 text-xs text-slate-500 dark:text-slate-400 pb-2">
              Hiển thị các phần kiến thức (VD: OT1, OT2, OT3, OT4...) đang hoạt động trong cùng{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {selectedLevel || 'Cấp độ'}
              </span>{' '}
              để gộp thành bộ đề mới.
            </div>
          </div>

          {/* 2. Chọn các phần kiến thức trong Ngân hàng câu hỏi */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
              Chọn các phần kiến thức muốn kết hợp ({selectedParts.length} đã chọn ·{' '}
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {levelCandidates.partsForLevel.length}
              </span>{' '}
              phần trong {selectedLevel || 'cấp độ này'}):
            </div>

            <div className="max-h-40 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
              {levelCandidates.partsForLevel.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  Chưa có phần kiến thức nào đang hoạt động thuộc cấp độ {selectedLevel}.
                </div>
              ) : (
                levelCandidates.partsForLevel.map((item) => {
                  const { key, part, questions: partQs } = item;
                  const checked = selectedPartKeys.includes(key);
                  const isEmpty = partQs.length === 0;
                  return (
                    <label
                      key={key}
                      className={`flex items-start gap-2.5 p-2.5 text-xs transition-colors ${
                        isEmpty
                          ? 'opacity-55 cursor-not-allowed bg-slate-50/40 dark:bg-slate-900/40'
                          : checked
                            ? 'bg-blue-50/60 dark:bg-blue-950/30 cursor-pointer'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isEmpty}
                        onChange={() => handleTogglePart(key)}
                        className="mt-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          <span className="font-mono text-blue-700 dark:text-blue-400">
                            {part.code}
                          </span>
                          {part.title && part.title !== part.code ? (
                            <span> — {part.title}</span>
                          ) : null}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          <span className="font-mono">
                            {part.level || selectedLevel} · {part.category} · {part.code}
                          </span>{' '}
                          ·{' '}
                          <span
                            className={`font-mono tabular-nums font-medium ${
                              isEmpty
                                ? 'text-slate-400 dark:text-slate-500'
                                : 'text-blue-600 dark:text-blue-400'
                            }`}
                          >
                            {partQs.length} câu hỏi
                          </span>
                          {isEmpty && (
                            <span className="ml-1 text-slate-400">(chưa có câu hỏi)</span>
                          )}
                        </div>
                      </div>
                    </label>
                  );
                })
              )}
            </div>

            {activeNonEmptyPartCount === 1 && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                Cấp độ {selectedLevel} mới có 1 phần kiến thức có câu hỏi. Bạn cần ít nhất 2 phần để kết hợp.
              </p>
            )}
          </div>

          {/* 3. Chế độ gộp & Danh sách câu hỏi xem trước */}
          {selectedParts.length > 0 && (
            <div className="space-y-2.5">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-slate-700 dark:text-slate-200">
                    <input
                      type="radio"
                      name="combine-mode"
                      data-testid="combine-mode-all"
                      checked={selectionMode === 'all'}
                      onChange={() => handleModeChange('all')}
                    />
                    <span>
                      Gộp tất cả ({merged.uniqueQuestions.length} câu)
                    </span>
                  </label>

                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-slate-700 dark:text-slate-200">
                    <input
                      type="radio"
                      name="combine-mode"
                      data-testid="combine-mode-random"
                      checked={selectionMode === 'random'}
                      onChange={() => handleModeChange('random')}
                    />
                    <span>Chọn ngẫu nhiên</span>
                  </label>
                </div>

                {selectionMode === 'random' && (
                  <div className="flex items-center gap-2 text-xs">
                    <input
                      type="number"
                      aria-label="Số câu ngẫu nhiên"
                      data-testid="combine-random-count"
                      min={1}
                      max={Math.max(1, merged.uniqueQuestions.length)}
                      value={randomCountInput}
                      onChange={(e) => setRandomCountInput(e.target.value)}
                      className="w-16 px-2 py-1 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      data-testid="combine-reroll-btn"
                      onClick={handleRandomPick}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 cursor-pointer"
                    >
                      <Shuffle className="w-3 h-3" />
                      <span>Bốc ngẫu nhiên</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="text-xs text-slate-600 dark:text-slate-400">
                Tổng câu hỏi sau khi gộp:{' '}
                <span
                  data-testid="combine-selected-count"
                  className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white"
                >
                  {chosenQuestionIds.length}
                </span>{' '}
                / {merged.uniqueQuestions.length} câu hỏi
                {merged.duplicateCount > 0 && (
                  <span className="ml-1 text-emerald-700 dark:text-emerald-400">
                    (đã tự động loại {merged.duplicateCount} câu trùng)
                  </span>
                )}
              </div>

              <div className="max-h-36 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                {merged.uniqueQuestions.map((q) => {
                  const checked = chosenIdSet.has(q.id);
                  return (
                    <label
                      key={q.id}
                      className="flex items-start gap-2.5 p-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setErrorMsg(null);
                          const nextIds = checked
                            ? chosenQuestionIds.filter((id) => id !== q.id)
                            : [...chosenQuestionIds, q.id];
                          setChosenQuestionIds(nextIds);
                          if (!titleTouched && selectedParts.length > 0) {
                            setCustomTitle(
                              buildCombinedQuestionSetAutoTitle({
                                level: merged.level,
                                category: merged.category,
                                contentCode: merged.contentCode,
                                selectionMode,
                                selectedCount: nextIds.length,
                              })
                            );
                          }
                        }}
                        className="mt-0.5"
                      />
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          <span className="font-mono text-blue-600 dark:text-blue-400">
                            {q.contentCode} · Câu {q.topicOrder}:
                          </span>{' '}
                          <PromptContent content={q.prompt} inline />
                        </div>
                        <div className="text-slate-500">
                          {q.level} · {q.category} · {QUESTION_TYPE_LABELS[q.type]}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. Tên bộ đề & Mô tả */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="combine-set-title"
                className="block text-xs font-medium"
              >
                Tên bộ đề kết hợp
              </label>
              <button
                type="button"
                data-testid="combine-reset-title-btn"
                onClick={handleApplyAutoTitle}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Áp dụng tên mẫu</span>
              </button>
            </div>
            <input
              id="combine-set-title"
              type="text"
              value={customTitle}
              onChange={(e) => {
                setTitleTouched(true);
                setErrorMsg(null);
                setCustomTitle(e.target.value);
              }}
              placeholder="VD: LV3-OT-OT3+OT4"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label
              htmlFor="combine-set-desc"
              className="block text-xs font-medium mb-1"
            >
              Mô tả ngắn
            </label>
            <input
              id="combine-set-desc"
              type="text"
              value={customDescription}
              onChange={(e) => {
                setDescTouched(true);
                setCustomDescription(e.target.value);
              }}
              placeholder="VD: Kết hợp các phần OT3 + OT4..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </form>

        <div className="shrink-0 flex justify-end gap-2 px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-b-xl">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-50 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            form="combine-sets-form"
            data-testid="submit-combine-set-btn"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>
              {submitting ? 'Đang tạo...' : 'Tạo Bộ đề kết hợp'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
