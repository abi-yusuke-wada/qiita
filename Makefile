.DEFAULT_GOAL := help

NIX := nix develop --command
NIX_PREVIEW := nix develop .\#preview --command

# スクリーンショットの対象。ARTICLES を省略すると BASE から変更された記事を撮る
BASE ?= origin/main
ARTICLES ?=

.PHONY: help setup ci test lint lint-text lint-articles lint-fix preview screenshots pr-preview publish

help: ## 利用可能なコマンドを表示
	@echo "セットアップ"
	@echo "  make setup          依存パッケージをインストール"
	@echo ""
	@echo "チェック"
	@echo "  make ci             テストと全lintを実行"
	@echo "  make test           記事構成lintとPRプレビューのテストを実行"
	@echo "  make lint           文章と記事構成をlint"
	@echo "  make lint-text      誤字脱字をlint"
	@echo "  make lint-articles  Front Matterと記事構成をlint"
	@echo "  make lint-fix       自動修正可能な文章lintを修正"
	@echo ""
	@echo "執筆"
	@echo "  make preview        Qiita Previewを起動"
	@echo ""
	@echo "PR"
	@echo "  make screenshots    変更した記事のプレビューを .preview-screenshots/ に撮影"
	@echo "                      ARTICLES=\"20261104 20261109\" で対象を指定、BASE=<ref> で比較元を変更"
	@echo "  make pr-preview PR=<番号>"
	@echo "                      プレビューを撮影し、PRにコメントで添付（画像は pr-assets ブランチに置く）"
	@echo ""
	@echo "公開"
	@echo "  make publish        新しい記事と変更した記事をQiitaに投稿（通常はmainへのマージ時にCIが実行）"
	@echo "                      手元で実行すると public/ にある未コミットの記事も投稿されるので注意"

setup: ## 依存パッケージをインストール
	@$(NIX) npm ci

ci: ## テストと全lintを実行
	@$(NIX) npm run ci

test: ## 記事構成lintとPRプレビューのテストを実行
	@$(NIX) npm test

lint: ## 文章と記事構成をlint
	@$(NIX) npm run lint

lint-text: ## 誤字脱字をlint
	@$(NIX) npm run lint:text

lint-articles: ## Front Matterと記事構成をlint
	@$(NIX) npm run lint:articles

lint-fix: ## 自動修正可能な文章lintを修正
	@$(NIX) npm run lint:fix

preview: ## Qiita Previewを起動
	@$(NIX) npx qiita preview

screenshots: ## 変更した記事のプレビューを撮影
	@$(NIX_PREVIEW) node scripts/preview-screenshots.mjs --base $(BASE) $(ARTICLES)

pr-preview: ## プレビューを撮影してPRに添付
	@test -n "$(PR)" || { echo "PR=<PR番号> を指定してください"; exit 1; }
	@$(MAKE) --no-print-directory screenshots
	@$(NIX) node scripts/pr-preview-comment.mjs --pr $(PR)

publish: ## 新しい記事と変更した記事をQiitaに投稿
	@$(NIX) npx qiita publish --all
