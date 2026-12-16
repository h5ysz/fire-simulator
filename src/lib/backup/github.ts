// Pushes the encrypted backup file to the db-backup branch using the GitHub
// REST API. The branch is created from main on the first run if it is absent.

const API_ROOT = "https://api.github.com";

function repository(): string {
  return process.env.BACKUP_REPO?.trim() || "h5ysz/fire-simulator";
}

function targetBranch(): string {
  return process.env.BACKUP_BRANCH?.trim() || "db-backup";
}

async function github(path: string, init: RequestInit = {}): Promise<Response> {
  const token = process.env.BACKUP_GITHUB_TOKEN?.trim();
  if (!token) throw new Error("BACKUP_GITHUB_TOKEN is not configured");

  return fetch(`${API_ROOT}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
    cache: "no-store",
  });
}

export async function uploadBackup(fileName: string, contents: string) {
  const repoPath = `/repos/${repository()}`;
  const branch = targetBranch();
  const filePath = `backups/${fileName}`;

  let branchRef = await github(`${repoPath}/git/ref/heads/${branch}`);
  if (branchRef.status === 404) {
    const mainRef = await github(`${repoPath}/git/ref/heads/main`);
    if (!mainRef.ok) throw new Error(`Cannot read the main branch: ${mainRef.status}`);
    const mainSha = ((await mainRef.json()) as { object: { sha: string } }).object.sha;
    branchRef = await github(`${repoPath}/git/refs`, {
      method: "POST",
      body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: mainSha }),
    });
    // 422 means another run created it at the same moment.
    if (!branchRef.ok && branchRef.status !== 422) {
      throw new Error(`Cannot create the backup branch: ${branchRef.status}`);
    }
  }

  let existingSha: string | undefined;
  const current = await github(
    `${repoPath}/contents/${filePath}?ref=${encodeURIComponent(branch)}`,
  );
  if (current.ok) {
    existingSha = ((await current.json()) as { sha: string }).sha;
  }

  const uploaded = await github(`${repoPath}/contents/${filePath}`, {
    method: "PUT",
    body: JSON.stringify({
      message: `Daily encrypted database backup ${fileName.slice(0, 10)}`,
      content: Buffer.from(contents, "utf8").toString("base64"),
      branch,
      ...(existingSha ? { sha: existingSha } : {}),
    }),
  });

  if (!uploaded.ok) {
    throw new Error(`GitHub upload failed: ${uploaded.status} ${await uploaded.text()}`);
  }

  const result = (await uploaded.json()) as {
    content?: { html_url?: string };
    commit?: { sha?: string };
  };
  return {
    path: filePath,
    url: result.content?.html_url ?? null,
    commit: result.commit?.sha ?? null,
  };
}
