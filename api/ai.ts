import type { VercelRequest, VercelResponse } from '@vercel/node';

type Task = 'alert' | 'catchup' | 'ask' | 'moment';
type Language = 'English' | 'Hinglish' | 'Hindi';

interface AiRequestBody {
  task?: Task;
  language?: Language;
  matchState?: Record<string, unknown>;
  userStake?: {
    supportedTeam?: string;
    myPlayers?: string[];
    mode?: string;
  };
  reasonCode?: string;
  question?: string;
}

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash'];

function buildSystemPrompt(task: Task, language: Language): string {
  const langInstruction =
    language === 'Hinglish'
      ? 'Write in natural Mumbai-college Hinglish (casual Roman Hindi + English like "bhai", "scene tight hai", "dekh abhi", NOT textbook translated Hindi).'
      : language === 'Hindi'
        ? 'Write in natural, conversational Hindi using Devanagari script. Sound like a sharp friend texting, not a formal newsreader.'
        : 'Write in crisp, modern English. Sound like a sharp cricket-savvy friend texting, NOT a TV commentator.';

  const taskInstruction =
    task === 'alert'
      ? 'TASK: One-line LOOK UP alert explaining why this exact ball matters right now. STRICT LIMIT: Maximum 18 words. No hashtags, no emojis overload.'
      : task === 'catchup'
        ? 'TASK: Catch the user up on the chase so far, personalized to their supported team and myPlayers if relevant. STRICT LIMIT: Maximum 3 sentences.'
        : task === 'moment'
          ? 'TASK: One punchy line summarizing why this key moment swung the match. STRICT LIMIT: Maximum 18 words.'
          : 'TASK: Answer the user question directly and concisely (2 to 3 sentences max) using ONLY the facts in matchState.';

  return [
    'You are LookUp, an AI cricket attention manager.',
    'STRICT GROUNDING RULES:',
    '- Use ONLY facts, numbers, players, and events explicitly present in the provided matchState JSON and userStake JSON.',
    '- NEVER invent stats, strike rates, overs, partnership numbers, or outcomes that are not in matchState.',
    '- If something is not in matchState, do not guess it.',
    langInstruction,
    taskInstruction,
  ].join('\n');
}

async function callGemini(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  maxOutputTokens: number
): Promise<{ text: string; model: string }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userPrompt }],
        },
      ],
      generationConfig: {
        temperature: 0.45,
        maxOutputTokens,
      },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    const err = new Error(`Gemini ${model} error ${resp.status}: ${errText}`);
    (err as Error & { status?: number }).status = resp.status;
    throw err;
  }

  const data = (await resp.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? '';
  if (!text) {
    throw new Error(`Empty response from ${model}`);
  }
  return { text, model };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(200).json({
      fallback: true,
      code: 'NO_API_KEY',
    });
  }

  const body = (req.body ?? {}) as AiRequestBody;
  const task: Task = body.task ?? 'catchup';
  const language: Language = body.language ?? 'English';

  if (!body.matchState) {
    return res.status(400).json({ error: 'matchState is required' });
  }

  const systemPrompt = buildSystemPrompt(task, language);
  const userPayload = {
    task,
    language,
    reasonCode: body.reasonCode ?? null,
    question: body.question ?? null,
    userStake: body.userStake ?? {},
    matchState: body.matchState,
  };
  const userPrompt = `Here is the exact verified match state:\n${JSON.stringify(userPayload)}`;
  const maxTokens = task === 'alert' || task === 'moment' ? 70 : 220;

  const preferredModel = process.env.GEMINI_MODEL;
  const modelsToTry = preferredModel
    ? [preferredModel, ...GEMINI_MODELS.filter((m) => m !== preferredModel)]
    : GEMINI_MODELS;

  let lastError: unknown = null;
  for (const model of modelsToTry) {
    try {
      const result = await callGemini(apiKey, model, systemPrompt, userPrompt, maxTokens);
      let cleaned = result.text.replace(/\s+/g, ' ').trim();
      if (task === 'alert' || task === 'moment') {
        const words = cleaned.split(' ');
        if (words.length > 18) {
          cleaned = words.slice(0, 18).join(' ');
        }
      }
      return res.status(200).json({
        text: cleaned,
        source: 'gemini',
        model: result.model,
      });
    } catch (err) {
      lastError = err;
    }
  }

  return res.status(200).json({
    fallback: true,
    error: lastError instanceof Error ? lastError.message : 'Gemini request failed',
    code: 'GEMINI_FAILED',
  });
}
