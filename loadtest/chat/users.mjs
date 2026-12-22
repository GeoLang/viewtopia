// Simulated viewer users: each has a token, a chat thread and an uploaded file,
// and sends the messages in prompts.mjs with a pause after each answer.
//
//   node loadtest/chat/users.mjs <user count> <output file>

import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { mintToken } from '../../scripts/platform-token.mjs';
import { CHAIN, gridPoint } from '../geo.js';
import { PROMPTS, SITES_FILE } from './prompts.mjs';

const GEOLANG = process.env.CHAT_GEOLANG_URL;
const VIEWER_FIXTURES = '/viewer-fixtures';
const WARMUP_MILLISECONDS = 15_000;
const MEASURED_MILLISECONDS = Number(process.env.CHAT_SECONDS || 60) * 1000;
const PAUSE_MILLISECONDS = [2000, 6000];
const ANSWER_LIMIT_MILLISECONDS = 180_000;
const TOOL_FAILURE_PREFIX = '❌';

const [userCount, outputFile] = [Number(process.argv[2]), process.argv[3]];
const fixture = (name) => JSON.parse(readFileSync(`${VIEWER_FIXTURES}/${name}`, 'utf8'));
const viewerState = { viewer: fixture('snapshot.json'), actions: fixture('catalogue.json') };

function sitesGeojson() {
  const features = Array.from({ length: CHAIN.features }, (_, i) => ({
    type: 'Feature',
    properties: { name: `site-${i}` },
    geometry: { type: 'Point', coordinates: gridPoint(CHAIN, i) },
  }));
  return JSON.stringify({ type: 'FeatureCollection', features });
}

async function createUser(index) {
  const token = mintToken({ sub: `chat-load-${index}`, role: 'editor' });
  if (!token) throw new Error('PLATFORM_JWT_SECRET is not set');
  const headers = { Authorization: `Bearer ${token}` };
  const form = new FormData();
  form.append('file', new Blob([sitesGeojson()]), SITES_FILE);
  const upload = await fetch(`${GEOLANG}/upload`, { method: 'POST', headers, body: form });
  if (!upload.ok) throw new Error(`upload -> ${upload.status}: ${await upload.text()}`);
  return { index, headers, threadId: randomUUID() };
}

async function* serverSentEvents(body) {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop();
    for (const frame of frames) {
      if (frame.startsWith('data:')) yield JSON.parse(frame.slice('data:'.length));
    }
  }
}

function failureOf(prompt, events) {
  const runError = events.find((event) => event.type === 'RUN_ERROR');
  if (runError) return `run error: ${runError.message}`;
  const toolFailure = events.find(
    (event) => event.name === 'progress' && event.value.text.startsWith(TOOL_FAILURE_PREFIX),
  );
  if (toolFailure) return `tool failed: ${toolFailure.value.text}`;
  if (events.at(-1)?.type !== 'RUN_FINISHED') return 'the stream ended before RUN_FINISHED';
  const answered = prompt.answerEvent
    ? events.some((event) => event.name === prompt.answerEvent)
    : events.some((event) => prompt.answerText.test(event.delta));
  return answered ? null : `no ${prompt.answerEvent ?? 'matching text'} in the answer`;
}

async function ask(user, prompt) {
  const started = performance.now();
  const sample = { user: user.index, prompt: prompt.name, startedAt: started };
  const events = [];
  try {
    const response = await fetch(`${GEOLANG}/chat/agui`, {
      method: 'POST',
      headers: { ...user.headers, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({
        threadId: user.threadId,
        runId: randomUUID(),
        state: viewerState,
        messages: [{ id: randomUUID(), role: 'user', content: prompt.message }],
        tools: [],
        context: [],
        forwardedProps: {},
      }),
      signal: AbortSignal.timeout(ANSWER_LIMIT_MILLISECONDS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${await response.text()}`);
    for await (const event of serverSentEvents(response.body)) {
      const elapsed = performance.now() - started;
      sample.firstEvent ??= elapsed;
      // RUN_STARTED is sent before sibyl is called, so it shows no progress
      if (event.type !== 'RUN_STARTED') sample.firstProgress ??= elapsed;
      events.push(event);
    }
    sample.failure = failureOf(prompt, events);
  } catch (error) {
    sample.failure = `request failed: ${error.message}`;
  }
  sample.finished = performance.now() - started;
  return sample;
}

async function chat(user, begin, end, samples) {
  await sleep((user.index / userCount) * WARMUP_MILLISECONDS);
  for (let turn = user.index; performance.now() < end; turn += 1) {
    const sample = await ask(user, PROMPTS[turn % PROMPTS.length]);
    if (sample.startedAt >= begin) samples.push(sample);
    const [shortest, longest] = PAUSE_MILLISECONDS;
    await sleep(shortest + Math.random() * (longest - shortest));
  }
}

function percentile(values, fraction) {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted.length ? Math.round(sorted[Math.ceil(sorted.length * fraction) - 1]) : null;
}

function timings(samples, field) {
  const values = samples.map((sample) => sample[field]).filter((value) => value !== undefined);
  return { p50: percentile(values, 0.5), p95: percentile(values, 0.95) };
}

function summarize(samples) {
  const answered = samples.filter((sample) => !sample.failure);
  const failures = {};
  for (const { failure } of samples) if (failure) failures[failure] = (failures[failure] ?? 0) + 1;
  return {
    messages: samples.length,
    failed: samples.length - answered.length,
    firstEvent: timings(samples, 'firstEvent'),
    firstProgress: timings(samples, 'firstProgress'),
    // a refused tool call shortens a run, so failed runs are not timed
    finished: timings(answered, 'finished'),
    failures,
  };
}

const users = [];
for (let index = 0; index < userCount; index += 1) users.push(await createUser(index));

const begin = performance.now() + WARMUP_MILLISECONDS;
const samples = [];
await Promise.all(
  users.map((user) => chat(user, begin, begin + MEASURED_MILLISECONDS, samples)),
);

const byPrompt = Object.fromEntries(
  PROMPTS.map(({ name }) => [name, summarize(samples.filter((sample) => sample.prompt === name))]),
);
const summary = { users: userCount, ...summarize(samples), byPrompt };
writeFileSync(outputFile, `${JSON.stringify({ summary, samples }, null, 1)}\n`);
const span = ({ p50, p95 }) => `${p50} / ${p95} ms`;
console.log(
  `${summary.messages} messages, ${summary.failed} failed, p50 / p95: ` +
    `first event ${span(summary.firstEvent)}, first progress ${span(summary.firstProgress)}, ` +
    `finished ${span(summary.finished)}`,
);
for (const [failure, count] of Object.entries(summary.failures)) console.log(`${count} x ${failure}`);
