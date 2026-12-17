# tiletopia scan wasm (vendored)

Built artifact of GeoLang/tiletopia `crates/tiletopia-scan-wasm` at 0d23833, committed
so the page builds without a Rust toolchain.

Regenerate after changing tiletopia, with clang and wasm-pack installed, and update the
commit above:

```sh
cd ../tiletopia
scripts/build-wasm.sh
cp crates/tiletopia-scan-wasm/pkg/tiletopia_scan_wasm.js crates/tiletopia-scan-wasm/pkg/tiletopia_scan_wasm.d.ts \
   crates/tiletopia-scan-wasm/pkg/tiletopia_scan_wasm_bg.wasm crates/tiletopia-scan-wasm/pkg/tiletopia_scan_wasm_bg.wasm.d.ts \
   ../viewtopia/src/scanPage/wasm/
```
