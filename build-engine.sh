#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 && ( $# != 2 || ${2:-} != --dual ) ]]; then
    echo "Usage: bash build-engine.sh OUTPUT_DIRECTORY [--dual]" >&2
    exit 2
fi

root=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$1"
out=$(cd "$1" && pwd)
world=$(mktemp -d)
trap 'rm -rf -- "$world"' EXIT

# Same WORLD revision as PyWORLD 0.3.5.
commit=8d79b88b7dd92e8a132996cf74080b2d6f881b98
curl -fsSL "https://codeload.github.com/mmorise/World/tar.gz/$commit" |
    tar -xz --strip-components=1 -C "$world"
flags=()
if [[ ${2:-} == --dual ]]; then flags+=(-DMG_DUAL); fi
em++ -std=c++17 -O3 -msimd128 -ffp-contract=off "${flags[@]}" -I "$world/src" "$root/engine.cpp" \
    "$world/src/"{synthesis,common,fft,matlabfunctions}.cpp \
    -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web,worker \
    -sALLOW_MEMORY_GROWTH=1 -sEXPORTED_FUNCTIONS=_mg_render,_mg_audio,_mg_plan,_malloc,_free \
    -o "$out/engine.mjs"
cp "$world/LICENSE.txt" "$out/WORLD-LICENSE.txt"
