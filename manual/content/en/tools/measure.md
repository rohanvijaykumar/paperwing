---
title: Measure
summary: Measure distances, perimeters and areas on drawings, plans and maps at their real scale, label them, and export them to a spreadsheet.
tools: [measure]
keywords: [measure, measuring, distance, length, perimeter, area, square feet, square metres, takeoff, plans, drawings, blueprint, CAD, ruler, rulers, guides, dimension, scale, snap, CSV, coordinates, map, latitude, longitude]
---

**Measure** measures what's drawn on a page at its real size: the length of a
wall, the perimeter of a room, the area of a plot. It uses the drawing's
scale, such as 1 in = 10 ft, so the numbers come out in real feet, metres or
whatever unit you choose. Each measurement is kept on the page as a markup
with its value, which you can label, comment on and export to a spreadsheet.

The scale, calibration, units and maps have a page of their own:
[Scales and units](page:workflows/measure-scale).

## When to use it

- Working out lengths and areas from a building plan or site drawing.
- Checking a dimension on a technical drawing that isn't written on it.
- Listing measurements for a quote, and sending them to a spreadsheet.
- Measuring distances on a map that has geographic information.

## How to use it

1. Open the drawing.
2. Choose **Measure** in **All tools**, or search for "measure". The
   **Measure** panel opens on the left and **Distance** is ready to use.
3. Check the scale under **Scale**. If the drawing says "1:100" or
   "1/4 in = 1 ft", type it into **Page scale**, or click **Calibrate** to set
   it from a length you know. See [Scales and units](page:workflows/measure-scale).
4. Measure:
   - **Distance**: press where the line starts and drag to where it ends.
   - **Perimeter**: click each corner, and double-click the last one.
   - **Area**: click each corner, and double-click the last one, or click
     the first corner again to close the shape.
5. The value shows on the page and in the info card at the bottom left.
   Press {{kbd Esc}} to drop a perimeter or area you haven't finished.
6. Measurements are saved in the document when you save it with **Save**
   {{key save}}. Each one is a step you can take back with **Undo**
   {{key undo}}.

{{shot measure | A distance measured on the page: its value on the line, the details in the card, and the Measure panel on the left.}}

To measure without the panel, use the Measure button on the floating
toolbar: its menu has **Measure distance**, **Measure perimeter** and
**Measure area**. **Measure settings…** in that menu opens the panel.

### Hold Shift for straight lines

Hold {{kbd Shift}} while you draw to keep lines at 0°, 45° or 90°. Tick
**Lock angles** to do that without Shift, and **Level and upright only** to
allow only level and upright lines.

### Snap to the drawing

With **Snap** on, the pointer jumps to the drawing's lines as you measure, so
measurements start and end exactly on them. A mark shows what it snapped to:
the end of a line, its middle, where two lines cross, or a point on a line.
**Magnifier** shows a close-up beside the pointer, for precise placing.

### Change, label and comment

- Click a measurement to select it. Drag its ends to change it; the value
  updates.
- Type a **Label**, such as "Kitchen", under **Selected measurement**. It
  shows before the value: "Kitchen: 12 ft 6 in". The value itself always
  comes from the drawing and can't be typed.
- **Add a comment…** opens a comment on the measurement, for notes such as
  "check on site".
- Distances have *leader lines*: the short lines from the points measured out
  to the measuring line, as on a technical drawing. Drag the line or its
  value to move it away from the points, or set it under **Distance lines**.

### Measure without leaving a markup

Untick **Keep measurements on the page** for quick checks. The value shows in
the info card ("Distance (not kept)"), and nothing is added to the document.

### Rulers and guides

Tick **Rulers** under **View** (or choose **Rulers** in the **Page display**
menu on the right) to show rulers along the top and left of the page, in the
scale's units. Drag from a ruler onto the page to place a guide line; drag it
back onto the ruler, or double-click it, to remove it. Guides aren't saved.

### Right-click while measuring

While a measuring tool is chosen, right-click the page for **Finish measurement** and **Cancel measurement** (while you draw a perimeter or
area), the three measuring tools, **Snap to the drawing**, **Lock angles**,
**Measure settings…** and **Export measurements to CSV…**. On a map,
**Copy coordinates** copies the latitude and longitude under the pointer.

