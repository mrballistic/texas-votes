.PHONY: setup data check-pipeline

setup:
	cd pipeline && uv sync

data:
	cd pipeline && uv run txvotes all

check-pipeline:
	cd pipeline && uv run ruff check . && uv run ruff format --check . \
	  && uv run mypy --strict txvotes && uv run pytest --cov=txvotes --cov-fail-under=80
