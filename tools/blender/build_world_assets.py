"""
Rail Rush — Authentic Subway Surfers World Assets Pipeline (Blender 5.3+)
Exports:
  - public/models/train.glb          (Classic Orange/Red/Green painted Subway Surfers car)
  - public/models/train_yellow.glb   (Classic Yellow/Red painted Subway Surfers express car)
  - public/models/train_blue.glb     (Classic Blue/Steel painted Subway Surfers metro car)
  - public/models/train_ramp.glb     (Authentic UV-textured tapered ramp, EXACT local Z_babylon = -5.50..+0.44)
  - public/models/barrier_low.glb    (Authentic Subway Surfers teal-legged red/white dual-pass hurdle)
  - public/models/barrier_jump.glb   (Authentic Subway Surfers red/white striped jump-only roadblock)
  - public/models/barrier_cement.glb (Authentic Subway Surfers concrete hazard barrier)

Run via:
  blender --background --python tools/blender/build_world_assets.py
"""
import math
import os
import colorsys
import bpy
import bmesh
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")
SRC_DIR = r"C:\Users\xiaos\.gemini\antigravity\brain\915feafe-6375-4519-8262-0d735011cb41\scratch\models_dl"
os.makedirs(OUT_DIR, exist_ok=True)


def hex_to_linear(hex_str: str):
    h = hex_str.lstrip("#")
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    def to_lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (to_lin(r), to_lin(g), to_lin(b), 1.0)


