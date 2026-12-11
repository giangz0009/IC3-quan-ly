import React from 'react';
import { ArrowRight, Pencil, Search, X } from 'lucide-react';
import { QUESTION_TYPE_LABELS, type Question } from '../types/ic3';
import { getHotspotTargets, type QuestionKeywordSearchResult } from '../utils/ic3Rules';
import { ExplanationContent } from './ExplanationContent';
import { HotspotCanvas } from './HotspotCanvas';
import { PromptContent } from './PromptContent';

interface QuestionSearchResultsProps {
  results: QuestionKeywordSearchResult[];
  keyword: string;
  scopeLabel: string;
  isScoped: boolean;
  canEdit: boolean;
  onClearSearch: () => void;
  onExpandToAllBank?: () => void;
  onOpenPart: (question: Question) => void;
  onEditQuestion: (question: Question) => void;
}

export const QuestionSearchResults: React.FC<QuestionSearchResultsProps> = ({
  results,
  keyword,
  scopeLabel,
  isScoped,
  canEdit,
  onClearSearch,
  onExpandToAllBank,
  onOpenPart,
  onEditQuestion,
}) => {
  const cleanKeyword = keyword.trim();

  return (
    <section
      aria-label="Kết quả tìm kiếm câu hỏi"
      data-testid="qb-global-search-results"
      className="space-y-4"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            Tìm thấy{' '}
            <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
              {results.length}
            </span>{' '}
            câu hỏi
            {cleanKeyword ? (
              <>
                {' '}
                khớp từ khóa{' '}
                <span className="font-mono text-slate-800 dark:text-slate-100">
                  “{cleanKeyword}”
                </span>
              </>
            ) : null}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Phạm vi: <span className="font-medium text-slate-700 dark:text-slate-300">{scopeLabel}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isScoped && onExpandToAllBank && (
            <button
              type="button"
              onClick={onExpandToAllBank}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100/80 dark:hover:bg-blue-950/70 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Tìm trên toàn bộ ngân hàng</span>
            </button>
          )}
          <button
            type="button"
            data-testid="qb-clear-global-search"
            onClick={onClearSearch}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Xóa tìm kiếm</span>
          </button>
        </div>
      </div>

      {results.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Không tìm thấy câu hỏi nào khớp từ khóa trong nội dung câu hỏi hoặc đáp án ở phạm vi hiện tại.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {isScoped && onExpandToAllBank && (
              <button
                type="button"
                onClick={onExpandToAllBank}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Tìm trên toàn bộ ngân hàng</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClearSearch}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <span>Quay lại danh sách</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {results.map(({ question: q, matchedInPrompt, matchedInAnswer, matchedAnswerSnippets }) => (
            <article
              key={q.id}
              data-testid={`qb-search-result-${q.id}`}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1.5 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                      {q.level} · Nhóm {q.category} · {q.contentCode}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                      Câu {q.topicOrder}
                    </span>
                    <span>·</span>
                    <span>{QUESTION_TYPE_LABELS[q.type]}</span>
                    {matchedInPrompt && (
                      <span
                        data-testid={`qb-match-tag-prompt-${q.id}`}
                        className="px-2 py-0.5 text-[11px] font-medium rounded-md border border-blue-200 dark:border-blue-800/80 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300"
                      >
                        Khớp nội dung câu hỏi
                      </span>
                    )}
                    {matchedInAnswer && (
                      <span
                        data-testid={`qb-match-tag-answer-${q.id}`}
                        className="px-2 py-0.5 text-[11px] font-medium rounded-md border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300"
                      >
                        Khớp đáp án
                      </span>
                    )}
                  </div>

                  <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                    <PromptContent content={q.prompt} />
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onEditQuestion(q)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Sửa</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid={`qb-open-part-${q.id}`}
                    onClick={() => onOpenPart(q)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950 cursor-pointer"
                  >
                    <span>Mở phần {q.contentCode}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {q.type !== 'hotspot' && 'imageUrl' in q.payload && q.payload.imageUrl && (
                <div>
                  <img
                    src={q.payload.imageUrl}
                    alt={q.payload.imageAlt?.trim() || `Hình minh họa Câu ${q.topicOrder}`}
                    referrerPolicy="no-referrer"
                    className="max-h-40 w-auto max-w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 object-contain"
                  />
                </div>
              )}

              {matchedAnswerSnippets.length > 0 && (
                <div className="rounded-lg border border-emerald-200/80 dark:border-emerald-900/70 bg-emerald-50/60 dark:bg-emerald-950/25 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
                  <span className="font-semibold">Khớp trong đáp án: </span>
                  <span>{matchedAnswerSnippets.join(' · ')}</span>
                </div>
              )}

              <div className="text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                {q.type === 'single' && 'correctOptionId' in q.payload && (
                  <div className="space-y-1">
                    <div>
                      Đáp án đúng:{' '}
                      <strong className="text-emerald-700 dark:text-emerald-400">
                        {
                          q.payload.options.find(
                            (o) =>
                              o.id ===
                              (q.payload as { correctOptionId: string }).correctOptionId
                          )?.text
                        }
                      </strong>
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      Các lựa chọn: {q.payload.options.map((o) => o.text).join(' · ')}
                    </div>
                  </div>
                )}

                {q.type === 'multiple' && 'correctOptionIds' in q.payload && (
                  <div className="space-y-1">
                    <div>
                      Đáp án đúng ({q.payload.correctOptionIds.length}):{' '}
                      <strong className="text-emerald-700 dark:text-emerald-400">
                        {q.payload.options
                          .filter((o) =>
                            (q.payload as { correctOptionIds: string[] }).correctOptionIds.includes(
                              o.id
                            )
                          )
                          .map((o) => o.text)
                          .join(' | ')}
                      </strong>
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      Các lựa chọn: {q.payload.options.map((o) => o.text).join(' · ')}
                    </div>
                  </div>
                )}

                {q.type === 'true_false' && 'statements' in q.payload && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {q.payload.statements.map((s) => (
                      <div key={s.id}>
                        <span
                          className={`font-semibold ${
                            s.isTrue
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          [{s.isTrue ? 'Đúng' : 'Sai'}]
                        </span>{' '}
                        {s.text}
                      </div>
                    ))}
                  </div>
                )}

                {q.type === 'matching' && 'correctPairs' in q.payload && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {q.payload.correctPairs.map((p) => {
                      const mp = q.payload as {
                        matchingLeft: Array<{ id: string; text: string }>;
                        matchingRight: Array<{ id: string; text: string }>;
                      };
                      const left = mp.matchingLeft.find((l) => l.id === p.leftId);
                      const right = mp.matchingRight.find((r) => r.id === p.rightId);
                      return (
                        <span key={p.leftId}>
                          <strong>{left?.text}</strong> → {right?.text}
                        </span>
                      );
                    })}
                  </div>
                )}

                {q.type === 'matrix_choice' &&
                  'slots' in q.payload &&
                  'options' in q.payload && (
                    <div className="space-y-1">
                      {q.payload.templateText?.trim() && (
                        <div className="text-slate-700 dark:text-slate-200 whitespace-pre-line">
                          {q.payload.templateText}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-x-4 gap-y-1">
                        {q.payload.slots.map((slot) => {
                          const matrixPayload = q.payload as {
                            options: Array<{ id: string; text: string }>;
                          };
                          const correctOpt = matrixPayload.options.find(
                            (o) => o.id === slot.correctOptionId
                          );
                          return (
                            <span key={slot.id}>
                              <strong className="font-mono text-red-600 dark:text-red-400">
                                {slot.label}
                              </strong>
                              {' → '}
                              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                {correctOpt?.text || '—'}
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {q.type === 'hotspot' && (() => {
                  const targets = getHotspotTargets(q.payload);
                  if (targets.length === 0) return null;
                  const hotspotPayload = q.payload as {
                    imageUrl?: string;
                    imageAlt?: string;
                    hotspotType?: 'word_ribbon' | 'excel_ribbon' | 'pc_hardware_ports' | 'browser_security';
                  };
                  return (
                    <div className="space-y-2">
                      <div>
                        {targets.length > 1 ? `Các vùng đáp án đúng (${targets.length}): ` : 'Vùng đáp án đúng: '}
                        <strong className="text-emerald-700 dark:text-emerald-400">
                          {targets.length > 1
                            ? targets.map((t, idx) => `#${idx + 1} ${t.label}`).join(' · ')
                            : targets[0].label}
                        </strong>
                      </div>
                      <div className="max-w-lg">
                        <HotspotCanvas
                          imageUrl={hotspotPayload.imageUrl}
                          imageAlt={hotspotPayload.imageAlt}
                          hotspotType={hotspotPayload.hotspotType}
                          targets={targets}
                        />
                      </div>
                    </div>
                  );
                })()}
              </div>

              {q.explanation.trim() && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2 space-y-1">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Giải thích đáp án
                  </div>
                  <ExplanationContent content={q.explanation} compact collapsible />
                </div>
              )}

              {q.tips?.trim() && (
                <div
                  data-testid={`question-search-tips-${q.id}`}
                  className="rounded-lg border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 space-y-1"
                >
                  <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                    Mẹo ghi nhớ
                  </div>
                  <div className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line">
                    {q.tips.trim()}
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
