# Makefile
#
# This file is part of SparkMailServer.
#
# Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
# https://github.com/alsyundawy/SparkMailServer
# ALSYUNDAWY IT SOLUTION <https://alsyundawy.com>
#
# Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).

BASH := $(firstword $(wildcard /bin/bash /usr/bin/bash /usr/local/bin/bash))
SHELL := $(BASH)
export PATH := $(shell go env GOPATH)/bin:$(PATH)
.DEFAULT_GOAL := help

APP_NAME      := sparkmailserver
VERSION       ?= $(shell git describe --tags --exact-match 2>/dev/null || node -p "require('./package.json').version" 2>/dev/null || echo "1.0.0")
COMMIT_SHA    := $(shell git rev-parse --short HEAD 2>/dev/null || echo "local")
BUILD_TIME    := $(shell date -u +"%Y-%m-%dT%H:%M:%SZ")

BIN_DIR       := dist/bin
PKG_DIR       := dist/packages
GO_DIR        := backend
FE_DIR        := frontend
GOAMD64       ?= v2

LDFLAGS       := -s -w \
                 -X main.Version=$(VERSION) \
                 -X main.Commit=$(COMMIT_SHA) \
                 -X main.BuildTime=$(BUILD_TIME)

.PHONY: help proto build-agent build-web build-cli build-worker build-eas build-frontend build-all \
        lint test security-audit check-i18n package-deb package-rpm sbom \
        vm-deploy vm-sync vm-status vm-logs vm-verify vm-ssh clean

help: ## Show available SparkMailServer build and verification targets
	@grep -E '^[a-zA-Z0-9_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-20s\033[0m %s\n", $$1, $$2}'

proto: ## Lint and generate Go protobuf stubs from api/proto/agent/v1/agent.proto
	cd api/proto && buf lint && buf generate

build-agent: ## Compile static binary sparkmail-agent (Privileged Host Daemon)
	@mkdir -p $(BIN_DIR)
	cd $(GO_DIR) && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 GOAMD64=$(GOAMD64) \
		go build -trimpath -ldflags="$(LDFLAGS)" -o ../$(BIN_DIR)/sparkmail-agent ./cmd/sparkmail-agent

build-web: ## Compile static binary sparkmail-web (Unprivileged Control & Collab Plane)
	@mkdir -p $(BIN_DIR)
	cd $(GO_DIR) && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 GOAMD64=$(GOAMD64) \
		go build -trimpath -ldflags="$(LDFLAGS)" -o ../$(BIN_DIR)/sparkmail-web ./cmd/sparkmail-web

build-cli: ## Compile static binary sparkmail-cli (Superadmin CLI)
	@mkdir -p $(BIN_DIR)
	cd $(GO_DIR) && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 GOAMD64=$(GOAMD64) \
		go build -trimpath -ldflags="$(LDFLAGS)" -o ../$(BIN_DIR)/sparkmail-cli ./cmd/sparkmail-cli

build-worker: ## Compile static binary sparkmail-worker (Background Gateway/HSM/Digest Worker)
	@mkdir -p $(BIN_DIR)
	cd $(GO_DIR) && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 GOAMD64=$(GOAMD64) \
		go build -trimpath -ldflags="$(LDFLAGS)" -o ../$(BIN_DIR)/sparkmail-worker ./cmd/sparkmail-worker

build-eas: ## Compile optional isolated Exchange ActiveSync bridge (sparkmail-eas-bridge)
	@mkdir -p $(BIN_DIR)
	cd $(GO_DIR) && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 GOAMD64=$(GOAMD64) \
		go build -trimpath -ldflags="$(LDFLAGS)" -o ../$(BIN_DIR)/sparkmail-eas-bridge ./cmd/sparkmail-eas-bridge

build-policyd: ## Compile unified SparkMail Policyd engine (policyd-weight+cbpolicyd+postgrey+Greyfix+mtpolicyd)
	@mkdir -p $(BIN_DIR)
	cd $(GO_DIR) && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 GOAMD64=$(GOAMD64) \
		go build -trimpath -ldflags="$(LDFLAGS)" -o ../$(BIN_DIR)/sparkmail-policyd ./cmd/sparkmail-policyd