### Export to a spreadsheet

Click **Export to CSV…** under **Measurements** (or right-click ▸ **Export measurements to CSV…**). Paperwing saves a [CSV](glossary:csv) file that
opens in any spreadsheet app, with one row for every measurement in the
document: page, type, value, the number and unit on their own, scale, label,
author, date and comments.

## Options

The **Measure** panel holds these. Your snapping, angle, leader and view
settings apply to every document; the scale is saved with each document.

| Option | Default | What it does |
|---|---|---|
| **Select**, **Hand**, **Distance**, **Perimeter**, **Area** | **Distance** | The tool in use. Click the chosen one again to go back to **Select**. |
| **Keep measurements on the page** | On | Off: measurements show only in the info card and aren't added to the document. |
| **Label** | Empty | A name shown before the selected measurement's value. |
| **Page scale** | 1 in = 1 in | How a length on the page relates to the real one. See [Scales and units](page:workflows/measure-scale). |
| **Precision** | 2 decimal places | How values are rounded: whole numbers, 1 to 4 decimal places, or fractions to 1/2 down to 1/64. |
| **Feet and inches** | Off | Shows feet as "12 ft 6 1/2 in". Needs a real unit of ft. |
| **Calibrate** | — | Sets the scale from a length you know. |
| **More options…** | — | Named scales, a second unit, a separate vertical scale. |
| **Draw a scale area** | — | Gives part of a page its own scale, such as a detail drawn larger. |
| **Degrees, minutes and seconds** | Off | On maps: shows positions as 51° 30′ 26″ instead of decimal degrees. |
| **Signed** | Off | On maps: shows positions as 51.05°, -0.9° instead of 51.05° N, 0.9° W. |
| **Find a location** | Empty | On maps: type a latitude and longitude to mark the place. |
| **Leader length** | 0 pt | How far a distance line stands off the points measured. Below zero puts it on the other side. |
| **Leader extension** | 0 pt | How far the leader lines run past the distance line. |
| **Leader offset** | 0 pt | A gap between the points measured and the leader lines. |
| **Value** | **On the line** | Where a distance's value sits: **On the line** or **Above the line**. |
| **Value moved** | 0, 0 | Moves the value **Along** the line or **Up** from its place, in points. |
| **Snap** | On | Measurements snap to the drawing. |
| **Snap to paths**, **Snap to endpoints**, **Snap to midpoints**, **Snap to intersections** | On | What the pointer snaps to: any point on a line, the ends of lines, their middles, and where lines cross. |
| **Magnifier** | On | A close-up beside the pointer as you measure. |
| **Lock angles** | Off | Lines keep to 0°, 45° and 90° without holding Shift. |
| **Level and upright only** | Off | Locked lines keep to 0° and 90°. |
| **Snap distance** | 8 px | How near the pointer has to be to snap, on the screen. |
| **Snap mark colour** | **Accent** | The colour of the snap mark. |
| **Show the pointer position** | Off | Shows in the info card where the pointer is, across and up from the page's bottom left, in the scale's units. |
| **Rulers** | Off | Rulers along the page, in the scale's units. |

## Limits

- There are three kinds of measurement: distance, perimeter and area. There's
  no angle, radius or count tool; a distance's angle shows in the info card.
- Measurements are only as accurate as the drawing and its scale. A scanned
  plan can be stretched slightly: calibrate it from a long, known dimension.
- Rulers and guides use the page scale, show decimals only (not feet and
  inches) and guides aren't saved.
- A document that doesn't allow markups can't be measured.
- Values in **Feet and inches** use "ft" and "in", not the ′ and ″ marks.

## Tips

- Calibrate from the longest dimension you know: small errors in clicking
  matter less.
- Zoom in before placing points on small details, or turn on **Magnifier**.
- Name your measurements with **Label**, so the CSV is easy to read.
- Measure on maps in real distances along the earth: see
  [Maps](page:workflows/measure-scale#maps).

## Related tools

- [Scales and units](page:workflows/measure-scale): setting the scale, calibrating, maps.
- [](tool:edit-pdf): draw shapes and lines without measuring.
- [Comments](page:comments/index): see and reply to the comments on measurements.
- [](tool:compare-pdfs): see what changed between two versions of a drawing.
