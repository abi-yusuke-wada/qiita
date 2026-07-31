import assert from "node:assert/strict";
import test from "node:test";
import { lintArticle } from "./lint-articles.mjs";

const validFrontMatter = `---
title: テスト記事
tags:
  - JavaScript
private: false
updated_at: ""
id: null
organization_url_name: null
slide: false
ignorePublish: false
---
`;

test("有効なQiita記事を受け入れる", () => {
  const source = `${validFrontMatter}\n## はじめに\n\n本文です。\n`;
  assert.deepEqual(lintArticle(source), []);
});

test("必須フィールドと空の本文を検出する", () => {
  const source = `---
title: ""
tags: []
---
`;
  const messages = lintArticle(source).map((error) => error.message);

  assert.ok(messages.includes("title を空にはできません"));
  assert.ok(messages.includes("tags は1個以上5個以下にしてください"));
  assert.ok(messages.includes("必須フィールド「private」がありません"));
  assert.ok(messages.includes("記事本文が空です"));
});

test("見出しレベルの飛びと閉じていないコードブロックを検出する", () => {
  const source = `${validFrontMatter}
## 見出し

#### 飛んだ見出し

\`\`\`js
console.log("test");
`;
  const messages = lintArticle(source).map((error) => error.message);

  assert.ok(messages.includes("見出しレベルが H2 から H4 へ飛んでいます"));
  assert.ok(messages.includes("コードブロックが閉じられていません"));
});
