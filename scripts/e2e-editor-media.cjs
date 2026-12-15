// Phase 2 gate: editor can bind scene/audio/outcome media and the API persists it.
const fs = require('node:fs');
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient();

const BASE = process.env.BASE_URL || 'http://localhost:3100';
const RUN = Date.now().toString().slice(-8);
const TITLE = `Media Editor Test ${RUN}`;
let scenarioId = null;

const log = (...a) => console.log(...a);
const assert = (c, m) => { if (!c) throw new Error(`ASSERTION FAILED: ${m}`); log(`  ok · ${m}`); };

async function call(path, options = {}, cookie) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !(options.body instanceof FormData) && !headers['content-type']) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  const response = await fetch(`${BASE}${path}`, { ...options, headers, redirect: 'manual' });
  const text = await response.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: response.status, body, text, headers: response.headers };
}
const cookies = (r) => (r.headers.getSetCookie?.() ?? []).map((l) => l.split(';')[0]).join('; ');

async function cleanup() {
  if (!scenarioId) return;
  await db.simulationAssignment.deleteMany({ where: { scenarioId } });
  await db.scenarioMedia.deleteMany({ where: { scenarioId } });
  await db.fireScenario.deleteMany({ where: { id: scenarioId } });
}

async function main() {
  const login = await call('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@gcclab.com', password: 'GCCLab@2026' }),
  });
  assert(login.status === 200, 'staff login');
  const admin = cookies(login);

  const created = await call('/api/simulations/scenarios', {
    method: 'POST',
    body: JSON.stringify({
      title: TITLE,
      titleAr: `اختبار وسائط ${RUN}`,
      category: 'OTHER',
      durationMinutes: 10,
      stages: [
        { key: 'INTRO', title: 'Intro', titleAr: 'المشهد', narrative: 'n', narrativeAr: 'ن', isDecision: false, atmosphere: 'SMOKE', mediaId: null, audioMediaId: null, questions: [] },
        { key: 'DECIDE', title: 'Decide', titleAr: 'قرار', narrative: 'n', narrativeAr: 'ن', isDecision: true, atmosphere: 'SMOKE', mediaId: null, audioMediaId: null, questions: [{ type: 'DECISION', text: 'q', textAr: 'س', points: 20, isActive: true, explanation: '', explanationAr: '', answers: [
          { text: 'a', textAr: 'أ', isCorrect: true, scoreDelta: 20, isCritical: false, isUnsafe: false, nextStageKey: null, outcomeMediaId: null, consequence: '', consequenceAr: '' },
          { text: 'b', textAr: 'ب', isCorrect: false, scoreDelta: 0, isCritical: false, isUnsafe: true, nextStageKey: null, outcomeMediaId: null, consequence: '', consequenceAr: '' },
        ] }] },
      ],
    }),
  }, admin);
  assert(created.status === 201, `draft scenario created (${created.status})`);
  scenarioId = created.body.data.id;

  const form = new FormData();
  form.set('scenarioId', scenarioId);
  form.set('file', new Blob([fs.readFileSync('public/media/audio/alarm.mp3')], { type: 'audio/mpeg' }), 'alarm.mp3');
  const uploaded = await call('/api/simulations/media', { method: 'POST', body: form }, admin);
  assert(uploaded.status === 201 && uploaded.body.data.type === 'AUDIO', 'audio uploaded to the scenario library');

  const library = await call(`/api/simulations/media?scenarioId=${scenarioId}`, {}, admin);
  assert(library.body.data.items.length === 1, 'editor library returns the uploaded clip');
  const mediaId = library.body.data.items[0].id;

  const saved = await call(`/api/simulations/scenarios/${scenarioId}`, {
    method: 'PATCH',
    body: JSON.stringify({
      ...created.body.data,
      stages: created.body.data.stages.map((stage) => ({
        ...stage,
        mediaId,
        audioMediaId: mediaId,
        questions: stage.questions.map((q) => ({
          ...q,
          answers: q.answers.map((a) => ({ ...a, outcomeMediaId: mediaId })),
        })),
      })),
    }),
  }, admin);
  assert(saved.status === 200, `draft saved with media bindings (${saved.status} ${saved.text.slice(0, 120)})`);

  const row = await db.scenarioStage.findMany({
    where: { scenarioId },
    orderBy: { order: 'asc' },
    include: { questions: { include: { answers: true } } },
  });
  assert(row.every((s) => s.mediaId === mediaId && s.audioMediaId === mediaId), 'both stages persisted scene + audio media');
  assert(row.some((s) => s.questions.some((q) => q.answers.every((a) => a.outcomeMediaId === mediaId))), 'answer outcome media persisted');

  const wrongScenario = await call(`/api/simulations/scenarios/${scenarioId}`, {
    method: 'PATCH',
    body: JSON.stringify({
      ...created.body.data,
      stages: created.body.data.stages.map((s) => ({
        ...s,
        mediaId: '00000000-0000-4000-8000-000000000000',
        questions: s.questions.map((q) => ({ ...q, answers: q.answers.map((a) => ({ ...a, outcomeMediaId: null })) })),
      })),
    }),
  }, admin);
  assert(wrongScenario.status === 500 || wrongScenario.status === 400, 'foreign/nonexistent media is rejected');

  log('\nEDITOR MEDIA GATE PASSED');
}

cleanup()
  .then(main)
  .catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(async () => { await cleanup(); await db.$disconnect(); });
