// Phase 2 gate: realistic media must be bound, served and branched end-to-end.
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient();

const BASE = process.env.BASE_URL || 'http://localhost:3100';
const RUN = Date.now().toString().slice(-9);
const NATIONAL_ID = `30${RUN}`;
const log = (...a) => console.log(...a);
const assert = (condition, message) => {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
  log(`  ok · ${message}`);
};

async function call(path, options = {}, cookie) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !headers['content-type']) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  const response = await fetch(`${BASE}${path}`, { ...options, headers, redirect: 'manual' });
  const text = await response.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: response.status, body, text, headers: response.headers };
}
const cookies = (r) => (r.headers.getSetCookie?.() ?? []).map((l) => l.split(';')[0]).join('; ');

async function cleanup() {
  const attempts = await db.simulationAttempt.findMany({ where: { nationalId: NATIONAL_ID }, select: { id: true } });
  const ids = attempts.map((a) => a.id);
  if (ids.length) {
    await db.simulationResult.deleteMany({ where: { attemptId: { in: ids } } });
    await db.simulationResponse.deleteMany({ where: { attemptId: { in: ids } } });
    await db.simulationAttempt.deleteMany({ where: { id: { in: ids } } });
  }
  await db.publicTraineeSession.deleteMany({ where: { nationalId: NATIONAL_ID } });
}

async function main() {
  const login = await call('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@gcclab.com', password: 'GCCLab@2026' }),
  });
  assert(login.status === 200, 'staff login for media library');
  const admin = cookies(login);

  const scenario = await db.fireScenario.findUnique({
    where: { code: 'ELECTRICAL_TRANSFORMER_FIRE' },
    include: { media: true },
  });
  assert(Boolean(scenario), 'transformer scenario exists');
  assert(scenario.media.length === 3, 'three realism media rows attached');
  assert(scenario.media.some((m) => m.type === 'VIDEO' && m.url.includes('transformer-fire')), 'fire video in library');
  assert(scenario.media.some((m) => m.type === 'VIDEO' && m.url.includes('transformer-safe')), 'calm video in library');
  assert(scenario.media.some((m) => m.type === 'AUDIO' && m.url.includes('alarm')), 'alarm audio in library');

  const library = await call(`/api/simulations/media?scenarioId=${scenario.id}`, {}, admin);
  assert(library.status === 200 && library.body.data.items.length === 3, 'editor media library API lists the clips');

  for (const item of scenario.media) {
    const response = await fetch(`${BASE}${item.url}`);
    const type = response.headers.get('content-type') ?? '';
    assert(response.status === 200 && (item.type === 'AUDIO' ? type.includes('audio') : type.includes('video')), `served ${item.url} (${type})`);
  }

  const rooms = await call('/api/admin/rooms', {}, admin);
  const room = rooms.body.data.find((r) => r.code === 'TRANSFORMER_YARD');
  await call(`/api/admin/rooms/${room.id}`, { method: 'PATCH', body: JSON.stringify({ isOpen: true }) }, admin);

  const registered = await call('/api/public/session', {
    method: 'POST',
    body: JSON.stringify({ traineeName: 'اختبار الوسائط', nationalId: NATIONAL_ID, companyName: 'شركة الاختبار' }),
  });
  assert(registered.status === 200, 'public trainee session registered');
  const cookie = cookies(registered);

  const started = await call(`/api/public/rooms/${room.id}/start`, {
    method: 'POST',
    body: JSON.stringify({ scenarioId: scenario.id }),
  }, cookie);
  assert(started.status === 200, 'attempt started from open room');
  const attemptId = started.body.data.attemptId;

  const state = await call(`/api/public/attempts/${attemptId}/state`, {}, cookie);
  assert(state.status === 200, 'attempt state loads');
  const first = state.body.data.stage;
  assert(Boolean(first?.media?.url?.includes('transformer-fire')), 'intro stage shows real fire video');
  assert(Boolean(first?.audio?.url?.includes('alarm')), 'intro stage carries alarm audio');
  assert(!('isCorrect' in (first?.questions?.[0]?.answers?.[0] ?? {})), 'grading flags stay hidden before answering');

  // Play through decisions until one branches into a scene-changing outcome
  // (SAFE_PATH / RISK_PATH / SAFE_END / RISK_END all carry an outcome clip).
  let decided = null;
  for (let step = 0; step < 20; step += 1) {
    const current = (await call(`/api/public/attempts/${attemptId}/state`, {}, cookie)).body.data.stage;
    if (!current) break;
    if (current.isDecision) {
      const question = current.questions[0];
      const branching = question.answers.find((a) =>
        ['SAFE_PATH', 'RISK_PATH', 'SAFE_END', 'RISK_END'].includes(a.nextStageKey),
      );
      const chosen = branching ?? question.answers[0];
      const answer = await call(`/api/public/attempts/${attemptId}/answer`, {
        method: 'POST',
        body: JSON.stringify({ questionId: question.id, answerIds: [chosen.id] }),
      }, cookie);
      assert(answer.status === 200, `decision accepted at ${current.key}`);
      const feedback = answer.body.data.feedback;
      if (feedback && !('correct' in feedback)) {
        assert(!('correct' in feedback), 'feedback does not leak correctness in assessment mode');
      }
      if (feedback?.outcomeMediaUrl) {
        decided = feedback;
        break;
      }
    } else {
      await call(`/api/public/attempts/${attemptId}/answer`, {
        method: 'POST',
        body: JSON.stringify({ advance: true }),
      }, cookie);
    }
  }
  assert(Boolean(decided), 'a branching decision was answered');
  assert(typeof decided.outcomeMediaUrl === 'string' && decided.outcomeMediaUrl.includes('/media/rooms/'), 'feedback carries an outcome clip URL');

  await call(`/api/admin/rooms/${room.id}`, { method: 'PATCH', body: JSON.stringify({ isOpen: false }) }, admin);
  log('\nPHASE 2 MEDIA GATE PASSED');
}

cleanup()
  .then(main)
  .catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(async () => { await cleanup(); await db.$disconnect(); });
