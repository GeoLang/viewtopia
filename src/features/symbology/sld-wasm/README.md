# fenestra SLD wasm (vendored)

Built artifact of GeoLang/fenestra `crates/fenestra-sld-wasm` at 70d5bc1, committed so the
app builds without a Rust toolchain.

Regenerate after changing fenestra, and update the commit above:

```sh
cd ../fenestra
wasm-pack build crates/fenestra-sld-wasm --target web --release
cp crates/fenestra-sld-wasm/pkg/fenestra_sld_wasm* ../viewtopia/src/features/symbology/sld-wasm/
cp crates/fenestra-core/tests/fixtures/sld/* ../viewtopia/tests/fixtures/sld/
```
