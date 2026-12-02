; Elevate Foods | Two 20 mm lines | T0 flow coupon
; Experimental. Operator homes, establishes tray Z0, selects T0 and confirms clear travel before start.
; Dry runs require dispensing disabled. Food runs assume the controller interprets E as in the reference.
; Profile-derived file; verify whether the machine requires a vendor conversion.
; 1.0 mm lift between paths; no automatic homing, heating, parking, retraction or duplication.
G21
G90
M82
G92 E0
; PATH 1 | Flow coupon | Z 2.500
G1 Z3.500 F180
G1 X270.000 Y116.000 F2100
G1 Z2.500 F180
G1 X290.000 Y116.000 E19.54773 F1080
; PATH 2 | Flow coupon | Z 2.500
G1 Z3.500 F180
G1 X290.000 Y124.000 F2100
G1 Z2.500 F180
G1 X270.000 Y124.000 E39.09546 F1080
G1 Z3.500 F180
; End at clearance. Operator stops dispensing and parks.
