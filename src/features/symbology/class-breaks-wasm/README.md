# jung classification wasm (vendored)

Built artifact of GeoLang/jung `crates/jung-classification-wasm` at ad9defa, committed so the
app builds without a Rust toolchain.

Regenerate after changing jung, and update the commit above:

```sh
cd ../jung
wasm-pack build crates/jung-classification-wasm --target web --release
cp crates/jung-classification-wasm/pkg/jung_classification_wasm* ../viewtopia/src/features/symbology/class-breaks-wasm/
```
