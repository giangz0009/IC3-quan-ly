import React, { useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, ImageOff } from 'lucide-react';
import {
  parseExplanationBlocks,
  type ExplanationInlineSegment,
} from '../utils/ic3Rules';

const COLLAPSED_PREVIEW_MAX_HEIGHT_PX = 88;

interface ExplanationContentProps {
  content: string;
  compact?: boolean;
  collapsible?: boolean;
  className?: string;
}

const ExplanationImageBlock: React.FC<{
  url: string;
  alt: string;
  compact?: boolean;
  onMediaLayoutChange?: () => void;
}> = ({ url, alt, compact = false, onMediaLayoutChange }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-500 dark:text-slate-400">
        <ImageOff className="w-4 h-4 shrink-0" />
        <span>{alt ? `Không tải được ảnh: ${alt}` : 'Không tải được ảnh giải thích'}</span>
      </div>
    );
  }

  return (
    <figure className="space-y-1">
      <img
        src={url}
        alt={alt || 'Hình ảnh giải thích đáp án'}
        referrerPolicy="no-referrer"
        onLoad={() => onMediaLayoutChange?.()}
        onError={() => {
          setFailed(true);
          onMediaLayoutChange?.();
        }}
        className={`${
          compact ? 'max-h-40' : 'max-h-56'
        } w-auto max-w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 object-contain`}
      />
      {alt && (
        <figcaption className="text-[11px] text-slate-500 dark:text-slate-400">
          {alt}
        </figcaption>
      )}
    </figure>
  );
};

function renderInlineSegment(
  seg: ExplanationInlineSegment,
  idx: number
): React.ReactNode {
  let node: React.ReactNode = seg.text;
  if (seg.underline) {
    node = <span className="underline underline-offset-2">{node}</span>;
  }
  if (seg.italic) {
    node = <em>{node}</em>;
  }
  if (seg.bold) {
    node = <strong className="font-semibold text-slate-900 dark:text-white">{node}</strong>;
  }
  return <React.Fragment key={idx}>{node}</React.Fragment>;
}

export const ExplanationContent: React.FC<ExplanationContentProps> = ({
  content,
  compact = false,
  collapsible = false,
  className = '',
}) => {
  const blocks = parseExplanationBlocks(content);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);

  const measureOverflow = () => {
    const el = bodyRef.current;
    if (!el || !collapsible) {
      setIsOverflowing(false);
      return;
    }
    setIsOverflowing(el.scrollHeight > COLLAPSED_PREVIEW_MAX_HEIGHT_PX + 4);
  };

  useLayoutEffect(() => {
    setExpanded(false);
  }, [content, collapsible]);

  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el || !collapsible) {
      setIsOverflowing(false);
      return;
    }
    const check = () => {
      setIsOverflowing(el.scrollHeight > COLLAPSED_PREVIEW_MAX_HEIGHT_PX + 4);
    };
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [content, collapsible, expanded]);

  if (blocks.length === 0) return null;

  const isCollapsedView = collapsible && !expanded && isOverflowing;

  return (
    <div className={className}>
      <div className="relative">
        <div
          ref={bodyRef}
          data-testid="explanation-preview-body"
          data-collapsed={isCollapsedView ? 'true' : 'false'}
          className={`space-y-2 ${
            collapsible && !expanded ? 'max-h-[88px] overflow-hidden' : ''
          }`.trim()}
        >
          {blocks.map((block, bIdx) => {
            if (block.type === 'image') {
              return (
                <ExplanationImageBlock
                  key={`img-${bIdx}`}
                  url={block.url}
                  alt={block.alt}
                  compact={compact}
                  onMediaLayoutChange={measureOverflow}
                />
              );
            }

            if (block.type === 'list') {
              const ListTag = block.ordered ? 'ol' : 'ul';
              return (
                <ListTag
                  key={`list-${bIdx}`}
                  className={`${block.ordered ? 'list-decimal' : 'list-disc'} pl-5 space-y-0.5 ${
                    compact ? 'text-xs' : 'text-xs sm:text-sm'
                  } text-slate-700 dark:text-slate-200 leading-relaxed`}
                >
                  {block.items.map((itemSegs, iIdx) => (
                    <li key={iIdx}>
                      {itemSegs.map((seg, sIdx) => renderInlineSegment(seg, sIdx))}
                    </li>
                  ))}
                </ListTag>
              );
            }

            return (
              <div
                key={`txt-${bIdx}`}
                className={`${
                  compact ? 'text-xs' : 'text-xs sm:text-sm'
                } text-slate-700 dark:text-slate-200 leading-relaxed space-y-1`}
              >
                {block.lines.map((line, lIdx) => (
                  <p key={lIdx} className="min-h-[1.25em]">
                    {line.length === 0
                      ? '\u00A0'
                      : line.map((seg, sIdx) => renderInlineSegment(seg, sIdx))}
                  </p>
                ))}
              </div>
            );
          })}
        </div>

        {isCollapsedView && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-7 bg-gradient-to-t from-slate-50 via-slate-50/80 to-transparent dark:from-slate-950 dark:via-slate-950/80"
          />
        )}
      </div>

      {collapsible && (isOverflowing || expanded) && (
        <button
          type="button"
          data-testid="explanation-toggle-expand-btn"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
        >
          {expanded ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Thu gọn</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Xem thêm</span>
            </>
          )}
        </button>
      )}
    </div>
  );
};
