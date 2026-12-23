# projicio wasm (vendored)

Built artifact of GeoLang/projicio `crates/projicio-wasm` at 82c1f49, committed so
the app builds without a Rust toolchain.

Regenerate after changing projicio, and update the commit above:

```sh
cd ../projicio
wasm-pack build crates/projicio-wasm --target web --release
cp crates/projicio-wasm/pkg/projicio_wasm.js crates/projicio-wasm/pkg/projicio_wasm.d.ts \
   crates/projicio-wasm/pkg/projicio_wasm_bg.wasm crates/projicio-wasm/pkg/projicio_wasm_bg.wasm.d.ts \
   ../viewtopia/src/overlay/wasm/
```
