# User visual references

Inspected 2026-12-03. The shared pages returned HTTP 200 in Chromium and exposed
their actual full-size image attachments. The web text reader could not open
the share links, so it was not used to infer their appearance.

| Shared image | Observed content | Implementation direction |
| --- | --- | --- |
| [Five-borough aerial](https://chatgpt.com/s/i_6b115d22701081918ef5ec635d460893) | 1537 × 860 map image showing Manhattan, Brooklyn, Queens, the Bronx and Staten Island, with surrounding coastlines and waterways | Preserve the actual city extent and island relationships using authoritative vector datasets; this picture is not survey data. |
| [Daytime neighborhood](https://chatgpt.com/s/i_6b115dbde1688191aa133887f1d2e85f) | 1529 × 860 brick tenement street, deep windows, cornices, fire escapes, AC units, stoops, awnings, trees with guards, hydrants, taxis and textured sidewalks | Build architectural depth and material variation at a believable human scale. Repeated flat wall textures alone do not meet this target. |
| [Brooklyn Bridge](https://chatgpt.com/s/i_6b115dc800cc8191bc6437c032b41a6f) | 1591 × 860 modeled bridge deck with stone Gothic towers, a dense suspension-cable system, steel trusses and railings | Treat bridges as verified infrastructure with real deck elevation, width, supports and traversable connectivity. |
| [Rainy urban street](https://chatgpt.com/s/i_6b115defe2ec8191aae013696b7f0f65) | 1529 × 860 cinematic Madison Avenue-style street with varied facades, shopfronts, warm signage and lamps, cool hazy distance, wet asphalt, reflected lights, crosswalks, street clutter and umbrellas | Weather must affect lighting, wetness, surface response and atmosphere coherently. A rain overlay over an unchanged dry scene does not meet this target. |
| [Lower Manhattan aerial](https://chatgpt.com/s/i_6b115dfad388819193d3c1ba4cc2707a) | 1200 × 630 photograph of Lower Manhattan, One World Trade Center, dense varied building heights, piers and waterfront edges | Preserve footprint placement, height hierarchy, actual water boundaries and distinctive landmarks from licensed geographic sources. |

The share-page image labels mention Vimeo, Fab, TurboSquid, Maxon Redshift and
Livingston International. These labels identify the presented references; they
are not proof of copyright ownership or a redistribution license. No reference
image, storefront logo, commercial bridge mesh, satellite texture or photo
fragment was incorporated into the UGN assets.

Local inspection evidence is in ignored `artifacts/references/`: the five
attachment JPGs, page captures, HTML and response/image metadata. These files
must not be placed in the public build or committed as production assets.

The new branding uses the project's established navy/cyan/purple palette and
original vector paths. In-world advertisements should use plausible printed or
backlit material response rather than glowing uniformly in daylight. A sign's
placement is an original environment addition, not a claim that it exists in
the geographic source data.
