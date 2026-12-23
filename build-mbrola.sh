#!/bin/bash
set -euo pipefail
out=$(cd "$(dirname "$0")" && pwd)
src=$(mktemp -d)
trap 'rm -rf "$src"' EXIT
tar xzf "$out/mbrola-source.tar.gz" -C "$src"
cd "$src"
read -ra files <<< "$(sed -n 's/^COMMONSRCS = //p' Makefile)"
emcc -O3 -DLITTLE_ENDIAN -IParser -IStandalone -IMisc -ILibOneChannel -ILibMultiChannel -IEngine -IDatabase \
  Standalone/synth.c "${files[@]}" -sMODULARIZE -sEXPORT_ES6 -sENVIRONMENT=worker \
  -sALLOW_MEMORY_GROWTH -sFORCE_FILESYSTEM -sEXPORTED_RUNTIME_METHODS=FS,callMain \
  -sINVOKE_RUN=0 -o "$out/mbrola.mjs"
