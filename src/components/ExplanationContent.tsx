import React, { useState } from 'react';
import { ImageOff } from 'lucide-react';
import {
  parseExplanationBlocks,
  type ExplanationInlineSegment,
} from '../utils/ic3Rules';

interface ExplanationContentProps {
  content: string;
  compact?: boolean;
  className?: string;
}

const ExplanationImageBlock: React.FC<{
  url: string;
  alt: string;
  compact?: boolean;
}> = ({ url, alt, compact = false }) => {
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
        onError={() => setFailed(true)}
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
  className = '',
}) => {
  const blocks = parseExplanationBlocks(content);
  if (blocks.length === 0) return null;

  return (
    <div className={`space-y-2 ${className}`.trim()}>
      {blocks.map((block, bIdx) => {
        if (block.type === 'image') {
          return (
            <ExplanationImageBlock
              key={`img-${bIdx}`}
              url={block.url}
              alt={block.alt}
              compact={compact}
            />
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
  );
};
