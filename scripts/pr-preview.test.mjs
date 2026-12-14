import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCommentBody,
  describePublishEffect,
  MARKER,
} from "./pr-preview-comment.mjs";
import { parseFrontMatter } from "./preview-screenshots.mjs";

const article = {
  basename: "20261104",
  file: "public/20261104.md",
  title: "テスト記事 [下書き]",
  id: null,
  private: false,
  ignorePublish: false,
};

test("Front Matterを読み取る", () => {
  const source = `---
title: テスト記事
id: null
ignorePublish: true
---

## はじめに
`;
  assert.deepEqual(parseFrontMatter(source), {
    title: "テスト記事",
    id: null,
    ignorePublish: true,
  });
  assert.deepEqual(parseFrontMatter("## Front Matterなし\n"), {});
});

test("マージしたときの投稿の扱いをCIと同じ条件で説明する", () => {
  assert.match(describePublishEffect(article), /新しく公開/);
  assert.match(
    describePublishEffect({ ...article, private: true }),
    /限定共有記事として投稿/,
  );
  assert.match(
    describePublishEffect({ ...article, id: "4041fc27b8e15d9770fd" }),
    /Qiita上の記事が更新/,
  );
  assert.match(
    describePublishEffect({ ...article, ignorePublish: true }),
    /投稿されません/,
  );
});

test("目印付きのコメントに記事ごとの画像を並べる", () => {
  const body = buildCommentBody({
    head: "0123456789abcdef",
    articles: [article],
    imageUrls: { 20261104: "https://example.com/20261104.png" },
  });

  assert.ok(body.startsWith(MARKER));
  assert.match(body, /コミット `0123456` 時点/);
  assert.match(body, /### テスト記事 \[下書き\]/);
  assert.match(body, /!\[テスト記事 下書き\]\(https:\/\/example\.com\/20261104\.png\)/);
});

test("変更された記事がなければ、その旨だけを書く", () => {
  const body = buildCommentBody({
    head: "0123456789abcdef",
    articles: [],
    imageUrls: {},
  });
  assert.match(body, /変更された記事はありません/);
});
