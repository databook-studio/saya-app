# The logo

The owner's drawings. Shapes and colours (#b9a6da to #a48ec8 with white rings, #4b3f8f on light
ground) are fixed; every raster file in the repository is made from them:

    node scripts/logo/make.mjs

| Drawing            | Used for                                                   |
| ------------------ | ---------------------------------------------------------- |
| `icon-A-large.svg` | icons of 128 pixels and up (5 rings)                       |
| `icon-A-small.svg` | icons of 32 to 64 pixels (3 rings)                         |
| `icon-A-tiny.svg`  | icons of 16 to 24 pixels and the tray glyphs (2 rings)     |
| `stacked-*.svg`    | the start screen, the social preview                       |
| `horizontal-*.svg` | Settings > About, the installer's header, the README       |
| `saya-rings.svg`   | the rings alone, in the current text colour (not used yet) |

`scripts/logo/drawings.mjs` changes only ring thickness and scale for each size, so that the
rings stay apart and visible when small.
