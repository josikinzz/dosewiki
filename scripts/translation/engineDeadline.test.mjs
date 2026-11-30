import assert from "node:assert/strict";
import test from "node:test";

import { MAX_ATTEMPTS, translateBatchWithRetries } from "./engine.mjs";
import { resolveLocale } from "./locales.mjs";

const ru = resolveLocale("ru");
const COPIED = "Do not combine with MAOIs because the risk of serotonin syndrome is high.";

function fakeProvider({ batchMs, singleMs }) {
  const original = globalThis.fetch;
  const originalNow = Date.now;
  let now = 1_000_000;
  const clock = { advance: (ms) => { now += ms; }, now: () => now, sent: 0 };
  Date.now = () => now;
  globalThis.fetch = async (input, init) => {
    const body = await (input instanceof Request ? input : new Request(input, init)).json();
    const prompt = body.messages.at(-1).content;
    const payload = Object.fromEntries([...prompt.matchAll(/"(s\d+)":\s*("(?:[^"\\]|\\.)*")/g)].map((match) => [match[1], JSON.parse(match[2])]));
    const ids = Object.keys(payload);
    clock.sent += 1;
    clock.advance(ids.length > 1 ? batchMs : singleMs);
    const answer = Object.fromEntries(ids.map((id) => [id, payload[id] === COPIED ? COPIED : "Перевод готов."]));
    return new Response(JSON.stringify({
      id: "fake", object: "chat.completion", created: 1, model: body.model, system_fingerprint: "fake",
      choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(answer) } }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  return { clock, restore: () => { globalThis.fetch = original; Date.now = originalNow; } };
}

const unit = (hash, source) => ({ hash, source, contextClass: "safety", group: "g", markup: false, words: 10, occurrences: 1 });
const units = [
  unit("good-1", "Avoid driving while the effects last."),
  unit("good-2", "Start with a low dose."),
  unit("good-3", "Seek medical help if symptoms worsen."),
  unit("copied", COPIED),
];
const run = (options) => {
  const settled = [];
  const done = translateBatchWithRetries({
    units, locale: ru, glossary: {}, glosses: {}, kinds: {}, model: "fake", apiKey: "fake",
    schedule: (task) => task(), onSettled: (verdicts) => { settled.push(...verdicts.map((verdict) => verdict.unit.hash)); },
    ...options,
  });
  return done.then((verdicts) => ({ verdicts, settled }));
};

test("a retry cut by the run deadline is deferred, never stored as rejected", async () => {
  const provider = fakeProvider({ batchMs: 400, singleMs: 40 });
  try {
    const { verdicts, settled } = await run({ deadline: provider.clock.now() + 650 });
    const copied = verdicts.find((verdict) => verdict.unit.hash === "copied");
    assert.equal(copied.deferred, true);
    assert.ok(copied.attempts > 1, "the retry estimate starts from one segment's share of the batch latency");
    assert.ok(copied.attempts < MAX_ATTEMPTS);
    assert.deepEqual(settled.sort(), ["good-1", "good-2", "good-3"]);
    assert.ok(verdicts.filter((verdict) => verdict.unit.hash !== "copied").every((verdict) => !verdict.deferred));
  } finally {
    provider.restore();
  }
});

test("without a deadline a persistently failing segment is rejected after every attempt", async () => {
  const provider = fakeProvider({ batchMs: 0, singleMs: 0 });
  try {
    const { verdicts, settled } = await run({});
    const copied = verdicts.find((verdict) => verdict.unit.hash === "copied");
    assert.equal(copied.deferred, undefined);
    assert.equal(copied.attempts, MAX_ATTEMPTS);
    assert.ok(copied.defects.includes("UNTRANSLATED"));
    assert.ok(settled.includes("copied"));
  } finally {
    provider.restore();
  }
});

test("a retry that waits in the request queue past the deadline is deferred without being sent", async () => {
  const provider = fakeProvider({ batchMs: 400, singleMs: 40 });
  try {
    let queued = 0;
    const schedule = (task) => {
      queued += 1;
      if (queued > 1) provider.clock.advance(300);
      return task();
    };
    const { verdicts, settled } = await run({ deadline: provider.clock.now() + 650, schedule });
    const copied = verdicts.find((verdict) => verdict.unit.hash === "copied");
    assert.equal(copied.deferred, true);
    assert.equal(copied.attempts, 1);
    assert.equal(provider.clock.sent, 1);
    assert.deepEqual(settled.sort(), ["good-1", "good-2", "good-3"]);
  } finally {
    provider.restore();
  }
});
