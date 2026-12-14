// End-to-end check of the fixed public /simulate route and admin room control.
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();

const BASE = process.env.BASE_URL || "http://localhost:3100";
const RUN = Date.now().toString().slice(-9);
const NATIONAL_ID = `10${RUN}`;
const OTHER_ID = `20${RUN}`;
const IDS = [NATIONAL_ID, OTHER_ID, "1098765432", "1098765433"];
const log = (...args) => console.log(...args);
const assert = (condition, message) => {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
  log(`  ok · ${message}`);
};

async function call(path, options = {}, cookie) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !headers["content-type"]) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  const response = await fetch(`${BASE}${path}`, { ...options, headers, redirect: "manual" });
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: response.status, body, text, headers: response.headers };
}

function cookies(response) {
  return (response.headers.getSetCookie?.() ?? []).map((line) => line.split(";")[0]).join("; ");
}

async function cleanup() {
  const attempts = await db.simulationAttempt.findMany({
    where: { nationalId: { in: IDS } },
    select: { id: true },
  });
  const ids = attempts.map((a) => a.id);
  if (ids.length) {
    await db.simulationResult.deleteMany({ where: { attemptId: { in: ids } } });
    await db.simulationResponse.deleteMany({ where: { attemptId: { in: ids } } });
    await db.simulationAttempt.deleteMany({ where: { id: { in: ids } } });
  }
  await db.publicTraineeSession.deleteMany({ where: { nationalId: { in: IDS } } });
  await db.auditLog.deleteMany({
    where: {
      entity: "SimulationRoom",
      OR: [{ description: { contains: "Transformer" } }, { descriptionAr: { contains: "المحولات" } }],
    },
  });
}

let ROOM_CODE = null;

