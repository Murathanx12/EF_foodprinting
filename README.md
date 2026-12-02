# Elevate Foods · Gingerbread Studio

The static web editor in `public` turns a dark silhouette into a single-head food-printing trial. Images are traced locally in the browser. Choose an open fill, set honeycomb size in millimetres, rotate the pattern, and export its PNG, air trace or print G-code. Open `public/index.html` directly for offline design.

[USB bench kit](public/downloads/Gingerbread_USB_Kit.zip) · [Honeycomb comparison](public/downloads/Honeycomb_Comparison.png) · [Pattern sheet](public/downloads/Gingerbread_Concepts.png) · [Bench guide](public/downloads/Bench_Guide.txt)

The USB kit includes 13 G-code jobs, eight PrusaSlicer projects, the 3 mm profile, the editable STL, a bench log, visuals and an offline editor. Copy the extracted G-code directory to the flash drive using the site's usual procedure. Read the guide before starting motion. Physical validation and four-head duplication configuration are pending.

## Trial profile

The reported plate cross is X280 Y120. Files use it as a proposed center for the active tip. Check its registration and the whole carriage envelope on the machine. The default lift is 1 mm above the current layer at 3 mm/s. The air trace starts at a drawing plane of Z5 and transfers at Z6. Food exports use a virtual 3 mm filament conversion and contain no automatic heater or homing commands.

## Project files

- `public/paths.js` contains the browser toolpath generator. The preview and G-code exporter use the same paths. Hexagon wall centerlines set the cell dimension across flats. Each shared edge is deposited once.
- `desktop/` provides the PrusaSlicer 2.9.4 workflow, editable projects and numbered test jobs. The native honeycomb example uses PrusaSlicer's density setting.
- `scripts/build_native.py` regenerates the native trials with Python, Pillow, Shapely and PrusaSlicer. Set `PRUSA_SLICER` to the CLI executable where needed. On Windows, the preview renderer uses Segoe UI.
- `scripts/build_share.py` regenerates the three metric honeycomb trials, PNG sheets and the downloadable kit using Node.js and Pillow. Run it after rebuilding the native trials.
- Vercel serves the `public` directory. The hosted editor has no runtime package install, external scripts or backend.

Clipper's JavaScript port is vendored in `public/vendor` with its upstream notices and Boost license.
