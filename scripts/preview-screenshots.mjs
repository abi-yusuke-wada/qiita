// Qiita CLIのプレビュー画面を記事ごとにスクリーンショットする。
// 引数で記事のファイル名（拡張子なし）を渡さなければ、--base との差分で変更された記事を対象にする。
// 撮った画像と記事の情報は --out に書き出し、pr-preview-comment.mjs がPRへの添付に使う。
import { execFileSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";
import { parse } from "yaml";

const require = createRequire(import.meta.url);

export const DEFAULT_OUT_DIR = ".preview-screenshots";
const VIEWPORT = { width: 1280, height: 900 };

export function parseFrontMatter(source) {
  const match = source.match(/^---\n([\s\S]*?)\n---/);
  return match ? parse(match[1]) ?? {} : {};
}

export function changedArticleBasenames(base) {
  const output = execFileSync(
    "git",
    [
      "diff",
      "--name-only",
      "--diff-filter=AMR",
      `${base}...HEAD`,
      "--",
      ":(glob)public/*.md",
    ],
    { encoding: "utf8" },
  );
  return output
    .split("\n")
    .filter(Boolean)
    .map((file) => path.basename(file, ".md"));
}

// Qiita CLIのプレビューサーバを、ブラウザを開かずに空いているポートで起動する。
// `npx qiita preview` は起動時にブラウザを開くため、内部のサーバ起動関数を直接使う。
async function startPreviewServer() {
  const { config } = require("@qiita/qiita-cli/dist/lib/config");
  const { startServer } = require("@qiita/qiita-cli/dist/server/app");

  config.load({});
  const getUserConfig = config.getUserConfig.bind(config);
  config.getUserConfig = async () => ({
    ...(await getUserConfig()),
    host: "127.0.0.1",
    port: 0,
  });

  const server = await startServer();
  return { server, baseUrl: `http://127.0.0.1:${server.address().port}` };
}

async function capture(page, baseUrl, basename, outDir) {
  const url = `${baseUrl}/items/show?basename=${encodeURIComponent(basename)}`;
  await page.goto(url, { waitUntil: "networkidle" });
  // 本文はQiitaのAPIで変換されてから表示されるので、タイトルの見出しが出るまで待つ
  await page.locator("h1").first().waitFor({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);

  const image = path.join(outDir, `${basename}.png`);
  await page.screenshot({ path: image, fullPage: true });
  return image;
}

export async function takeScreenshots({ basenames, outDir }) {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  const articles = [];
  for (const basename of basenames) {
    const file = path.join("public", `${basename}.md`);
    const frontMatter = parseFrontMatter(await readFile(file, "utf8"));
    articles.push({
      basename,
      file,
      title: frontMatter.title ?? basename,
      id: frontMatter.id ?? null,
      private: frontMatter.private === true,
      ignorePublish: frontMatter.ignorePublish === true,
    });
  }

  const { server, baseUrl } = await startPreviewServer();
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  try {
    const page = await browser.newPage({ viewport: VIEWPORT });
    for (const article of articles) {
      article.image = await capture(page, baseUrl, article.basename, outDir);
      console.log(`撮影しました: ${article.file} -> ${article.image}`);
    }
  } finally {
    await browser.close();
    server.close();
  }

  const manifest = {
    head: execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim(),
    articles,
  };
  await writeFile(
    path.join(outDir, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  return manifest;
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      base: { type: "string", default: "origin/main" },
      out: { type: "string", default: DEFAULT_OUT_DIR },
    },
  });

  if (!process.env.CHROMIUM_PATH) {
    throw new Error(
      "CHROMIUM_PATH が未設定です。nix develop .#preview の中で実行してください",
    );
  }

  const basenames =
    positionals.length > 0
      ? positionals.map((name) => path.basename(name, ".md"))
      : changedArticleBasenames(values.base);
  if (basenames.length === 0) {
    console.log(`${values.base} から変更された記事はありません`);
  }

  await takeScreenshots({ basenames, outDir: values.out });
  // プレビューサーバのファイル監視などが残っても終了させる
  process.exit(0);
}

const isDirectRun =
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectRun) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
