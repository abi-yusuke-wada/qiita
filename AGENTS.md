# AGENTS.md

## 目的

- `public/` 配下のQiita記事をAIエージェントが中心となって作成・編集する。
- 実行コマンドの入口には `Makefile` を使う。

## 作業手順

1. 最初に `make help` で利用可能なコマンドを確認する。
2. `public/` 配下の記事を作成または編集する。
3. 記事を書いたら、必ず `make ci` を実行する。
4. `make ci` が成功してから作業完了を報告する。
5. PRを作るときは、`.claude/skills/create-article-pr/SKILL.md` の手順に従う。

各Makeターゲットは `nix develop --command` で実行環境を読み込む。ホストにGNU Makeがない場合は、`nix develop --command make ci` を使用する。

## 最小ルール

- QiitaのFront Matter形式を維持する。
- 誤字脱字だけでなく、記事構成と見出し階層も確認する。
- Qiitaへの公開・更新は、ユーザーから明示的に依頼された場合だけ行う。
- mainにマージするとCIが記事をQiitaに投稿するため、PRはマージしない。
