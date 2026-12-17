import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  MODULE_LABELS,
  QUESTION_TYPE_LABELS,
  type HotspotTarget,
  type HotspotType,
  type IC3Level,
  type IC3Module,
  type IC3ModuleRecord,
  type KnowledgeCategory,
  type KnowledgeCategoryRecord,
  type KnowledgePart,
  type MatchingItem,
  type MatchingPair,
  type MatrixChoiceSlot,
  type Question,
  type QuestionOption,
  type QuestionPayload,
  type QuestionType,
  type TrueFalseStatement,
} from '../types/ic3';
import { api } from '../utils/api';
import {
  buildQuestionPayloadWithImage,
  buildQuestionPayloadWithoutImage,
  diffRemovedExplanationStorageUrls,
  extractExplanationImageUrls,
  extractHotspotStoragePathFromUrl,
  extractImageFileFromClipboardData,
  extractPromptPlainText,
  getDefaultInstructionForQuestionType,
  getHotspotTargetCenter,
  getHotspotTargets,
  normalizeHotspotTargets,
  removeExplanationImageUrl,
  replaceExplanationImageUrls,
  resolveQuestionImageRemovePlan,
  sanitizeExplanationContent,
  sanitizePromptContent,
  shouldExpandExplanationByDefault,
  shouldUploadQuestionImageOnSave,
  type NormalizedParsedQuestion,
  type QuestionAiProvider,
} from '../utils/ic3Rules';
import {
  deleteHotspotImagesFromSupabase,
  isSupabaseConfigured,
  uploadHotspotImageToSupabase,
} from '../utils/supabaseClient';
import {
  ExplanationRichEditor,
  type ExplanationRichEditorHandle,
} from './ExplanationRichEditor';
import { HotspotCanvas } from './HotspotCanvas';
import { PromptUnderlineEditor } from './PromptUnderlineEditor';

async function fileToCompressedDataUrl(
  file: File,
  opts?: { maxWidth?: number; quality?: number }
): Promise<string> {
  const maxWidth = opts?.maxWidth ?? 1400;
  const quality = opts?.quality ?? 0.86;
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không đọc được tệp ảnh đã chọn.'));
    reader.readAsDataURL(file);
  });

  if (file.type === 'image/gif' || file.type === 'image/svg+xml') {
    return rawUrl;
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const output = canvas.toDataURL('image/webp', quality);
      resolve(output && output.length < rawUrl.length ? output : rawUrl);
    };
    img.onerror = () => resolve(rawUrl);
    img.src = rawUrl;
  });
}

async function compressImageFileForUpload(file: File): Promise<File> {
  if (file.type === 'image/gif' || file.type === 'image/svg+xml') {
    return file;
  }
  try {
    const rawUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Không đọc được tệp ảnh.'));
      reader.readAsDataURL(file);
    });
    const blob = await new Promise<Blob | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 1200;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob((result) => resolve(result), 'image/webp', 0.84);
      };
      img.onerror = () => resolve(null);
      img.src = rawUrl;
    });
    if (blob && blob.size > 0 && blob.size < file.size) {
      const baseName = (file.name || 'explanation').replace(/\.[^.]+$/, '');
      return new File([blob], `${baseName}.webp`, { type: 'image/webp' });
    }
  } catch {
    // Giữ nguyên file gốc nếu không nén được
  }
  return file;
}

export interface QuestionDefaultContext {
  module: IC3Module;
  level: IC3Level;
  category: KnowledgeCategory;
  contentCode: string;
  topicOrder: number;
}

