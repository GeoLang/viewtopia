# IFC files in the main viewer

Part of "As much as possible in the browser alone" in `DESIGN_TODO.md`. The IFC page (`src/ifcPage`) reads, checks, edits and
compares a model without a server. The main viewer opens models from Assets only, and calls a dropped `.ifc` an unsupported file.

## What is there

- `src/features/elements/store.ts` takes a model from memory (`browserModel`). Section fill, storeys and BIM mode use it.
- `ModelPanel` and `ElementDetails` of the IFC page get everything as props. Opening, edits, issues and the older model are
  component state of `IfcPage.tsx`.
- `savedModels.ts` keeps files, edits and issues in the browser's storage, for the page and the viewer on the same host.
- tiletopia's wasm reader puts every model at longitude 0 and latitude 0 (`crates/tiletopia-wasm/src/lib.rs`), also a model
  with coordinates. `tiletopia-ingest` reads the coordinates (`read_declared_georeference`), the wasm does not return them.

## Behaviour

1. A `.ifc` dropped or picked under Data Sources > Files switches to CesiumJS and is drawn as a 3D layer.
2. A model with coordinates is drawn there. For one without, the viewer asks for a click on the map. The place can be changed
   later, with a rotation and a height.
3. Model Elements has the tabs of the IFC page for such a model: Tree, Find, Count, Check, Issues, Compare. A model from Assets
   keeps the panel it has.
4. The row in Layers has Upload, which stores the file, with its edits, under Assets.
5. The model and its place are kept in the browser. After a reload it is offered again under Files. Projects and live maps leave
   it out, as they do with local rasters, and say so.

## Slices

1. **Coordinates** (tiletopia, then the vendored wasm). The reader returns longitude, latitude, height and rotation, or nothing,
   beside the tileset. `READ_ANSWER_VERSION` goes up. *Proof:* an IFC with `IfcMapConversion`, one with only the `IfcSite`
   coordinates and one with neither, compared with the place tiletopia's upload gives them.
2. **Open and inspect** (viewtopia). The state of `IfcPage.tsx` moves to a store that both use, drop and pick, the place, the tabs
   Tree, Find and Count, element details, section and storeys. *Proof:* a real model stands on its site on the globe and a click
   shows its properties. The tests of the IFC page pass unchanged.
3. **Check and change** (viewtopia). IDS, issues, compare, edits with undo and download, Upload to Assets.
4. **Static viewer.** The same without Upload, with its browser test, `docs/reference.md` and the changelog.
