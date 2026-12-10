# ElevateFoods · 薑餅工作室

The public [studio](public/index.html) opens in written Hong Kong Traditional Chinese with an empty tray. Children draw a gingerbread outline on paper, add a photo, choose a solid fill, honeycomb, waves or lines, and send it to the print bench with a nickname. The device traces the outline locally. The [A4 worksheet](public/downloads/worksheet.pdf) and the [English and Cantonese tutorial](public/help/index.html) follow the same steps. Visitors can switch to English. The Chinese guide uses the Cantonese tutorial video.

The [operator bench](public/operator.html) shows event nicknames and thumbnail previews to anyone with the link. The private Blob container holds the files server-side. The API reads only the new event namespace, `showcase-2026-12/designs/`. Earlier keyed submissions are outside this gallery. Each upload gets its own idempotent record. The bench refreshes the first page automatically and can load earlier designs.

The bench defaults to English, offers Traditional Chinese and accepts studio designs and saved plates. Operators can move, rotate and resize individual objects, then download the complete plate as G-code or one STL containing the base and icing. The 450 × 200 mm tray, four 3 mm nozzles and registered head offsets come from [the machine profile](public/workshop/machine.ini). Patterned visitor cookies default to three dough passes. Full cookies with icing default to two dough layers and one icing layer. The event cookie profile uses T0 dough, T1 red icing, T2 green icing and an empty T3 for travel. House files use T1 dough. Operators can set the nozzle assignments and layer counts on the bench. Match those assignments to the loaded syringes. The executable startup, short transfers and final park follow the house reference. The operator controls temperature on the panel. Saved filenames include the nickname, shape, filling, colors and design reference. Each download receives its own export ID. Digital checks cover physical and carriage bounds, layer order and mesh closure. A physical paste trial is still needed.

The [showcase houses](public/downloads/showcase-houses/index.html) each print six panels on one tray with dough in T1. Open `/operator.html?showcasePlate=display` for one large house or `/operator.html?showcasePlate=family` for one small family house. Join the four walls and two roof panels with cream. Print the family tray five times for five giveaways. The guide offers the complete G-code and plate STL for each house. The bench can regenerate a file after editing.

Run `npm ci` and `npm test`. For a local event rehearsal, set `STUDIO_DB` to a SQLite path outside the public directory, then run `npm start` with Node 24 or later. The local server binds to 127.0.0.1 on port 4197 by default. On Vercel, attach a private Blob store and its server-only `BLOB_READ_WRITE_TOKEN`. The earlier editor and trials remain at `/bench.html`.

## Earlier house kits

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
