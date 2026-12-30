import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-helium';

const ALLOWED_FORMATS = new Set(['auto', 'bullets', 'table', 'paragraph', 'numbered']);

interface HistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

interface ColumnSummaryInput {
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

interface AnalyzeRequestBody {
  query?: unknown;
  format?: unknown;
  fileName?: unknown;
  sheetName?: unknown;
  summary?: unknown;
  columns?: unknown;
  headers?: unknown;
  sampleRows?: unknown;
  history?: unknown;
}

function getGeminiClient(): GoogleGenAI | null {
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
      const parts = [`- ${col.name} (${col.type}): ${col.uniqueCount} unique, ${col.missingCount} missing`];
      if (col.type === 'number' && typeof col.min === 'number' && typeof col.max === 'number') {
        parts.push(`min=${col.min}, max=${col.max}, avg=${col.avg ?? 'n/a'}, sum=${col.sum ?? 'n/a'}`);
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

function extractGeminiError(err: unknown): { status: number; message: string } {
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
        'Gemini API access was rejected. Please check your GEMINI_API_KEY configuration in Settings > Secrets and try again.',
    };
  }

  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message:
        'Rate limit or quota reached for the Gemini API. Please wait a moment or check your billing quota in Settings > Secrets.',
    };
  }

  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 502,
      message: 'The configured AI model is temporarily unavailable. Please try again shortly.',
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

async function runWithRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts && isRetryableError(err)) {
        await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.post('/api/analyze', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as AnalyzeRequestBody;

  const query = safeString(body.query, 2000);
  if (!query) {
    res.status(400).json({ error: 'Please enter a question about your data.' });
    return;
  }

  const rawFormat = typeof body.format === 'string' ? body.format : 'auto';
  const format = ALLOWED_FORMATS.has(rawFormat) ? rawFormat : 'auto';

  const headers = Array.isArray(body.headers)
    ? body.headers.slice(0, 80).map((h) => String(h ?? '').slice(0, 120))
    : [];

  if (headers.length === 0) {
    res.status(400).json({ error: 'No valid spreadsheet columns were provided.' });
    return;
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
    body.summary && typeof body.summary === 'object' ? (body.summary as Record<string, unknown>) : {};
  const totalRows = typeof summaryObj.totalRows === 'number' ? summaryObj.totalRows : sampleRows.length;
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

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'GEMINI_API_KEY is not configured on the server. Please add it in Settings > Secrets and try again.',
    });
    return;
  }

  const systemInstruction = [
    'You are an accurate, concise Spreadsheet & Data Analyst.',
    'You receive full-dataset summary statistics computed across ALL rows plus a cleaned sample of rows.',
    'Rules:',
    '- Always cite exact values and use the full-dataset summary statistics for totals, averages, minimums, maximums, and missing-value counts.',
    '- When answering row-level rankings (e.g., top 5), compute carefully from the provided rows. If sampleRows is smaller than totalRows, explicitly note that the ranking reflects the included sample.',
    '- Respond in the same language the user writes (English, Hindi, or Hinglish) unless asked otherwise.',
    '- Keep responses focused, accurate, and easy to scan. Do not invent columns or values not present in the dataset.',
    `- Output format rule: ${buildFormatDirective(format)}`,
  ].join('\n');

  const contextParts: string[] = [
    `File: ${fileName} | Sheet: ${sheetName}`,
    `Full Dataset Summary: ${totalRows} rows, ${totalColumns} columns, ${missingCells} missing cells (${completenessRate}% complete), ${duplicateRows} duplicate rows.`,
    columns.length > 0 ? `Column Profiles:\n${formatStatsBlock(columns)}` : '',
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

  try {
    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: MODEL_NAME,
        system_instruction: systemInstruction,
        input: contextParts.join('\n\n'),
        generation_config: { thinking_level: 'low' },
        store: false,
      })
    );

    const answer = interaction.output_text?.trim();
    if (!answer) {
      res.status(502).json({
        error: 'The AI did not return a text insight for this query. Please rephrase and try again.',
      });
      return;
    }

    res.json({ answer });
  } catch (err) {
    const { status, message } = extractGeminiError(err);
    console.error('[api/analyze]', status, err instanceof Error ? err.message : String(err));
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      if (fs.existsSync(indexHtmlPath)) {
        res.sendFile(indexHtmlPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart Excel Analyzer listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