build-frontend: ## Build React 19 + TypeScript + Tailwind v4 SPA bundle
	cd $(FE_DIR) && npm run typecheck && npm run build
	@mkdir -p dist/web
	@rm -rf dist/web/* && cp -r $(FE_DIR)/dist/* dist/web/

build-all: proto build-agent build-web build-cli build-worker build-eas build-policyd build-frontend ## Build all binaries and frontend assets

check-i18n: ## Verify 100% key parity across en.json and id.json
	python3 scripts/check_i18n_parity.py

check-upstream: ## Verify upstream versions; uses API when reachable, else SHA-256 pin verification
	@if python3 scripts/check_upstream_versions.py --check; then \
		echo "check-upstream: upstream API check passed"; \
	else \
		echo "check-upstream: API unavailable/rate-limited; falling back to SHA-256 pin verification"; \
		python3 scripts/check_upstream_versions.py --pinned-check; \
	fi

update-upstream: ## Update thirdparty/versions.lock to latest official stable upstream versions
	python3 scripts/check_upstream_versions.py --update

lint: ## Run full repository linter suite
	npm run lint
	npm run typecheck
	python3 scripts/check_i18n_parity.py
	cd $(GO_DIR) && golangci-lint run ./... && staticcheck ./...
	cd api/proto && buf lint
	shellcheck -s bash installer/install.sh installer/dovecot/*.sh scripts/*.sh scripts/sparkmail-ctl thirdparty/build_sources.sh tests/security/*.sh
	shfmt -d -i 2 -ci installer/install.sh installer/dovecot/*.sh scripts/*.sh scripts/sparkmail-ctl thirdparty/build_sources.sh tests/security/*.sh
	actionlint
	markdownlint-cli2 "**/*.md" "#.trunk/**" "#node_modules/**" "#frontend/node_modules/**" "#dist/**" "#test-results/**" "#playwright-report/**"

test: ## Run Go (-race) and Vitest unit test suites
	cd $(GO_DIR) && go test -race ./...
	cd $(FE_DIR) && npm test -- --run

security-audit: ## Run Go vulnerability, strict gosec SAST, and frontend npm audit
	cd $(GO_DIR) && govulncheck ./...
	cd $(GO_DIR) && gosec -exclude-generated ./...
	cd $(FE_DIR) && npm audit --audit-level=high

package-deb: build-all ## Package native Debian/Ubuntu .deb artifact
	@mkdir -p $(PKG_DIR)
	$(BASH) scripts/build_deb.sh --version $(VERSION) --output $(PKG_DIR)

package-rpm: build-all ## Package native EL9/EL10 .rpm artifact
	@mkdir -p $(PKG_DIR)
	$(BASH) scripts/build_rpm.sh --version $(VERSION) --output $(PKG_DIR)

sbom: ## Generate CycloneDX/SPDX SBOM manifests
	$(BASH) scripts/generate_sbom.sh --output dist/sbom

vm-deploy: ## Deploy SparkMailServer build & installers to staging VM (.env.vm / 172.16.204.147)
	$(BASH) scripts/deploy_vm.sh deploy --build

vm-sync: ## Fast-sync binaries and restart systemd daemons on staging VM
	$(BASH) scripts/deploy_vm.sh sync --build

vm-status: ## Show SparkMailServer systemd units and socket status on staging VM
	$(BASH) scripts/deploy_vm.sh status

vm-logs: ## Tail journald logs from sparkmail-agent and sparkmail-web on staging VM
	$(BASH) scripts/deploy_vm.sh logs

vm-verify: ## Verify HTTPS health probes on staging VM
	$(BASH) scripts/deploy_vm.sh verify

vm-ssh: ## Open SSH session or execute command on staging VM
	$(BASH) scripts/deploy_vm.sh ssh

clean: ## Clean generated build outputs
	rm -rf dist/ $(FE_DIR)/dist/
