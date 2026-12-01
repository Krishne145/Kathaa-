import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { handleKathaaRequest } from '../server.js';
import { FIXED_DEMO_EXAMPLES } from '../src/demoService.js';

async function invokeRequest(method, url, bodyObj = null, headers = {}) {
  const payload = bodyObj !== null ? JSON.stringify(bodyObj) : '';
  const req = Readable.from(payload ? [Buffer.from(payload)] : []);
  req.method = method;
  req.url = url;
  req.headers = { host: 'localhost:3000', ...headers };

  return new Promise((resolve, reject) => {
    let statusCode = 200;
    let resHeaders = {};
    const chunks = [];

    const res = {
      writeHead(code, hdrs = {}) {
        statusCode = code;
        resHeaders = hdrs;
      },
      end(data = '') {
        if (data) chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(String(data)));
        const raw = Buffer.concat(chunks).toString('utf8');
        let json = null;
        if ((resHeaders['Content-Type'] || '').includes('application/json')) {
          json = JSON.parse(raw);
        }
        resolve({ status: statusCode, headers: resHeaders, text: raw, data: json });
      }
    };

    handleKathaaRequest(req, res).catch(reject);
  });
}

async function postJson(path, body, headers = {}) {
  return invokeRequest('POST', path, body, headers);
}

test('Health endpoint never leaks API keys and serves static HTML', async () => {
  const healthRes = await invokeRequest('GET', '/api/health');
  assert.equal(healthRes.status, 200);
  const health = healthRes.data;
  assert.equal(health.ok, true);
  assert.equal(typeof health.aiConnected, 'boolean');
  assert.equal('apiKey' in health, false);

  const htmlRes = await invokeRequest('GET', '/');
  assert.equal(htmlRes.status, 200);
  assert.match(htmlRes.text, /Kathaa/);
  assert.match(htmlRes.text, /Your story begins with your voice\./);
  assert.match(htmlRes.text, /Story Memory/);
});

test('Empty input returns required error message', async () => {
  const { status, data } = await postJson('/api/analyze-input', {
    mode: 'demo',
    text: '   ',
    stepKind: 'idea',
    replyLanguage: 'english',
    memory: {}
  });
  assert.equal(status, 400);
  assert.equal(data.ok, false);
  assert.equal(data.error, "I don't see any words yet. Please try again or type.");
});

test('English input: full 3-question flow and draft without invented ending', async () => {
  const ex = FIXED_DEMO_EXAMPLES.english;
  const memory = { characters: [], relationships: [], places: [], events: [], unansweredQuestions: [] };

  const ideaRes = await postJson('/api/analyze-input', {
    mode: 'demo',
    text: ex.idea,
    stepKind: 'idea',
    replyLanguage: 'english',
    memory
  });
  assert.equal(ideaRes.status, 200);
  assert.equal(ideaRes.data.nextSlot, 'character');
  assert.ok(ideaRes.data.uncertainNames.some((n) => n.name === 'Meera'));
  memory.events.push(...ideaRes.data.extractedFacts.events);

  const charRes = await postJson('/api/analyze-input', {
    mode: 'demo',
    text: ex.character,
    stepKind: 'followup',
    questionSlot: 'character',
    replyLanguage: 'english',
    memory
  });
  assert.equal(charRes.data.nextSlot, 'setting');
  memory.characters.push(...charRes.data.extractedFacts.characters);

  const setRes = await postJson('/api/analyze-input', {
    mode: 'demo',
    text: ex.setting,
    stepKind: 'followup',
    questionSlot: 'setting',
    replyLanguage: 'english',
    memory
  });
  assert.equal(setRes.data.nextSlot, 'conflict');
  memory.places.push(...setRes.data.extractedFacts.places);

  const confRes = await postJson('/api/analyze-input', {
    mode: 'demo',
    text: ex.conflict,
    stepKind: 'followup',
    questionSlot: 'conflict',
    replyLanguage: 'english',
    memory
  });
  assert.equal(confRes.data.nextSlot, null);
  memory.events.push(...confRes.data.extractedFacts.events);

  const draftRes = await postJson('/api/generate-draft', {
    mode: 'demo',
    replyLanguage: 'english',
    memory
  });
  assert.equal(draftRes.status, 200);
  assert.ok(
    draftRes.data.wordCount >= 145 && draftRes.data.wordCount <= 250,
    `Expected ~150-250 words, got ${draftRes.data.wordCount}`
  );
  assert.match(draftRes.data.draft, /Meera/);
  assert.match(draftRes.data.draft, /Aarav/);
});

