// End-to-end check of the tokenised test-link model.
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();

const BASE = process.env.BASE_URL || "http://localhost:3100";
const log = (...args) => console.log(...args);
const assert = (condition, message) => {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
  log(`  ok · ${message}`);
};

async function jsonFetch(path, options = {}, cookie) {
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
  return { status: response.status, body, headers: response.headers, text };
}

function pickCookie(response) {
  const raw = response.headers.getSetCookie?.() ?? [];
  return raw.map((line) => line.split(";")[0]).join("; ");
}

async function login(email, password = "GCCLab@2026") {
  const response = await jsonFetch("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  assert(response.status === 200, `login ${email}`);
  return pickCookie(response);
}

function snapshotOf(attempt) {
  return JSON.parse(attempt.snapshot);
}

async function play(token, { risky = false, label }) {
  log(`\n▶ ${label}`);

  const landing = await fetch(`${BASE}/t/${token}`, { redirect: "manual" });
  assert(landing.status === 200, "public landing page loads without a session");

  const started = await jsonFetch(`/api/public/t/${token}/start`, { method: "POST" });
  assert(started.status === 200, "start endpoint creates an attempt");
  assert(started.body.data.attemptId, "attempt id returned");

  for (let step = 0; step < 30; step += 1) {
    const attempt = await db.simulationAttempt.findUnique({ where: { id: started.body.data.attemptId } });
    if (attempt.status !== "IN_PROGRESS") break;
    const snapshot = snapshotOf(attempt);
    const stage = snapshot.stages.find((item) => item.key === attempt.currentStageKey);
    assert(Boolean(stage), `stage resolved (${attempt.currentStageKey})`);

    if (!stage.isDecision) {
      const response = await jsonFetch(`/api/public/t/${token}/answer`, {
        method: "POST",
        body: JSON.stringify({ advance: true }),
      });
      assert(response.status === 200, `narrative advance from ${stage.key}`);
      continue;
    }

    const question = stage.questions[0];
    const allAnswers = question.answers;
    const unsafe = allAnswers.find((answer) => answer.isCritical && answer.isUnsafe);
    const correct = allAnswers.filter((answer) => answer.isCorrect);
    const chosen = risky && unsafe
      ? [unsafe]
      : correct.length
        ? question.type === "MULTIPLE_CHOICE"
          ? correct
          : [correct[0]]
        : [allAnswers[0]];

    const response = await jsonFetch(`/api/public/t/${token}/answer`, {
      method: "POST",
      body: JSON.stringify({ questionId: question.id, answerIds: chosen.map((answer) => answer.id) }),
    });
    if (response.status !== 200) {
      console.error("answer rejected", stage.key, question.type, response.status, JSON.stringify(response.body));
    }
    assert(response.status === 200, `decision accepted at ${stage.key}`);
    const feedback = response.body.data?.feedback;
    if (feedback && "correct" in feedback && feedback.correct !== undefined) {
      throw new Error(`assessment feedback leaked correctness at ${stage.key}`);
    }
    if (response.body.data?.completed) break;
  }

  const resultResponse = await jsonFetch(`/api/public/t/${token}/result`);
  assert(resultResponse.status === 200, "public result endpoint responds");
  const result = resultResponse.body.data;
  log(`  score=${result.attempt.scorePercent}% passed=${result.attempt.passed} critical=${result.attempt.criticalFail}`);

  const report = await fetch(`${BASE}/t/${token}/result`, { redirect: "manual" });
  assert(report.status === 200, "printable report page renders");

  return result;
}

const TEST_IDS = ["1234567890", "9876543210", "1111111111", "5555555555"];

async function cleanTestData() {
  const attempts = await db.simulationAttempt.findMany({
    where: { nationalId: { in: TEST_IDS } },
    select: { id: true },
  });
  const ids = attempts.map((row) => row.id);
  if (ids.length) {
    await db.simulationResult.deleteMany({ where: { attemptId: { in: ids } } });
    await db.simulationResponse.deleteMany({ where: { attemptId: { in: ids } } });
    await db.simulationAttempt.deleteMany({ where: { id: { in: ids } } });
  }
  await db.simulationTestLink.deleteMany({ where: { nationalId: { in: TEST_IDS } } });
}

async function main() {
  await cleanTestData();
  const admin = await login("admin@gcclab.com");

  const scenarios = await jsonFetch("/api/simulations/scenarios?pageSize=100&status=PUBLISHED", {}, admin);
  const transformer = scenarios.body.data.find((row) => row.code === "ELECTRICAL_TRANSFORMER_FIRE");
  assert(Boolean(transformer), "transformer scenario is published");

  log("\n▶ create test link");
  const nationalId = "1234567890";
  const created = await jsonFetch(
    "/api/admin/tests",
    {
      method: "POST",
      body: JSON.stringify({
        scenarioId: transformer.id,
        traineeName: "فهد التجريبي",
        nationalId,
        companyName: "GCC Lab",
        courseName: "Fire safety practical",
      }),
    },
    admin,
  );
  assert(created.status === 201, "link created (201)");
  const token = created.body.data.token;
  assert(/^[a-f0-9]{64}$/.test(token), "token is 64 hex characters");
  assert(!created.body.data.url.includes(nationalId), "national ID is not in the URL");
  assert(!created.body.data.url.includes(encodeURIComponent("فهد")), "name is not in the URL");

  const publicAttempt = await play(token, { label: "public attempt (correct answers)" });
  assert(publicAttempt.attempt.passed === true, "correct path passes");
  assert((publicAttempt.attempt.scorePercent ?? 0) >= 80, "score meets the 80% threshold");

  const linkRow = await db.simulationTestLink.findUnique({ where: { token } });
  assert(linkRow.status === "COMPLETED", "link marked COMPLETED after submission");

  const csv = await fetch(`${BASE}/api/simulations/results?format=csv`, {
    headers: { cookie: admin },
  });
  const csvText = await csv.text();
  assert(csv.status === 200, "CSV export responds");
  assert(csvText.includes(nationalId), "CSV contains the national ID");
  assert(csvText.includes("TEST_LINK"), "CSV marks the test-link source");
  assert(csvText.includes(linkRow.refNumber), "CSV contains the link reference");

  log("\n▶ risky path → critical fail");
  const riskyCreated = await jsonFetch(
    "/api/admin/tests",
    {
      method: "POST",
      body: JSON.stringify({
        scenarioId: transformer.id,
        traineeName: "سالم المخاطر",
        nationalId: "9876543210",
        companyName: "GCC Lab",
        courseName: "Fire safety practical",
      }),
    },
    admin,
  );
  assert(riskyCreated.status === 201, "second link created");
  const riskyResult = await play(riskyCreated.body.data.token, {
    risky: true,
    label: "public attempt (critical error)",
  });
  assert(riskyResult.attempt.criticalFail === true, "critical error recorded");
  assert(riskyResult.attempt.passed === false, "critical error forces FAIL");

  log("\n▶ integration API");
  const keyResponse = await jsonFetch("/api/admin/integration-key", {}, admin);
  assert(keyResponse.status === 200, "integration key readable by admin");
  const integration = await jsonFetch("/api/integration/tests", {
    method: "POST",
    headers: { "x-api-key": keyResponse.body.data.key },
    body: JSON.stringify({
      scenario: "KITCHEN_OIL_FIRE",
      traineeName: "متدرب التكامل",
      nationalId: "5555555555",
      companyName: "External Co",
      courseName: "Kitchen fire safety",
    }),
  });
  assert(integration.status === 201, "integration endpoint creates a link with the API key");
  assert(integration.body.data.url.includes("/t/"), "integration returns the public URL");

  const badKey = await jsonFetch("/api/integration/tests", {
    method: "POST",
    headers: { "x-api-key": "wrong" },
    body: JSON.stringify({ scenario: "KITCHEN_OIL_FIRE", traineeName: "x", nationalId: "1" }),
  });
  assert(badKey.status === 401, "wrong integration key rejected");

  log("\n▶ revocation");
  const unused = await jsonFetch(
    "/api/admin/tests",
    {
      method: "POST",
      body: JSON.stringify({
        scenarioId: transformer.id,
        traineeName: "رابط ملغى",
        nationalId: "1111111111",
      }),
    },
    admin,
  );
  assert(unused.status === 201, "unused link created for the revoke check");
  const revoke = await jsonFetch(
    `/api/admin/tests/${unused.body.data.id}`,
    { method: "PATCH", body: JSON.stringify({ action: "revoke" }) },
    admin,
  );
  assert(revoke.status === 200, "link revoked");
  const revokedStart = await jsonFetch(`/api/public/t/${unused.body.data.token}/start`, { method: "POST" });
  assert(revokedStart.status === 410, "revoked link blocks public access");
  const revokedLanding = await fetch(`${BASE}/t/${unused.body.data.token}`, { redirect: "manual" });
  const revokedHtml = await revokedLanding.text();
  assert(
    revokedLanding.status === 200 && (revokedHtml.includes("إلغاء") || revokedHtml.includes("revoked")),
    "revoked landing explains the status",
  );

  log("\n▶ cleanup");
  log("done");
}

main()
  .catch(async (error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanTestData();
    await db.$disconnect();
    log("\nE2E test data removed");
  });
