import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bold, ImagePlus, Italic, Underline } from 'lucide-react';
import {
  extractImageFileFromClipboardData,
  isSafeExplanationImageUrl,
  parseExplanationBlocks,
  sanitizeExplanationContent,
  type ExplanationInlineSegment,
} from '../utils/ic3Rules';

interface ExplanationRichEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  onRegisterPendingFile: (
    file: File,
    source: 'upload' | 'paste'
  ) => { previewUrl: string; alt: string } | null;
  imageStatusNote?: string | null;
  disabled?: boolean;
}

function createInlineSegmentNode(seg: ExplanationInlineSegment): Node {
  let target: Node = document.createTextNode(seg.text);
  if (seg.underline) {
    const u = document.createElement('u');
    u.appendChild(target);
    target = u;
  }
  if (seg.italic) {
    const i = document.createElement('i');
    i.appendChild(target);
    target = i;
  }
  if (seg.bold) {
    const b = document.createElement('b');
    b.appendChild(target);
    target = b;
  }
  return target;
}

function wrapWithFormatFlags(
  content: string,
  bold: boolean,
  italic: boolean,
  underline: boolean
): string {
  if (!content) return '';
  let out = content;
  if (underline) out = `<u>${out}</u>`;
  if (italic) out = `<i>${out}</i>`;
  if (bold) out = `<b>${out}</b>`;
  return out;
}

function serializeElementToExplanation(root: HTMLElement): string {
  const serializeNode = (
    node: Node,
    bold: boolean,
    italic: boolean,
    underline: boolean
  ): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      const raw = (node.textContent || '').replace(/\u00A0/g, ' ');
      return wrapWithFormatFlags(raw, bold, italic, underline);
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (el.dataset.expImageBlock === 'true') {
      const url = (el.dataset.expImgUrl || '').trim();
      const alt = (el.dataset.expImgAlt || '')
        .replace(/[\[\]<>\r\n]/g, ' ')
        .trim();
      if (!isSafeExplanationImageUrl(url, { allowBlobUrls: true })) return '';
      return `\n![${alt}](${url})\n`;
    }

    if (tag === 'img') {
      const url = (el.getAttribute('src') || '').trim();
      const alt = (el.getAttribute('alt') || '')
        .replace(/[\[\]<>\r\n]/g, ' ')
        .trim();
      if (!isSafeExplanationImageUrl(url, { allowBlobUrls: true })) return '';
      return `\n![${alt}](${url})\n`;
    }

    if (tag === 'br') {
      return '\n';
    }

    const styleBold =
      el.style?.fontWeight === 'bold' ||
      (Number(el.style?.fontWeight) >= 600 &&
        !Number.isNaN(Number(el.style?.fontWeight)));
    const styleItalic = el.style?.fontStyle === 'italic';
    const styleUnderline = (
      el.style?.textDecoration ||
      el.style?.textDecorationLine ||
      ''
    )
      .toLowerCase()
      .includes('underline');

    const nextBold = bold || tag === 'b' || tag === 'strong' || styleBold;
    const nextItalic = italic || tag === 'i' || tag === 'em' || styleItalic;
    const nextUnderline =
      underline || tag === 'u' || tag === 'ins' || styleUnderline;

    const isBlock = tag === 'div' || tag === 'p' || tag === 'li';
    let inner = '';
    for (let i = 0; i < el.childNodes.length; i += 1) {
      inner += serializeNode(
        el.childNodes[i],
        nextBold,
        nextItalic,
        nextUnderline
      );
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
    raw += serializeNode(child, false, false, false);
  }

  return sanitizeExplanationContent(raw, { allowBlobUrls: true });
}

function hasMeaningfulContent(fragment: DocumentFragment | HTMLElement): boolean {
  if (fragment.textContent && fragment.textContent.trim().length > 0) {
    return true;
  }
  const imgs = fragment.querySelectorAll('img, [data-exp-image-block="true"]');
  return imgs.length > 0;
}

