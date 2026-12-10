import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Underline } from 'lucide-react';
import {
  extractPromptPlainText,
  parsePromptLines,
  sanitizePromptContent,
} from '../utils/ic3Rules';

interface PromptUnderlineEditorProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  disabled?: boolean;
}

function serializePromptElement(root: HTMLElement): string {
  const serializeNode = (node: Node, underline: boolean): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      const raw = (node.textContent || '').replace(/\u00A0/g, ' ');
      if (!raw) return '';
      return underline ? `<u>${raw}</u>` : raw;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === 'br') {
      return '\n';
    }

    const styleUnderline = (
      el.style?.textDecoration ||
      el.style?.textDecorationLine ||
      ''
    )
      .toLowerCase()
      .includes('underline');

    const nextUnderline =
      underline || tag === 'u' || tag === 'ins' || styleUnderline;

    const isBlock = tag === 'div' || tag === 'p' || tag === 'li';
    let inner = '';
    for (let i = 0; i < el.childNodes.length; i += 1) {
      inner += serializeNode(el.childNodes[i], nextUnderline);
    }

    if (isBlock) {
      const normalizedInner = inner === '\n' ? '' : inner;
      return `${normalizedInner}\n`;
    }
    return inner;
  };

  let raw = '';
  for (let i = 0; i < root.childNodes.length; i += 1) {
    const child = root.childNodes[i];
    const isBlock =
      child.nodeType === Node.ELEMENT_NODE &&
      ['div', 'p', 'li'].includes((child as HTMLElement).tagName.toLowerCase());
    if (isBlock && raw.length > 0 && !raw.endsWith('\n')) {
      raw += '\n';
    }
    raw += serializeNode(child, false);
  }

  return sanitizePromptContent(raw);
}

export const PromptUnderlineEditor: React.FC<PromptUnderlineEditorProps> = ({
  id = 'q-prompt',
  value,
  onChange,
  placeholder = 'Nhập đề bài hiển thị cho học sinh...',
  disabled = false,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastSerializedRef = useRef<string>(sanitizePromptContent(value));
  const [isEmpty, setIsEmpty] = useState<boolean>(
    () => extractPromptPlainText(value).length === 0
  );
  const [activeUnderline, setActiveUnderline] = useState<boolean>(false);

  const syncFromDom = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const serialized = serializePromptElement(el);
    lastSerializedRef.current = serialized;
    setIsEmpty(extractPromptPlainText(serialized).length === 0);
    onChange(serialized);
  }, [onChange]);

  const hydrateFromValue = useCallback((rawVal: string) => {
    const el = editorRef.current;
    if (!el) return;
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
    const lines = parsePromptLines(rawVal);
    if (lines.length === 0) return;

    lines.forEach((line) => {
      const lineDiv = document.createElement('div');
      if (line.length === 0) {
        lineDiv.appendChild(document.createElement('br'));
      } else {
        for (const seg of line) {
          const textNode = document.createTextNode(seg.text);
          if (seg.underline) {
            const u = document.createElement('u');
            u.appendChild(textNode);
            lineDiv.appendChild(u);
          } else {
            lineDiv.appendChild(textNode);
          }
        }
      }
      el.appendChild(lineDiv);
    });
  }, []);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const cleanIncoming = sanitizePromptContent(value);
    if (cleanIncoming !== lastSerializedRef.current || el.childNodes.length === 0) {
      hydrateFromValue(cleanIncoming);
      lastSerializedRef.current = cleanIncoming;
      setIsEmpty(extractPromptPlainText(cleanIncoming).length === 0);
    }
  }, [value, hydrateFromValue]);

  const refreshFormatState = useCallback(() => {
    const el = editorRef.current;
    if (!el || typeof document === 'undefined') return;
    const sel = document.getSelection();
    if (!sel || !sel.anchorNode || !el.contains(sel.anchorNode)) {
      setActiveUnderline(false);
      return;
    }
    try {
      setActiveUnderline(document.queryCommandState('underline'));
    } catch {
      // Bỏ qua nếu trình duyệt không hỗ trợ
    }
  }, []);

  useEffect(() => {
    const handleSelChange = () => refreshFormatState();
    document.addEventListener('selectionchange', handleSelChange);
    return () => document.removeEventListener('selectionchange', handleSelChange);
  }, [refreshFormatState]);

  const toggleUnderline = useCallback(() => {
    if (disabled) return;
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    try {
      document.execCommand('underline', false);
    } catch {
      // Bỏ qua nếu không thực thi được
    }
    syncFromDom();
    refreshFormatState();
  }, [disabled, refreshFormatState, syncFromDom]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'u') {
      e.preventDefault();
      toggleUnderline();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const plainText = e.clipboardData.getData('text/plain');
    if (plainText) {
      e.preventDefault();
      e.stopPropagation();
      try {
        document.execCommand('insertText', false, plainText);
      } catch {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          range.deleteContents();
          range.insertNode(document.createTextNode(plainText));
          range.collapse(false);
        }
      }
      syncFromDom();
      refreshFormatState();
    }
  };

  return (
    <div className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/40 focus-within:border-blue-500">
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
        <div
          className="flex items-center gap-1"
          role="toolbar"
          aria-label="Định dạng nội dung câu hỏi"
        >
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={toggleUnderline}
            aria-label="Gạch dưới chữ nhấn mạnh"
            aria-pressed={activeUnderline}
            title="Gạch dưới chữ nhấn mạnh (Ctrl + U)"
            data-testid="prompt-underline-btn"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
              activeUnderline
                ? 'bg-blue-600 text-white'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <Underline className="w-3.5 h-3.5" />
            <span>Gạch dưới</span>
          </button>
        </div>

        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Bôi đen dòng/từ cần nhấn mạnh rồi bấm Gạch dưới (Ctrl + U)
        </span>
      </div>

      <div className="relative">
        {isEmpty && (
          <div className="pointer-events-none absolute inset-x-3 top-2 text-sm text-slate-400 dark:text-slate-500 select-none">
            {placeholder}
          </div>
        )}
        <div
          ref={editorRef}
          id={id}
          role="textbox"
          aria-multiline="true"
          aria-required="true"
          aria-label="Nội dung câu hỏi"
          contentEditable={!disabled}
          suppressContentEditableWarning
          onInput={syncFromDom}
          onBlur={() => {
            syncFromDom();
            refreshFormatState();
          }}
          onKeyUp={refreshFormatState}
          onMouseUp={refreshFormatState}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          className="min-h-[68px] max-h-52 overflow-y-auto px-3 py-2 text-sm text-slate-900 dark:text-slate-100 leading-relaxed focus:outline-none break-words"
        />
      </div>
    </div>
  );
};
