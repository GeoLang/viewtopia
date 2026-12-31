# terrano wasm (vendored)

Built artifact of GeoLang/terrano `crates/terrano-wasm` at a7bcef4, committed so
the app builds without a Rust toolchain.

Regenerate after changing terrano, and update the commit above:

```sh
cd ../terrano
wasm-pack build crates/terrano-wasm --target web --release
cp crates/terrano-wasm/pkg/terrano_wasm.js crates/terrano-wasm/pkg/terrano_wasm.d.ts \
   crates/terrano-wasm/pkg/terrano_wasm_bg.wasm crates/terrano-wasm/pkg/terrano_wasm_bg.wasm.d.ts \
   ../viewtopia/src/features/rasterTools/browser/terrano-wasm/
```