def make_mat(name: str, hex_col: str, rough=0.55, metal=0.0, emit_hex=None, emit_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = hex_to_linear(hex_col)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        if emit_hex and emit_strength > 0:
            if "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = hex_to_linear(emit_hex)
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = emit_strength
    return mat


def world_bbox(meshes):
    bpy.context.view_layer.update()
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for m in meshes:
        for v in m.bound_box:
            w = m.matrix_world @ Vector(v)
            mn.x = min(mn.x, w.x); mn.y = min(mn.y, w.y); mn.z = min(mn.z, w.z)
            mx.x = max(mx.x, w.x); mx.y = max(mx.y, w.y); mx.z = max(mx.z, w.z)
    return mn, mx


def tint_train_texture(variant: str):
    """
    Create authentic Subway Surfers yellow/red and blue/steel train liveries
    by hue-shifting ONLY the orange/red/green painted hull pixels in dl_train_tex.png,
    leaving windows (cool blue-grey), dark outlines, and shading 100% intact!
    """
    if variant == "orange":
        return
    for img in bpy.data.images:
        if img.size[0] == 0 or img.size[1] == 0:
            continue
        px = list(img.pixels[:])
        n = len(px)
        for i in range(0, n, 4):
            r, g, b, a = px[i], px[i + 1], px[i + 2], px[i + 3]
            h, s, v = colorsys.rgb_to_hsv(r, g, b)
            # Skip dark outlines, grey/silver metal, and cool blue-grey windows (hue ~0.50..0.68)
            if s < 0.28 or v < 0.12:
                continue
            is_warm_body = (h <= 0.14 or h >= 0.92)   # orange / red panels
            is_green_trim = (0.15 < h <= 0.42)        # lime/olive green roof & bumper
            if not (is_warm_body or is_green_trim):
                continue

            if variant == "yellow":
                if is_warm_body:
                    # Vibrant Subway Surfers golden-yellow hull
                    nh = 0.125
                    ns = min(1.0, s * 1.02)
                    nv = min(1.0, v * 1.12)
                else:
                    # Deep crimson-red stripe/roof accent
                    nh = 0.015
                    ns = min(1.0, s * 1.08)
                    nv = min(1.0, v * 0.95)
            elif variant == "blue":
                if is_warm_body:
                    # Classic Subway Surfers royal/cobalt blue car body
                    nh = 0.595
                    ns = min(1.0, s * 0.92)
                    nv = min(1.0, v * 0.92)
                else:
                    # Crisp cyan/sky-blue roof & bumper trim
                    nh = 0.54
                    ns = min(1.0, s * 0.78)
                    nv = min(1.0, v * 1.05)
            else:
                continue

            nr, ng, nb = colorsys.hsv_to_rgb(nh, ns, nv)
            px[i], px[i + 1], px[i + 2] = nr, ng, nb
        img.pixels[:] = px
        img.pack()


def build_painted_subway_train(out_name: str, variant: str = "orange"):
    """
    Import hand-painted dl_train.glb, normalize to W=2.15 H=3.30 L=13.50,
    build 100% FLUSH tapered front & back end-caps matching the exact 8-row silhouette,
    and export in the requested Subway Surfers livery ('orange', 'yellow', 'blue').
    """
    W, H, L = 2.15, 3.30, 13.50
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC_DIR, "dl_train.glb"))

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    train = bpy.context.active_object
    train.name = "SubwayTrain"
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    mn, mx = world_bbox([train])
    if (mx.x - mn.x) > (mx.y - mn.y):
        train.rotation_euler = (0, 0, math.radians(90))
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
        mn, mx = world_bbox([train])

    sx = W / max(0.01, mx.x - mn.x)
    sy = L / max(0.01, mx.y - mn.y)
    sz = H / max(0.01, mx.z - mn.z)
    train.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    mn2, mx2 = world_bbox([train])
    cx = (mn2.x + mx2.x) * 0.5
    cy = (mn2.y + mx2.y) * 0.5
    train.location = (-cx, -cy, -mn2.z)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    for img in bpy.data.images:
        if img.size[0] > 512:
            img.scale(512, 512)
        img.pack()
    tint_train_texture(variant)

    PROFILE_ROWS = [
        (0.945, 6.578, 0.390, 0.432, 0.008),
        (0.945, 6.684, 0.740, 0.432, 0.015),
        (1.054, 6.750, 0.745, 0.428, 0.022),
        (1.070, 6.684, 0.897, 0.428, 0.060),
        (1.075, 6.684, 1.134, 0.428, 0.120),
        (0.776, 6.369, 3.030, 0.478, 0.395),
        (0.706, 6.336, 3.206, 0.488, 0.432),
        (0.608, 6.328, 3.300, 0.494, 0.450),
    ]
    U_CENTER = 0.660

    bm = bmesh.new()
    bm.from_mesh(train.data)
    uv_layer = bm.loops.layers.uv.verify()

    for end_sign in (1.0, -1.0):
        row_verts = []
        for hx, y_abs, z, _uo, _v in PROFILE_ROWS:
            yy = end_sign * y_abs
            vl = bm.verts.new((-hx, yy, z))
            vm = bm.verts.new((0.0, yy, z))
            vr = bm.verts.new(( hx, yy, z))
            row_verts.append((vl, vm, vr))

        for r in range(len(PROFILE_ROWS) - 1):
            uo0, v0 = PROFILE_ROWS[r][3], PROFILE_ROWS[r][4]
            uo1, v1 = PROFILE_ROWS[r + 1][3], PROFILE_ROWS[r + 1][4]
            l0, m0, r0 = row_verts[r]
            l1, m1, r1 = row_verts[r + 1]

            if end_sign > 0:
                f_left = bm.faces.new((l0, l1, m1, m0))
                f_right = bm.faces.new((m0, m1, r1, r0))
                uv_l = [(uo0, v0), (uo1, v1), (U_CENTER, v1), (U_CENTER, v0)]
                uv_r = [(U_CENTER, v0), (U_CENTER, v1), (uo1, v1), (uo0, v0)]
            else:
                f_left = bm.faces.new((m0, m1, l1, l0))
                f_right = bm.faces.new((r0, r1, m1, m0))
                uv_l = [(U_CENTER, v0), (U_CENTER, v1), (uo1, v1), (uo0, v0)]
                uv_r = [(uo0, v0), (uo1, v1), (U_CENTER, v1), (U_CENTER, v0)]

            f_left.material_index = 0
            f_right.material_index = 0
            for loop, uv in zip(f_left.loops, uv_l):
                loop[uv_layer].uv = uv
            for loop, uv in zip(f_right.loops, uv_r):
                loop[uv_layer].uv = uv

    bm.to_mesh(train.data)
    bm.free()
    train.data.update()

    # Flush-mounted headlights (+Y Blender = -Z Babylon front facing player) & taillights
    m_headlight = make_mat("Train_Headlight", "#fef08a", rough=0.15, emit_hex="#fde047", emit_strength=2.4)
    m_taillight = make_mat("Train_Taillight", "#f87171", rough=0.20, emit_hex="#ef4444", emit_strength=1.5)
    extras = [train]
    for lx in (-0.64, 0.64):
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.125, depth=0.04, location=(lx, 6.695, 0.98), rotation=(math.radians(90), 0, 0))
        hl = bpy.context.active_object
        hl.data.materials.append(m_headlight)
        extras.append(hl)

        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.105, depth=0.04, location=(lx, -6.695, 0.98), rotation=(math.radians(90), 0, 0))
        tl = bpy.context.active_object
        tl.data.materials.append(m_taillight)
        extras.append(tl)

    out_path = os.path.join(OUT_DIR, out_name)
    bpy.ops.object.select_all(action="DESELECT")
    for o in extras:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_animations=False,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_draco_mesh_compression_enable=False,
    )
    print(f"Exported {out_name} ({os.path.getsize(out_path)/1024.0:.1f} KB, livery={variant})")


