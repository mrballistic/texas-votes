.PHONY: setup data fixtures check

setup:
	cd pipeline && uv sync

fixtures:
	cd pipeline && uv run python scripts/make_fixtures.py && uv run txvotes all --fixtures

data:
	cd pipeline && uv run txvotes all

check:
	scripts/check_no_llm.sh
	cd pipeline && uv run ruff check . && uv run ruff format --check . \
	  && uv run mypy --strict txvotes && uv run pytest --cov=txvotes --cov-fail-under=80