async function login(email, password = "GCCLab@2026") {
  const response = await call("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  assert(response.status === 200, `staff login ${email}`);
  return cookies(response);
}

async function register(nationalId) {
  const response = await call("/api/public/session", {
    method: "POST",
    body: JSON.stringify({
      traineeName: "اختبار الغرف",
      nationalId,
      companyName: "شركة الاختبار",
      courseName: "Fire safety practical",
      examNo: "EX-1",
    }),
  });
  assert(response.status === 200, "public trainee session created without an account");
  const cookie = cookies(response);
  assert(/fs_public=[0-9a-f]{64}/.test(cookie), "session cookie is a 64-hex token");
  assert(!cookie.includes(nationalId), "national ID never appears in the cookie");
  return cookie;
}

async function play(attemptId, cookie) {
  for (let step = 0; step < 30; step += 1) {
    const attempt = await db.simulationAttempt.findUnique({ where: { id: attemptId } });
    if (attempt.status !== "IN_PROGRESS") break;
    const snapshot = JSON.parse(attempt.snapshot);
    const stage = snapshot.stages.find((item) => item.key === attempt.currentStageKey);
    assert(Boolean(stage), `stage resolved (${attempt.currentStageKey})`);

    if (!stage.isDecision) {
      const response = await call(`/api/public/attempts/${attemptId}/answer`, {
        method: "POST",
        body: JSON.stringify({ advance: true }),
      }, cookie);
      assert(response.status === 200, `narrative advance from ${stage.key}`);
      continue;
    }

    const question = stage.questions[0];
    const correct = question.answers.filter((answer) => answer.isCorrect);
    const chosen = correct.length
      ? question.type === "MULTIPLE_CHOICE"
        ? correct
        : [correct[0]]
      : [question.answers[0]];
    const response = await call(`/api/public/attempts/${attemptId}/answer`, {
      method: "POST",
      body: JSON.stringify({ questionId: question.id, answerIds: chosen.map((a) => a.id) }),
    }, cookie);
    assert(response.status === 200, `decision accepted at ${stage.key}`);
    if (response.body.data?.feedback && "correct" in response.body.data.feedback) {
      throw new Error(`correctness leaked at ${stage.key}`);
    }
  }
}

async function main() {
  const admin = await login("admin@gcclab.com");
  const roomsResponse = await call("/api/admin/rooms", {}, admin);
  assert(roomsResponse.status === 200, "admin room list loads");
  const rooms = roomsResponse.body.data;
  assert(rooms.length === 7, `seven rooms exist (got ${rooms.length})`);
  const transformer = rooms.find((room) => room.code === "TRANSFORMER_YARD");
  const kitchen = rooms.find((room) => room.code === "KITCHEN");
  assert(Boolean(transformer && kitchen), "transformer and kitchen rooms exist");
  ROOM_CODE = transformer.code;

  // Start from a known closed state; closing never removes old results.
  await call(`/api/admin/rooms/${transformer.id}`, {
    method: "PATCH",
    body: JSON.stringify({ isOpen: false }),
  }, admin);

  log("\n▶ public session and closed rooms");
  const withoutSession = await call("/api/public/rooms");
  assert(withoutSession.status === 401, "public catalogue requires a session");
  const cookie = await register(NATIONAL_ID);
  const empty = await call("/api/public/rooms", {}, cookie);
  assert(empty.status === 200 && empty.body.data.length === 0, "closed rooms are invisible to trainees");

  const closedStart = await call(`/api/public/rooms/${kitchen.id}/start`, {
    method: "POST",
    body: JSON.stringify({}),
  }, cookie);
  assert(closedStart.status === 403 && closedStart.body.code === "ROOM_CLOSED", "closed room start is refused");

  log("\n▶ administrator opens one room");
  const opened = await call(`/api/admin/rooms/${transformer.id}`, {
    method: "PATCH",
    body: JSON.stringify({ isOpen: true }),
  }, admin);
  assert(opened.status === 200 && opened.body.data.isOpen, "administrator opened the transformer room");
  const listed = await call("/api/public/rooms", {}, cookie);
  assert(listed.body.data.length === 1 && listed.body.data[0].code === "TRANSFORMER_YARD", "only the open room is listed");
  assert(listed.body.data[0].scenarios.length >= 1, "published transformer scenario is offered");
  assert(!JSON.stringify(listed.body).includes("isCorrect"), "no grading rules in the public catalogue");

  log("\n▶ start and authorise the attempt");
  const started = await call(`/api/public/rooms/${transformer.id}/start`, {
    method: "POST",
    body: JSON.stringify({ scenarioId: listed.body.data[0].scenarios[0].id }),
  }, cookie);
  assert(started.status === 200, `attempt starts from the open room (${started.status} ${started.text.slice(0, 140)})`);
  const attemptId = started.body.data.attemptId;
  assert(started.body.data.runUrl === `/simulate/run/${attemptId}`, "run URL uses attempt id, not a trainee token");

  const directNoCookie = await fetch(`${BASE}/simulate/run/${attemptId}`, { redirect: "manual" });
  assert(directNoCookie.status === 307 && directNoCookie.headers.get("location") === "/simulate", "direct run link without session redirects to registration");
  const directWithCookie = await fetch(`${BASE}/simulate/run/${attemptId}`, { redirect: "manual", headers: { cookie } });
  assert(directWithCookie.status === 200, "the owning session can open the run page");

  const otherCookie = await register(OTHER_ID);
  const otherRun = await fetch(`${BASE}/simulate/run/${attemptId}`, { redirect: "manual", headers: { cookie: otherCookie } });
  assert(otherRun.status === 307 && otherRun.headers.get("location") === "/simulate/rooms", "another trainee cannot open the attempt");

  log("\n▶ play, grade, report");
  await play(attemptId, cookie);
  const result = await call(`/api/public/attempts/${attemptId}/result`, {}, cookie);
  assert(result.status === 200, "result endpoint responds");
  assert(result.body.data.attempt.nationalId === NATIONAL_ID, "national ID stored in the result");
  assert(result.body.data.attempt.examNo === "EX-1", "exam number stored in the result");
  const report = await fetch(`${BASE}/simulate/result/${attemptId}`, { redirect: "manual", headers: { cookie } });
  assert(report.status === 200, "printable report renders");
  const reportNoCookie = await fetch(`${BASE}/simulate/result/${attemptId}`, { redirect: "manual" });
  assert(reportNoCookie.status === 307, "report is private to the session");

  const csv = await call("/api/simulations/results?format=csv", {}, admin);
  assert(csv.status === 200 && csv.text.includes(NATIONAL_ID), "CSV export includes the national ID");

  log("\n▶ close the room again");
  await call(`/api/admin/rooms/${transformer.id}`, {
    method: "PATCH",
    body: JSON.stringify({ isOpen: false }),
  }, admin);
  const afterClose = await call(`/api/public/rooms/${transformer.id}/start`, {
    method: "POST",
    body: JSON.stringify({}),
  }, cookie);
  assert(afterClose.status === 403, "closing immediately blocks new attempts");
  const kept = await db.simulationAttempt.count({ where: { roomId: transformer.id, id: attemptId } });
  assert(kept === 1, "previous results are preserved after closing");
}

main()
  .catch(async (error) => {
    console.error("\nROOM E2E FAILED:", error.stack || error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup();
    await db.$disconnect();
    log("\nROOM E2E finished (test data removed)");
  });
