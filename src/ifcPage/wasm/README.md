# tiletopia wasm (vendored)

Built artifact of GeoLang/tiletopia `crates/tiletopia-wasm`, committed so the
page builds without a Rust toolchain.

Regenerate after changing tiletopia, with clang and wasm-pack installed:

```sh
cd ../tiletopia
scripts/build-wasm.sh
cp crates/tiletopia-wasm/pkg/tiletopia_wasm.js crates/tiletopia-wasm/pkg/tiletopia_wasm.d.ts \
   crates/tiletopia-wasm/pkg/tiletopia_wasm_bg.wasm crates/tiletopia-wasm/pkg/tiletopia_wasm_bg.wasm.d.ts \
   ../viewtopia/src/ifcPage/wasm/
```
