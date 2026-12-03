# Original UGN branding assets

This vector system was drawn for Universal Gaming Network's New York City game.
The main UGN lettering consists of original SVG paths. The network mark combines
an avenue-shaped N, corner registration marks and five connection points. The
points are a brand motif, not a geographic map or a claim of completed coverage.

| Asset | Use | Intrinsic size |
| --- | --- | --- |
| `ugn-symbol.svg` | Compact transparent HUD/header insignia | 128 × 128 |
| `ugn-wordmark.svg` | Main-menu and loading-screen brand lockup | 640 × 144 |
| `loading-emblem.svg` | Static loading emblem; optional interface-controlled orbit | 160 × 160 |
| `game-icon.svg` | Browser icon / application tile | 256 × 256 |
| `ugn-billboard.svg` | Original in-world printed billboard | 1600 × 800 |
| `ugn-street-banner.svg` | Original UGN lamp-post banner | 400 × 1000 |
| `branding.css` | Optional loading orbit with OS and manual reduced-motion controls | Interface stylesheet |

Palette: navy `#0b1727`, near-white `#eef7ff`, cyan `#72eff4`, purple `#a48bfa`.
Caption text uses locally available system fonts; no font files are bundled or
requested from an external service. All assets are self-contained SVGs without
script, external images, external stylesheets or remote references.

Use the loading emblem as a static image by default. Optional motion belongs to
the HTML interface so reduced-motion settings remain effective across browsers:

```html
<link rel="stylesheet" href="./branding/branding.css">
<div class="ugn-loading">
  <img src="./branding/loading-emblem.svg" alt="Universal Gaming Network">
</div>
```

The CSS rotates a separate border orbit over 16 seconds, keeping the brand mark
still. OS reduced motion, a `.reduced-motion` ancestor, or
`data-reduced-motion="true"` on the wrapper disables it. An initial version with
animation inside an external SVG did not pass Chromium's reduced-motion pixel
check and was replaced; the delivered SVG itself has no animation.

The graphics are original project artwork under the accompanying MIT license,
copyright Universal Gaming Network. Their SHA-256 hashes and provenance are in
`manifest.json`. No Rockstar artwork, NYC government seal, third-party storefront
logo, reference photograph or commercial model preview is incorporated.

## Visual reference review

Five user-shared images were retrieved through their public ChatGPT image links
and inspected on 2026-12-03. They show a five-borough aerial map; a detailed brick
tenement street; Brooklyn Bridge; a rainy Madison Avenue-style render with warm
reflections; and an aerial Lower Manhattan waterfront photograph. These guided
the intended grounded city atmosphere only. Their redistribution licenses were
not established, so the reference image files remain ignored local evidence in
`artifacts/references/` and are excluded from these production graphics.
