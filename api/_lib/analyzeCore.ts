import { GoogleGenAI } from '@google/genai';

export const MODEL_NAME = 'gemini-helium';
const ALLOWED_FORMATS = new Set(['auto', 'bullets', 'table', 'paragraph', 'numbered']);

export interface HistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ColumnSummaryInput {
  name: string;
  type: string;
  missingCount: number;
  uniqueCount: number;
  min?: number;
  max?: number;
  sum?: number;
  avg?: number;
  topValues?: Array<{ label: string; count: number }>;
}

export interface GroupSummaryInput {
  groupBy: string;
  groups: Array<{
    label: string;
    count: number;
    metrics: Record<string, { sum: number; avg: number; max: number }>;
  }>;
}

export interface AnalyzeRequestBody {
  query?: unknown;
  format?: unknown;
  fileName?: unknown;
  sheetName?: unknown;
  summary?: unknown;
  columns?: unknown;
  groupSummaries?: unknown;
  headers?: unknown;
  sampleRows?: unknown;
  history?: unknown;
}

export interface PreparedAnalysis {
  systemInstruction: string;
  prompt: string;
  format: string;
}

export interface ValidationFailure {
  status: number;
  error: string;
}

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function buildFormatDirective(format: string): string {
  switch (format) {
    case 'bullets':
      return 'Respond using concise Markdown bullet points (- item). Bold key numbers and labels.';
    case 'table':
      return 'Respond primarily with a clean GitHub-Flavored Markdown table (| Col | Col |). Add a 1-sentence takeaway below if helpful.';
    case 'paragraph':
      return 'Respond in clear, cohesive paragraphs (no bullet lists or tables unless essential).';
    case 'numbered':
      return 'Respond as a clear Markdown numbered list (1. 2. 3.).';
    default:
      return 'Detect the best format from the user question (table for rankings/comparisons, numbered list for step-by-step/top-N, paragraph for explanations, bullet points for summaries). Use clean GitHub-Flavored Markdown.';
  }
}

function safeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function formatStatsBlock(columns: ColumnSummaryInput[]): string {
  return columns
    .slice(0, 60)
    .map((col) => {
      const parts = [
        `- ${col.name} (${col.type}): ${col.uniqueCount} unique, ${col.missingCount} missing`,
      ];
      if (col.type === 'number' && typeof col.min === 'number' && typeof col.max === 'number') {
        parts.push(
          `min=${col.min}, max=${col.max}, avg=${col.avg ?? 'n/a'}, sum=${col.sum ?? 'n/a'}`
        );
      } else if (Array.isArray(col.topValues) && col.topValues.length > 0) {
        const top = col.topValues
          .slice(0, 4)
          .map((t) => `${String(t.label).slice(0, 40)} (${t.count})`)
          .join(', ');
        parts.push(`top=[${top}]`);
      }
      return parts.join(' | ');
    })
    .join('\n');
}

function formatGroupSummariesBlock(groupSummaries: GroupSummaryInput[]): string {
  return groupSummaries
    .slice(0, 3)
    .map((section) => {
      const rows = section.groups
        .slice(0, 15)
        .map((g) => {
          const metricParts = Object.entries(g.metrics)
            .slice(0, 6)
            .map(([col, vals]) => `${col}(sum=${vals.sum}, avg=${vals.avg}, max=${vals.max})`)
            .join(', ');
          return `  - ${g.label} (n=${g.count})${metricParts ? `: ${metricParts}` : ''}`;
        })
        .join('\n');
      return `Grouped by "${section.groupBy}" (exact across ALL rows):\n${rows}`;
    })
    .join('\n\n');
}

