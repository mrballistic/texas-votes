#!/usr/bin/env bash
# The product makes no LLM calls. Fail if an LLM SDK is ever added as a dependency.
set -euo pipefail
cd "$(dirname "$0")/.."

files=()
for file in web/package.json pipeline/pyproject.toml; do
  if [[ -f $file ]]; then files+=("$file"); fi
done

if grep -nE '"(@anthropic-ai/sdk|anthropic|openai|@aws-sdk/client-bedrock-runtime|boto3)("|[<>=~! \[])' "${files[@]}"; then
  echo "An LLM SDK is listed as a dependency." >&2
  exit 1
fi
