import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  extractGeminiError,
  generateAnalysisText,
  getGeminiClient,
  prepareAnalysis,
} from './_lib/analyzeCore';

interface ServerlessRequest extends IncomingMessage {
  body?: unknown;
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: ServerlessRequest): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body);
      } catch {
        return null;
      }
    }
    return req.body;
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  const maxBytes = 2 * 1024 * 1024;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      throw new Error('Request payload too large');
    }
    chunks.push(buf);
  }

  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
}

export default async function handler(req: ServerlessRequest, res: ServerResponse): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Allow', 'POST, OPTIONS');
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  let parsedBody: unknown;
  try {
    parsedBody = await readJsonBody(req);
  } catch {
    sendJson(res, 413, { error: 'Request payload is too large. Please try a smaller sample.' });
    return;
  }

  if (parsedBody === null) {
    sendJson(res, 400, { error: 'Invalid JSON request body.' });
    return;
  }

  const prepared = prepareAnalysis(parsedBody);
  if (prepared.ok === false) {
    sendJson(res, prepared.failure.status, { error: prepared.failure.error });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    sendJson(res, 503, {
      error:
        'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in Vercel Project Settings > Environment Variables (or Settings > Secrets) and redeploy.',
    });
    return;
  }

  try {
    const answer = await generateAnalysisText(ai, prepared.data);
    sendJson(res, 200, { answer });
  } catch (err) {
    const { status, message } = extractGeminiError(err);
    console.error('[api/analyze]', status, err instanceof Error ? err.message : String(err));
    sendJson(res, status, { error: message });
  }
}