export const ExplanationRichEditor: React.FC<ExplanationRichEditorProps> = ({
  value,
  onChange,
  onRegisterPendingFile,
  imageStatusNote,
  disabled = false,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastSerializedRef = useRef<string>(
    sanitizeExplanationContent(value, { allowBlobUrls: true })
  );

  const [isEmpty, setIsEmpty] = useState<boolean>(
    () =>
      parseExplanationBlocks(value, { allowBlobUrls: true }).length === 0
  );
  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
  });

  const syncFromDom = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const serialized = serializeElementToExplanation(el);
    lastSerializedRef.current = serialized;
    setIsEmpty(
      parseExplanationBlocks(serialized, { allowBlobUrls: true }).length === 0
    );
    onChange(serialized);
  }, [onChange]);

  const buildImageBlockElement = useCallback(
    (url: string, alt: string): HTMLElement => {
      const wrapper = document.createElement('div');
      wrapper.contentEditable = 'false';
      wrapper.dataset.expImageBlock = 'true';
      wrapper.dataset.expImgUrl = url;
      wrapper.dataset.expImgAlt = alt;
      wrapper.className =
        'my-2 relative inline-block max-w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-2 select-none align-top';

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.dataset.expRemoveBtn = 'true';
      removeBtn.setAttribute('aria-label', 'Xóa ảnh khỏi giải thích');
      removeBtn.title = 'Xóa ảnh này';
      removeBtn.textContent = '× Xóa ảnh';
      removeBtn.className =
        'absolute top-2.5 right-2.5 px-2 py-0.5 text-[11px] font-medium rounded bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/60 shadow-sm cursor-pointer';
      removeBtn.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
      });
      removeBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const editor = editorRef.current;
        if (!editor) return;
        const nextSibling = wrapper.nextSibling;
        wrapper.remove();
        if (editor.childNodes.length === 0) {
          const emptyDiv = document.createElement('div');
          emptyDiv.appendChild(document.createElement('br'));
          editor.appendChild(emptyDiv);
        }
        editor.focus();
        if (nextSibling && editor.contains(nextSibling)) {
          const range = document.createRange();
          range.setStart(nextSibling, 0);
          range.collapse(true);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
        }
        syncFromDom();
      });

      const img = document.createElement('img');
      img.src = url;
      img.alt = alt || 'Ảnh giải thích đáp án';
      img.referrerPolicy = 'no-referrer';
      img.draggable = false;
      img.className =
        'max-h-52 w-auto max-w-full rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 object-contain block';

      wrapper.appendChild(removeBtn);
      wrapper.appendChild(img);

      if (alt.trim()) {
        const caption = document.createElement('div');
        caption.className =
          'mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-md';
        caption.textContent = alt.trim();
        wrapper.appendChild(caption);
      }

      return wrapper;
    },
    [syncFromDom]
  );

  const hydrateFromValue = useCallback(
    (rawVal: string) => {
      const el = editorRef.current;
      if (!el) return;
      while (el.firstChild) {
        el.removeChild(el.firstChild);
      }
      const blocks = parseExplanationBlocks(rawVal, { allowBlobUrls: true });
      if (blocks.length === 0) return;

      blocks.forEach((block) => {
        if (block.type === 'image') {
          el.appendChild(buildImageBlockElement(block.url, block.alt));
          return;
        }
        for (const line of block.lines) {
          const lineDiv = document.createElement('div');
          if (line.length === 0) {
            lineDiv.appendChild(document.createElement('br'));
          } else {
            for (const seg of line) {
              lineDiv.appendChild(createInlineSegmentNode(seg));
            }
          }
          el.appendChild(lineDiv);
        }
      });

      const last = el.lastElementChild as HTMLElement | null;
      if (last && last.dataset.expImageBlock === 'true') {
        const trailingLine = document.createElement('div');
        trailingLine.appendChild(document.createElement('br'));
        el.appendChild(trailingLine);
      }
    },
    [buildImageBlockElement]
  );

  // Hydrate initial or externally updated value without clobbering active typing cursor
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const cleanIncoming = sanitizeExplanationContent(value, {
      allowBlobUrls: true,
    });
    if (cleanIncoming !== lastSerializedRef.current || el.childNodes.length === 0) {
      hydrateFromValue(cleanIncoming);
      lastSerializedRef.current = cleanIncoming;
      setIsEmpty(
        parseExplanationBlocks(cleanIncoming, { allowBlobUrls: true }).length === 0
      );
    }
  }, [value, hydrateFromValue]);

  const refreshFormatState = useCallback(() => {
    const el = editorRef.current;
    if (!el || typeof document === 'undefined') return;
    const sel = document.getSelection();
    if (!sel || !sel.anchorNode || !el.contains(sel.anchorNode)) {
      setActiveFormats({ bold: false, italic: false, underline: false });
      return;
    }
    try {
      setActiveFormats({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
      });
    } catch {
      // Bỏ qua nếu trình duyệt không hỗ trợ
    }
  }, []);

  useEffect(() => {
    const handleSelChange = () => refreshFormatState();
    document.addEventListener('selectionchange', handleSelChange);
    return () => document.removeEventListener('selectionchange', handleSelChange);
  }, [refreshFormatState]);

  const applyFormatCommand = (command: 'bold' | 'italic' | 'underline') => {
    if (disabled) return;
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    try {
      document.execCommand(command, false);
    } catch {
      // Bỏ qua nếu không thực thi được
    }
    syncFromDom();
    refreshFormatState();
  };

  const insertImageAtCaret = useCallback(
    (url: string, alt: string) => {
      const el = editorRef.current;
      if (!el) return;
      el.focus();

      const imgBlock = buildImageBlockElement(url, alt);
      const makeEditableLine = () => {
        const d = document.createElement('div');
        d.appendChild(document.createElement('br'));
        return d;
      };

      const sel = window.getSelection();
      let range: Range | null =
        sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
      if (!range || !el.contains(range.startContainer)) {
        range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
      }

      if (!range.collapsed) {
        range.deleteContents();
      }

      // Tìm node con trực tiếp của editorEl chứa vị trí con trỏ
      let topNode: Node | null = range.startContainer;
      while (topNode && topNode.parentNode !== el) {
        topNode = topNode.parentNode;
      }

      const isBlockElementNode = (n: Node | null): boolean => {
        if (!n || n.nodeType !== Node.ELEMENT_NODE) return false;
        const elem = n as HTMLElement;
        return (
          elem.dataset.expImageBlock === 'true' ||
          ['div', 'p', 'li'].includes(elem.tagName.toLowerCase())
        );
      };

      // Nếu topNode là text hoặc thẻ inline (<b>, <i>, <u>...) nằm trực tiếp dưới editorEl,
      // gom các node inline liên tiếp quanh nó thành 1 <div> dòng để tách đúng tại vị trí con trỏ.
      if (topNode && topNode !== el && !isBlockElementNode(topNode)) {
        const savedContainer = range.startContainer;
        const savedOffset = range.startOffset;
        let runStart: Node = topNode;
        while (runStart.previousSibling && !isBlockElementNode(runStart.previousSibling)) {
          runStart = runStart.previousSibling;
        }
        let runEnd: Node = topNode;
        while (runEnd.nextSibling && !isBlockElementNode(runEnd.nextSibling)) {
          runEnd = runEnd.nextSibling;
        }
        const wrapperLine = document.createElement('div');
        el.insertBefore(wrapperLine, runStart);
        let cur: Node | null = runStart;
        while (cur) {
          const next: Node | null = cur === runEnd ? null : cur.nextSibling;
          wrapperLine.appendChild(cur);
          cur = next;
        }
        range.setStart(savedContainer, savedOffset);
        range.collapse(true);
        topNode = wrapperLine;
      }

      let focusLine: HTMLElement;

      if (!topNode || topNode === el) {
        el.appendChild(imgBlock);
        focusLine = makeEditableLine();
        el.appendChild(focusLine);
      } else if (
        topNode.nodeType === Node.ELEMENT_NODE &&
        (topNode as HTMLElement).dataset.expImageBlock === 'true'
      ) {
        topNode.parentNode?.insertBefore(imgBlock, topNode.nextSibling);
        focusLine = makeEditableLine();
        imgBlock.parentNode?.insertBefore(focusLine, imgBlock.nextSibling);
      } else {
        const lineEl = topNode as HTMLElement;
        const afterRange = document.createRange();
        afterRange.setStart(range.startContainer, range.startOffset);
        afterRange.setEnd(lineEl, lineEl.childNodes.length);
        const afterFrag = afterRange.extractContents();

        const afterLine = document.createElement('div');
        if (hasMeaningfulContent(afterFrag)) {
          afterLine.appendChild(afterFrag);
        } else {
          afterLine.appendChild(document.createElement('br'));
        }

        const insertRef = lineEl.nextSibling;
        el.insertBefore(imgBlock, insertRef);
        el.insertBefore(afterLine, imgBlock.nextSibling);
        if (!hasMeaningfulContent(lineEl)) {
          lineEl.remove();
        }
        focusLine = afterLine;
      }

      // Di chuyển con trỏ xuống dòng ngay sau ảnh để gõ tiếp tự nhiên như Word
      const newRange = document.createRange();
      newRange.setStart(focusLine, 0);
      newRange.collapse(true);
      sel?.removeAllRanges();
      sel?.addRange(newRange);

      syncFromDom();
      refreshFormatState();
    },
    [buildImageBlockElement, refreshFormatState, syncFromDom]
  );

  const handleFileInsert = useCallback(
    (file: File | undefined, source: 'upload' | 'paste') => {
      if (!file || disabled) return;
      const registered = onRegisterPendingFile(file, source);
      if (!registered) return;
      insertImageAtCaret(registered.previewUrl, registered.alt);
    },
    [disabled, insertImageAtCaret, onRegisterPendingFile]
  );

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const imageFile = extractImageFileFromClipboardData(e.clipboardData);
    if (imageFile) {
      e.preventDefault();
      e.stopPropagation();
      handleFileInsert(imageFile, 'paste');
      return;
    }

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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled || e.key !== 'Backspace') return;
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || !sel.isCollapsed || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    if (range.startOffset !== 0) return;

    let topNode: Node | null = range.startContainer;
    while (topNode && topNode.parentNode !== el) {
      topNode = topNode.parentNode;
    }
    if (!topNode || topNode === el) return;
    const prev = topNode.previousSibling as HTMLElement | null;
    if (prev && prev.dataset?.expImageBlock === 'true') {
      // Bảo vệ không cho Backspace ở đầu dòng có chữ vô tình xóa mất ảnh phía trên
      if (topNode.nodeType === Node.ELEMENT_NODE && hasMeaningfulContent(topNode as HTMLElement)) {
        e.preventDefault();
      }
    }
  };

  return (
    <div
      data-explanation-editor="true"
      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/40 focus-within:border-blue-500"
    >
      <input
        ref={fileInputRef}
        id="q-explanation-image-upload"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={(e) => {
          const file = e.target.files?.[0];
          handleFileInsert(file, 'upload');
          if (fileInputRef.current) fileInputRef.current.value = '';
        }}
        className="sr-only"
      />

      {/* Formatting & Inline Image Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
        <div
          className="flex items-center gap-1"
          role="toolbar"
          aria-label="Định dạng giải thích đáp án"
        >
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyFormatCommand('bold')}
            aria-label="In đậm"
            aria-pressed={activeFormats.bold}
            title="In đậm (Ctrl + B)"
            data-testid="explanation-bold-btn"
            className={`p-1.5 rounded text-xs transition-colors cursor-pointer disabled:opacity-50 ${
              activeFormats.bold
                ? 'bg-blue-600 text-white'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyFormatCommand('italic')}
            aria-label="In nghiêng"
            aria-pressed={activeFormats.italic}
            title="In nghiêng (Ctrl + I)"
            data-testid="explanation-italic-btn"
            className={`p-1.5 rounded text-xs transition-colors cursor-pointer disabled:opacity-50 ${
              activeFormats.italic
                ? 'bg-blue-600 text-white'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyFormatCommand('underline')}
            aria-label="Gạch dưới"
            aria-pressed={activeFormats.underline}
            title="Gạch dưới (Ctrl + U)"
            data-testid="explanation-underline-btn"
            className={`p-1.5 rounded text-xs transition-colors cursor-pointer disabled:opacity-50 ${
              activeFormats.underline
                ? 'bg-blue-600 text-white'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <Underline className="w-3.5 h-3.5" />
          </button>
          <span
            aria-hidden="true"
            className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700"
          />
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => fileInputRef.current?.click()}
            data-testid="explanation-add-image-btn"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Chèn ảnh tại con trỏ</span>
          </button>
        </div>

        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Ctrl+B/I/U · Ctrl+V dán ảnh trực tiếp rồi Enter viết tiếp như Word
        </span>
      </div>

      {/* Word-like Inline Rich Text + Image Editor */}
      <div className="relative">
        {isEmpty && (
          <div className="pointer-events-none absolute inset-x-3 top-2.5 text-sm text-slate-400 dark:text-slate-500 select-none">
            Nhập giải thích đáp án — bôi đen để In đậm/Nghiêng/Gạch dưới, dán ảnh (Ctrl + V) ngay tại vị trí con trỏ rồi xuống dòng viết tiếp...
          </div>
        )}
        <div
          ref={editorRef}
          id="q-explanation"
          role="textbox"
          aria-multiline="true"
          aria-label="Giải thích đáp án (lưu DB)"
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
          className="min-h-[128px] max-h-80 overflow-y-auto px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 leading-relaxed focus:outline-none break-words"
        />
      </div>

      {imageStatusNote && (
        <div className="px-3 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-blue-50/60 dark:bg-blue-950/30 text-[11px] text-blue-700 dark:text-blue-300">
          {imageStatusNote}
        </div>
      )}
    </div>
  );
};
