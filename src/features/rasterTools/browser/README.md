# Raster tools in the browser

`browserRasterOps.json` has the settings of the tools that the browser computes. It is
written from the list of a running server, and `browser-raster-ops.spec.js` of the platform
suite fails when the two differ. After a change of a tool in geoplumb, or to add one:

```sh
node scripts/write-browser-raster-ops.mjs [server address] [kind of a new tool]...
```

The address is http://localhost:5174 without one.
