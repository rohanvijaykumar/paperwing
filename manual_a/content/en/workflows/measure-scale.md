---
title: Scales and units
summary: Set a drawing's scale, calibrate it from a length you know, choose units, feet and inches and precision, give parts of a page their own scale, and measure on maps.
keywords: [scale, drawing scale, set scale, calibrate, calibration, units, feet and inches, metres, precision, decimal places, fractions, scale ratio, 1:100, scale area, viewport, detail, map, geographic, GeoPDF, latitude, longitude, coordinates, find location]
---

[Measure](tool:measure) turns lengths on the page into real lengths using a
*scale*: how a length on the page relates to the real thing. A plan drawn at
1:100 has a scale of 1 cm = 1 m; an architect's drawing might say
1/4 in = 1 ft. Until you set one, Paperwing measures the page itself, at
1 in = 1 in. The scale settings are under **Scale** in the **Measure** panel.

## Set the scale

If you know the drawing's scale (it's usually in the title block, such as
"Scale 1:50" or "1/8\" = 1'-0\""):

1. Open **Measure** and find **Page scale** under **Scale**.
2. Type the length on the page and choose its unit, then the real length and
   its unit. For 1:50, type 1 cm = 50 cm, or 1 cm = 0.5 m. For
   1/8 in = 1 ft, type 1/8 in = 1 ft.
3. The line under it shows the scale and its ratio, such as
   "1 in = 10 ft (1:120)".

You can type fractions ("1/4", "1 1/2") and decimal commas ("3,5"). Changing
a unit converts the number to match, so the scale stays the same.

The page scale is used everywhere on every page, except in
[scale areas](#scale-areas). It's saved in the file, so it's there next time
you open it, and other PDF apps that read measurements use it too.

::: note
Setting the scale changes the file (the document shows it has unsaved
changes), but it isn't a step **Undo** takes back. To go back, type the old
scale.
:::

## Calibrate from a length you know

If the drawing has no scale, was printed or scanned at another size, or you
just want to be sure, calibrate it from something whose real length you
know: a dimension written on the drawing, a door, a scale bar.

1. Under **Scale**, click **Calibrate**.
2. Click one end of the known length on the page, then the other end.
3. Type the **Real length** and choose its unit.
4. Click **Set scale**. Press {{kbd Esc}} to cancel.

If you already measured the known length as a distance, select it before you
click **Calibrate**, and choose **Use selected line** instead of clicking the
ends again.

Pick the longest known length you can find: a small slip of the mouse matters
less on a long line.

## Units

| Unit | Written |
|---|---|
| inches, feet, yards, miles | in, ft, yd, mi |
| millimetres, centimetres, metres, kilometres | mm, cm, m, km |
| points (1/72 of an inch) | pt |

Areas are in the real unit squared, such as ft² or m².

### Feet and inches

Choose **ft** as the real unit and tick **Feet and inches** to show lengths
as "12 ft 6 1/2 in" instead of "12.54 ft". The inches are rounded to the
**Precision**, which switches to 1/16 when you tick it. Areas stay in ft².

## Precision

**Precision** sets how values are rounded:

- **Whole numbers**
- 1 to 4 decimal places, such as **2 decimal places (0.01)** (the usual)
- fractions, from **Fractions to 1/2** to **Fractions to 1/64**, for inches.

Very small values get more decimal places rather than showing as 0.

## More scales: named scales, a second unit and a vertical scale

**More options…** opens **Set scale**, which can:

- keep several named scales and switch between them with **Scale in use**
  (handy for a set of sheets drawn at different scales)
- show a second unit beside each value, such as metres as well as feet
- use a separate vertical scale, for drawings stretched up and down, such as
  road profiles and sections.

## Scale areas {#scale-areas}

Part of a page can be drawn at another scale: a detail drawn larger, a
location map in the corner. Give that part its own scale:

1. Go to the page and click **Draw a scale area** under **Scale areas**.
2. Drag a box around the part of the page.
3. Give it a **Name**, such as "Detail A", and its scale (or calibrate it),
   then save it.

Measurements that start inside a scale area use its scale. The list under
**Scale areas** shows the current page's areas; **Edit…** changes one. A
scale area can be copied to the same place on other pages.

## Maps {#maps}

Some PDFs are maps with geographic information: they know which latitude
and longitude each point on the page is. When the page you're on is such a
map, the **Measure** panel shows a **Map** group, and:

- Distances and areas are measured along the earth's surface, in real
  kilometres or miles, not across the flat page.
- The info card shows the latitude and longitude under the pointer. Tick
  **Degrees, minutes and seconds** to show 51° 30′ 26″ N instead of
  51.50740° N, or **Signed** to show -0.12780° instead of 0.12780° W.
- Right-click the map while measuring and choose **Copy coordinates** to copy
  the latitude and longitude under the pointer, such as "39.90183,
  -104.67091".

### Find a location on the map

1. Type a latitude and longitude in **Find a location**, such as
   39.9, -104.7, and click **Find**. Or search for
   "Find a location on the map" with **Search tools & commands**
   {{key palette}}.
2. Paperwing goes to the first map in the document that shows that place and
   marks it with a ring for a few seconds.

You can type the position as decimals (39.9, -104.7), with N, S, E and W
(39.9 N 104.67 W), or in degrees, minutes and seconds
(39° 54′ 6.6″ N, 104° 40′ 15.3″ W).

## Related pages

- [](tool:measure): measuring, labels, snapping and exporting.
- [Compare, measure and batch](page:workflows/index): the rest of this chapter.
