// preview-screenshots.mjs が撮った画像を、画像置き場のブランチ（pr-assets）に置き、PRにコメントする。
// GitHub CLIには画像をアップロードする機能がないため、GitHubのAPIで画像をコミットしてURLを作る。
// コメントは目印（MARKER）で探して更新するので、何度実行してもPRのコメントは1件にまとまる。
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { DEFAULT_OUT_DIR } from "./preview-screenshots.mjs";

export const MARKER = "<!-- qiita-preview-screenshots -->";
export const ASSETS_BRANCH = "pr-assets";

// CIの publish job（mainへのマージで投稿）と同じ判定で、マージしたときに何が起きるかを書く
export function describePublishEffect(article) {
  if (article.ignorePublish) {
    return "マージしても投稿されません（`ignorePublish: true`）";
  }
  if (article.id === null) {
    return article.private
      ? "マージすると**限定共有記事として投稿**されます"
      : "マージすると**新しく公開**されます";
  }
  return "マージすると**Qiita上の記事が更新**されます";
}

export function buildCommentBody({ head, articles, imageUrls }) {
  const lines = [
    MARKER,
    "## Qiita CLI プレビュー",
    "",
    `コミット \`${head.slice(0, 7)}\` 時点のプレビューです。記事を直したら \`make pr-preview PR=<番号>\` で撮り直せます。`,
  ];

  if (articles.length === 0) {
    lines.push("", "このPRで変更された記事はありません。");
  }

  for (const article of articles) {
    const alt = article.title.replace(/[[\]]/g, "");
    lines.push(
      "",
      `### ${article.title}`,
      "",
      `\`${article.file}\` ・ ${describePublishEffect(article)}`,
      "",
      "<details open>",
      "<summary>スクリーンショット</summary>",
      "",
      `![${alt}](${imageUrls[article.basename]})`,
      "",
      "</details>",
    );
  }

  return `${lines.join("\n")}\n`;
}

function gh(args, input) {
  return execFileSync("gh", args, {
    encoding: "utf8",
    input,
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

function ghApi(method, endpoint, body) {
  const args = ["api", "--method", method, endpoint];
  if (body === undefined) {
    return JSON.parse(gh(args));
  }
  return JSON.parse(gh([...args, "--input", "-"], JSON.stringify(body)));
}

function findAssetsBranchHead(repo) {
  try {
    return ghApi("GET", `repos/${repo}/git/ref/heads/${ASSETS_BRANCH}`).object
      .sha;
  } catch (error) {
    if (String(error.stderr).includes("HTTP 404")) {
      return null;
    }
    throw error;
  }
}

// 画像を1コミットにまとめて pr-assets ブランチに追加し、そのコミットを指す画像URLを返す。
// URLはブランチ名ではなくコミットを指すので、あとから撮り直しても過去のコメントの画像は変わらない。
async function uploadImages({ repo, pr, articles }) {
  const parent = findAssetsBranchHead(repo);
  const baseTree = parent
    ? ghApi("GET", `repos/${repo}/git/commits/${parent}`).tree.sha
    : null;

  const directory = `pr-${pr.number}/${pr.headRefOid.slice(0, 7)}`;
  const entries = [];
  for (const article of articles) {
    const content = (await readFile(article.image)).toString("base64");
    const blob = ghApi("POST", `repos/${repo}/git/blobs`, {
      content,
      encoding: "base64",
    });
    entries.push({
      path: `${directory}/${article.basename}.png`,
      mode: "100644",
      type: "blob",
      sha: blob.sha,
    });
  }

  const tree = ghApi("POST", `repos/${repo}/git/trees`, {
    ...(baseTree ? { base_tree: baseTree } : {}),
    tree: entries,
  });
  const commit = ghApi("POST", `repos/${repo}/git/commits`, {
    message: `PR #${pr.number} のプレビュー画像（${pr.headRefOid.slice(0, 7)}）`,
    tree: tree.sha,
    parents: parent ? [parent] : [],
  });
  if (parent) {
    ghApi("PATCH", `repos/${repo}/git/refs/heads/${ASSETS_BRANCH}`, {
      sha: commit.sha,
    });
  } else {
    ghApi("POST", `repos/${repo}/git/refs`, {
      ref: `refs/heads/${ASSETS_BRANCH}`,
      sha: commit.sha,
    });
  }

  return Object.fromEntries(
    articles.map((article, index) => [
      article.basename,
      `https://github.com/${repo}/blob/${commit.sha}/${entries[index].path}?raw=true`,
    ]),
  );
}

function upsertComment({ repo, pr, body }) {
  const existingId = gh([
    "api",
    "--paginate",
    `repos/${repo}/issues/${pr.number}/comments`,
    "--jq",
    `.[] | select(.body | startswith("${MARKER}")) | .id`,
  ])
    .split("\n")
    .find(Boolean);

  if (existingId) {
    return ghApi("PATCH", `repos/${repo}/issues/comments/${existingId}`, {
      body,
    });
  }
  return ghApi("POST", `repos/${repo}/issues/${pr.number}/comments`, { body });
}

async function main() {
  const { values } = parseArgs({
    options: {
      pr: { type: "string" },
      out: { type: "string", default: DEFAULT_OUT_DIR },
    },
  });
  if (!values.pr) {
    throw new Error("--pr <PR番号> を指定してください");
  }

  const manifest = JSON.parse(
    await readFile(path.join(values.out, "manifest.json"), "utf8"),
  );
  const repo = gh([
    "repo",
    "view",
    "--json",
    "nameWithOwner",
    "--jq",
    ".nameWithOwner",
  ]).trim();
  const pr = JSON.parse(
    gh(["pr", "view", values.pr, "--json", "number,url,headRefOid"]),
  );

  if (pr.headRefOid !== manifest.head) {
    throw new Error(
      `スクリーンショットはコミット ${manifest.head.slice(0, 7)} のものですが、PRの最新は ${pr.headRefOid.slice(0, 7)} です。pushしてから撮り直してください`,
    );
  }

  const imageUrls =
    manifest.articles.length > 0
      ? await uploadImages({ repo, pr, articles: manifest.articles })
      : {};
  const comment = upsertComment({
    repo,
    pr,
    body: buildCommentBody({
      head: manifest.head,
      articles: manifest.articles,
      imageUrls,
    }),
  });
  console.log(`PRにプレビューを添付しました: ${comment.html_url}`);
}

const isDirectRun =
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectRun) {
  main().catch((error) => {
    console.error(error.stderr ? `${error.message}\n${error.stderr}` : error.message);
    process.exit(1);
  });
}
