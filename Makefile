.PHONY: deploy-data setup data fixtures dev build check check-pipeline check-web e2e

setup:
	cd pipeline && uv sync
	cd web && npm ci && npx playwright install chromium webkit

fixtures:
	cd pipeline && uv run python scripts/make_fixtures.py && uv run txvotes all --fixtures

data:
	cd pipeline && uv run txvotes all

dev:
	cd web && npm run dev

build:
	cd web && npm run build

# Upload the election data. The app itself deploys when a version tag is pushed.
deploy-data:
	deploy/push_data.sh

check: check-pipeline check-web e2e

check-pipeline:
	scripts/check_no_llm.sh
	cd pipeline && uv run ruff check . && uv run ruff format --check . \
	  && uv run mypy --strict txvotes && uv run pytest --cov=txvotes --cov-fail-under=80

check-web:
	cd web && npm run lint && npm run type-check && npm run test && npm run build

# Uses the synthetic data, so run `make fixtures` first.
e2e:
	cd web && npm run e2e