def build_authentic_train_ramp():
    """
    Build the authentic Subway Surfers inclined train ramp UV-mapped directly onto the
    real Subway Surfers ramp texture in the bottom-left of dl_train_tex.png!

    CRITICAL COORDINATE ALIGNMENT (Babylon.js glTF convention: Z_babylon = -Y_blender):
      In Train.ts, rampInst.root.position is set to (0, 0, -halfLen) = train front bumper.
      Collision (TrackGenerator.getGroundHeight) runs from:
        - Bottom (y=0.00): Z_babylon = -RAMP_LENGTH (-5.50)  =>  Blender Y = +5.50
        - Top    (y=3.30): Z_babylon =  0.00 .. +0.44        =>  Blender Y =  0.00 .. -0.44
      (Extending top edge to Blender Y = -0.44 meets the train's slanted roof edge at 6.328m
       with ZERO gap, while the base sits cleanly at Blender Y = 0.00..+5.50 IN FRONT of the train!)
    """
    H = 3.30
    L = 5.50
    hw_bot = 1.03   # matches rail/train lower bumper width (2.06m)
    hw_top = 0.62   # tapers smoothly to match train roof width (1.24m)
    top_y = -0.44   # meets train's slanted cab roof at y_abs = 6.328 (6.75 - 6.328 = 0.422m)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    # Import dl_train.glb solely to grab its exact packed hand-painted Subway Surfers texture material!
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC_DIR, "dl_train.glb"))
    src_mesh = next(o for o in bpy.data.objects if o.type == "MESH")
    atlas_mat = src_mesh.data.materials[0]
    for img in bpy.data.images:
        if img.size[0] > 512:
            img.scale(512, 512)
        img.pack()
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)

    m_rail = make_mat("Ramp_SteelRail", "#2c3542", rough=0.45, metal=0.25)
    m_lip = make_mat("Ramp_FrontLip", "#facc15", rough=0.42)

    mesh = bpy.data.meshes.new("SubwayRamp")
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    # Vertices in Blender space (Y=+5.50 bottom front, Y=0.00 back base, Y=-0.44 top roof edge)
    v_fl0 = bm.verts.new((-hw_bot, L,     0.0))   # front-left bottom
    v_fr0 = bm.verts.new(( hw_bot, L,     0.0))   # front-right bottom
    v_fl1 = bm.verts.new((-hw_bot, L,     0.12))  # front-left lip top
    v_fr1 = bm.verts.new(( hw_bot, L,     0.12))  # front-right lip top
    v_bl0 = bm.verts.new((-hw_bot, 0.0,   0.0))   # back-left base (flush with train bumper)
    v_br0 = bm.verts.new(( hw_bot, 0.0,   0.0))   # back-right base
    v_tl  = bm.verts.new((-hw_top, top_y, H))     # top-left (flush with train roof)
    v_tr  = bm.verts.new(( hw_top, top_y, H))     # top-right

    # Sloped top deck (main visible climbing surface) -> mapped to bottom-left ramp texture of dl_train_tex.png!
    # In dl_train_tex.png (Blender UV: v=0 bottom, v=1 top):
    #   Ramp texture sits at u=0.01..0.295, v=0.01..0.388 (wider at bottom v=0.01, tapered at top v=0.388!)
    f_deck = bm.faces.new((v_fl1, v_fr1, v_tr, v_tl))
    deck_uvs = [(0.015, 0.015), (0.290, 0.015), (0.240, 0.385), (0.065, 0.385)]
    for loop, uv in zip(f_deck.loops, deck_uvs):
        loop[uv_layer].uv = uv

    # Side walls (tapered structural ramp sides -> warm dark ochre side of ramp texture)
    f_left = bm.faces.new((v_bl0, v_fl0, v_fl1, v_tl))
    for loop, uv in zip(f_left.loops, [(0.04, 0.02), (0.14, 0.02), (0.14, 0.12), (0.08, 0.37)]):
        loop[uv_layer].uv = uv

    f_right = bm.faces.new((v_fr0, v_br0, v_tr, v_fr1))
    for loop, uv in zip(f_right.loops, [(0.16, 0.02), (0.26, 0.02), (0.22, 0.37), (0.16, 0.12)]):
        loop[uv_layer].uv = uv

    # Front toe lip, back face, bottom face
    f_front = bm.faces.new((v_fl0, v_fr0, v_fr1, v_fl1))
    for loop, uv in zip(f_front.loops, [(0.05, 0.01), (0.25, 0.01), (0.25, 0.05), (0.05, 0.05)]):
        loop[uv_layer].uv = uv

    f_back = bm.faces.new((v_br0, v_bl0, v_tl, v_tr))
    for loop, uv in zip(f_back.loops, [(0.06, 0.02), (0.24, 0.02), (0.22, 0.36), (0.08, 0.36)]):
        loop[uv_layer].uv = uv

    f_bot = bm.faces.new((v_bl0, v_br0, v_fr0, v_fl0))
    for loop, uv in zip(f_bot.loops, [(0.06, 0.02), (0.24, 0.02), (0.24, 0.10), (0.06, 0.10)]):
        loop[uv_layer].uv = uv

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    ramp_obj = bpy.data.objects.new("SubwayRamp", mesh)
    bpy.context.collection.objects.link(ramp_obj)
    ramp_obj.data.materials.append(atlas_mat)
    objs = [ramp_obj]

    # Add sleek dark-steel raised curb rails along both sloped edges (iconic Subway Surfers ramp framing!)
    p_l0 = Vector((-hw_bot + 0.03, L, 0.14))
    p_l1 = Vector((-hw_top + 0.03, top_y, H + 0.02))
    for side in (-1.0, 1.0):
        a = Vector((side * (hw_bot - 0.04), L, 0.15))
        b = Vector((side * (hw_top - 0.04), top_y, H + 0.03))
        mid = (a + b) * 0.5
        vec = b - a
        seg_len = vec.length
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=mid)
        rail = bpy.context.active_object
        rail.name = f"RampCurb_{'L' if side < 0 else 'R'}"
        rail.scale = (0.09, seg_len, 0.14)
        # Align local Y along vec
        rot_quat = vec.normalized().to_track_quat('Y', 'Z')
        rail.rotation_mode = 'QUATERNION'
        rail.rotation_quaternion = rot_quat
        rail.data.materials.append(m_rail)
        objs.append(rail)

    # Bright yellow hazard toe-strip at very front of ramp (Y = +5.46) so players immediately spot rampable trains!
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, L - 0.06, 0.13))
    lip = bpy.context.active_object
    lip.name = "RampFrontStripe"
    lip.scale = (hw_bot * 1.92, 0.16, 0.05)
    lip.rotation_euler = (-math.atan2(H - 0.12, L - top_y), 0, 0)
    lip.data.materials.append(m_lip)
    objs.append(lip)

    out_path = os.path.join(OUT_DIR, "train_ramp.glb")
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_animations=False,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_draco_mesh_compression_enable=False,
    )
    print(f"Exported train_ramp.glb ({os.path.getsize(out_path)/1024.0:.1f} KB, exact Z_babylon=-5.50..+0.44)")


