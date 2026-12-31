# Rebuilding the models

Only needed if you change them. You need Blender 5.3, and Python with Pillow and numpy. Run these from the project folder, the aircraft before their cockpits.
For the other rigs and the ship, use `support_ship`, `platform_complex` or `drilling_rig` in place of `jackup_rig`.

```
python assets/src/mustang/mustang_texture.py assets/src/mustang/mustang_skin.png
blender --background --factory-startup --python assets/src/mustang/build_mustang.py -- assets/models/mustang.glb
blender --background --factory-startup --python assets/src/as350/build_as350.py -- assets/models/as350.glb
blender --background --factory-startup --python assets/src/mi17/build_mi17.py -- assets/models/mi17.glb
blender --background --factory-startup --python assets/src/a10/build_a10.py -- assets/models/a10.glb

python assets/src/cockpits/labels.py assets/src/cockpits/labels.png
blender --background assets/src/viper/viper.blend --python assets/src/cockpits/build_cockpits.py -- viper assets/models/viper_cockpit.glb
blender --background assets/src/venom/venom.blend --python assets/src/cockpits/build_cockpits.py -- venom assets/models/venom_cockpit.glb
blender --background assets/src/as350/as350.blend --python assets/src/cockpits/build_cockpits.py -- as350 assets/models/as350_cockpit.glb
blender --background assets/src/mi17/mi17.blend --python assets/src/cockpits/build_cockpits.py -- mi17 assets/models/mi17_cockpit.glb
blender --background --factory-startup --python assets/src/cockpits/build_cockpits.py -- mustang assets/models/mustang_cockpit.glb
blender --background --factory-startup --python assets/src/cockpits/build_cockpits.py -- a10 assets/models/a10_cockpit.glb

blender --background --factory-startup --python assets/src/offshore/build_offshore.py -- jackup_rig assets/models/jackup_rig.glb
```
