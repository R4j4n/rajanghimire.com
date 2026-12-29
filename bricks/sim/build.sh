#!/bin/sh
# Tests the brick simulation and compiles it to ../public/sim.wasm.
#
# Needs the Blood toolchain (https://blood-lang.org) and, because Apple's clang
# has no WebAssembly backend, Homebrew's: `brew install llvm lld`.
# The built sim.wasm is committed, so the site itself builds without any of this.
set -eu
cd "$(dirname "$0")"

PATH="$HOME/.blood/bin:$PATH"
: "${BLOOD_CC:=/opt/homebrew/opt/llvm/bin/clang}"
: "${BLOOD_WASM_LD:=/opt/homebrew/opt/lld/bin/wasm-ld}"
export PATH BLOOD_CC BLOOD_WASM_LD

blood test
blood build --target wasm32-unknown-unknown --emit cdylib -o ../public/sim.wasm
