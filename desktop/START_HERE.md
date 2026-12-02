# Gingerbread Studio | PrusaSlicer desktop kit

Run Start_Studio.cmd on the prepared PC. On another Windows computer with Python 3.10 or newer, run Setup_Prusa.ps1 first. Open 3MF files as projects. Drag a raw export made with this trial profile onto Finish_Export.cmd to add explicit travel lifts. The numbered G-code files already include those lifts. The hosted editor uses geometric honeycomb sizing, while the native desktop editor uses PrusaSlicer infill settings.

ELEVATE FOODS | GINGERBREAD BENCH TRIALS | R2
December 3 test session, December 12 showcase

Use the R2 files in this USB kit. The older trial pack used a different center and a larger travel lift. All files here command a single master path. The air trace is the first job.

BEFORE MOTION
Use the site's normal procedure to establish the actual tray Z0 and the active tip. Check the correct plate and physically confirm that X280 Y120 is the marked cross in the active tool's coordinate system. Verify the full carriage and all inactive tips clear the fixture. The 82 mm figure occupies approximately X246–314, Y79–161. Set the starting tip at a known clear position before the first absolute Z move. Stop if the position, Z direction, limit switches or clearance are uncertain. After a stall, power loss or manual axis movement, establish the datum again. Absolute coordinates rely on a valid controller position.

FIRST THREE JOBS
00_motion_only  Disable dispensing physically. Watch the stripe trace at Z5.0 mm. Before an XY transfer the controller should reach Z6.0, cross, then return to Z5.0. The last move leaves the head at Z6.0. Inspect the file the machine actually receives if a vendor converter is involved.
01_flow_coupon  Confirm with the operator that E is interpreted as absolute virtual 3 mm filament distance with the site's calibrated dispenser conversion. Use the approved priming procedure. Two 20 mm lines each request about 19.55 mm of virtual E. Direct syringe-plunger travel uses a different calibration. Measure actual bead width, clearance and ooze before running a figure.
02_outline      Check the perimeter and release at first-layer Z2.5 mm. Start 03_candy_stripes if the bead holds its shape.

HONEYCOMB TRIALS
10_honey_10mm, 11_honey_14mm, 12_honey_18mm use the hosted editor's geometrically sized hexagons. Across-flats measurements are between wall centerlines. Nominal clear openings are 6.7, 10.7 and 14.7 mm with a 3.3 mm bead. Start with 14 mm, then compare 10 mm and 18 mm using the same paste. Record the open gaps, number of strings and whether the figure releases in one piece. Printed bead spread changes the openings. The 04 file is the earlier Prusa density-based comparison.

OTHER COMPARISONS
05 compares curved Prusa paths with straight stripes. Compare 06 with 03 for a second layer at Z4.8, or compare 07 with 03 for a first layer at Z1.8. Files 08 and 09 are other Prusa pattern examples. The 3MF projects use native Prusa paths. The hosted hexagon control uses a separate geometry planner. They share placement and the default clearance.

MOTION AND DISPENSING
The files use G21 and G90. Food files use M82 and G92 E0. They lift vertically, travel in XY, and descend to the specified layer Z before dispensing. The default hop is 1.0 mm at 3 mm/s. A single-layer food trial runs at Z2.5 with travel Z3.5. Check that 1 mm clears the real paste. Pressure lag and residual flow can cause strings even with clearance.

The 3 mm nozzle and reported plate cross are source inputs. Trial settings are 18 mm/s deposition, 35 mm/s XY travel, 3.3 mm nominal bead, 2.5 mm first layer and 2.3 mm additional layers. Use the operator's verified recipe temperatures. The files contain no heating, automatic homing or simultaneous dispensing command. Two drumstick recipe rows were supplied without field labels or units. No speed, temperature, material multiplier or lift was inferred from those rows.

FOUR-HEAD QUESTION
The reference profile has X offsets 0, 80, 160 and 240 mm. If X280 is the center of an array of four copies, their centers would be 160, 240, 320 and 400 mm. If it instead identifies the first head and the others extend in positive X, the fourth would be at X520, beyond the nominal 450 mm bed. Confirm the physical arrangement, active tool, reachable carriage positions and documented duplication control before a four-head trial. A known-good machine-side program will also establish whether vendor conversion is required.
