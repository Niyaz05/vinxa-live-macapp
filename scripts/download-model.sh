#!/usr/bin/env bash
set -euo pipefail

MODEL_SIZE="${1:-base}"
case "$MODEL_SIZE" in
  base|small)
    ;;
  *)
    echo "Usage: $0 [base|small]" >&2
    exit 1
    ;;
esac

MODEL_FILE="ggml-${MODEL_SIZE}.bin"
MODEL_URL="https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${MODEL_FILE}"
APP_MODELS_DIR="${VINXA_MODELS_DIR:-$HOME/Library/Application Support/com.shaikniyaz.vinxa-live/models}"

mkdir -p "$APP_MODELS_DIR"
DEST_PATH="${APP_MODELS_DIR}/${MODEL_FILE}"

echo "Downloading ${MODEL_FILE} from Hugging Face..."
echo "Destination: ${DEST_PATH}"
curl -fL --progress-bar "$MODEL_URL" -o "${DEST_PATH}.tmp"
mv "${DEST_PATH}.tmp" "$DEST_PATH"

echo "Model ready at: ${DEST_PATH}"
