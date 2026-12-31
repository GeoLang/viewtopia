# geoplumb filegdb wasm (vendored)

Built artifact of GeoLang/geoplumb `crates/geoplumb-filegdb-wasm` at 9c93788, committed so the
app builds without a Rust toolchain.

Regenerate after changing geoplumb, and update the commit above:

```sh
cd ../geoplumb
wasm-pack build crates/geoplumb-filegdb-wasm --target web --release
cp crates/geoplumb-filegdb-wasm/pkg/geoplumb_filegdb_wasm* ../viewtopia/src/features/geodatabase/wasm/
```
