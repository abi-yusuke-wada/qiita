import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseDocument } from "yaml";

const REQUIRED_FIELDS = {
  title: "string",
  tags: "array",
  private: "boolean",
  updated_at: "string",
  id: "nullableString",
  organization_url_name: "nullableString",
  slide: "boolean",
  ignorePublish: "boolean",
};

const OPTIONAL_FIELDS = {
  posting_campaign_uuid: "nullableString",
  agreed_posting_campaign_term: "boolean",
};

const ALLOWED_FIELDS = new Set([
  ...Object.keys(REQUIRED_FIELDS),
  ...Object.keys(OPTIONAL_FIELDS),
]);

function lineNumberAt(text, index) {
  return text.slice(0, index).split("\n").length;
}

function validateFieldType(value, expectedType) {
  if (expectedType === "array") {
    return Array.isArray(value);
  }
  if (expectedType === "nullableString") {
    return value === null || typeof value === "string";
  }
  return typeof value === expectedType;
}

function validateMarkdownStructure(body, bodyStartLine, file, errors) {
  const lines = body.split("\n");
  let fence = null;
  let previousHeadingLevel = null;

  for (const [index, line] of lines.entries()) {
    const lineNumber = bodyStartLine + index;
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);

    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (fence === null) {
        fence = { marker, length: fenceMatch[1].length, line: lineNumber };
      } else if (
        marker === fence.marker &&
        fenceMatch[1].length >= fence.length
      ) {
        fence = null;
      }
      continue;
    }

    if (fence !== null) {
      continue;
    }

    if (/^#{1,6}\s*$/.test(line)) {
      errors.push({ file, line: lineNumber, message: "見出しが空です" });
      continue;
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (!headingMatch) {
      continue;
    }

    const level = headingMatch[1].length;
    if (
      previousHeadingLevel !== null &&
      level > previousHeadingLevel + 1
    ) {
      errors.push({
        file,
        line: lineNumber,
        message: `見出しレベルが H${previousHeadingLevel} から H${level} へ飛んでいます`,
      });
    }
    previousHeadingLevel = level;
  }

  if (fence !== null) {
    errors.push({
      file,
      line: fence.line,
      message: "コードブロックが閉じられていません",
    });
  }
}

export function lintArticle(source, file = "<article>") {
  const errors = [];
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");

  if (!text.startsWith("---\n")) {
    return [{ file, line: 1, message: "YAML Front Matter がありません" }];
  }

  const closingDelimiterIndex = text.indexOf("\n---\n", 4);
  if (closingDelimiterIndex === -1) {
    return [
      {
        file,
        line: 1,
        message: "YAML Front Matter の終了区切り（---）がありません",
      },
    ];
  }

  const frontMatter = text.slice(4, closingDelimiterIndex);
  const body = text.slice(closingDelimiterIndex + 5);
  const bodyStartLine = lineNumberAt(text, closingDelimiterIndex + 5);
  const document = parseDocument(frontMatter, {
    prettyErrors: true,
    uniqueKeys: true,
  });

  for (const yamlError of document.errors) {
    errors.push({
      file,
      line: (yamlError.linePos?.[0]?.line ?? 1) + 1,
      message: `Front Matter の YAML が不正です: ${yamlError.message.split("\n")[0]}`,
    });
  }

  if (document.errors.length > 0) {
    return errors;
  }

  const metadata = document.toJS();
  if (
    metadata === null ||
    typeof metadata !== "object" ||
    Array.isArray(metadata)
  ) {
    return [
      {
        file,
        line: 2,
        message: "Front Matter はキーと値の組み合わせで記述してください",
      },
    ];
  }

  for (const [field, expectedType] of Object.entries(REQUIRED_FIELDS)) {
    if (!(field in metadata)) {
      errors.push({
        file,
        line: 2,
        message: `必須フィールド「${field}」がありません`,
      });
    } else if (!validateFieldType(metadata[field], expectedType)) {
      errors.push({
        file,
        line: 2,
        message: `フィールド「${field}」の型が不正です`,
      });
    }
  }

  for (const [field, expectedType] of Object.entries(OPTIONAL_FIELDS)) {
    if (
      field in metadata &&
      !validateFieldType(metadata[field], expectedType)
    ) {
      errors.push({
        file,
        line: 2,
        message: `フィールド「${field}」の型が不正です`,
      });
    }
  }

  for (const field of Object.keys(metadata)) {
    if (!ALLOWED_FIELDS.has(field)) {
      errors.push({
        file,
        line: 2,
        message: `未対応の Front Matter フィールド「${field}」があります`,
      });
    }
  }

  if (typeof metadata.title === "string" && metadata.title.trim() === "") {
    errors.push({ file, line: 2, message: "title を空にはできません" });
  }

  if (Array.isArray(metadata.tags)) {
    if (metadata.tags.length < 1 || metadata.tags.length > 5) {
      errors.push({
        file,
        line: 2,
        message: "tags は1個以上5個以下にしてください",
      });
    }

    if (
      metadata.tags.some(
        (tag) => typeof tag !== "string" || tag.trim() === "",
      )
    ) {
      errors.push({
        file,
        line: 2,
        message: "tags には空でない文字列だけを指定してください",
      });
    }
  }

  if (
    typeof metadata.id === "string" &&
    !/^[0-9a-f]{20}$/.test(metadata.id)
  ) {
    errors.push({
      file,
      line: 2,
      message: "id は null または20文字の16進数にしてください",
    });
  }

  if (body.trim() === "") {
    errors.push({ file, line: bodyStartLine, message: "記事本文が空です" });
  } else {
    validateMarkdownStructure(body, bodyStartLine, file, errors);
  }

  return errors;
}

async function findMarkdownFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await findMarkdownFiles(entryPath)));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      files.push(entryPath);
    }
  }

  return files.sort();
}

export async function lintArticles(rootDirectory = process.cwd()) {
  const publicDirectory = path.join(rootDirectory, "public");
  let files;

  try {
    files = await findMarkdownFiles(publicDirectory);
  } catch (error) {
    if (error.code === "ENOENT") {
      return [
        {
          file: "public",
          line: 1,
          message: "public ディレクトリがありません",
        },
      ];
    }
    throw error;
  }

  if (files.length === 0) {
    return [
      {
        file: "public",
        line: 1,
        message: "検証対象の Markdown 記事がありません",
      },
    ];
  }

  const errors = [];
  for (const filePath of files) {
    const source = await readFile(filePath, "utf8");
    const relativePath = path.relative(rootDirectory, filePath);
    errors.push(...lintArticle(source, relativePath));
  }
  return errors;
}

async function main() {
  const errors = await lintArticles();
  if (errors.length === 0) {
    console.log("記事構成の検証に成功しました");
    return;
  }

  for (const error of errors) {
    console.error(`${error.file}:${error.line}: error: ${error.message}`);
  }
  console.error(`\n${errors.length}件の記事構成エラーが見つかりました`);
  process.exitCode = 1;
}

const isDirectExecution =
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  await main();
}
