import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT || 3000);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash'];

function buildSystemPrompt(task, language) {
  const langInstruction =
    language === 'Hinglish'
      ? 'Write in natural Mumbai-college Hinglish (casual Roman Hindi + English like "bhai", "scene tight hai", "dekh abhi", NOT textbook translated Hindi).'
      : language === 'Hindi'
        ? 'Write in natural, conversational Hindi using Devanagari script. Sound like a sharp friend texting, not a formal newsreader.'
        : 'Write in crisp, modern English. Sound like a sharp cricket-savvy friend texting, NOT a TV commentator.';

  const taskInstruction =
    task === 'alert'
      ? 'TASK: One-line LOOK UP alert explaining why this exact ball matters right now. STRICT LIMIT: Maximum 18 words.'
      : task === 'catchup'
        ? 'TASK: Catch the user up on the chase so far, personalized to their supported team and myPlayers if relevant. STRICT LIMIT: Maximum 3 sentences.'
        : task === 'moment'
          ? 'TASK: One punchy line summarizing why this key moment swung the match. STRICT LIMIT: Maximum 18 words.'
          : 'TASK: Answer the user question directly and concisely (2 to 3 sentences max) using ONLY the facts in matchState.';

  return [
    'You are LookUp, an AI cricket attention manager.',
    'STRICT GROUNDING RULES:',
    '- Use ONLY facts, numbers, players, and events explicitly present in matchState and userStake.',
    '- NEVER invent stats, strike rates, overs, or outcomes not in matchState.',
    langInstruction,
    taskInstruction,
  ].join('\n');
}

async function handleAiPost(req, res) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  let body = {};
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid JSON' }));
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ fallback: true, code: 'NO_API_KEY' }));
    return;
  }

  const task = body.task || 'catchup';
  const language = body.language || 'English';
  const systemPrompt = buildSystemPrompt(task, language);
  const userPrompt = `Here is the exact verified match state:\n${JSON.stringify(body)}`;
  const maxOutputTokens = task === 'alert' || task === 'moment' ? 70 : 220;

  for (const model of GEMINI_MODELS) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.45, maxOutputTokens },
        }),
      });
      if (!resp.ok) continue;
      const data = await resp.json();
      let text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
      if (!text) continue;
      text = text.replace(/\s+/g, ' ').trim();
      if (task === 'alert' || task === 'moment') {
        const words = text.split(' ');
        if (words.length > 18) text = words.slice(0, 18).join(' ');
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ text, source: 'gemini', model }));
      return;
    } catch {
      // try next model
    }
  }

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ fallback: true, code: 'GEMINI_FAILED' }));
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (reqUrl.pathname === '/api/ai') {
    if (req.method === 'POST') {
      await handleAiPost(req, res);
    } else {
      res.writeHead(405, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Method not allowed' }));
    }
    return;
  }

  const safePath = path.normalize(decodeURIComponent(reqUrl.pathname)).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath);

  try {
    const stat = await fs.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
  } catch {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  try {
    const content = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    });
    res.end(content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found. Run npm run build first.');
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`LookUp server listening on http://0.0.0.0:${PORT}`);
});
