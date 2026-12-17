import { GoogleGenAI } from '@google/genai';
import {
  extractBase64ImageParts,
  mapGeminiErrorToVietnameseMessage,
  mapGroqErrorToVietnameseMessage,
  normalizeParsedQuestionFromAiOutput,
  parseRawJsonFromModelText,
  resolveQuestionAiProvider,
  type NormalizedParsedQuestion,
  type QuestionAiProvider,
} from '../src/utils/ic3Rules.js';
import type { QuestionType } from '../src/types/ic3.js';

export const GEMINI_QUESTION_PARSER_MODEL = 'gemini-3.5-flash-lite';
export const GROQ_QUESTION_PARSER_MODEL = 'qwen/qwen3.8-27b';
export const GROQ_CHAT_COMPLETIONS_URL =
  'https://api.groq.com/openai/v1/chat/completions';

export class GeminiQuestionParseError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'GeminiQuestionParseError';
    this.status = status;
  }
}

export interface ParseQuestionImageInput {
  imageBase64DataUrl: string;
  provider?: QuestionAiProvider;
  suggestAnswers?: boolean;
  hintType?: QuestionType;
  contextInfo?: {
    level?: string;
    category?: string;
    contentCode?: string;
  };
}

export interface ParseQuestionImageResult {
  parsed: NormalizedParsedQuestion;
  model: string;
  provider: QuestionAiProvider;
}

const COMPACT_JSON_FORMAT_GUIDE =
  '{"type":"single|multiple|true_false|matching|matrix_choice|hotspot","prompt":"...","options":[{"text":"...","isCorrect":true}],"statements":[{"text":"...","isTrue":true}],"matchingLeft":["..."],"matchingRight":["..."],"matchingPairs":[{"leftIndex":0,"rightIndex":0}],"matrixTemplateText":"... _(1)_ ...","matrixOptions":["..."],"matrixSlots":[{"label":"(1)","correctOptionIndex":0}],"hotspotAlt":"...","explanation":"...","tips":"...","detectedNotes":"..."}';

function buildQuestionExtractionPromptContext(
  input: ParseQuestionImageInput
): {
  suggestAnswers: boolean;
  systemInstruction: string;
  promptText: string;
} {
  const suggestAnswers = input.suggestAnswers !== false;
  const contextLine = input.contextInfo
    ? `Ngữ cảnh: ${[
        input.contextInfo.level,
        input.contextInfo.category,
        input.contextInfo.contentCode,
      ]
        .filter(Boolean)
        .join(' · ')}.`
    : '';
  const hintLine = input.hintType
    ? `Gợi ý dạng đang mở: "${input.hintType}" (tự đổi nếu ảnh thuộc dạng khác).`
    : '';

  const systemInstruction = [
    'Bạn là trợ lý số hóa đề thi IC3. Đọc ảnh và trả về duy nhất 1 JSON object hợp lệ (không markdown, chỉ xuất các trường thuộc đúng type đã chọn, bỏ qua mảng của dạng khác).',
    'Loại type: "single" (1 đáp án), "multiple" (nhiều đáp án), "true_false" (Đúng/Sai), "matching" (nối cột), "matrix_choice" (điền khuyết _(1)_, _(2)_), "hotspot" (nhấp vị trí trên ảnh).',
    'Quy tắc: Giữ nguyên ngôn ngữ gốc; bọc từ khóa phủ định/nhấn mạnh gạch dưới (KHÔNG, NGOẠI TRỪ, NOT, EXCEPT...) bằng <u>...</u>; bỏ tiền tố "A.", "B.", "1.".',
    suggestAnswers
      ? 'Nếu ảnh chưa đánh dấu đáp án, hãy chọn đáp án đúng chuẩn IC3 và viết explanation cực ngắn (1-2 câu tiếng Việt), tips 1 câu ngắn. Để trống detectedNotes nếu không có lưu ý đặc biệt.'
      : 'Chỉ đánh dấu đáp án nếu thấy ký hiệu sẵn trong ảnh; để trống explanation, tips và detectedNotes.',
    `Định dạng JSON bắt buộc:\n${COMPACT_JSON_FORMAT_GUIDE}`,
  ].join('\n');

  const promptText = [
    'Trích xuất câu hỏi IC3 từ ảnh thành JSON.',
    contextLine,
    hintLine,
  ]
    .filter(Boolean)
    .join('\n');

  return { suggestAnswers, systemInstruction, promptText };
}

