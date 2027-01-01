# nubis surfaces wasm (vendored)

Built artifact of GeoLang/nubis `crates/nubis-surfaces-wasm` at 681fed4, committed so the
app builds without a Rust toolchain.

Regenerate after changing nubis, and update the commit above:

```sh
cd ../nubis
wasm-pack build crates/nubis-surfaces-wasm --target web --release
cp crates/nubis-surfaces-wasm/pkg/nubis_surfaces_wasm* ../viewtopia/src/features/surfaces/browser/surfaces-wasm/
```
