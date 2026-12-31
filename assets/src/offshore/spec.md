# Offshore models

**Used in:** game (GLB)   **Triangle budget:** 80k each   **Axes:** x forward, y left, z up, metres. **Origin:** centre, z = 0 is the water.

All sizes are estimates: the pictures are small and name no vessel. The helideck and rail heights set the scale.

| Model | Length x width x height above water | Picture | Seen from (azimuth, elevation) |
|---|---|---|---|
| `support_ship` | 94 x 29 x 35 | 23 | starboard bow, -52, 33 |
| `platform_complex` | 173 x 74 x 84 | 24 | right side, -88, 28 |
| `drilling_rig` | 88 x 101 x 87 (with booms) | 25 | front, 10, 8 |
| `jackup_rig` | 90 x 39 x 68 | 26 | left bow, 60, 42 |

| Model | Main parts |
|---|---|
| `support_ship` | green hull with red bottom, white forecastle and bridge, grey eight-sided helideck over the bow, dark mast, white crane with black reel, yellow deck gear, orange boat |
| `platform_complex` | three clad platforms on yellow legs, link bridges, tall red and white mast, small platform behind, green helideck, orange cranes |
| `drilling_rig` | green helideck on its own tower, white quarters, two domed tanks, columns, grey derrick, two yellow cranes, side boom |
| `jackup_rig` | open barge, four dark legs with pale tops, white corner houses, white lattice crane with its boom laid along the barge, red helideck |

**Nodes:** `body` (fixed), `marks` (deck paint), `crane_1`, `crane_2` (turn about their own z axis).

**Guesses:** everything below the water, the sides facing away from the camera, and the exact deck equipment.
The company markings and the helicopter in the pictures are not modelled.
