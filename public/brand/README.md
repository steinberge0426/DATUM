# Datum brand masters

All marks are flat, single-colour SVG with hand-drawn paths. Nothing here depends on a font being installed. Marks that use fill="currentColor" take their colour from the CSS color of the element they sit in; the icon files carry their own colours.

datum-wordmark.svg — The system wordmark: DATUM drawn in the spirit of Archivo 900 at 62% width with one 26-unit stroke, the T tucked over the A and even optical gaps (respaced 2 Dec on the plasma-glow canvas), split by a stencil hairline at mid cap-height (a 6-unit gap cut by a mask) with the equilateral notch in the A's crossbar. viewBox 0 0 410 100, currentColor. Use #F2F2F2 on #0A0A0A, or #0A0A0A on #F2F2F2 or #3D7EFF. The split is the default from 20px tall (82px wide); below 16px tall use the nav version.

datum-wordmark-nav.svg — The same letterforms without the split, notch still in the A. viewBox 0 0 410 100, currentColor. For anything under 16px tall, where the split would vanish.

datum-mark.svg — The symbol: a 12-unit bar with the 10-unit equilateral notch cut from its top edge. viewBox 0 0 32 32, currentColor. Same colours as the wordmark. Minimum size 16px; at 16px the notch is 5px wide.

datum-lockup.svg — Horizontal lockup: mark on the left scaled so its 32-unit box equals the cap height, one notch width of gap, split wordmark on the right. viewBox 0 0 528.5 100, currentColor. Minimum width 200px (the wordmark inside it then measures 160px).

icon-maskable-512.svg — PWA maskable icon. #3D7EFF full-bleed square, mark in #0A0A0A at 12x scale (bar 336 x 144px) so every edge sits inside the central 80% safe zone and survives circle, squircle and rounded-square masks. Export at 512 and 192.

icon-512.svg — Non-maskable PWA and store icon. #0A0A0A square, mark in #F2F2F2 at 11.5x scale (bar 322px, about 63% of the width). Export at 512, 192, 96 and 48; the platform rounds the corners.

apple-touch-icon-180.svg — Same composition as icon-512 drawn at 180 x 180 with no corner rounding; iOS applies its own mask. Export at 180, 167, 152 and 120.

favicon-32.svg — Mark alone, #F2F2F2 on #0A0A0A, on the 32-unit grid at 1:1 so the bar is 28 x 12px and the notch 10px wide. The geometry needs no simplification at this size; at 16px the notch is still 5px wide. Export at 32 and 16.

PNG export list (for later): 512, 192, 180, 167, 152, 120, 96, 48, 32, 16.