def build_normalized_barrier(src_file: str, out_name: str, target_w: float, target_h: float, target_d: float):
    """Import an authentic Subway Surfers obstacle GLB, orient width along X, ground at Z=0, and optimize textures."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC_DIR, src_file))

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = os.path.splitext(out_name)[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Ensure widest horizontal dimension is along X (across the lane)
    mn, mx = world_bbox([obj])
    if (mx.y - mn.y) > (mx.x - mn.x):
        obj.rotation_euler = (0, 0, math.radians(90))
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
        mn, mx = world_bbox([obj])

    sx = target_w / max(0.01, mx.x - mn.x)
    sy = target_d / max(0.01, mx.y - mn.y)
    sz = target_h / max(0.01, mx.z - mn.z)
    obj.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    mn2, mx2 = world_bbox([obj])
    cx = (mn2.x + mx2.x) * 0.5
    cy = (mn2.y + mx2.y) * 0.5
    obj.location = (-cx, -cy, -mn2.z)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    # Downscale oversized textures to fast Web-friendly 512px
    for img in bpy.data.images:
        if img.size[0] > 512 or img.size[1] > 512:
            img.scale(512, 512)
        img.pack()

    out_path = os.path.join(OUT_DIR, out_name)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_animations=False,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_draco_mesh_compression_enable=False,
    )
    print(f"Exported {out_name} ({os.path.getsize(out_path)/1024.0:.1f} KB, W={target_w} H={target_h} D={target_d})")


if __name__ == "__main__":
    build_painted_subway_train("train.glb", variant="orange")
    build_painted_subway_train("train_yellow.glb", variant="yellow")
    build_painted_subway_train("train_blue.glb", variant="blue")
    build_authentic_train_ramp()
    build_normalized_barrier("dl_hurdle.glb", "barrier_low.glb", target_w=2.22, target_h=1.44, target_d=0.48)
    build_normalized_barrier("dl_roadblock.glb", "barrier_jump.glb", target_w=2.20, target_h=1.18, target_d=0.62)
    build_normalized_barrier("dl_cement_roadblock.glb", "barrier_cement.glb", target_w=2.18, target_h=1.18, target_d=0.68)
    print("=== All authentic Subway Surfers trains, ramp, and barriers exported! ===")
