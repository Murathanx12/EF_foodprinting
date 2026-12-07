# Elevate Foods · Gingerbread Studio

The mobile workshop in `public/index.html` edits a gingerbread figure or seven independent house panels. Draw a new cookie outline, trace a photograph, or place icing directly on the cookie. Each house size uses fixed panel outlines with optional wall openings. Images are processed on the device. Save the JSON work file to transfer a design to the print station.

Download the basic, full-height STL for native slicing. Print setup also exports individual raised artwork meshes, a per-part PrusaSlicer preset, SVG, and ordered single-tool G-code with air traces. The standard figure uses two solid base layers and one patterned top. House panels start with one base layer. The workshop defaults to the later 128 mm T1 trial at X200 Y120. Colors initially share T1 for manual material changes. Operators can register and assign separate nozzles. Print and bake validation is still required.

Serve the `public` directory over HTTP to run the workshop locally. Run `node scripts/check_paths.js` and `node scripts/check_workshop.mjs` for geometry and export checks. The previous single-head editor and its print trials remain available at `public/bench.html`.

[USB bench kit](public/downloads/Gingerbread_USB_Kit.zip) · [Honeycomb comparison](public/downloads/Honeycomb_Comparison.png) · [Pattern sheet](public/downloads/Gingerbread_Concepts.png) · [Bench guide](public/downloads/Bench_Guide.txt)

The USB kit includes 13 G-code jobs, eight PrusaSlicer projects, the 3 mm profile, the editable STL, a bench log, visuals and an offline editor. Copy the extracted G-code directory to the flash drive using the site's usual procedure. Read the guide before starting motion. Physical validation and four-head duplication configuration are pending.

## Legacy bench trial profile

The reported plate cross is X280 Y120. Files use it as a proposed center for the active tip. Check its registration and the whole carriage envelope on the machine. The default lift is 1 mm above the current layer at 3 mm/s. The air trace starts at a drawing plane of Z5 and transfers at Z6. Food exports use a virtual 3 mm filament conversion and contain no automatic heater or homing commands.

## Project files

- `public/paths.js` contains the browser toolpath generator. The preview and G-code exporter use the same paths. Hexagon wall centerlines set the cell dimension across flats. Each shared edge is deposited once.
- `desktop/` provides the PrusaSlicer 2.9.4 workflow, editable projects and numbered test jobs. The native honeycomb example uses PrusaSlicer's density setting.
- `scripts/build_native.py` regenerates the native trials with Python, Pillow, Shapely and PrusaSlicer. Set `PRUSA_SLICER` to the CLI executable where needed. On Windows, the preview renderer uses Segoe UI.
- `scripts/build_share.py` regenerates the three metric honeycomb trials, PNG sheets and the downloadable kit using Node.js and Pillow. Run it after rebuilding the native trials.
- Vercel serves the `public` directory. The hosted editor has no runtime package install, external scripts or backend.

Clipper's JavaScript port is vendored in `public/vendor` with its upstream notices and Boost license.

The workshop triangulates STL surfaces with Mapbox Earcut 3.0.2, distributed under the ISC license in public/vendor/EARCUT-LICENSE.txt.
