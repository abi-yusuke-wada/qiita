.DEFAULT_GOAL := help

NIX := nix develop --command

.PHONY: help setup ci test lint lint-text lint-articles lint-fix preview

help: ## 利用可能なコマンドを表示
	@echo "セットアップ"
	@echo "  make setup          依存パッケージをインストール"
	@echo ""
	@echo "チェック"
	@echo "  make ci             テストと全lintを実行"
	@echo "  make test           記事構成lintのテストを実行"
	@echo "  make lint           文章と記事構成をlint"
	@echo "  make lint-text      誤字脱字をlint"
	@echo "  make lint-articles  Front Matterと記事構成をlint"
	@echo "  make lint-fix       自動修正可能な文章lintを修正"
	@echo ""
	@echo "執筆"
	@echo "  make preview        Qiita Previewを起動"

setup: ## 依存パッケージをインストール
	@$(NIX) npm ci

ci: ## テストと全lintを実行
	@$(NIX) npm run ci

test: ## 記事構成lintのテストを実行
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
