#!/usr/bin/env bash
# Build the native libsidplayfp register-capture backend (optional CI / dev tool).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VENDOR="$ROOT/vendor/libsidplayfp"
case "${1:-}" in
  "") ;;
  --wasm)
    : "${EMSDK:?Activate Emscripten first}"
    VENDOR="$ROOT/tmp/sid-lab-capture-wasm/libsidplayfp"
    ;;
  *) echo "Usage: $0 [--wasm]" >&2; exit 1 ;;
esac
OVERLAY="$ROOT/native/sid-lab-capture/overlay"
OUT="$ROOT/dist/sid-lab-capture"
PATCH="$OVERLAY/libsidplayfp-register-trace.patch"

mkdir -p "$(dirname "$VENDOR")" "$ROOT/dist"

if [[ ! -d "$VENDOR/.git" ]]; then
  git clone --branch v2.14.0 https://github.com/libsidplayfp/libsidplayfp.git "$VENDOR"
fi

if [[ ! -d "$VENDOR/src/builders/exsid-builder/driver/m4" ]]; then
  git -C "$VENDOR" submodule update --init --depth 1
fi

# Copy trace hook sources and bank headers (GPL-2.0-or-later; see agents/sid-lab-upstream.md).
cp "$OVERLAY/src/SidRegisterTrace.h" "$OVERLAY/src/SidRegisterTrace.cpp" "$VENDOR/src/"
cp "$OVERLAY/src/c64/Banks/SidBank.h" "$OVERLAY/src/c64/Banks/ExtraSidBank.h" "$VENDOR/src/c64/Banks/"

# Apply each independent patch once, including on previously built worktrees.
for overlay_patch in "$PATCH" "$OVERLAY/libsidplayfp-capture-boundary.patch"; do
  if patch --dry-run -R -d "$VENDOR" -p1 < "$overlay_patch" >/dev/null 2>&1; then
    continue
  fi
  patch -d "$VENDOR" -p1 < "$overlay_patch"
done

if [[ ${1:-} == --wasm ]]; then
  cd "$VENDOR"
  # The capture worker has one thread. Use the same filter calculations serially.
  python3 - <<'PYTHON'
from pathlib import Path
base = Path("src/builders/residfp-builder/residfp")
for model in (6581, 8580):
    path = base / f"FilterModelConfig{model}.cpp"
    source = path.read_text()
    marker = "#if defined(HAVE_CXX20) && defined(__cpp_lib_jthread)"
    if marker in source:
        start = source.index(marker)
        end = source.index("\n}", start)
        functions = ["filterSummer", "filterMixer", "filterGain", "filterResonance"]
        if model == 6581:
            functions.extend(["filterVcrVg", "filterVcrIds"])
        calls = "\n".join(f"    {function}();" for function in functions)
        path.write_text(source[:start] + calls + source[end:])
path = Path("configure.ac")
source = path.read_text()
pthread_check = 'AX_PTHREAD([], [AC_MSG_ERROR("pthreads not found")])'
if pthread_check in source:
    path.write_text(source.replace(pthread_check, ''))
PYTHON
  if [[ ! -f configure ]]; then autoreconf -fi; fi
  if [[ ! -f Makefile ]]; then
    CXXFLAGS='-O2 -fwasm-exceptions' emconfigure ./configure       --host=wasm32-unknown-emscripten --build="$(build-aux/config.guess)"       --disable-shared --enable-static --disable-dependency-tracking --with-gcrypt=no --with-exsid=no
  fi
  emmake make -j4
  em++ -std=c++20 -O2 -fwasm-exceptions -DHAVE_CONFIG_H -I"$VENDOR/src"     "$ROOT/native/sid-lab-capture/sid-lab-capture.cpp"     src/.libs/libsidplayfp.a src/builders/residfp-builder/.libs/libsidplayfp-residfp.a     src/builders/residfp-builder/residfp/.libs/libresidfp.a     --no-entry -sMODULARIZE -sEXPORT_ES6 -sENVIRONMENT=worker     -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=268435456     -sEXPORTED_FUNCTIONS=_sid_lab_capture,_sid_lab_capture_error -sEXPORTED_RUNTIME_METHODS=cwrap     -o "$ROOT/dist/sid-lab-capture.mjs"
  echo 'Built dist/sid-lab-capture.mjs and dist/sid-lab-capture.wasm'
  exit
fi

cd "$VENDOR"
if [[ ! -f configure ]]; then
  autoreconf -fi
fi

if [[ ! -f Makefile ]] || ! grep -q '^XA = xa' Makefile 2>/dev/null; then
  ./configure --disable-shared --enable-static --disable-dependency-tracking
fi

make -j"$(nproc)"

g++ -std=c++20 -O2 -DHAVE_CONFIG_H -I"$VENDOR/src" -I"$VENDOR/src/builders/residfp-builder" \
  "$ROOT/native/sid-lab-capture/sid-lab-capture.cpp" \
  -Wl,--start-group \
  "$VENDOR/src/.libs/libsidplayfp.a" \
  "$VENDOR/src/builders/residfp-builder/.libs/libsidplayfp-residfp.a" \
  "$VENDOR/src/builders/residfp-builder/residfp/.libs/libresidfp.a" \
  -Wl,--end-group \
  -lgcrypt -lpthread -o "$OUT"

echo "Built $OUT"
