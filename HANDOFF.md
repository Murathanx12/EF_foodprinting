# December 12 workshop handoff

The Hong Kong Science Museum drawing table opens on an empty tray in written Hong Kong Traditional Chinese. The visitor can switch to English, use the camera or a saved photo, draw on screen or choose a template. The print bench opens in English and also offers Traditional Chinese.

| Station | Open |
| --- | --- |
| Visitor tablet | [Gingerbread Studio](https://ef-foodprinting.vercel.app/) |
| Teacher and printer operator | [Print bench](https://ef-foodprinting.vercel.app/operator.html) |
| Drawing table | [Visitor QR sign](https://ef-foodprinting.vercel.app/downloads/studio-qr.pdf), [Chinese A4](https://ef-foodprinting.vercel.app/downloads/worksheet.pdf), [English A4](https://ef-foodprinting.vercel.app/downloads/worksheet.en.pdf) |
| One-minute public guide | [Cantonese video with Chinese interface](https://ef-foodprinting.vercel.app/help/?lang=zh-Hant-HK), [English](https://ef-foodprinting.vercel.app/help/?lang=en) |
| Houses | [Six-panel print plates and assembly](https://ef-foodprinting.vercel.app/downloads/showcase-houses/) |

## Match a visitor to a file

Have the visitor check the on-screen outline and fill. A marked worksheet can select the fill. The visitor can change the selection on the tablet. After submission, the nickname and first eight characters of the design reference appear on both the receipt and gallery card. Use the reference when two children choose the same nickname. The next-visitor link clears the tray and nickname.

The visitor can download the cookie preview as a PNG. The operator can download a PNG of the selected piece or a plate STL, G-code or editable JSON file. The filename carries a filesystem-safe nickname, shape, fill, colors and full design reference. Chinese characters are retained. Separators and other punctuation are normalized. A fresh export identifier distinguishes repeated downloads. An edited plate containing different designs carries a mixed-plate prefix. A saved and reopened plate retains its design references.

The API accepts a repeated request for the same nickname and design with the same submission identifier after a lost acknowledgement. Fresh visitors have separate identifiers. Only the nickname and traced design are sent. The original photo is processed on the visitor device. The print bench shows the first twelve cards and can load more.

## Machine files

| Job | Setup and evidence |
| --- | --- |
| Patterned visitor cookie | Default three dough layers. Use the operator preview to check assignments and complete plate size. Event cookies default to T0 dough, T1 red, T2 green and empty T3 for travel. |
| Full cookie with icing | Two dough layers and one icing layer by default. Check loaded heads against the current plate settings and exported file. |
| Houses | T1 dough. The display plate makes one house. The family plate makes one smaller house per run, five runs for five families. Four walls and two roof panels are joined with cream. |
| December 8 standalone cookie trials | The files in the event folder's Print/Gingerbread directory use a separate experimental travel arrangement with empty T2. Follow the individual file header. |
| H2D ornaments | In the event folder use **Print/Ornaments/Starlight initials - audited red plate.3mf**. Eight initials, one red PLA slot and a fresh warning-free Bambu slice of about 5 h 55 min. The separately preserved operator project reports a floating cantilever on object 8 and about 9 h 18 min. The operator chooses the spool and starts the machine. |

The first continuous wave was physically printed on December 9. Its photograph shows a seam gap at the raised arm. The R2 seam change still needs a print. Twelve wave exports across six templates and two layer counts were compared with the December 9 website revision `62d3324` and matched byte for byte. The separate honeycomb comparison is in **Printer Gcode/December 12 honeycomb comparison** beside the Studio repository. Candidate B shortens the depositing route by 10.1% on one archived job and increases the number of deposition instructions. Runtime, corner adhesion and the finished bead remain bench measurements. The public generator retains the existing route.

## Rehearse and recover

**10 December production rehearsal.** On release `f396c3b`, twenty independent visitor sessions sent twenty distinct designs with the same Chinese nickname. The live submission batch completed in 3.10 seconds. Seven sessions used desktop Edge on Windows, seven used Chrome with a Pixel 7 profile, and six used WebKit with an iPhone 13 profile. All twenty appeared with individual receipts and named thumbnails across two gallery pages. Eighty-two separate PNG, STL and G-code downloads passed filename and content checks, including a repeated export and an export after a saved plate was reopened. The rehearsal also exercised resized JPEG, PNG and WebP worksheets, inverted sheets, one damaged photo and a retry after a lost acknowledgement. Venue hardware and network conditions remain to be tested on site.

- Run `npm test` for geometry, plate and submission checks, and `python scripts/check_visitor.py` for the camera, image picker, drawing, icing and independent submissions. These use the installed project dependencies.
- Run `python scripts/check_event_rehearsal.py --mixed-engines` with Playwright, Pillow, PyMuPDF, Chrome, Edge and Playwright WebKit available. It starts an isolated local database, prepares twenty independent visitors, submits them together, checks every record and exercises duplicate Chinese nicknames, image resizing and rotation, damaged files, a retry after a lost acknowledgement, gallery paging, PNG/STL/G-code exports, saved-plate reopening and the next-visitor reset. Omitting the flag uses Edge for all participants on Windows.
- At the venue, use a genuinely marked A4 sheet on the event tablet, then find the same nickname and reference on the bench. Scan the printed QR at viewing distance. Play the 3:02 standalone museum master on the installed player in repeat-one mode. Verify first-layer placement and valve action on the selected machine file, a baked house assembled with cream, and a cooled ornament. Record the settings and result beside the actual file.
- If the network drops, collect named sheets and play the local tutorial from the **2026-12 Showcase** folder. After connectivity returns, check the gallery before asking visitors to resubmit. An existing unreloaded visitor page can retry the same submission.

The event folder contains the bilingual tutorial files, A4 worksheets, QR sign, scale render, machine projects, standalone museum film and the printable Saturday operator sheet.
