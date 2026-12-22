// A stand-in for an OpenAI-compatible model. It streams a scripted tool call for
// a user message, then a text answer built from the real tool result.

import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { PROMPTS } from './prompts.mjs';

const PORT = 9000;
const FIRST_TOKEN_MILLISECONDS = [400, 1000];
const TOKEN_MILLISECONDS = 15;
const CHARACTERS_PER_TOKEN = 4;
const FAIL_EVERY = Number(process.env.CHAT_MODEL_FAIL_EVERY || 0);
const PROVIDER_ERROR = {
  message: 'The server had an error while processing your request. Sorry about that!',
  type: 'server_error',
};

let calls = 0;

function between([low, high]) {
  return low + Math.random() * (high - low);
}

function* pieces(text) {
  for (let i = 0; i < text.length; i += CHARACTERS_PER_TOKEN) {
    yield text.slice(i, i + CHARACTERS_PER_TOKEN);
  }
}

function* toolCallDeltas(prompt) {
  const opening = { index: 0, id: `call_${calls}`, type: 'function' };
  yield { tool_calls: [{ ...opening, function: { name: prompt.tool, arguments: '' } }] };
  for (const piece of pieces(JSON.stringify(prompt.arguments))) {
    yield { tool_calls: [{ index: 0, function: { arguments: piece } }] };
  }
}

function* textDeltas(text) {
  for (const piece of pieces(text)) yield { content: piece };
}

function scriptedReply(messages) {
  const last = messages.at(-1);
  if (last.role === 'tool') return { deltas: textDeltas(last.content), finish: 'stop' };
  const prompt = PROMPTS.find((candidate) => candidate.message === last.content);
  if (!prompt) throw new Error(`no scripted reply for: ${last.content}`);
  return { deltas: toolCallDeltas(prompt), finish: 'tool_calls' };
}

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString());
}

async function complete(request, response) {
  const body = await readJson(request);
  const { deltas, finish } = scriptedReply(body.messages);
  calls += 1;
  const fails = FAIL_EVERY > 0 && calls % FAIL_EVERY === 0;
  const send = (chunk) => response.write(`data: ${JSON.stringify(chunk)}\n\n`);

  await sleep(between(FIRST_TOKEN_MILLISECONDS));
  response.writeHead(200, { 'Content-Type': 'text/event-stream' });
  let tokens = 0;
  for (const delta of deltas) {
    if (response.destroyed) return;
    send({ choices: [{ index: 0, delta, finish_reason: null }] });
    tokens += 1;
    if (fails && tokens === 3) {
      send({ error: PROVIDER_ERROR });
      response.end();
      return;
    }
    await sleep(TOKEN_MILLISECONDS);
  }
  send({ choices: [{ index: 0, delta: {}, finish_reason: finish }] });
  const promptTokens = Math.round(JSON.stringify(body).length / CHARACTERS_PER_TOKEN);
  send({ choices: [], usage: { prompt_tokens: promptTokens, completion_tokens: tokens } });
  response.end('data: [DONE]\n\n');
}

createServer((request, response) => {
  if (request.method === 'GET') {
    response.end('ok');
    return;
  }
  complete(request, response).catch((error) => {
    console.error(error);
    if (!response.headersSent) response.writeHead(400);
    response.end(String(error));
  });
}).listen(PORT);