test('Hindi Devanagari input preserves user script and asks Hindi follow-up', async () => {
  const ex = FIXED_DEMO_EXAMPLES.hindi;
  const res = await postJson('/api/analyze-input', {
    mode: 'demo',
    text: ex.idea,
    stepKind: 'idea',
    replyLanguage: 'hindi',
    memory: { characters: [], relationships: [], places: [], events: [], unansweredQuestions: [] }
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.isUnclear, false);
  assert.match(res.data.nextQuestion, /[\u0900-\u097F]/);
  assert.ok(res.data.uncertainNames.some((n) => n.name === 'मीरा'));
});

test('Mixed Hindi-English input is accepted without judgment or unclear flag', async () => {
  const ex = FIXED_DEMO_EXAMPLES.mixed;
  const res = await postJson('/api/analyze-input', {
    mode: 'demo',
    text: ex.idea,
    stepKind: 'idea',
    replyLanguage: 'mixed',
    memory: { characters: [], relationships: [], places: [], events: [], unansweredQuestions: [] }
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.isUnclear, false);
  assert.equal(res.data.nextSlot, 'character');
});

test('Conflicting facts (age and place) are detected and surfaced', async () => {
  const memory = {
    characters: ['Dadi Meera is 72 years old.'],
    relationships: [],
    places: ['In her quiet house in Lucknow.'],
    events: [],
    unansweredQuestions: []
  };

  const ageConflict = await postJson('/api/analyze-input', {
    mode: 'demo',
    text: 'Dadi Meera is 30 years old and lives in Jaipur.',
    stepKind: 'followup',
    questionSlot: 'setting',
    replyLanguage: 'english',
    memory
  });
  assert.equal(ageConflict.status, 200);
  assert.ok(ageConflict.data.conflicts.length >= 2);
  assert.ok(ageConflict.data.conflicts.some((c) => c.summary.includes('72') && c.summary.includes('30')));
  assert.ok(ageConflict.data.conflicts.some((c) => c.summary.includes('Jaipur') && c.summary.includes('Lucknow')));
});

test('Unclear text triggers clarification prompt', async () => {
  const res = await postJson('/api/analyze-input', {
    mode: 'demo',
    text: '???',
    stepKind: 'idea',
    replyLanguage: 'english',
    memory: {}
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.isUnclear, true);
  assert.equal(res.data.unclearPrompt, "I'm not sure about this part. What did you mean?");
});

test('Draft correction proposes updated text and thin details stay brief', async () => {
  const thinMemory = {
    characters: ['Rani'],
    relationships: [],
    places: [],
    events: ['Rani waited near the gate.'],
    unansweredQuestions: ['What was she waiting for?']
  };
  const thinDraft = await postJson('/api/generate-draft', {
    mode: 'demo',
    replyLanguage: 'english',
    memory: thinMemory
  });
  assert.equal(thinDraft.status, 200);
  assert.ok(thinDraft.data.wordCount < 100);
  assert.match(thinDraft.data.draft, /What was she waiting for\?/);

  const correction = await postJson('/api/propose-correction', {
    mode: 'demo',
    replyLanguage: 'english',
    currentDraft: 'Her grandson Aarav wanted to open the trunk.',
    memory: thinMemory,
    correctionRequest: 'Change Aarav to Kabir'
  });
  assert.equal(correction.status, 200);
  assert.match(correction.data.proposedDraft, /Kabir/);
  assert.doesNotMatch(correction.data.proposedDraft, /Aarav/);
});

test('AI failure returns 503 cleanly for recovery', async () => {
  const { status, data } = await postJson(
    '/api/analyze-input',
    {
      mode: 'demo',
      text: 'A short moment on a train.',
      stepKind: 'idea',
      replyLanguage: 'english',
      memory: {}
    },
    { 'x-simulate-ai-error': 'true' }
  );
  assert.equal(status, 503);
  assert.equal(data.ok, false);
  assert.match(data.error, /try again/i);
});

test('Live AI returns 503 AI_NOT_CONNECTED when no key is set', async () => {
  if (process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY) return;
  const { status, data } = await postJson('/api/analyze-input', {
    mode: 'live',
    text: 'A short moment on a train.',
    stepKind: 'idea',
    replyLanguage: 'english',
    memory: {}
  });
  assert.equal(status, 503);
  assert.equal(data.code, 'AI_NOT_CONNECTED');
});
