---
name: create-article-pr
description: public/ 配下のQiita記事の変更からPRを作り、Qiita CLIのプレビューのスクリーンショットをPRに添付してレビューできるようにする。記事のPRを作りたい、記事をレビューに出したい、PRにプレビューを貼りたい、と頼まれたときに使う。
---

# 記事のPRを作り、プレビューを添付する

記事の変更をPRにし、Qiita CLIのプレビューのスクリーンショットをPRのコメントに添付する。
手順は上から順に実行する。どこかで失敗したら先に進まず、その時点の状況をユーザーに報告する。

## 守ること

- **PRをマージしない。** mainにマージすると、CIの `publish` jobが記事をQiitaに投稿する。マージはユーザーが行う。
- `make publish` と `npx qiita publish` は実行しない。手元の未コミットの記事まで投稿されることがある。
- コマンドの入口は `Makefile` を使う（`AGENTS.md` のルール）。

## 手順

### 1. 対象の記事を決める

```bash
git fetch origin main
git status --short
git diff --name-only origin/main...HEAD -- 'public/*.md'
```

- PRに含める記事のファイルを決める。ユーザーが指定していなければ、候補を示して確認する。
- `public/` にこのPRと関係のない未コミットの記事があっても、PRに含めない。

### 2. マージしたときに投稿されるかを確認する

対象の記事ごとにFront Matterの `id`・`ignorePublish`・`private` を読み、マージしたときの扱いをユーザーに示す。

| Front Matter | マージしたとき |
| --- | --- |
| `ignorePublish: true` | 投稿されない |
| `id: null` かつ `private: false` | 新しく公開される |
| `id: null` かつ `private: true` | 限定共有記事として投稿される |
| `id` あり | Qiita上の記事が更新される |

新しく公開される記事があれば、「マージした時点で公開してよいか」をユーザーに確認する。
公開日を後にしたい場合は `ignorePublish: true` にしておき、公開日に `false` へ変えるPRをマージする運用を伝える。

### 3. チェックを通す

```bash
make ci
```

失敗したら記事を直し、成功するまで先に進まない。

### 4. ブランチを作ってコミットする

- mainにいる場合は、`article/<記事の内容を表す英語のslug>` のブランチを作る。`feature` という名前のブランチがあるため、`feature/...` は作れない。
- 手順1で決めたファイルだけを `git add` する。`git add -A` や `git add .` は使わない。
- コミットメッセージは日本語で、何を書いた・直したかを1行目に書く。

### 5. pushする

```bash
git push -u origin HEAD
```

認証の入力待ちで止まる環境では、GitHub CLIの認証をそのコマンドだけに使う。git の設定は変えない。

```bash
GIT_TERMINAL_PROMPT=0 git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push -u origin HEAD
```

### 6. PRを作る

すでにこのブランチのPRがあれば作らず、`gh pr view --json number,url` で番号を確認する。
なければ、下の「PR本文のテンプレート」を埋めて作る。

```bash
gh pr create --base main --title "<記事タイトル、または変更の要約>" --body-file - <<'EOF'
（テンプレートを埋めた本文）
EOF
```

### 7. プレビューを撮ってPRに添付する

```bash
make pr-preview PR=<PR番号>
```

このコマンドは次の順に処理する。

1. `origin/main` から変更された記事を、Qiita CLIのプレビューで1枚ずつ撮影する（`.preview-screenshots/` に保存）
2. 画像を画像置き場のブランチ `pr-assets` にコミットする
3. PRに「Qiita CLI プレビュー」のコメントを付ける。2回目以降は同じコメントを書き換える

記事を直してpushし直したら、もう一度このコマンドを実行して撮り直す。

### 8. 報告する

次の3つをユーザーに伝える。

- PRのURL
- プレビューのコメントのURL（`make pr-preview` の最後に表示される）
- 記事ごとに、マージしたときに公開・更新・投稿なしのどれになるか

## PR本文のテンプレート

```markdown
## 概要

<記事の内容、または変更の要点を1〜2文で>

## 対象の記事

| 記事 | ファイル | マージしたとき |
| --- | --- | --- |
| <タイトル> | `public/<ファイル名>.md` | 新しく公開される / Qiita上の記事が更新される / 投稿されない |

## レビューの観点

- 記事の構成と見出しの階層
- 誤字脱字、技術的な誤り
- プレビューの見た目（コメントのスクリーンショット）

## チェック

- [x] `make ci` が成功
- [x] プレビューのスクリーンショットをコメントに添付
```

## うまくいかないとき

- **「pushしてから撮り直してください」と出る**：手元の最新コミットがPRに届いていない。手順5のpushをしてから、手順7をやり直す。
- **本文の変換に失敗する、タイトルが出ずに止まる**：プレビューはQiitaのAPIで本文を変換する。Qiita CLIにログインしているか、ユーザーに `npx qiita login` を頼む。
- **`CHROMIUM_PATH が未設定です` と出る**：`make screenshots` を経由せずにスクリプトを実行している。`make` から実行する。
- **手元で撮影だけしたい**：`make screenshots`（対象を指定するなら `ARTICLES="20261104 20261109"`）。PRには何も送られない。