async function parseWithGroqVision(
  input: ParseQuestionImageInput,
  parts: { mimeType: string; base64Data: string }
): Promise<ParseQuestionImageResult> {
  const apiKey = (process.env.GROQ_API_KEY || '').trim();
  if (!apiKey) {
    throw new GeminiQuestionParseError(
      503,
      'Chưa cấu hình GROQ_API_KEY trên máy chủ cho Lựa chọn 1 (Groq Vision mặc định). Vui lòng tạo key miễn phí tại console.groq.com và dán vào Settings > Secrets (tên biến GROQ_API_KEY), hoặc chuyển sang Lựa chọn 2 (Gemini AI).'
    );
  }

  const { systemInstruction, promptText } =
    buildQuestionExtractionPromptContext(input);

  const dataUrl = `data:${parts.mimeType};base64,${parts.base64Data}`;

  const callGroq = async (useJsonMode: boolean) => {
    const bodyPayload: Record<string, unknown> = {
      model: GROQ_QUESTION_PARSER_MODEL,
      temperature: 0.1,
      max_completion_tokens: 1800,
      reasoning_effort: 'none',
      messages: [
        {
          role: 'system',
          content: systemInstruction,
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: promptText,
            },
            {
              type: 'image_url',
              image_url: {
                url: dataUrl,
              },
            },
          ],
        },
      ],
    };
    if (useJsonMode) {
      bodyPayload.response_format = { type: 'json_object' };
    }
    return fetch(GROQ_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(bodyPayload),
    });
  };

  try {
    let res = await callGroq(true);
    let rawBody = await res.text();

    if (!res.ok && res.status === 400 && rawBody.includes('json_validate_failed')) {
      res = await callGroq(false);
      rawBody = await res.text();
    }

    if (!res.ok) {
      let detail = rawBody;
      try {
        const errJson = JSON.parse(rawBody) as {
          error?: { message?: string; code?: string };
        };
        detail = `${errJson?.error?.code || ''} ${errJson?.error?.message || rawBody}`;
      } catch {
        // Giữ nguyên rawBody nếu không phải JSON
      }
      const mapped = mapGroqErrorToVietnameseMessage(res.status, detail);
      throw new GeminiQuestionParseError(mapped.status, mapped.message);
    }

    const payload = JSON.parse(rawBody) as {
      choices?: Array<{
        message?: { content?: string | null };
      }>;
    };
    const rawText = payload?.choices?.[0]?.message?.content?.trim() || '';
    const parsedJson = parseRawJsonFromModelText(rawText);
    const normalized = normalizeParsedQuestionFromAiOutput(parsedJson);

    return {
      parsed: normalized,
      model: GROQ_QUESTION_PARSER_MODEL,
      provider: 'groq',
    };
  } catch (err) {
    if (err instanceof GeminiQuestionParseError) {
      throw err;
    }
    const rawMsg = err instanceof Error ? err.message : String(err ?? '');
    const mapped = mapGroqErrorToVietnameseMessage(502, rawMsg);
    throw new GeminiQuestionParseError(mapped.status, mapped.message);
  }
}

async function parseWithGeminiFlashLite(
  input: ParseQuestionImageInput,
  parts: { mimeType: string; base64Data: string }
): Promise<ParseQuestionImageResult> {
  const apiKey = (
    process.env.GEMINI_CUSTOM_API_KEY ||
    process.env.GEMINI_API_KEY ||
    ''
  ).trim();
  if (!apiKey) {
    throw new GeminiQuestionParseError(
      503,
      'Chưa cấu hình GEMINI_API_KEY (hoặc GEMINI_CUSTOM_API_KEY) trên máy chủ cho Lựa chọn 2 (Gemini AI). Vui lòng thiết lập khóa trong Settings > Secrets hoặc dùng Lựa chọn 1 (Groq Vision).'
    );
  }

  const { systemInstruction, promptText } =
    buildQuestionExtractionPromptContext(input);

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  try {
    const interaction = await ai.interactions.create({
      model: GEMINI_QUESTION_PARSER_MODEL,
      system_instruction: systemInstruction,
      generation_config: {
        thinking_level: 'minimal',
      },
      input: [
        {
          type: 'image',
          mime_type: parts.mimeType,
          data: parts.base64Data,
          resolution: 'medium',
        },
        {
          type: 'text',
          text: promptText,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim() || '';
    const parsedJson = parseRawJsonFromModelText(rawText);
    const normalized = normalizeParsedQuestionFromAiOutput(parsedJson);

    return {
      parsed: normalized,
      model: GEMINI_QUESTION_PARSER_MODEL,
      provider: 'gemini',
    };
  } catch (err) {
    if (err instanceof GeminiQuestionParseError) {
      throw err;
    }
    const mapped = mapGeminiErrorToVietnameseMessage(err);
    throw new GeminiQuestionParseError(mapped.status, mapped.message);
  }
}

export async function parseQuestionFromImageWithGemini(
  input: ParseQuestionImageInput
): Promise<ParseQuestionImageResult> {
  const parts = extractBase64ImageParts(input.imageBase64DataUrl);
  if (!parts) {
    throw new GeminiQuestionParseError(
      400,
      'Dữ liệu hình ảnh không hợp lệ. Vui lòng chọn ảnh PNG, JPG, WebP hoặc GIF.'
    );
  }

  const provider = resolveQuestionAiProvider(input.provider);
  if (provider === 'gemini') {
    return parseWithGeminiFlashLite(input, parts);
  }
  return parseWithGroqVision(input, parts);
}