export function prepareAnalysis(
  rawBody: unknown
): { ok: true; data: PreparedAnalysis } | { ok: false; failure: ValidationFailure } {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as AnalyzeRequestBody;

  const query = safeString(body.query, 2000);
  if (!query) {
    return { ok: false, failure: { status: 400, error: 'Please enter a question about your data.' } };
  }

  const rawFormat = typeof body.format === 'string' ? body.format : 'auto';
  const format = ALLOWED_FORMATS.has(rawFormat) ? rawFormat : 'auto';

  const headers = Array.isArray(body.headers)
    ? body.headers.slice(0, 80).map((h) => String(h ?? '').slice(0, 120))
    : [];

  if (headers.length === 0) {
    return {
      ok: false,
      failure: { status: 400, error: 'No valid spreadsheet columns were provided.' },
    };
  }

  const sampleRows = Array.isArray(body.sampleRows)
    ? body.sampleRows.slice(0, 150).map((row) =>
        Array.isArray(row)
          ? row.slice(0, headers.length).map((cell) => {
              if (cell === null || cell === undefined) return null;
              if (typeof cell === 'number' || typeof cell === 'boolean') return cell;
              return String(cell).slice(0, 160);
            })
          : []
      )
    : [];

  const fileName = safeString(body.fileName, 160) || 'Uploaded file';
  const sheetName = safeString(body.sheetName, 120) || 'Sheet 1';

  const summaryObj =
    body.summary && typeof body.summary === 'object'
      ? (body.summary as Record<string, unknown>)
      : {};
  const totalRows =
    typeof summaryObj.totalRows === 'number' ? summaryObj.totalRows : sampleRows.length;
  const totalColumns =
    typeof summaryObj.totalColumns === 'number' ? summaryObj.totalColumns : headers.length;
  const missingCells = typeof summaryObj.missingCells === 'number' ? summaryObj.missingCells : 0;
  const duplicateRows = typeof summaryObj.duplicateRows === 'number' ? summaryObj.duplicateRows : 0;
  const completenessRate =
    typeof summaryObj.completenessRate === 'number' ? summaryObj.completenessRate : 100;

  const columns = Array.isArray(body.columns)
    ? (body.columns.slice(0, 80) as ColumnSummaryInput[]).filter(
        (c) => c && typeof c === 'object' && typeof c.name === 'string'
      )
    : [];

  const groupSummaries = Array.isArray(body.groupSummaries)
    ? (body.groupSummaries.slice(0, 3) as GroupSummaryInput[]).filter(
        (g) => g && typeof g === 'object' && typeof g.groupBy === 'string' && Array.isArray(g.groups)
      )
    : [];

  const history: HistoryTurn[] = Array.isArray(body.history)
    ? body.history
        .slice(-8)
        .filter(
          (item): item is HistoryTurn =>
            Boolean(item) &&
            typeof item === 'object' &&
            ((item as HistoryTurn).role === 'user' || (item as HistoryTurn).role === 'assistant') &&
            typeof (item as HistoryTurn).content === 'string'
        )
        .map((item) => ({
          role: item.role,
          content: item.content.slice(0, 1500),
        }))
    : [];

  const systemInstruction = [
    'You are an accurate, concise Spreadsheet & Data Analyst.',
    'You receive exact full-dataset summary statistics, pre-computed group aggregations across ALL rows, and a cleaned sample of rows.',
    'Rules:',
    '- Always cite exact values and prefer the full-dataset stats and grouped aggregations for totals, averages, minimums, maximums, and department/category comparisons.',
    '- When answering row-level rankings (e.g., top 5), compute carefully from the provided rows. If sampleRows is smaller than totalRows, note that the row-level ranking reflects the included sample.',
    '- Respond in the same language the user writes (English, Hindi, or Hinglish) unless asked otherwise.',
    '- Be direct and concise. Do not invent columns or values not present in the dataset.',
    `- Output format rule: ${buildFormatDirective(format)}`,
  ].join('\n');

  const contextParts: string[] = [
    `File: ${fileName} | Sheet: ${sheetName}`,
    `Full Dataset Summary: ${totalRows} rows, ${totalColumns} columns, ${missingCells} missing cells (${completenessRate}% complete), ${duplicateRows} duplicate rows.`,
    columns.length > 0 ? `Column Profiles:\n${formatStatsBlock(columns)}` : '',
    groupSummaries.length > 0 ? formatGroupSummariesBlock(groupSummaries) : '',
    `Columns: ${JSON.stringify(headers)}`,
    `Cleaned Sample Rows (${sampleRows.length} of ${totalRows} rows):\n${JSON.stringify(sampleRows)}`,
  ].filter(Boolean);

  if (history.length > 0) {
    const historyText = history
      .map((turn) => `${turn.role === 'user' ? 'User' : 'Assistant'}: ${turn.content}`)
      .join('\n\n');
    contextParts.push(`Recent Conversation Context:\n${historyText}`);
  }

  contextParts.push(`User Question: ${query}`);

  return {
    ok: true,
    data: {
      systemInstruction,
      prompt: contextParts.join('\n\n'),
      format,
    },
  };
}

export function extractGeminiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = rawMessage.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('403')
  ) {
    return {
      status: 403,
      message:
        'Gemini API key was rejected. Please verify GEMINI_API_KEY in your environment settings (Settings > Secrets or Vercel Environment Variables) and try again.',
    };
  }

  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message:
        'Rate limit or quota reached for the Gemini API. Please wait a moment or check your billing quota.',
    };
  }

  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 502,
      message: 'The configured AI model is temporarily unavailable. Please try again shortly.',
    };
  }

  if (lower.includes('timeout') || lower.includes('aborted')) {
    return {
      status: 504,
      message: 'The AI request timed out. Please try a shorter question or retry.',
    };
  }

  return {
    status: 500,
    message: 'Unable to complete the analysis right now. Please try again in a moment.',
  };
}

function isRetryableError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes('503') || msg.includes('500') || msg.includes('timeout') || msg.includes('overloaded');
}

export async function runWithRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts && isRetryableError(err)) {
        await new Promise((resolve) => setTimeout(resolve, 450 * attempt));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

export async function generateAnalysisText(
  ai: GoogleGenAI,
  prepared: PreparedAnalysis
): Promise<string> {
  const interaction = await runWithRetry(() =>
    ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: prepared.systemInstruction,
      input: prepared.prompt,
      generation_config: { thinking_level: 'minimal' },
      store: false,
    })
  );

  const answer = interaction.output_text?.trim();
  if (!answer) {
    throw new Error('Empty model response');
  }
  return answer;
}
