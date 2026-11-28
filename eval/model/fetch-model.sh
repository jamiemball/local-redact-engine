#!/bin/sh
# Gets the detector for the build: .cache/models/cbx-68m/model_int8w.onnx plus its tokenizer and labels.
# `npm run build` runs this when the model is missing.
#   1. The tokenizer and labels come from CobuildX PII Extractor 68M on Hugging Face, at a pinned revision and SHA-256.
#   2. The 8-bit model is exported here from the published weights with eval/model/export-cbx.py and must match the
#      SHA-256 in app/build/pins.json. That needs Python 3.10 or later; torch, transformers and onnx are installed
#      into .cache/venv, never into your system Python.
#   The build first tries the copy attached to the repo's `model-cbx-68m` GitHub release (checked against the same pin)
#   and only exports if that fails. MODEL_URL=... downloads from elsewhere; MODEL_URL=export forces the export.
set -eu
cd "$(dirname "$0")/../.."
REPO=CobuildX-AI/cbx-pii-extractor-68M
REV=e054303532bddfc916e5892fc436860fd8e3c200
SRC=.cache/hf/cbx-pii-extractor-68M
OUT=.cache/models/cbx-68m
PIN=$(node -p 'require("./app/build/pins.json").model')
URL=${MODEL_URL:-$(node -p 'require("./package.json").config.repo')/releases/download/model-cbx-68m/model_int8w.onnx}
mkdir -p "$SRC" "$OUT"

get() {   # get <sha256> <file>: download from Hugging Face unless already there, then check
  if [ ! -f "$SRC/$2" ] || ! echo "$1  $SRC/$2" | shasum -a 256 -c - >/dev/null 2>&1; then
    curl -fsSL --retry 3 -o "$SRC/$2" "https://huggingface.co/$REPO/resolve/$REV/$2"
  fi
  echo "$1  $SRC/$2" | shasum -a 256 -c -
}
get 6c8aaa9a542084f2457eab775d4eeb51f92a70c0fd9de28d5edb0ddec3c08d30 tokenizer.json
get 5926e6ec4294f80294bd98d9176defa9fbae7f140525d06a1da987488e74a973 tokenizer_config.json
get 81aa8c8b0783dd82864de4cbfd5a6af8baeedfbc5d2f493a8199fde32ec46342 pii_config.json

[ "$URL" = export ] || echo "Downloading the 8-bit model (70 MB) from $URL"
if [ "$URL" != export ] && curl -fsSL --retry 2 -o "$OUT/model_int8w.onnx.part" "$URL" && echo "$PIN  $OUT/model_int8w.onnx.part" | shasum -a 256 -c - >/dev/null 2>&1; then
  mv "$OUT/model_int8w.onnx.part" "$OUT/model_int8w.onnx"
  cp "$SRC/tokenizer.json" "$SRC/tokenizer_config.json" "$SRC/pii_config.json" "$OUT/"
  echo "Model ready (SHA-256 matches app/build/pins.json)."
  exit 0
fi
rm -f "$OUT/model_int8w.onnx.part"
echo "Exporting the model from the published weights (a few minutes, about 1 GB of downloads)."

get 90bbc29b2827315bc17f641af797bdc0c7e756516b536ae24d360303bfdbd864 config.json
get eea0f818208771b27a4ef2beed147781d5d24df87c126fb16df5752780c58cf9 model.safetensors
PY=${PYTHON:-python3}
if ! "$PY" -c 'import torch, transformers, onnx, safetensors' 2>/dev/null; then
  [ -x .cache/venv/bin/python ] || "$PY" -m venv .cache/venv
  PY=.cache/venv/bin/python
  if ! "$PY" -c 'import torch, transformers, onnx, safetensors' 2>/dev/null; then
    CPU=; [ "$(uname)" = Linux ] && CPU="--index-url https://download.pytorch.org/whl/cpu"   # skip the 2 GB GPU build
    "$PY" -m pip install -q --disable-pip-version-check torch==2.15.0 $CPU
    "$PY" -m pip install -q --disable-pip-version-check transformers==5.24.1 onnx==1.23.2 safetensors==0.8.0 numpy==2.5.5
  fi
fi
"$PY" -I eval/model/export-cbx.py "$SRC" "$OUT"
