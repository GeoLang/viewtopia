# IFC files in the main viewer

Part of "As much as possible in the browser alone" in `DESIGN_TODO.md`. The IFC page (`src/ifcPage`) reads, checks, edits and
compares a model without a server. All four slices are built: the main viewer opens, places,
inspects, checks, edits, compares and uploads a dropped `.ifc`, and the static viewer does the same without the upload.

## What is there

- `src/ifcPage/openIfcModels.ts` has the open models of the IFC page and the viewer, each with its edits, issues, IDS file
  and the older model of Compare. `ModelTabs.tsx` has the six tabs of both.
- `src/features/localIfc` opens, places, lists and uploads them in the main viewer. The older model of Compare has a layer with
  `olderVersionOf`, which has the placement of the newer one and is left out of the layer lists.
- `savedModels.ts` keeps files, edits, issues and places in the browser's storage, for the page and the viewer on the same host.
- tiletopia's wasm reader puts every model at longitude 0 and latitude 0, and the viewer moves it with the layer's placement.
  Issue views are stored in the coordinates of the IFC.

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

1. **Coordinates** (tiletopia, projicio, then the vendored wasm). Converting in tiletopia's wasm adds 10.5 MB to its 8.3 MB,
   because it brings projicio's coordinate systems along. So the reader returns the coordinates as the file has them: the place of
   the `IfcSite`, or for an `IfcMapConversion` the code or WKT of the CRS, eastings, northings, height, unit and rotation. The
   viewer converts them with projicio's wasm, which it has already and which gets an export for the unit of a CRS.
   `READ_ANSWER_VERSION` goes up. The centre of the model is placed exactly and the rest rigidly: on a bridge of 25 km the ends
   are 16.5 m off, on a building of 600 m 0.16 m. *Proof:* an IFC with `IfcMapConversion`, one with only the `IfcSite`
   coordinates and one with neither, compared with the place tiletopia's upload gives them.
2. **Open and inspect** (viewtopia). The state of `IfcPage.tsx` moves to a store that both use, drop and pick, the place, the tabs
   Tree, Find and Count, element details, section and storeys. *Proof:* a real model stands on its site on the globe and a click
   shows its properties. The tests of the IFC page pass unchanged.
3. **Check and change** (viewtopia). IDS, issues, compare, edits with undo and download, Upload to Assets.
4. **Static viewer.** The same without Upload, with its browser test, `docs/reference.md` and the changelog.
