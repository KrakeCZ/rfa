#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/.."
# CC may be a path to the clang wrapper supplied by Zig.
"${CC:-clang}" --target=wasm32-freestanding -msimd128 -ffreestanding -nostdlib -O3 -ffp-contract=off \
  -Wl,--no-entry -Wl,--strip-all -Wl,--export-memory -Wl,--export=tile -Wl,--export=prepare \
  -Wl,--export=model_ptr -Wl,--export=frame_ptr -Wl,--export=result_ptr \
  engine/zero.c -o "${1:-assets/zero.wasm}"
if [ "$#" -eq 0 ] || [ "$#" -gt 1 ]; then
  "${CC:-clang}" --target=wasm32-freestanding -msimd128 -ffreestanding -nostdlib -O3 -ffp-contract=off \
    -Wl,--no-entry -Wl,--strip-all -Wl,--export-memory -Wl,--export=preview -Wl,--export=prepare \
    -Wl,--export=model_ptr -Wl,--export=image_ptr engine/preview.c -o "${2:-assets/live/preview.wasm}"
fi
