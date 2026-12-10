import React from 'react';
import { parsePromptLines } from '../utils/ic3Rules';

interface PromptContentProps {
  content: string;
  inline?: boolean;
  className?: string;
}

export const PromptContent: React.FC<PromptContentProps> = ({
  content,
  inline = false,
  className,
}) => {
  const lines = parsePromptLines(content);
  if (lines.length === 0) return null;

  return (
    <span className={className}>
      {lines.map((line, lIdx) => (
        <React.Fragment key={lIdx}>
          {lIdx > 0 && (inline ? ' ' : <br />)}
          {line.map((seg, sIdx) =>
            seg.underline ? (
              <u
                key={sIdx}
                className="underline decoration-2 underline-offset-4"
              >
                {seg.text}
              </u>
            ) : (
              <React.Fragment key={sIdx}>{seg.text}</React.Fragment>
            )
          )}
        </React.Fragment>
      ))}
    </span>
  );
};
