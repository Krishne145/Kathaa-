import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from './src/envLoader.js';
import {
  getAiStatus,
  aiAnalyzeInput,
  aiNextQuestion,
  aiGenerateDraft,
  aiProposeCorrection
} from './src/aiService.js';
import {
  FIXED_DEMO_EXAMPLES,
  demoAnalyzeInput,
  demoNextQuestion,
  demoGenerateDraft,
  demoProposeCorrection
} from './src/demoService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');

loadEnvFile(path.join(__dirname, '.env'));

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1024 * 1024) {
        reject(new Error('Request body too large'));
      }
    });
    req.on('end', () => {
      if (!data.trim()) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(reqPath, res) {
  const safePath = reqPath === '/' ? '/index.html' : reqPath;
  const resolved = path.normalize(path.join(PUBLIC_DIR, safePath));
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(resolved, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
}

export async function handleKathaaRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers?.host || 'localhost'}`);

  // Health / AI connection status (never exposes keys)
  if (req.method === 'GET' && url.pathname === '/api/health') {
    const status = getAiStatus();
    return sendJson(res, 200, {
      ok: true,
      aiConnected: status.aiConnected,
      provider: status.provider,
      demoExamples: FIXED_DEMO_EXAMPLES
    });
  }

  if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
    try {
      const body = await readBody(req);

      // Optional simulated failure header for acceptance testing without mutating app state
      if (req.headers?.['x-simulate-ai-error'] === 'true' || body.simulateError === true) {
        return sendJson(res, 503, {
          ok: false,
          error: 'Could not reach the AI service right now. Please try again.'
        });
      }

      const useDemo = body.mode === 'demo';
      const status = getAiStatus();

      if (!useDemo && !status.aiConnected) {
        return sendJson(res, 503, {
          ok: false,
          code: 'AI_NOT_CONNECTED',
          error: 'Live AI is not connected. You can try again once connected or switch to the Scripted demo.'
        });
      }

      if (url.pathname === '/api/analyze-input') {
        if (!String(body.text || '').trim()) {
          return sendJson(res, 400, {
            ok: false,
            error: "I don't see any words yet. Please try again or type."
          });
        }
        const result = useDemo
          ? demoAnalyzeInput(body)
          : await aiAnalyzeInput(body);
        return sendJson(res, 200, { ok: true, ...result });
      }

      if (url.pathname === '/api/next-question') {
        const result = useDemo
          ? demoNextQuestion(body)
          : await aiNextQuestion(body);
        return sendJson(res, 200, { ok: true, ...result });
      }

      if (url.pathname === '/api/generate-draft') {
        const result = useDemo
          ? demoGenerateDraft(body)
          : await aiGenerateDraft(body);
        return sendJson(res, 200, { ok: true, ...result });
      }

      if (url.pathname === '/api/propose-correction') {
        const result = useDemo
          ? demoProposeCorrection(body)
          : await aiProposeCorrection(body);
        return sendJson(res, 200, { ok: true, ...result });
      }

      return sendJson(res, 404, { ok: false, error: 'Unknown API route' });
    } catch (err) {
      return sendJson(res, 502, {
        ok: false,
        error: err.message || 'AI or network request failed.'
      });
    }
  }

  if (req.method === 'GET') {
    return serveStatic(url.pathname, res);
  }

  res.writeHead(405);
  res.end('Method Not Allowed');
}

export function createKathaaServer() {
  return http.createServer(handleKathaaRequest);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const port = Number(process.env.PORT) || 3000;
  const server = createKathaaServer();
  server.listen(port, () => {
    const status = getAiStatus();
    console.log(`Kathaa server listening on http://localhost:${port} (AI connected: ${status.aiConnected})`);
  });
}
