# nubis statistics wasm (vendored)

Built artifact of GeoLang/nubis `crates/nubis-statistics-wasm` at 3f960b6, committed so the
app builds without a Rust toolchain.

Regenerate after changing nubis, and update the commit above:

```sh
cd ../nubis
wasm-pack build crates/nubis-statistics-wasm --target web --release
cp crates/nubis-statistics-wasm/pkg/nubis_statistics_wasm* ../viewtopia/src/toolbox/statistics-wasm/
```