interface QuestionEditorModalProps {
  initialQuestion: Question | null;
  defaultContext?: QuestionDefaultContext;
  availableModules?: IC3ModuleRecord[];
  availableCategories?: KnowledgeCategoryRecord[];
  availableParts?: KnowledgePart[];
  serverSupabaseActive?: boolean;
  onClose: () => void;
  onQuestionImageSynced?: (updatedQuestion: Question) => void;
  onSave: (payload: Omit<Question, 'id' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
}

export const QuestionEditorModal: React.FC<QuestionEditorModalProps> = ({
  initialQuestion,
  defaultContext,
  availableModules = [],
  availableCategories = [],
  availableParts = [],
  serverSupabaseActive = false,
  onClose,
  onQuestionImageSynced,
  onSave,
}) => {
  const isContextLocked = !initialQuestion && Boolean(defaultContext);
  const [serverEnvReady, setServerEnvReady] = useState(serverSupabaseActive);
  const serverEnvReadyRef = useRef<boolean>(serverSupabaseActive);
  const persistedQuestionRef = useRef<Question | null>(initialQuestion);
  const sessionUploadedUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    serverEnvReadyRef.current = serverEnvReady;
  }, [serverEnvReady]);

  useEffect(() => {
    if (serverSupabaseActive || isSupabaseConfigured()) {
      setServerEnvReady(true);
      serverEnvReadyRef.current = true;
      return;
    }
    let cancelled = false;
    api
      .health()
      .then((h) => {
        if (!cancelled && h.supabaseConfigured) {
          setServerEnvReady(true);
          serverEnvReadyRef.current = true;
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [serverSupabaseActive]);

  const [module, setModule] = useState<IC3Module>(
    initialQuestion?.module ?? defaultContext?.module ?? 'computing_fundamentals'
  );
  const [level, setLevel] = useState<IC3Level>(
    initialQuestion?.level ?? defaultContext?.level ?? 'LV1'
  );
  const [category, setCategory] = useState<KnowledgeCategory>(
    initialQuestion?.category ?? defaultContext?.category ?? 'GM'
  );
  const [contentCode, setContentCode] = useState<string>(
    initialQuestion?.contentCode ?? defaultContext?.contentCode ?? 'GM1'
  );
  const [topicOrder, setTopicOrder] = useState<number>(
    initialQuestion?.topicOrder ?? defaultContext?.topicOrder ?? 1
  );
  const [type, setType] = useState<QuestionType>(initialQuestion?.type ?? 'single');
  const [prompt, setPrompt] = useState<string>(() =>
    sanitizePromptContent(initialQuestion?.prompt ?? '')
  );
  const [explanationContent, setExplanationContent] = useState<string>(() =>
    sanitizeExplanationContent(initialQuestion?.explanation ?? '')
  );
  const explanationContentRef = useRef<string>(
    sanitizeExplanationContent(initialQuestion?.explanation ?? '')
  );
  const explanationEditorRef = useRef<ExplanationRichEditorHandle | null>(null);
  const [isExplanationOpen, setIsExplanationOpen] = useState<boolean>(() =>
    shouldExpandExplanationByDefault(initialQuestion?.explanation)
  );
  const [explanationImageNote, setExplanationImageNote] = useState<string | null>(
    null
  );
  const [tips, setTips] = useState(initialQuestion?.tips ?? '');

  // Type-specific states
  const initialPayload = initialQuestion?.payload;
  const [options, setOptions] = useState<QuestionOption[]>(
    initialPayload && 'options' in initialPayload
      ? initialPayload.options
      : [
          { id: 'opt_1', text: '' },
          { id: 'opt_2', text: '' },
          { id: 'opt_3', text: '' },
          { id: 'opt_4', text: '' },
        ]
  );
  const [correctOptionId, setCorrectOptionId] = useState<string>(
    initialPayload && 'correctOptionId' in initialPayload
      ? initialPayload.correctOptionId
      : 'opt_1'
  );
  const [correctOptionIds, setCorrectOptionIds] = useState<string[]>(
    initialPayload && 'correctOptionIds' in initialPayload
      ? initialPayload.correctOptionIds
      : ['opt_1']
  );

  const [statements, setStatements] = useState<TrueFalseStatement[]>(
    initialPayload && 'statements' in initialPayload
      ? initialPayload.statements
      : [
          { id: 'st_1', text: '', isTrue: true },
          { id: 'st_2', text: '', isTrue: false },
        ]
  );

  const [matchingLeft, setMatchingLeft] = useState<MatchingItem[]>(
    initialPayload && 'matchingLeft' in initialPayload
      ? initialPayload.matchingLeft
      : [
          { id: 'l1', text: '' },
          { id: 'l2', text: '' },
          { id: 'l3', text: '' },
        ]
  );
  const [matchingRight, setMatchingRight] = useState<MatchingItem[]>(
    initialPayload && 'matchingRight' in initialPayload
      ? initialPayload.matchingRight
      : [
          { id: 'r1', text: '' },
          { id: 'r2', text: '' },
          { id: 'r3', text: '' },
        ]
  );
  const [correctPairs, setCorrectPairs] = useState<MatchingPair[]>(
    initialPayload && 'correctPairs' in initialPayload
      ? initialPayload.correctPairs
      : [
          { leftId: 'l1', rightId: 'r1' },
          { leftId: 'l2', rightId: 'r2' },
          { leftId: 'l3', rightId: 'r3' },
        ]
  );

  const [matrixTemplateText, setMatrixTemplateText] = useState<string>(
    initialQuestion?.type === 'matrix_choice' &&
      initialPayload &&
      'templateText' in initialPayload
      ? initialPayload.templateText
      : 'Để _(1)_ kết quả tìm kiếm bằng cách _(2)_'
  );
  const [matrixOptions, setMatrixOptions] = useState<QuestionOption[]>(
    initialQuestion?.type === 'matrix_choice' &&
      initialPayload &&
      'options' in initialPayload
      ? initialPayload.options
      : [
          { id: 'mopt_1', text: '' },
          { id: 'mopt_2', text: '' },
          { id: 'mopt_3', text: '' },
        ]
  );
  const [matrixSlots, setMatrixSlots] = useState<MatrixChoiceSlot[]>(
    initialQuestion?.type === 'matrix_choice' &&
      initialPayload &&
      'slots' in initialPayload
      ? initialPayload.slots
      : [
          { id: 'slot_1', label: '(1)', correctOptionId: 'mopt_1' },
          { id: 'slot_2', label: '(2)', correctOptionId: 'mopt_2' },
        ]
  );

  // Optional illustration image state (for all non-hotspot question types)
  const illustFileInputRef = useRef<HTMLInputElement | null>(null);
  const [savedIllustImageUrl, setSavedIllustImageUrl] = useState<string>(
    initialQuestion?.type !== 'hotspot' &&
      initialPayload &&
      'imageUrl' in initialPayload &&
      initialPayload.imageUrl
      ? initialPayload.imageUrl
      : ''
  );
  const [pendingIllustFile, setPendingIllustFile] = useState<File | null>(null);
  const [pendingIllustPreviewUrl, setPendingIllustPreviewUrl] = useState<string>('');
  const [illustImageAlt, setIllustImageAlt] = useState<string>(
    initialQuestion?.type !== 'hotspot' &&
      initialPayload &&
      'imageAlt' in initialPayload &&
      initialPayload.imageAlt
      ? initialPayload.imageAlt
      : ''
  );
  const [illustUploadNote, setIllustUploadNote] = useState<string | null>(null);
  const displayedIllustImageUrl = pendingIllustPreviewUrl || savedIllustImageUrl;

  useEffect(() => {
    return () => {
      if (pendingIllustPreviewUrl && pendingIllustPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(pendingIllustPreviewUrl);
      }
    };
  }, [pendingIllustPreviewUrl]);

  const hotspotFileInputRef = useRef<HTMLInputElement | null>(null);
  const [hotspotType, setHotspotType] = useState<HotspotType | undefined>(
    initialPayload && 'hotspotType' in initialPayload
      ? initialPayload.hotspotType
      : undefined
  );
  const [savedHotspotImageUrl, setSavedHotspotImageUrl] = useState<string>(
    initialQuestion?.type === 'hotspot' &&
      initialPayload &&
      'imageUrl' in initialPayload &&
      initialPayload.imageUrl
      ? initialPayload.imageUrl
      : ''
  );
  const [pendingHotspotFile, setPendingHotspotFile] = useState<File | null>(null);
  const [pendingHotspotPreviewUrl, setPendingHotspotPreviewUrl] = useState<string>('');
  const displayedHotspotImageUrl = pendingHotspotPreviewUrl || savedHotspotImageUrl;

  useEffect(() => {
    return () => {
      if (pendingHotspotPreviewUrl && pendingHotspotPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(pendingHotspotPreviewUrl);
      }
    };
  }, [pendingHotspotPreviewUrl]);

  const initialHotspotTargets: HotspotTarget[] =
    initialQuestion?.type === 'hotspot' ? getHotspotTargets(initialPayload) : [];
  const [hotspotTargets, setHotspotTargets] = useState<HotspotTarget[]>(initialHotspotTargets);
  const [activeHotspotIndex, setActiveHotspotIndex] = useState<number>(0);
  const [hotspotDrawMode, setHotspotDrawMode] = useState<'replace_active' | 'add_new'>(
    initialHotspotTargets.length === 0 ? 'add_new' : 'replace_active'
  );
  const hasHotspotTarget = hotspotTargets.length > 0;
  const [imageAlt, setImageAlt] = useState<string>(
    initialQuestion?.type === 'hotspot' &&
      initialPayload &&
      'imageAlt' in initialPayload &&
      initialPayload.imageAlt
      ? initialPayload.imageAlt
      : 'Ảnh câu hỏi chọn điểm trên hình'
  );
  const [uploadingHotspotImage, setUploadingHotspotImage] = useState(false);
  const [hotspotUploadNote, setHotspotUploadNote] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncingStorageAction, setSyncingStorageAction] = useState(false);

  // AI Image-to-Question Auto-Fill state
  const aiScanFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isAiPanelOpen, setIsAiPanelOpen] = useState<boolean>(
    () => !initialQuestion
  );
  const [aiScanFile, setAiScanFile] = useState<File | null>(null);
  const [aiScanPreviewUrl, setAiScanPreviewUrl] = useState<string>('');
  const [aiProvider, setAiProvider] = useState<QuestionAiProvider>('groq');
  const [aiSuggestAnswers, setAiSuggestAnswers] = useState<boolean>(true);
  const [aiParsing, setAiParsing] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSuccessNote, setAiSuccessNote] = useState<string | null>(null);
  const [aiIsDragging, setAiIsDragging] = useState<boolean>(false);

  useEffect(() => {
    return () => {
      if (aiScanPreviewUrl && aiScanPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(aiScanPreviewUrl);
      }
    };
  }, [aiScanPreviewUrl]);

  const hasStorageBackend = () => isSupabaseConfigured() || serverEnvReadyRef.current;

  async function deleteStorageUrlsNow(
    urls: string[],
    excludeQuestionId?: string
  ): Promise<boolean> {
    const storageUrls = Array.from(
      new Set(
        urls
          .map((u) => u.trim())
          .filter((u) => Boolean(extractHotspotStoragePathFromUrl(u)))
      )
    );
    if (storageUrls.length === 0) return true;
    if (!hasStorageBackend()) return true;

    const storagePaths = storageUrls
      .map((u) => extractHotspotStoragePathFromUrl(u))
      .filter((p): p is string => Boolean(p));

    try {
      await api.deleteHotspotImages({
        urls: storageUrls,
        excludeQuestionId,
      });
      for (const url of storageUrls) {
        sessionUploadedUrlsRef.current.delete(url);
      }
      return true;
    } catch (apiErr) {
      if (isSupabaseConfigured() && storagePaths.length > 0) {
        const directRes = await deleteHotspotImagesFromSupabase(storagePaths);
        if (directRes.ok) {
          for (const url of storageUrls) {
            sessionUploadedUrlsRef.current.delete(url);
          }
          return true;
        }
        setError(
          directRes.message ||
            'Không thể xóa ảnh khỏi Supabase Storage.'
        );
        return false;
      }
      setError(
        apiErr instanceof Error
          ? apiErr.message
          : 'Không thể xóa ảnh khỏi Supabase Storage.'
      );
      return false;
    }
  }

  async function uploadImageToStorageNow(
    file: File,
    mode: 'question' | 'explanation' = 'question'
  ): Promise<{ url: string; isStorageUrl: boolean }> {
    const preparedFile =
      mode === 'explanation'
        ? await compressImageFileForUpload(file)
        : file;
    const browserReady = isSupabaseConfigured();

    if (browserReady) {
      const uploaded = await uploadHotspotImageToSupabase(preparedFile);
      if (uploaded.ok && uploaded.url) {
        sessionUploadedUrlsRef.current.add(uploaded.url);
        return { url: uploaded.url, isStorageUrl: true };
      }
    }

    if (serverEnvReadyRef.current) {
      const compressed = await fileToCompressedDataUrl(preparedFile);
      const uploaded = await api.uploadHotspotImage({
        base64DataUrl: compressed,
        fileName: preparedFile.name,
        mimeType: preparedFile.type || 'image/webp',
      });
      if (uploaded.ok && uploaded.url) {
        sessionUploadedUrlsRef.current.add(uploaded.url);
        return { url: uploaded.url, isStorageUrl: true };
      }
      return { url: compressed, isStorageUrl: false };
    }

    const fallbackDataUrl = await fileToCompressedDataUrl(preparedFile);
    return { url: fallbackDataUrl, isStorageUrl: false };
  }

  async function syncPersistedPayloadImage(
    nextUrl: string | null,
    nextAlt?: string
  ): Promise<void> {
    const persisted = persistedQuestionRef.current;
    if (!persisted) return;
    const nextPayload = nextUrl
      ? buildQuestionPayloadWithImage(persisted.payload, nextUrl, nextAlt)
      : buildQuestionPayloadWithoutImage(persisted.payload);
    const updated = await api.updateQuestion(persisted.id, {
      payload: nextPayload,
    });
    persistedQuestionRef.current = updated;
    if (nextUrl) {
      sessionUploadedUrlsRef.current.delete(nextUrl);
    }
    onQuestionImageSynced?.(updated);
  }

  async function syncPersistedExplanationImages(options: {
    removedUrls?: string[];
    replacedPair?: { oldUrl: string; newUrl: string };
  }): Promise<void> {
    const persisted = persistedQuestionRef.current;
    if (!persisted) return;
    let nextExp = sanitizeExplanationContent(persisted.explanation);
    if (options.replacedPair) {
      const { oldUrl, newUrl } = options.replacedPair;
      const oldPath = extractHotspotStoragePathFromUrl(oldUrl);
      const persistedUrls = extractExplanationImageUrls(nextExp);
      const matched = persistedUrls.find(
        (u) =>
          u === oldUrl ||
          (oldPath && extractHotspotStoragePathFromUrl(u) === oldPath)
      );
      if (matched) {
        nextExp = replaceExplanationImageUrls(nextExp, { [matched]: newUrl });
        sessionUploadedUrlsRef.current.delete(newUrl);
      }
    } else if (options.removedUrls && options.removedUrls.length > 0) {
      for (const removedUrl of options.removedUrls) {
        nextExp = removeExplanationImageUrl(nextExp, removedUrl);
      }
    }
    if (nextExp !== sanitizeExplanationContent(persisted.explanation)) {
      const updated = await api.updateQuestion(persisted.id, {
        explanation: nextExp,
      });
      persistedQuestionRef.current = updated;
      onQuestionImageSynced?.(updated);
    }
  }

  async function handleIllustFileSelected(
    file: File | undefined,
    source: 'upload' | 'paste' = 'upload'
  ) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Vui lòng chọn đúng định dạng tệp hình ảnh (PNG, JPG, WebP...).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Ảnh minh họa tải lên không được vượt quá 10 MB.');
      return;
    }
    if (illustFileInputRef.current) {
      illustFileInputRef.current.value = '';
    }
    setError(null);

    const oldUrl = savedIllustImageUrl.trim();
    const cleanName = (file.name || '').replace(/\.[^.]+$/, '').trim();
    const resolvedAlt =
      illustImageAlt.trim() ||
      (cleanName && cleanName.toLowerCase() !== 'image' ? cleanName : '');
    if (!illustImageAlt.trim() && resolvedAlt) {
      setIllustImageAlt(resolvedAlt);
    }

    const previewUrl = URL.createObjectURL(file);
    const actionVerb = source === 'paste' ? 'dán ảnh minh họa' : 'chọn ảnh minh họa';
    setPendingIllustFile(file);
    setPendingIllustPreviewUrl(previewUrl);

    if (hasStorageBackend()) {
      setIllustUploadNote(
        oldUrl
          ? 'Đã lưu bản nháp ảnh minh họa mới. Chỉ khi bấm "Lưu Câu hỏi" ảnh mới mới được tải lên Supabase Storage và thay thế ảnh cũ.'
          : 'Đã lưu bản nháp ảnh minh họa. Ảnh chưa lưu vào dữ liệu — chỉ khi bấm "Lưu Câu hỏi" mới tải lên Supabase Storage và lưu vào cơ sở dữ liệu.'
      );
    } else {
      setIllustUploadNote(
        `Đã ${actionVerb} bản nháp xem trước. Bấm "Lưu Câu hỏi" để lưu ảnh vào câu hỏi.`
      );
    }
  }

  async function handleRemoveIllustImage() {
    const oldUrl = savedIllustImageUrl.trim();
    const plan = resolveQuestionImageRemovePlan({
      savedImageUrl: oldUrl,
      hasPendingDraft: Boolean(pendingIllustFile || pendingIllustPreviewUrl),
      hasStorageBackend: hasStorageBackend(),
      persistedQuestionId: persistedQuestionRef.current?.id,
    });

    setPendingIllustFile(null);
    setPendingIllustPreviewUrl('');
    setSavedIllustImageUrl('');
    setIllustImageAlt('');
    setIllustUploadNote(null);

    if (plan.clearDraftOnly || plan.storageUrlsToDelete.length === 0) {
      return;
    }

    setSyncingStorageAction(true);
    try {
      const deleted = await deleteStorageUrlsNow(
        plan.storageUrlsToDelete,
        persistedQuestionRef.current?.id
      );
      if (
        plan.shouldSyncDb &&
        persistedQuestionRef.current &&
        persistedQuestionRef.current.type !== 'hotspot'
      ) {
        await syncPersistedPayloadImage(null);
      }
      if (deleted) {
        setIllustUploadNote('Đã xóa ảnh minh họa khỏi Supabase Storage.');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể đồng bộ xóa ảnh minh họa.'
      );
    } finally {
      setSyncingStorageAction(false);
    }
  }

  async function handleHotspotFileSelected(
    file: File | undefined,
    source: 'upload' | 'paste' = 'upload'
  ) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Vui lòng chọn đúng định dạng tệp hình ảnh (PNG, JPG, WebP...).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Ảnh tải lên không được vượt quá 10 MB.');
      return;
    }
    if (hotspotFileInputRef.current) {
      hotspotFileInputRef.current.value = '';
    }

    setError(null);
    const oldUrl = savedHotspotImageUrl.trim();
    const cleanName = (file.name || '').replace(/\.[^.]+$/, '').trim();
    const resolvedAlt =
      imageAlt.trim() && imageAlt !== 'Ảnh câu hỏi chọn điểm trên hình'
        ? imageAlt.trim()
        : cleanName && cleanName.toLowerCase() !== 'image'
          ? cleanName
          : imageAlt;
    if (
      (!imageAlt.trim() || imageAlt === 'Ảnh câu hỏi chọn điểm trên hình') &&
      cleanName &&
      cleanName.toLowerCase() !== 'image'
    ) {
      setImageAlt(cleanName);
    }

    const previewUrl = URL.createObjectURL(file);
    const actionVerb = source === 'paste' ? 'dán ảnh' : 'chọn ảnh';
    setPendingHotspotFile(file);
    setPendingHotspotPreviewUrl(previewUrl);
    setHotspotType(undefined);
    setHotspotTargets([]);
    setActiveHotspotIndex(0);
    setHotspotDrawMode('add_new');

    if (hasStorageBackend()) {
      setHotspotUploadNote(
        oldUrl
          ? 'Đã lưu bản nháp ảnh mới. Hãy chọn vùng đáp án đúng — khi bấm "Lưu Câu hỏi", ảnh mới sẽ được tải lên Supabase Storage và thay thế ảnh cũ.'
          : 'Đã lưu bản nháp ảnh. Hãy chọn vùng đáp án đúng trên hình — ảnh sẽ được tải lên Supabase Storage và lưu vào cơ sở dữ liệu khi bấm "Lưu Câu hỏi".'
      );
    } else {
      setHotspotUploadNote(
        `Đã ${actionVerb} bản nháp xem trước. Hãy nhấp vào điểm đúng trên hình rồi bấm "Lưu Câu hỏi".`
      );
    }
  }

  async function handleRemoveHotspotImage() {
    const oldUrl = savedHotspotImageUrl.trim();
    const plan = resolveQuestionImageRemovePlan({
      savedImageUrl: oldUrl,
      hasPendingDraft: Boolean(pendingHotspotFile || pendingHotspotPreviewUrl),
      hasStorageBackend: hasStorageBackend(),
      persistedQuestionId: persistedQuestionRef.current?.id,
    });

    setPendingHotspotFile(null);
    setPendingHotspotPreviewUrl('');
    setSavedHotspotImageUrl('');
    setHotspotType(undefined);
    setHotspotTargets([]);
    setActiveHotspotIndex(0);
    setHotspotDrawMode('add_new');
    setHotspotUploadNote(null);

    if (plan.clearDraftOnly || plan.storageUrlsToDelete.length === 0) {
      return;
    }

    setSyncingStorageAction(true);
    try {
      const deleted = await deleteStorageUrlsNow(
        plan.storageUrlsToDelete,
        persistedQuestionRef.current?.id
      );
      if (
        plan.shouldSyncDb &&
        persistedQuestionRef.current &&
        persistedQuestionRef.current.type === 'hotspot'
      ) {
        await syncPersistedPayloadImage(null);
      }
      if (deleted) {
        setHotspotUploadNote('Đã xóa ảnh khỏi Supabase Storage.');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể đồng bộ xóa ảnh Hotspot.'
      );
    } finally {
      setSyncingStorageAction(false);
    }
  }

  const pendingExplanationFilesRef = useRef<Map<string, File>>(new Map());
  useEffect(() => {
    const filesRef = pendingExplanationFilesRef;
    return () => {
      for (const blobUrl of filesRef.current.keys()) {
        URL.revokeObjectURL(blobUrl);
      }
      filesRef.current.clear();
    };
  }, []);

  function handleExplanationChange(nextValue: string) {
    const prevValue = explanationContentRef.current;
    explanationContentRef.current = nextValue;
    setExplanationContent(nextValue);

    const nextBlobSet = new Set(
      extractExplanationImageUrls(nextValue, { allowBlobUrls: true }).filter(
        (u) => u.startsWith('blob:')
      )
    );
    for (const [blobUrl] of pendingExplanationFilesRef.current.entries()) {
      if (!nextBlobSet.has(blobUrl)) {
        pendingExplanationFilesRef.current.delete(blobUrl);
        URL.revokeObjectURL(blobUrl);
      }
    }

    const removedStorageUrls = diffRemovedExplanationStorageUrls(
      prevValue,
      nextValue
    );
    if (removedStorageUrls.length > 0 && hasStorageBackend()) {
      const hasPendingDraftBlobs = nextBlobSet.size > 0;
      setSyncingStorageAction(true);
      void (async () => {
        try {
          const deleted = await deleteStorageUrlsNow(
            removedStorageUrls,
            persistedQuestionRef.current?.id
          );
          await syncPersistedExplanationImages({
            removedUrls: removedStorageUrls,
          });
          if (deleted) {
            setExplanationImageNote(
              hasPendingDraftBlobs
                ? 'Đã xóa ảnh cũ khỏi Supabase Storage. Ảnh mới sẽ được tải lên khi bấm "Lưu Câu hỏi".'
                : 'Đã xóa ảnh giải thích khỏi Supabase Storage.'
            );
          }
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : 'Không thể xóa ảnh giải thích khỏi Supabase Storage.'
          );
        } finally {
          setSyncingStorageAction(false);
        }
      })();
    }
  }

  function handleRegisterExplanationFile(
    file: File,
    source: 'upload' | 'paste' | 'replace' = 'upload',
    replacedUrl?: string
  ): { previewUrl: string; alt: string } | null {
    if (!file.type.startsWith('image/')) {
      setError('Vui lòng chọn đúng định dạng tệp hình ảnh (PNG, JPG, WebP...).');
      return null;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Ảnh giải thích tải lên không được vượt quá 10 MB.');
      return null;
    }
    setError(null);
    const previewUrl = URL.createObjectURL(file);
    pendingExplanationFilesRef.current.set(previewUrl, file);
    const cleanName = (file.name || '').replace(/\.[^.]+$/, '').trim();
    const defaultAlt =
      cleanName && cleanName.toLowerCase() !== 'image' ? cleanName : '';

    const normalizedReplacedUrl = replacedUrl?.trim() || '';
    const replacedStorageImage = Boolean(
      source === 'replace' &&
        normalizedReplacedUrl &&
        extractHotspotStoragePathFromUrl(normalizedReplacedUrl)
    );

    if (hasStorageBackend()) {
      setExplanationImageNote(
        replacedStorageImage
          ? 'Đang xóa ảnh cũ khỏi Supabase Storage. Ảnh mới sẽ được tải lên khi bấm "Lưu Câu hỏi".'
          : source === 'paste'
            ? 'Đã dán ảnh tại vị trí con trỏ — ảnh sẽ được tải lên Supabase Storage khi bấm "Lưu Câu hỏi".'
            : 'Đã chèn ảnh tại vị trí con trỏ — ảnh sẽ được tải lên Supabase Storage khi bấm "Lưu Câu hỏi".'
      );
    } else {
      const actionVerb =
        source === 'paste'
          ? 'dán ảnh'
          : source === 'replace'
            ? 'đổi ảnh'
            : 'chèn ảnh';
      setExplanationImageNote(
        `Đã ${actionVerb} trực tiếp tại vị trí con trỏ. Bấm "Lưu Câu hỏi" để lưu kèm câu hỏi.`
      );
    }
    return { previewUrl, alt: defaultAlt };
  }

  function applyParsedQuestionToForm(parsed: NormalizedParsedQuestion) {
    setType(parsed.type);
    setPrompt(parsed.prompt);
    setOptions(parsed.options);
    setCorrectOptionId(parsed.correctOptionId);
    setCorrectOptionIds(parsed.correctOptionIds);
    setStatements(parsed.statements);
    setMatchingLeft(parsed.matchingLeft);
    setMatchingRight(parsed.matchingRight);
    setCorrectPairs(parsed.correctPairs);
    setMatrixTemplateText(parsed.matrixTemplateText);
    setMatrixOptions(parsed.matrixOptions);
    setMatrixSlots(parsed.matrixSlots);
    if (parsed.type === 'hotspot' && parsed.hotspotAlt) {
      setImageAlt(parsed.hotspotAlt);
    }
    const sanitizedExp = sanitizeExplanationContent(parsed.explanation);
    explanationContentRef.current = sanitizedExp;
    setExplanationContent(sanitizedExp);
    setIsExplanationOpen(Boolean(sanitizedExp));
    setTips(parsed.tips || '');
    setError(null);
  }

  async function analyzeQuestionImageFile(
    file: File,
    overrideProvider?: QuestionAiProvider
  ) {
    const activeProvider = overrideProvider ?? aiProvider;
    setAiError(null);
    setAiSuccessNote(null);
    setAiParsing(true);
    try {
      const dataUrl = await fileToCompressedDataUrl(file, {
        maxWidth: 1024,
        quality: 0.8,
      });
      const res = await api.parseQuestionFromImage({
        imageBase64DataUrl: dataUrl,
        provider: activeProvider,
        suggestAnswers: aiSuggestAnswers,
        hintType: type,
        contextInfo: {
          level,
          category,
          contentCode,
        },
      });
      applyParsedQuestionToForm(res.parsed);
      const typeLabel = QUESTION_TYPE_LABELS[res.parsed.type] ?? res.parsed.type;
      const engineLabel =
        (res.provider ?? activeProvider) === 'gemini'
          ? 'Gemini Flash-Lite (Phân tích sâu)'
          : 'Groq Vision (Nhanh)';
      const notesParts = [
        `[${engineLabel}] Đã nhận diện dạng "${typeLabel}" và tự động điền vào biểu mẫu bên dưới.`,
      ];
      if (res.parsed.detectedNotes) {
        notesParts.push(res.parsed.detectedNotes);
      } else if (res.parsed.type === 'hotspot') {
        notesParts.push(
          'Với câu Hotspot, hãy bấm "Dùng ảnh này làm Minh họa / Hotspot" rồi khoanh vùng đáp án đúng trên hình.'
        );
      } else {
        notesParts.push('Vui lòng rà soát lại nội dung & đáp án trước khi lưu.');
      }
      setAiSuccessNote(notesParts.join(' '));
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Không thể phân tích ảnh câu hỏi lúc này.'
      );
    } finally {
      setAiParsing(false);
    }
  }

  async function handleAiScanImageSelected(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAiError('Vui lòng chọn đúng định dạng tệp hình ảnh (PNG, JPG, WebP, GIF).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setAiError('Ảnh chụp câu hỏi tải lên không được vượt quá 10 MB.');
      return;
    }
    if (aiScanFileInputRef.current) {
      aiScanFileInputRef.current.value = '';
    }
    const previewUrl = URL.createObjectURL(file);
    setAiScanFile(file);
    setAiScanPreviewUrl(previewUrl);
    await analyzeQuestionImageFile(file);
  }

  async function handleAiPasteFromClipboardButton() {
    if (aiParsing || saving) return;
    setAiError(null);
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.read === 'function'
      ) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imgType = item.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await item.getType(imgType);
            const ext = imgType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'png';
            const file = new File([blob], `clipboard-question.${ext}`, {
              type: imgType,
            });
            await handleAiScanImageSelected(file);
            return;
          }
        }
        setAiError(
          'Clipboard hiện chưa có hình ảnh nào. Hãy chụp màn hình (Win + Shift + S) hoặc sao chép ảnh trước.'
        );
        return;
      }
    } catch {
      // Fallback sang hướng dẫn Ctrl + V nếu trình duyệt chặn đọc clipboard
    }
    setAiError(
      'Hãy nhấp vào khung thả ảnh bên dưới rồi nhấn Ctrl + V (hoặc Cmd + V) để dán trực tiếp ảnh vừa chụp.'
    );
  }

  const pasteHandlerRef = useRef<(file: File) => void>(() => {});
  pasteHandlerRef.current = (file: File) => {
    if (uploadingHotspotImage || saving || syncingStorageAction || aiParsing) {
      return;
    }
    if (type === 'hotspot') {
      void handleHotspotFileSelected(file, 'paste');
    } else {
      void handleIllustFileSelected(file, 'paste');
    }
  };

  const aiPasteHandlerRef = useRef<(file: File) => void>(() => {});
  aiPasteHandlerRef.current = (file: File) => {
    if (aiParsing || saving || syncingStorageAction) return;
    void handleAiScanImageSelected(file);
  };

  useEffect(() => {
    const onWindowPaste = (e: ClipboardEvent) => {
      if (e.target instanceof HTMLElement) {
        if (e.target.closest('[data-explanation-editor="true"]')) {
          return;
        }
        if (e.target.closest('[data-ai-question-import="true"]')) {
          const imageFile = extractImageFileFromClipboardData(e.clipboardData);
          if (!imageFile) return;
          e.preventDefault();
          aiPasteHandlerRef.current(imageFile);
          return;
        }
      }
      const imageFile = extractImageFileFromClipboardData(e.clipboardData);
      if (!imageFile) return;
      e.preventDefault();
      pasteHandlerRef.current(imageFile);
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, []);

  function attachOptionalIllustration(
    payload: Exclude<QuestionPayload, { hotspotTarget: HotspotTarget }>
  ): QuestionPayload {
    if (savedIllustImageUrl && !pendingIllustFile) {
      return {
        ...payload,
        imageUrl: savedIllustImageUrl,
        ...(illustImageAlt.trim() ? { imageAlt: illustImageAlt.trim() } : {}),
      };
    }
    return payload;
  }

  function buildPayload(): QuestionPayload | null {
    if (type === 'single') {
      const cleanOpts = options.filter((o) => o.text.trim());
      if (cleanOpts.length < 2) {
        setError('Cần nhập ít nhất 2 phương án trả lời.');
        return null;
      }
      const validCorrect = cleanOpts.some((o) => o.id === correctOptionId)
        ? correctOptionId
        : cleanOpts[0].id;
      return attachOptionalIllustration({
        options: cleanOpts,
        correctOptionId: validCorrect,
      });
    }

    if (type === 'multiple') {
      const cleanOpts = options.filter((o) => o.text.trim());
      if (cleanOpts.length < 2) {
        setError('Cần nhập ít nhất 2 phương án trả lời.');
        return null;
      }
      const validIds = correctOptionIds.filter((id) =>
        cleanOpts.some((o) => o.id === id)
      );
      if (validIds.length === 0) {
        setError('Phải chọn ít nhất 1 đáp án đúng.');
        return null;
      }
      return attachOptionalIllustration({
        options: cleanOpts,
        correctOptionIds: validIds,
      });
    }

    if (type === 'true_false') {
      const cleanStmts = statements.filter((s) => s.text.trim());
      if (cleanStmts.length === 0) {
        setError('Cần nhập ít nhất 1 ý phát biểu Đúng/Sai.');
        return null;
      }
      return attachOptionalIllustration({ statements: cleanStmts });
    }

    if (type === 'matching') {
      const cleanL = matchingLeft.filter((l) => l.text.trim());
      const cleanR = matchingRight.filter((r) => r.text.trim());
      if (cleanL.length < 2 || cleanR.length < 2) {
        setError('Cần ít nhất 2 mục ở mỗi cột A và B.');
        return null;
      }
      const pairs = cleanL.map((l) => {
        const found = correctPairs.find((p) => p.leftId === l.id);
        return {
          leftId: l.id,
          rightId:
            found && cleanR.some((r) => r.id === found.rightId)
              ? found.rightId
              : cleanR[0].id,
        };
      });
      return attachOptionalIllustration({
        matchingLeft: cleanL,
        matchingRight: cleanR,
        correctPairs: pairs,
      });
    }

    if (type === 'matrix_choice') {
      const cleanOpts = matrixOptions
        .map((o) => ({ ...o, text: o.text.trim() }))
        .filter((o) => o.text.length > 0);
      if (cleanOpts.length < 2) {
        setError('Cần nhập ít nhất 2 cột lựa chọn cho bảng chọn.');
        return null;
      }
      if (matrixSlots.length === 0) {
        setError('Cần có ít nhất 1 chỗ trống trong bảng chọn.');
        return null;
      }
      const validOptIds = new Set(cleanOpts.map((o) => o.id));
      const missingChoice = matrixSlots.some((s) => !validOptIds.has(s.correctOptionId));
      if (missingChoice) {
        setError('Vui lòng chọn 1 đáp án cột có nội dung hợp lệ cho mỗi dòng chỗ trống.');
        return null;
      }
      const cleanSlots: MatrixChoiceSlot[] = matrixSlots.map((s, idx) => ({
        id: s.id,
        label: s.label.trim() || `(${idx + 1})`,
        correctOptionId: s.correctOptionId,
      }));
      return attachOptionalIllustration({
        templateText: matrixTemplateText.trim(),
        options: cleanOpts,
        slots: cleanSlots,
      });
    }

    if (!displayedHotspotImageUrl && !hotspotType) {
      setError('Vui lòng tải lên hình ảnh cho câu hỏi chọn điểm trên hình.');
      return null;
    }
    if (hotspotTargets.length === 0) {
      setError(
        'Vui lòng nhấp chuột hoặc kéo khoanh vùng để chỉ ra ít nhất 1 vùng đáp án đúng trên hình.'
      );
      return null;
    }
    const cleanTargets = normalizeHotspotTargets(hotspotTargets);
    return {
      ...(savedHotspotImageUrl && !pendingHotspotFile
        ? { imageUrl: savedHotspotImageUrl }
        : {}),
      ...(hotspotType && !displayedHotspotImageUrl ? { hotspotType } : {}),
      hotspotTarget: cleanTargets[0],
      hotspotTargets: cleanTargets,
      imageAlt: imageAlt.trim() || 'Ảnh câu hỏi chọn điểm trên hình',
    };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!extractPromptPlainText(prompt)) {
      setError('Vui lòng nhập nội dung câu hỏi.');
      return;
    }
    const basePayload = buildPayload();
    if (!basePayload) return;

    const cleanCategory = category.trim().toUpperCase();
    const cleanContentCode = (contentCode.trim() || `${cleanCategory}1`).toUpperCase();
    const matchedPart = availableParts.find(
      (p) =>
        p.module === module &&
        p.category.trim().toUpperCase() === cleanCategory &&
        p.code.trim().toUpperCase() === cleanContentCode
    );
    const resolvedTopic =
      matchedPart?.title?.trim() ||
      initialQuestion?.topic?.trim() ||
      cleanContentCode ||
      'Tổng hợp';

    setSaving(true);
    try {
      let finalPayload: QuestionPayload = basePayload;
      const activePendingFile =
        type === 'hotspot' ? pendingHotspotFile : pendingIllustFile;
      if (activePendingFile) {
        setUploadingHotspotImage(true);
        try {
          const canUploadStorage = shouldUploadQuestionImageOnSave({
            questionType: type,
            hasPendingFile: Boolean(activePendingFile),
            supabaseConfigured: isSupabaseConfigured() || serverEnvReadyRef.current,
            promptValid: Boolean(extractPromptPlainText(prompt)),
            hotspotImageReady: Boolean(displayedHotspotImageUrl || hotspotType),
            hotspotTargetReady: hasHotspotTarget,
          });
          let resolvedImageUrl = '';
          if (canUploadStorage) {
            const uploaded = await uploadImageToStorageNow(
              activePendingFile,
              'question'
            );
            resolvedImageUrl = uploaded.url;
          } else {
            resolvedImageUrl = await fileToCompressedDataUrl(activePendingFile);
          }
          finalPayload = buildQuestionPayloadWithImage(
            basePayload,
            resolvedImageUrl,
            type === 'hotspot'
              ? imageAlt.trim() || 'Ảnh câu hỏi chọn điểm trên hình'
              : illustImageAlt.trim() || undefined
          );
        } finally {
          setUploadingHotspotImage(false);
        }
      }

      const activeExplanationValue = explanationContentRef.current;
      const pendingBlobUrls = Array.from(
        new Set(
          extractExplanationImageUrls(activeExplanationValue, {
            allowBlobUrls: true,
          }).filter(
            (url) =>
              url.startsWith('blob:') &&
              pendingExplanationFilesRef.current.has(url)
          )
        )
      );

      let finalExplanation = sanitizeExplanationContent(activeExplanationValue);
      if (pendingBlobUrls.length > 0) {
        setUploadingHotspotImage(true);
        try {
          if (hasStorageBackend()) {
            setExplanationImageNote(
              'Đang nén và tải ảnh giải thích lên Supabase Storage...'
            );
          }
          const urlMap: Record<string, string> = {};
          for (const blobUrl of pendingBlobUrls) {
            const pendingFile = pendingExplanationFilesRef.current.get(blobUrl);
            if (!pendingFile) continue;
            const uploaded = await uploadImageToStorageNow(
              pendingFile,
              'explanation'
            );
            urlMap[blobUrl] = uploaded.url;
            pendingExplanationFilesRef.current.delete(blobUrl);
            URL.revokeObjectURL(blobUrl);
            if (explanationEditorRef.current) {
              explanationEditorRef.current.replaceImageUrl(
                blobUrl,
                uploaded.url
              );
            }
          }
          finalExplanation = replaceExplanationImageUrls(
            activeExplanationValue,
            urlMap
          );
          explanationContentRef.current = finalExplanation;
          setExplanationContent(finalExplanation);
        } finally {
          setUploadingHotspotImage(false);
        }
      }

      await onSave(
        {
          module,
          level,
          category: cleanCategory,
          contentCode: cleanContentCode,
          topicOrder: Math.max(1, Math.round(Number(topicOrder) || 1)),
          topic: resolvedTopic,
          type,
          prompt: sanitizePromptContent(prompt),
          instruction: getDefaultInstructionForQuestionType(type),
          payload: finalPayload,
          explanation: finalExplanation,
          tips: tips.trim(),
        },
        initialQuestion?.id
      );
      sessionUploadedUrlsRef.current.clear();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu câu hỏi.');
    } finally {
      setSaving(false);
    }
  }

  function handleCloseModal() {
    const uncommitted = Array.from(sessionUploadedUrlsRef.current);
    sessionUploadedUrlsRef.current.clear();
    if (uncommitted.length > 0 && hasStorageBackend()) {
      void deleteStorageUrlsNow(uncommitted, persistedQuestionRef.current?.id);
    }
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="question-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3
            id="question-modal-title"
            className="font-display text-lg font-semibold text-slate-900 dark:text-white"
          >
            {initialQuestion ? 'Chỉnh sửa Câu hỏi IC3' : 'Soạn Câu hỏi IC3 mới'}
          </h3>
          <button
            type="button"
            aria-label="Đóng trình soạn câu hỏi"
            disabled={saving || syncingStorageAction}
            onClick={handleCloseModal}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-5">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {/* AI Image-to-Question Auto-Fill Panel */}
          <div
            data-ai-question-import="true"
            data-testid="ai-question-import-panel"
            className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/25 p-4 space-y-3"
          >
            <input
              ref={aiScanFileInputRef}
              id="ai-question-image-input"
              data-testid="ai-question-image-input"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={(e) => {
                void handleAiScanImageSelected(e.target.files?.[0]);
              }}
              className="sr-only"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Nhập nhanh từ ảnh chụp câu hỏi (AI)
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Tải ảnh, kéo thả hoặc bấm vào khung dưới rồi nhấn{' '}
                    <kbd className="px-1 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-[10px]">
                      Ctrl + V
                    </kbd>{' '}
                    để AI tự nhận diện dạng câu hỏi &amp; điền biểu mẫu.
                  </p>
                </div>
              </div>

              <button
                type="button"
                data-testid="toggle-ai-import-btn"
                aria-expanded={isAiPanelOpen}
                onClick={() => setIsAiPanelOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 cursor-pointer whitespace-nowrap"
              >
                {isAiPanelOpen ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>Thu gọn</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>Mở nhập từ ảnh</span>
                  </>
                )}
              </button>
            </div>

            {isAiPanelOpen && (
              <div className="space-y-3 pt-1">
                <div
                  role="radiogroup"
                  aria-label="Chọn mô hình AI phân tích ảnh câu hỏi"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={aiProvider === 'groq'}
                    data-testid="ai-provider-groq-btn"
                    disabled={aiParsing || saving}
                    onClick={() => {
                      setAiProvider('groq');
                      setAiError(null);
                    }}
                    className={`text-left rounded-lg border px-3 py-2 transition-colors cursor-pointer disabled:opacity-50 ${
                      aiProvider === 'groq'
                        ? 'border-indigo-500 bg-white dark:bg-slate-900 ring-2 ring-indigo-500/20'
                        : 'border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40 hover:border-indigo-300 dark:hover:border-indigo-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        Lựa chọn 2 · Groq Vision (Mặc định)
                      </span>
                      <span
                        className={`text-[11px] font-medium ${
                          aiProvider === 'groq'
                            ? 'text-indigo-600 dark:text-indigo-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {aiProvider === 'groq' ? 'Đang chọn' : 'Nhanh'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Phản hồi nhanh, hạn mức miễn phí cao — phù hợp câu trắc nghiệm, Đúng/Sai đơn giản.
                    </p>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={aiProvider === 'gemini'}
                    data-testid="ai-provider-gemini-btn"
                    disabled={aiParsing || saving}
                    onClick={() => {
                      setAiProvider('gemini');
                      setAiError(null);
                    }}
                    className={`text-left rounded-lg border px-3 py-2 transition-colors cursor-pointer disabled:opacity-50 ${
                      aiProvider === 'gemini'
                        ? 'border-indigo-500 bg-white dark:bg-slate-900 ring-2 ring-indigo-500/20'
                        : 'border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40 hover:border-indigo-300 dark:hover:border-indigo-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        Lựa chọn 1 · Gemini Flash-Lite
                      </span>
                      <span
                        className={`text-[11px] font-medium ${
                          aiProvider === 'gemini'
                            ? 'text-indigo-600 dark:text-indigo-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {aiProvider === 'gemini' ? 'Đang chọn' : 'Phân tích sâu'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Phù hợp câu phức tạp: bảng chọn _(1)_, ghép cột, Hotspot hoặc suy luận đáp án khó.
                    </p>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      data-testid="ai-suggest-answers-checkbox"
                      checked={aiSuggestAnswers}
                      disabled={aiParsing || saving}
                      onChange={(e) => setAiSuggestAnswers(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>
                      Tự gợi ý đáp án đúng &amp; giải thích nếu ảnh chưa đánh dấu
                    </span>
                  </label>
                </div>

                <div
                  tabIndex={0}
                  data-testid="ai-drop-paste-zone"
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (!aiParsing && !saving) setAiIsDragging(true);
                  }}
                  onDragLeave={() => setAiIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setAiIsDragging(false);
                    if (aiParsing || saving) return;
                    const droppedFile = e.dataTransfer.files?.[0];
                    if (droppedFile) {
                      void handleAiScanImageSelected(droppedFile);
                    }
                  }}
                  className={`rounded-lg border-2 border-dashed p-3.5 transition-colors outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                    aiIsDragging
                      ? 'border-indigo-500 bg-indigo-100/60 dark:bg-indigo-900/30'
                      : 'border-indigo-300/80 dark:border-indigo-800 bg-white/90 dark:bg-slate-900/80'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {aiScanPreviewUrl ? (
                        <img
                          data-testid="ai-scan-preview-img"
                          src={aiScanPreviewUrl}
                          alt="Ảnh câu hỏi đã chụp để AI phân tích"
                          className="w-16 h-16 rounded-lg border border-slate-200 dark:border-slate-700 object-cover bg-slate-100 dark:bg-slate-800 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                          <ImagePlus className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {aiScanFile
                            ? aiScanFile.name
                            : 'Kéo thả ảnh vào đây, bấm Chọn ảnh hoặc nhấp vào khung & nhấn Ctrl + V'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Hỗ trợ PNG, JPG, WebP, GIF (tối đa 10 MB) — Nhận diện cả 6 dạng câu hỏi IC3.
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        data-testid="ai-select-image-btn"
                        disabled={aiParsing || saving}
                        onClick={() => aiScanFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{aiScanFile ? 'Đổi ảnh khác' : 'Chọn ảnh câu hỏi'}</span>
                      </button>

                      <button
                        type="button"
                        data-testid="ai-paste-clipboard-btn"
                        disabled={aiParsing || saving}
                        onClick={() => void handleAiPasteFromClipboardButton()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        <ClipboardPaste className="w-3.5 h-3.5" />
                        <span>Dán từ Clipboard</span>
                      </button>
                    </div>
                  </div>

                  {aiScanFile && (
                    <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid="ai-reanalyze-btn"
                        disabled={aiParsing || saving}
                        onClick={() => void analyzeQuestionImageFile(aiScanFile)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Phân tích lại</span>
                      </button>

                      <button
                        type="button"
                        data-testid="ai-use-image-for-question-btn"
                        disabled={aiParsing || saving || syncingStorageAction}
                        onClick={() => {
                          if (type === 'hotspot') {
                            void handleHotspotFileSelected(aiScanFile, 'upload');
                          } else {
                            void handleIllustFileSelected(aiScanFile, 'upload');
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Dùng ảnh này làm Minh họa / Hotspot</span>
                      </button>

                      <button
                        type="button"
                        data-testid="ai-clear-scan-btn"
                        disabled={aiParsing || saving}
                        onClick={() => {
                          setAiScanFile(null);
                          setAiScanPreviewUrl('');
                          setAiError(null);
                          setAiSuccessNote(null);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 cursor-pointer ml-auto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Bỏ ảnh quét</span>
                      </button>
                    </div>
                  )}
                </div>

                {aiParsing && (
                  <div
                    data-testid="ai-parsing-indicator"
                    className="flex items-center gap-2 p-2.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-xs text-indigo-700 dark:text-indigo-300 font-medium"
                  >
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>
                      {aiProvider === 'gemini'
                        ? 'Gemini Flash-Lite đang phân tích sâu cấu trúc câu hỏi từ ảnh...'
                        : 'Groq Vision đang đọc nhanh cấu trúc câu hỏi từ ảnh...'}
                    </span>
                  </div>
                )}

                {aiSuccessNote && !aiParsing && (
                  <div
                    data-testid="ai-import-success-banner"
                    className="flex items-start gap-2 p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-200"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{aiSuccessNote}</span>
                  </div>
                )}

                {aiError && !aiParsing && (
                  <div
                    role="alert"
                    data-testid="ai-import-error"
                    className="flex items-start gap-2 p-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                    <span>{aiError}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Metadata grid */}
          {(() => {
            const moduleOptions: Array<{ code: string; level: string; title: string }> =
              availableModules.length > 0
                ? availableModules.map((m) => ({
                    code: m.code,
                    level: m.level,
                    title: m.title,
                  }))
                : Object.entries(MODULE_LABELS).map(([code, title]) => ({
                    code,
                    level:
                      code === 'computing_fundamentals'
                        ? 'LV1'
                        : code === 'key_applications'
                          ? 'LV2'
                          : 'LV3',
                    title,
                  }));

            const hasCurrentModule = moduleOptions.some((m) => m.code === module);
            if (!hasCurrentModule && module) {
              moduleOptions.push({ code: module, level, title: `${module} (${level})` });
            }

            const matchedCategories = availableCategories.filter(
              (c) => c.module === module
            );
            const categoryOptions: Array<{ code: string; title: string }> =
              matchedCategories.length > 0
                ? matchedCategories.map((c) => ({ code: c.code, title: c.title }))
                : Object.entries(CATEGORY_LABELS).map(([code, info]) => ({
                    code,
                    title: info.name,
                  }));

            if (
              category &&
              !categoryOptions.some(
                (c) => c.code.toUpperCase() === category.toUpperCase()
              )
            ) {
              categoryOptions.push({ code: category, title: `Nhóm ${category}` });
            }

            const matchingParts = availableParts.filter(
              (p) => p.module === module && p.category === category
            );
            const hasCurrentPart = matchingParts.some(
              (p) => p.code.toLowerCase() === contentCode.trim().toLowerCase()
            );

            return (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-5">
                    <label htmlFor="q-module" className="block text-xs font-medium mb-1">
                      Mô-đun IC3
                    </label>
                    <select
                      id="q-module"
                      disabled={isContextLocked}
                      value={module}
                      onChange={(e) => {
                        const m = e.target.value as IC3Module;
                        setModule(m);
                        const modObj = moduleOptions.find((x) => x.code === m);
                        if (modObj) {
                          setLevel(modObj.level);
                        } else if (m === 'computing_fundamentals') {
                          setLevel('LV1');
                        } else if (m === 'key_applications') {
                          setLevel('LV2');
                        } else if (m === 'living_online') {
                          setLevel('LV3');
                        }
                        const nextCats = availableCategories.filter((c) => c.module === m);
                        const nextCatCode =
                          nextCats.length > 0 &&
                          !nextCats.some(
                            (c) => c.code.toUpperCase() === category.toUpperCase()
                          )
                            ? nextCats[0].code
                            : category;
                        if (nextCatCode !== category) {
                          setCategory(nextCatCode);
                        }
                        const matching = availableParts.filter(
                          (p) => p.module === m && p.category === nextCatCode
                        );
                        if (matching.length > 0) {
                          if (!matching.some((p) => p.code === contentCode)) {
                            setContentCode(matching[0].code);
                          }
                        } else {
                          setContentCode(`${nextCatCode}1`);
                        }
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-500 dark:disabled:text-slate-400 disabled:cursor-not-allowed"
                    >
                      {moduleOptions.map((m) => (
                        <option key={m.code} value={m.code}>
                          {m.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-3">
                    <label htmlFor="q-category" className="block text-xs font-medium mb-1">
                      Nhóm kiến thức
                    </label>
                    <select
                      id="q-category"
                      disabled={isContextLocked}
                      value={category}
                      onChange={(e) => {
                        const nextCat = e.target.value as KnowledgeCategory;
                        setCategory(nextCat);
                        const matching = availableParts.filter(
                          (p) => p.module === module && p.category === nextCat
                        );
                        if (matching.length > 0) {
                          setContentCode(matching[0].code);
                        } else {
                          setContentCode(`${nextCat}1`);
                        }
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-500 dark:disabled:text-slate-400 disabled:cursor-not-allowed"
                    >
                      {categoryOptions.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code} — {c.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-4">
                    <label htmlFor="q-content-code" className="block text-xs font-medium mb-1">
                      Phần kiến thức
                    </label>
                    {matchingParts.length > 0 ? (
                      <select
                        id="q-content-code"
                        disabled={isContextLocked}
                        value={contentCode}
                        onChange={(e) => setContentCode(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-500 dark:disabled:text-slate-400 disabled:cursor-not-allowed"
                      >
                        {matchingParts.map((p) => (
                          <option key={p.id} value={p.code}>
                            {p.code} — {p.title}
                          </option>
                        ))}
                        {!hasCurrentPart && contentCode.trim() && (
                          <option value={contentCode}>{contentCode}</option>
                        )}
                      </select>
                    ) : (
                      <input
                        id="q-content-code"
                        type="text"
                        required
                        disabled={isContextLocked}
                        value={contentCode}
                        onChange={(e) => setContentCode(e.target.value)}
                        placeholder={`${category}1`}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-500 dark:disabled:text-slate-400 disabled:cursor-not-allowed"
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-8">
                    <label htmlFor="q-type" className="block text-xs font-medium mb-1">
                      Dạng câu hỏi
                    </label>
                    <select
                      id="q-type"
                      value={type}
                      onChange={(e) => setType(e.target.value as QuestionType)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {Object.entries(QUESTION_TYPE_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-4">
                    <label htmlFor="q-topic-order" className="block text-xs font-medium mb-1">
                      STT câu hỏi
                    </label>
                    <input
                      id="q-topic-order"
                      type="number"
                      min={1}
                      required
                      value={topicOrder}
                      onChange={(e) =>
                        setTopicOrder(Math.max(1, Number(e.target.value) || 1))
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
              </div>
            );
          })()}

          <div>
            <label htmlFor="q-prompt" className="block text-xs font-medium mb-1">
              Nội dung câu hỏi
            </label>
            <PromptUnderlineEditor
              id="q-prompt"
              value={prompt}
              onChange={setPrompt}
              placeholder="Nhập đề bài hiển thị cho học sinh..."
              disabled={saving || uploadingHotspotImage}
            />
          </div>

          {/* Specialized Form by QuestionType */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-3">
            {(type === 'single' || type === 'multiple') && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {type === 'single'
                      ? 'Các lựa chọn (chọn 1 đáp án đúng)'
                      : 'Các lựa chọn (tích tất cả đáp án đúng)'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setOptions([
                        ...options,
                        { id: `opt_${options.length + 1}_${Date.now()}`, text: '' },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm phương án
                  </button>
                </div>
                <div className="space-y-2">
                  {options.map((opt, idx) => {
                    const checked =
                      type === 'single'
                        ? correctOptionId === opt.id
                        : correctOptionIds.includes(opt.id);
                    return (
                      <div key={opt.id} className="flex items-center gap-2">
                        <input
                          type={type === 'single' ? 'radio' : 'checkbox'}
                          name="correct-option"
                          checked={checked}
                          aria-label={`Đánh dấu phương án ${idx + 1} là đúng`}
                          onChange={() => {
                            if (type === 'single') {
                              setCorrectOptionId(opt.id);
                            } else {
                              setCorrectOptionIds((prev) =>
                                prev.includes(opt.id)
                                  ? prev.filter((x) => x !== opt.id)
                                  : [...prev, opt.id]
                              );
                            }
                          }}
                        />
                        <input
                          type="text"
                          placeholder={`Phương án ${idx + 1}`}
                          value={opt.text}
                          onChange={(e) => {
                            const next = [...options];
                            next[idx] = { ...opt, text: e.target.value };
                            setOptions(next);
                          }}
                          className="flex-1 px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                        {options.length > 2 && (
                          <button
                            type="button"
                            aria-label={`Xóa phương án ${idx + 1}`}
                            onClick={() =>
                              setOptions(options.filter((_, i) => i !== idx))
                            }
                            className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {type === 'true_false' && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Danh sách ý phát biểu Đúng / Sai (học sinh phải đúng toàn bộ)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setStatements([
                        ...statements,
                        { id: `st_${Date.now()}`, text: '', isTrue: true },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm ý
                  </button>
                </div>
                <div className="space-y-2">
                  {statements.map((st, idx) => (
                    <div key={st.id} className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder={`Phát biểu ${idx + 1}`}
                        value={st.text}
                        onChange={(e) => {
                          const next = [...statements];
                          next[idx] = { ...st, text: e.target.value };
                          setStatements(next);
                        }}
                        className="flex-1 px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = [...statements];
                          next[idx] = { ...st, isTrue: !st.isTrue };
                          setStatements(next);
                        }}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer w-20 ${
                          st.isTrue
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'border-red-600 bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                        }`}
                      >
                        {st.isTrue ? 'Đúng' : 'Sai'}
                      </button>
                      {statements.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Xóa ý ${idx + 1}`}
                          onClick={() =>
                            setStatements(statements.filter((_, i) => i !== idx))
                          }
                          className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}

            {type === 'matching' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Cột A (1, 2, 3...) — Cột B (A, B, C...) & Ánh xạ cặp đúng
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const lid = `l_${Date.now()}`;
                      const rid = `r_${Date.now()}`;
                      setMatchingLeft([...matchingLeft, { id: lid, text: '' }]);
                      setMatchingRight([...matchingRight, { id: rid, text: '' }]);
                      setCorrectPairs([...correctPairs, { leftId: lid, rightId: rid }]);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm cặp
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-slate-500">Cột A</div>
                    {matchingLeft.map((item, idx) => (
                      <div key={item.id} className="flex items-center gap-2">
                        <span className="font-mono text-xs w-5 text-slate-500">
                          {idx + 1}.
                        </span>
                        <input
                          type="text"
                          value={item.text}
                          placeholder={`Mục trái ${idx + 1}`}
                          onChange={(e) => {
                            const next = [...matchingLeft];
                            next[idx] = { ...item, text: e.target.value };
                            setMatchingLeft(next);
                          }}
                          className="flex-1 px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-slate-500">Cột B</div>
                    {matchingRight.map((item, idx) => (
                      <div key={item.id} className="flex items-center gap-2">
                        <span className="font-mono text-xs w-5 text-slate-500">
                          {String.fromCharCode(65 + idx)}.
                        </span>
                        <input
                          type="text"
                          value={item.text}
                          placeholder={`Mục phải ${String.fromCharCode(65 + idx)}`}
                          onChange={(e) => {
                            const next = [...matchingRight];
                            next[idx] = { ...item, text: e.target.value };
                            setMatchingRight(next);
                          }}
                          className="flex-1 px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Đáp án ghép cặp đúng:
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {matchingLeft.map((left, idx) => {
                      const pair = correctPairs.find((p) => p.leftId === left.id);
                      return (
                        <div key={left.id} className="flex items-center gap-1.5 text-xs">
                          <span className="font-mono font-semibold">
                            {idx + 1} →
                          </span>
                          <select
                            aria-label={`Đáp án ghép cho mục ${idx + 1}`}
                            value={pair?.rightId ?? matchingRight[0]?.id ?? ''}
                            onChange={(e) => {
                              const rid = e.target.value;
                              setCorrectPairs((prev) => {
                                const without = prev.filter(
                                  (p) => p.leftId !== left.id
                                );
                                return [...without, { leftId: left.id, rightId: rid }];
                              });
                            }}
                            className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          >
                            {matchingRight.map((r, rIdx) => (
                              <option key={r.id} value={r.id}>
                                {String.fromCharCode(65 + rIdx)}. {r.text || '(Trống)'}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {type === 'matrix_choice' && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="matrix-template"
                      className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Các câu cần điền khuyết (dùng ký hiệu <code className="font-mono text-blue-600 dark:text-blue-400">_(1)_</code>, <code className="font-mono text-blue-600 dark:text-blue-400">_(2)_</code>...)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const nextIndex = matrixSlots.length + 1;
                        const slotId = `slot_${nextIndex}_${Date.now()}`;
                        const slotLabel = `(${nextIndex})`;
                        setMatrixSlots([
                          ...matrixSlots,
                          {
                            id: slotId,
                            label: slotLabel,
                            correctOptionId: matrixOptions[0]?.id ?? '',
                          },
                        ]);
                        setMatrixTemplateText((prev) =>
                          prev.trim()
                            ? `${prev.trimEnd()} _(${nextIndex})_`
                            : `_(${nextIndex})_`
                        );
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" /> Thêm &amp; chèn chỗ trống ({matrixSlots.length + 1})
                    </button>
                  </div>
                  <textarea
                    id="matrix-template"
                    rows={3}
                    value={matrixTemplateText}
                    onChange={(e) => setMatrixTemplateText(e.target.value)}
                    placeholder="Ví dụ:&#10;Để _(1)_ kết quả tìm kiếm sử dụng phương pháp _(2)_ bằng cách dùng toán tử AND&#10;Để _(3)_ kết quả tìm kiếm sử dụng phương pháp _(4)_ bằng cách dùng toán tử OR"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Mỗi dòng sẽ hiển thị tương ứng với các vị trí đánh số <span className="font-mono font-semibold text-red-600 dark:text-red-400">_(1)_</span>, <span className="font-mono font-semibold text-red-600 dark:text-red-400">_(2)_</span>... Bảng bên dưới dùng chung danh sách cột cho mọi chỗ trống.
                  </p>
                </div>

                {/* Shared Columns (Options) */}
                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Các cột phương án dùng chung ({matrixOptions.length} cột)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setMatrixOptions([
                          ...matrixOptions,
                          { id: `mopt_${matrixOptions.length + 1}_${Date.now()}`, text: '' },
                        ])
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" /> Thêm cột lựa chọn
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {matrixOptions.map((opt, idx) => (
                      <div key={opt.id} className="flex items-center gap-1.5">
                        <span className="text-xs font-mono text-slate-400 w-5 shrink-0">
                          C{idx + 1}
                        </span>
                        <input
                          type="text"
                          value={opt.text}
                          placeholder={`Cột lựa chọn ${idx + 1} (VD: Mở rộng)`}
                          onChange={(e) => {
                            const next = [...matrixOptions];
                            next[idx] = { ...opt, text: e.target.value };
                            setMatrixOptions(next);
                          }}
                          className="flex-1 min-w-0 px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                        {matrixOptions.length > 2 && (
                          <button
                            type="button"
                            aria-label={`Xóa cột lựa chọn ${idx + 1}`}
                            onClick={() => {
                              const nextOpts = matrixOptions.filter((_, i) => i !== idx);
                              setMatrixOptions(nextOpts);
                              const fallbackId = nextOpts[0]?.id ?? '';
                              setMatrixSlots((prev) =>
                                prev.map((s) =>
                                  s.correctOptionId === opt.id
                                    ? { ...s, correctOptionId: fallbackId }
                                    : s
                                )
                              );
                            }}
                            className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Matrix Radio Grid */}
                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Bảng chọn đáp án đúng cho từng chỗ trống
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextIndex = matrixSlots.length + 1;
                        setMatrixSlots([
                          ...matrixSlots,
                          {
                            id: `slot_${nextIndex}_${Date.now()}`,
                            label: `(${nextIndex})`,
                            correctOptionId: matrixOptions[0]?.id ?? '',
                          },
                        ]);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" /> Thêm dòng ({matrixSlots.length + 1})
                    </button>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-blue-600 text-white">
                          <th className="px-3 py-2 text-left font-semibold border-r border-blue-500/60 w-24">
                            Chỗ trống
                          </th>
                          {matrixOptions.map((opt, oIdx) => (
                            <th
                              key={opt.id}
                              className="px-3 py-2 text-center font-semibold border-r border-blue-500/60 last:border-r-0 min-w-[100px]"
                            >
                              {opt.text.trim() || `Cột ${oIdx + 1}`}
                            </th>
                          ))}
                          {matrixSlots.length > 1 && (
                            <th className="px-2 py-2 text-center font-semibold w-10">
                              Xóa
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {matrixSlots.map((slot, sIdx) => (
                          <tr
                            key={slot.id}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                          >
                            <td className="px-2 py-2 border-r border-slate-200 dark:border-slate-800">
                              <input
                                type="text"
                                aria-label={`Nhãn chỗ trống dòng ${sIdx + 1}`}
                                value={slot.label}
                                onChange={(e) => {
                                  const next = [...matrixSlots];
                                  next[sIdx] = { ...slot, label: e.target.value };
                                  setMatrixSlots(next);
                                }}
                                className="w-16 px-2 py-1 text-xs font-mono font-bold text-center text-red-600 dark:text-red-400 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                              />
                            </td>
                            {matrixOptions.map((opt, oIdx) => {
                              const checked = slot.correctOptionId === opt.id;
                              return (
                                <td
                                  key={opt.id}
                                  className={`px-3 py-2 text-center border-r border-slate-200 dark:border-slate-800 last:border-r-0 ${
                                    checked ? 'bg-blue-50/70 dark:bg-blue-950/40' : ''
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={`matrix-slot-${slot.id}`}
                                    checked={checked}
                                    aria-label={`Chọn ${opt.text.trim() || `Cột ${oIdx + 1}`} cho ${slot.label}`}
                                    onChange={() => {
                                      const next = [...matrixSlots];
                                      next[sIdx] = { ...slot, correctOptionId: opt.id };
                                      setMatrixSlots(next);
                                    }}
                                    className="h-4 w-4 text-blue-600 cursor-pointer"
                                  />
                                </td>
                              );
                            })}
                            {matrixSlots.length > 1 && (
                              <td className="px-2 py-2 text-center">
                                <button
                                  type="button"
                                  aria-label={`Xóa dòng ${slot.label}`}
                                  onClick={() =>
                                    setMatrixSlots(matrixSlots.filter((_, i) => i !== sIdx))
                                  }
                                  className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {type === 'hotspot' && (
              <div className="space-y-3">
                <input
                  ref={hotspotFileInputRef}
                  id="hs-image-upload"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => handleHotspotFileSelected(e.target.files?.[0])}
                  className="sr-only"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Ảnh câu hỏi &amp; Chọn điểm đáp án đúng
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Tải ảnh PNG/JPG/WebP lên hoặc nhấn <kbd className="px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono text-[10px]">Ctrl + V</kbd> để dán ảnh trực tiếp, rồi nhấp vào điểm đúng trên hình.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingHotspotImage || saving || syncingStorageAction}
                      onClick={() => hotspotFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {uploadingHotspotImage ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {uploadingHotspotImage
                          ? 'Đang tải ảnh lên...'
                          : displayedHotspotImageUrl || hotspotType
                            ? 'Đổi ảnh khác'
                            : 'Tải ảnh lên'}
                      </span>
                    </button>
                    {displayedHotspotImageUrl && (
                      <button
                        type="button"
                        data-testid="hotspot-delete-image-btn"
                        disabled={uploadingHotspotImage || saving || syncingStorageAction}
                        onClick={() => void handleRemoveHotspotImage()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Xóa ảnh</span>
                      </button>
                    )}
                  </div>
                </div>

                {hotspotUploadNote && (
                  <div className="p-2.5 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/40 text-xs text-blue-800 dark:text-blue-200">
                    {hotspotUploadNote}
                  </div>
                )}

                <div>
                  <label htmlFor="hs-alt" className="block text-xs font-medium mb-1">
                    Mô tả ảnh (Alt text)
                  </label>
                  <input
                    id="hs-alt"
                    type="text"
                    value={imageAlt}
                    onChange={(e) => setImageAlt(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>

                {displayedHotspotImageUrl || hotspotType ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-semibold">
                          Vùng đáp án đúng ({hotspotTargets.length})
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {' '}
                          — Có thể chọn 1 hoặc nhiều vùng; học sinh nhấp trúng bất kỳ vùng nào đều được tính đúng.
                        </span>
                      </div>
                      {hotspotTargets.length > 0 && (
                        <button
                          type="button"
                          data-testid="hotspot-add-region-btn"
                          onClick={() =>
                            setHotspotDrawMode((prev) =>
                              prev === 'add_new' ? 'replace_active' : 'add_new'
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                            hotspotDrawMode === 'add_new'
                              ? 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
                              : 'bg-white dark:bg-slate-900 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>
                            {hotspotDrawMode === 'add_new'
                              ? 'Đang vẽ vùng mới (Bấm để hủy)'
                              : 'Thêm vùng mới'}
                          </span>
                        </button>
                      )}
                    </div>

                    <HotspotCanvas
                      imageUrl={displayedHotspotImageUrl || undefined}
                      imageAlt={imageAlt}
                      hotspotType={hotspotType}
                      targets={hotspotTargets}
                      hasTarget={hasHotspotTarget}
                      editable
                      activeTargetIndex={activeHotspotIndex}
                      drawMode={hotspotDrawMode}
                      onSelectTargetIndex={(idx) => {
                        setActiveHotspotIndex(idx);
                        setHotspotDrawMode('replace_active');
                      }}
                      onChangeTargets={(next) => {
                        setHotspotTargets(next);
                        setHotspotDrawMode('replace_active');
                      }}
                    />

                    {/* Configured Hotspot Target Regions List */}
                    <div
                      data-testid="hotspot-targets-list"
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
                        <span>Danh sách vùng đáp án đúng ({hotspotTargets.length})</span>
                        {hotspotTargets.length > 0 && (
                          <span className="font-normal text-[11px] text-slate-500 dark:text-slate-400">
                            Chọn một vùng để chỉnh lại vị trí trên ảnh hoặc sửa tên nhãn
                          </span>
                        )}
                      </div>

                      {hotspotTargets.length === 0 ? (
                        <div className="text-xs text-amber-700 dark:text-amber-400 py-1">
                          Chưa có vùng đáp án nào. Hãy nhấp trực tiếp hoặc kéo chuột trên hình để đánh dấu vùng #1.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {hotspotTargets.map((region, idx) => {
                            const isSelected =
                              idx === activeHotspotIndex && hotspotDrawMode === 'replace_active';
                            const center = getHotspotTargetCenter(region);
                            return (
                              <div
                                key={idx}
                                data-testid={`hotspot-target-row-${idx}`}
                                className={`flex flex-wrap sm:flex-nowrap items-center gap-2 p-2 rounded-lg border transition-colors ${
                                  isSelected
                                    ? 'border-blue-400 bg-blue-50/70 dark:border-blue-600 dark:bg-blue-950/35'
                                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40'
                                }`}
                              >
                                <button
                                  type="button"
                                  data-testid={`hotspot-select-region-${idx}`}
                                  onClick={() => {
                                    setActiveHotspotIndex(idx);
                                    setHotspotDrawMode('replace_active');
                                  }}
                                  className={`px-2 py-1 rounded text-xs font-mono font-bold shrink-0 cursor-pointer ${
                                    isSelected
                                      ? 'bg-blue-600 text-white'
                                      : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-700'
                                  }`}
                                  title="Chọn vùng này để chỉnh vị trí trên ảnh"
                                >
                                  #{idx + 1}
                                </button>

                                <input
                                  id={idx === 0 ? 'hs-label' : `hs-label-${idx}`}
                                  data-testid={`hotspot-label-input-${idx}`}
                                  type="text"
                                  aria-label={`Nhãn vùng đáp án ${idx + 1}`}
                                  placeholder={`Tên vùng đáp án ${idx + 1}...`}
                                  value={region.label}
                                  onFocus={() => {
                                    setActiveHotspotIndex(idx);
                                    setHotspotDrawMode('replace_active');
                                  }}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setHotspotTargets((prev) =>
                                      prev.map((item, itemIdx) =>
                                        itemIdx === idx ? { ...item, label: val } : item
                                      )
                                    );
                                  }}
                                  className="flex-1 min-w-[160px] px-2.5 py-1 text-sm rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                />

                                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                                  ({center.x}%, {center.y}%)
                                </span>

                                <button
                                  type="button"
                                  data-testid={`hotspot-delete-region-${idx}`}
                                  aria-label={`Xóa vùng đáp án ${idx + 1}`}
                                  onClick={() => {
                                    const next = hotspotTargets.filter((_, i) => i !== idx);
                                    setHotspotTargets(next);
                                    if (next.length === 0) {
                                      setActiveHotspotIndex(0);
                                      setHotspotDrawMode('add_new');
                                    } else if (activeHotspotIndex >= next.length) {
                                      setActiveHotspotIndex(next.length - 1);
                                    } else if (idx < activeHotspotIndex) {
                                      setActiveHotspotIndex(activeHotspotIndex - 1);
                                    }
                                  }}
                                  className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer shrink-0"
                                  title="Xóa vùng đáp án này"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={uploadingHotspotImage || saving}
                    onClick={() => hotspotFileInputRef.current?.click()}
                    className="w-full py-10 px-4 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-500 dark:hover:border-blue-500 transition-colors flex flex-col items-center justify-center gap-2 text-center cursor-pointer disabled:opacity-50"
                  >
                    {uploadingHotspotImage ? (
                      <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
                    ) : (
                      <ImagePlus className="w-8 h-8 text-slate-400" />
                    )}
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {uploadingHotspotImage
                        ? 'Đang xử lý ảnh...'
                        : 'Bấm để chọn ảnh hoặc nhấn Ctrl + V để dán ảnh trực tiếp'}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Hỗ trợ PNG, JPG, WebP, GIF (tối đa 10 MB)
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Optional Illustration Image for all non-hotspot question types */}
          {type !== 'hotspot' && (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-3">
              <input
                ref={illustFileInputRef}
                id="q-illust-upload"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => handleIllustFileSelected(e.target.files?.[0])}
                className="sr-only"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Hình ảnh minh họa (tùy chọn)
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Không bắt buộc — giáo viên có thể tải ảnh, dán trực tiếp bằng{' '}
                    <kbd className="px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono text-[10px]">
                      Ctrl + V
                    </kbd>
                    , hoặc bỏ trống nếu không cần.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="illust-upload-or-replace-btn"
                    disabled={uploadingHotspotImage || saving || syncingStorageAction}
                    onClick={() => illustFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {uploadingHotspotImage ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                    ) : (
                      <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    )}
                    <span>
                      {uploadingHotspotImage
                        ? 'Đang xử lý ảnh...'
                        : displayedIllustImageUrl
                          ? 'Đổi ảnh minh họa'
                          : 'Thêm ảnh minh họa'}
                    </span>
                  </button>
                  {displayedIllustImageUrl && (
                    <button
                      type="button"
                      data-testid="illust-delete-image-btn"
                      disabled={uploadingHotspotImage || saving || syncingStorageAction}
                      onClick={() => void handleRemoveIllustImage()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa ảnh</span>
                    </button>
                  )}
                </div>
              </div>

              {illustUploadNote && (
                <div
                  data-testid="illust-upload-note"
                  className="p-2.5 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/40 text-xs text-blue-800 dark:text-blue-200"
                >
                  {illustUploadNote}
                </div>
              )}

              {displayedIllustImageUrl && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  <div className="md:col-span-7">
                    <img
                      data-testid="illust-preview-img"
                      src={displayedIllustImageUrl}
                      alt={illustImageAlt.trim() || extractPromptPlainText(prompt) || 'Hình ảnh minh họa câu hỏi'}
                      referrerPolicy="no-referrer"
                      className="max-h-60 w-auto max-w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 object-contain"
                    />
                  </div>
                  <div className="md:col-span-5">
                    <label htmlFor="q-illust-alt" className="block text-xs font-medium mb-1">
                      Mô tả ảnh minh họa (tùy chọn)
                    </label>
                    <input
                      id="q-illust-alt"
                      type="text"
                      value={illustImageAlt}
                      onChange={(e) => setIllustImageAlt(e.target.value)}
                      placeholder="VD: Bảng minh họa thanh công cụ hoặc sơ đồ"
                      className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Explanation & Tips */}
          <div className="space-y-3">
            {(() => {
              const hasExplanationDraft =
                sanitizeExplanationContent(explanationContent, {
                  allowBlobUrls: true,
                }).length > 0;
              return (
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Giải thích đáp án (tùy chọn · lưu DB)
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isExplanationOpen
                          ? 'Soạn thảo giống Word: B/I/U, dán ảnh (Ctrl + V) tại con trỏ & xuống dòng viết tiếp.'
                          : hasExplanationDraft
                            ? 'Câu hỏi đã có nội dung giải thích — bấm "Mở rộng giải thích" để xem hoặc chỉnh sửa.'
                            : 'Không bắt buộc — bấm "Thêm giải thích" khi giáo viên muốn bổ sung lời giải hoặc ảnh minh họa.'}
                      </p>
                    </div>

                    <button
                      type="button"
                      data-testid="toggle-explanation-editor-btn"
                      aria-expanded={isExplanationOpen}
                      aria-controls="explanation-editor-panel"
                      disabled={uploadingHotspotImage || saving}
                      onClick={() => setIsExplanationOpen((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {isExplanationOpen ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                          <span>Thu gọn</span>
                        </>
                      ) : hasExplanationDraft ? (
                        <>
                          <ChevronDown className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          <span>Mở rộng giải thích</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          <span>Thêm giải thích</span>
                        </>
                      )}
                    </button>
                  </div>

                  {isExplanationOpen && (
                    <div id="explanation-editor-panel">
                      <ExplanationRichEditor
                        ref={explanationEditorRef}
                        value={explanationContent}
                        onChange={handleExplanationChange}
                        onRegisterPendingFile={handleRegisterExplanationFile}
                        imageStatusNote={explanationImageNote}
                        disabled={uploadingHotspotImage || saving || syncingStorageAction}
                      />
                    </div>
                  )}
                </div>
              );
            })()}

            <div>
              <label htmlFor="q-tips" className="block text-xs font-medium mb-1">
                Mẹo ghi nhớ (tùy chọn)
              </label>
              <textarea
                id="q-tips"
                data-testid="question-tips-input"
                rows={2}
                value={tips}
                onChange={(e) => setTips(e.target.value)}
                placeholder="Nhập mẹo ghi nhớ hoặc ghi chú nhanh cho câu hỏi (để trống để xóa mẹo)..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={saving || syncingStorageAction}
              onClick={handleCloseModal}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving || uploadingHotspotImage || syncingStorageAction}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {(saving || syncingStorageAction) && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              )}
              <span>
                {uploadingHotspotImage
                  ? 'Đang tải ảnh lên Storage...'
                  : syncingStorageAction
                    ? 'Đang đồng bộ ảnh Storage...'
                    : saving
                      ? 'Đang lưu & đồng bộ...'
                      : 'Lưu Câu hỏi'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
