# Elevate Foods · Gingerbread Studio

The mobile workshop at `/` lets visitors draw or photograph a cookie outline, select interior marks as icing, and decorate a cookie or one of seven house panels. Visitors can use English, Cantonese or Mandarin. Two silent 30 fps mobile walkthroughs with burned-in subtitles in all three languages are available at `/help/`. Photo processing happens on the device. Upload submits the traced geometry to the print bench and returns a reference.

The operator bench at `/operator.html` accepts studio files, built-in designs and visitor uploads. Use the operator key to read the private upload queue. The bench reads the 450 x 200 mm food-printer bed from `public/workshop/machine.ini`. It supports separate base and icing layer counts, tool assignment by material, different designs on the same plate, and per-object sizing, placement and rotation. Check physical tip registration and the usable paper-plate area with the exported air trace before dispensing paste.

Run `npm ci` and `npm test`. For a local event rehearsal, set `GINGERBREAD_OPERATOR_KEY` and `STUDIO_DB` (a private SQLite path outside the public directory), then run `npm start` with Node 24 or later. The local server binds to 127.0.0.1 on port 4197 by default. Vercel stores uploads in private Blob storage with server-only `BLOB_READ_WRITE_TOKEN` and `GINGERBREAD_OPERATOR_KEY`. The previous single-head editor and trials are available at `/bench.html`.

The [revised interlocking house](public/downloads/slot-house-v2/index.html) uses the seven solids in the updated Fusion assembly. Open `/operator.html?design=slot-house` to choose individual parts or `/operator.html?housePlate=1`, `2` or `3` to start with the base and walls, gables or roofs. Plate settings and toolpaths are in millimetres. The [original keyed house](public/downloads/slot-house/index.html) remains available separately.

[USB bench kit](public/downloads/Gingerbread_USB_Kit.zip) · [Honeycomb comparison](public/downloads/Honeycomb_Comparison.png) · [Pattern sheet](public/downloads/Gingerbread_Concepts.png) · [Bench guide](public/downloads/Bench_Guide.txt)

The USB kit includes 13 G-code jobs, eight PrusaSlicer projects, the 3 mm profile, the editable STL, a bench log, visuals and an offline editor. Copy the extracted G-code directory to the flash drive using the site's usual procedure. Read the guide before starting motion. Physical validation and four-head duplication configuration are pending.

## Legacy bench trial profile

The reported plate cross is X280 Y120. Files use it as a proposed center for the active tip. Check its registration and the whole carriage envelope on the machine. The default lift is 1 mm above the current layer at 3 mm/s. The air trace starts at a drawing plane of Z5 and transfers at Z6. Food exports use a virtual 3 mm filament conversion and contain no automatic heater or homing commands.

## Project files

- `public/paths.js` contains the browser toolpath generator. The preview and G-code exporter use the same paths. Hexagon wall centerlines set the cell dimension across flats. Each shared edge is deposited once.
- `desktop/` provides the PrusaSlicer 2.9.4 workflow, editable projects and numbered test jobs. The native honeycomb example uses PrusaSlicer's density setting.
- `scripts/build_native.py` regenerates the native trials with Python, Pillow, Shapely and PrusaSlicer. Set `PRUSA_SLICER` to the CLI executable where needed. On Windows, the preview renderer uses Segoe UI.
- `scripts/build_share.py` regenerates the three metric honeycomb trials, PNG sheets and the downloadable kit using Node.js and Pillow. Run it after rebuilding the native trials.
- Vercel serves the `public` directory. The visitor and operator editors share the design submission API.

Clipper's JavaScript port is vendored in `public/vendor` with its upstream notices and Boost license.

The workshop triangulates STL surfaces with Mapbox Earcut 3.0.2, distributed under the ISC license in public/vendor/EARCUT-LICENSE.txt.
