"""
Rail Rush — Textured Subway-Surfers-Grade 3D Asset Pipeline (Blender 5.3+)
Uses real hand-painted UV-textured, motion-captured cartoon street-runner (dl_player1.glb)
and hand-painted cartoon subway train (dl_train.glb), optimizes embedded textures to crisp
1024px Web-friendly sizes, generates 6 distinct color-graded runner skins + burly uniformed
Subway Inspector with moustache/badge, and closes both ends of the painted subway train
with windshield & glowing headlights.

Run via:
  blender --background --python tools/blender/build_textured_assets.py
"""
import math
import os
import colorsys
import bpy
import bmesh
from mathutils import Vector, Matrix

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


def resize_and_tint_images(cap_target_hsv=None, hoodie_tint_rgb=None, is_inspector=False):
    """Downscale 4K/2K textures to crisp 1024px (512px for normal) and optionally tint outfit colors cleanly."""
    for img in bpy.data.images:
        if img.size[0] == 0 or img.size[1] == 0:
            continue
        name_l = img.name.lower()
        target_sz = 512 if "normal" in name_l else 1024
        if img.size[0] > target_sz or img.size[1] > target_sz:
            img.scale(target_sz, target_sz)

        # Apply smart clothing-only tinting on Boy01_diffuse (preserving skin tones & hand-painted shading!)
        if "diffuse" in name_l and (cap_target_hsv is not None or hoodie_tint_rgb is not None or is_inspector):
            px = list(img.pixels[:])
            n = len(px)
            for i in range(0, n, 4):
                r, g, b, a = px[i], px[i+1], px[i+2], px[i+3]
                h, s, v = colorsys.rgb_to_hsv(r, g, b)

                # Skin tone detection (warm peach: hue 0.02..0.11, sat 0.14..0.52, val > 0.45)
                is_skin = (0.02 <= h <= 0.115 and 0.12 <= s <= 0.50 and v > 0.42)
                if is_skin:
                    continue

                # Bright orange-red cap & cuffs (hue < 0.09 or > 0.92, sat > 0.48)
                is_cap_accent = ((h < 0.095 or h > 0.92) and s > 0.45 and v > 0.25)
                # Light-grey hoodie fabric (low saturation < 0.18, medium-bright val 0.35..0.88)
                is_hoodie = (s < 0.18 and 0.32 <= v <= 0.88)

                if is_inspector:
                    # Turn entire outfit into classic deep navy police uniform!
                    if is_cap_accent:
                        nr, ng, nb = colorsys.hsv_to_rgb(0.61, 0.78, min(1.0, v * 0.72))
                        px[i], px[i+1], px[i+2] = nr, ng, nb
                    elif is_hoodie:
                        nr, ng, nb = colorsys.hsv_to_rgb(0.61, 0.72, v * 0.58)
                        px[i], px[i+1], px[i+2] = nr, ng, nb
                    elif s < 0.25 and v < 0.32:
                        # Dark navy trousers/boots
                        px[i], px[i+1], px[i+2] = r * 0.7, g * 0.82, min(1.0, b * 1.35 + 0.04)
                else:
                    if is_cap_accent and cap_target_hsv is not None:
                        th, ts_mul, tv_mul = cap_target_hsv
                        nr, ng, nb = colorsys.hsv_to_rgb(th, min(1.0, s * ts_mul), min(1.0, v * tv_mul))
                        px[i], px[i+1], px[i+2] = nr, ng, nb
                    elif is_hoodie and hoodie_tint_rgb is not None:
                        tr, tg, tb = hoodie_tint_rgb
                        # Multiply/tint while keeping hand-painted folds & zipper highlights
                        px[i] = min(1.0, r * (0.35 + 0.65 * tr))
                        px[i+1] = min(1.0, g * (0.35 + 0.65 * tg))
                        px[i+2] = min(1.0, b * (0.35 + 0.65 * tb))

            img.pixels[:] = px
            img.update()
        img.pack()


def attach_bone_prop(arm_obj, bone_name, prop_obj):
    bpy.context.view_layer.update()
    world_mat = prop_obj.matrix_world.copy()
    local_mat = arm_obj.matrix_world.inverted() @ world_mat
    prop_obj.data.transform(local_mat)
    prop_obj.matrix_world = arm_obj.matrix_world.copy()
    prop_obj.parent = arm_obj
    prop_obj.matrix_parent_inverse = Matrix.Identity(4)
    prop_obj.location = (0.0, 0.0, 0.0)
    prop_obj.rotation_euler = (0.0, 0.0, 0.0)
    prop_obj.scale = (1.0, 1.0, 1.0)
    vg = prop_obj.vertex_groups.new(name=bone_name)
    vg.add([v.index for v in prop_obj.data.vertices], 1.0, "REPLACE")
    mod = prop_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj
    return prop_obj


def add_inspector_props(arm_obj, head_z, chest_z):
    """Add sculpted brown moustache + gleaming gold badge to Inspector."""
    m_stache = make_mat("Insp_Moustache", "#4a2c18", rough=0.65)
    m_gold = make_mat("Insp_Gold", "#facc15", rough=0.22, metal=0.75)

    # Thick cartoon moustache on face (-Y is front!)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=8, radius=0.055, location=(0.0, -0.145, head_z - 0.30))
    stache = bpy.context.active_object
    stache.name = "Prop_Moustache"
    stache.scale = (1.65, 0.45, 0.42)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    stache.data.materials.append(m_stache)
    stache.data.polygons.foreach_set("use_smooth", [True] * len(stache.data.polygons))
    attach_bone_prop(arm_obj, "mixamorig:Head", stache)

    # Gold police badge on left chest
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.045, depth=0.018, location=(0.09, -0.145, chest_z + 0.05), rotation=(math.radians(90), 0, 0))
    badge = bpy.context.active_object
    badge.name = "Prop_GoldBadge"
    badge.data.materials.append(m_gold)
    attach_bone_prop(arm_obj, "mixamorig:Spine2", badge)
    return [stache, badge]


def remap_player_nla(arm_obj, is_chaser=False):
    """Map dl_player1's real motion-captured Mixamo Actions to Rail Rush AnimationGroup names."""
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = None
    for t in list(arm_obj.animation_data.nla_tracks):
        arm_obj.animation_data.nla_tracks.remove(t)

    if is_chaser:
        mapping = [
            ("idle", "Idle"),
            ("run", "Run"),
            ("lookback", "Caught"),
        ]
    else:
        mapping = [
            ("idle", "Idle"),
            ("run", "Run"),
            ("jump", "Jump"),
            ("jumpup", "Flip"),
            ("roll", "Roll"),
            ("fall", "Hoverboard"),
            ("fall", "Jetpack"),
            ("runlookback", "Stumble"),
            ("die", "Caught"),
        ]

    for src_name, dst_name in mapping:
        src_act = bpy.data.actions.get(src_name)
        if not src_act:
            continue
        act_use = src_act.copy()
        act_use.name = dst_name
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = dst_name
        start = int(round(act_use.frame_range[0]))
        end = int(round(act_use.frame_range[1]))
        if end <= start:
            end = start + 1
        strip = track.strips.new(dst_name, start, act_use)
        strip.name = dst_name
        strip.action_frame_start = start
        strip.action_frame_end = end


def build_character_skin(cfg):
    cid = cfg["id"]
    is_chaser = cfg.get("is_chaser", False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC_DIR, "dl_player1.glb"))

    # Remove stray Icosphere bone helper
    for o in list(bpy.data.objects):
        if o.name.startswith("Icosphere"):
            bpy.data.objects.remove(o, do_unlink=True)

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]

    # Normalize scale (and slightly broader/taller for Inspector)
    mn, mx = world_bbox(meshes)
    raw_h = max(0.01, mx.z - mn.z)
    target_h = cfg.get("height", 1.86)
    s = target_h / raw_h
    sx = s * cfg.get("width_mul", 1.0)
    sy = s * cfg.get("depth_mul", 1.0)
    arm.scale = (arm.scale.x * sx, arm.scale.y * sy, arm.scale.z * s)
    bpy.context.view_layer.update()
    mn2, mx2 = world_bbox(meshes)
    cx = (mn2.x + mx2.x) * 0.5
    cy = (mn2.y + mx2.y) * 0.5
    arm.location = (arm.location.x - cx, arm.location.y - cy, arm.location.z - mn2.z)
    bpy.context.view_layer.update()

    # Optimize & color-grade embedded textures
    resize_and_tint_images(
        cap_target_hsv=cfg.get("cap_hsv"),
        hoodie_tint_rgb=cfg.get("hoodie_rgb"),
        is_inspector=is_chaser,
    )

    extras = []
    if is_chaser:
        mn3, mx3 = world_bbox(meshes)
        extras = add_inspector_props(arm, mx3.z, mn3.z + (mx3.z - mn3.z) * 0.65)

    remap_player_nla(arm, is_chaser=is_chaser)

    out_path = os.path.join(OUT_DIR, f"{cid}.glb")
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for m in meshes + extras:
        m.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_skins=True,
        export_def_bones=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_draco_mesh_compression_enable=False,
    )
    print(f"Exported {cid}.glb ({os.path.getsize(out_path)/1024.0:.1f} KB)")


def build_painted_subway_train():
    """Import hand-painted dl_train.glb, normalize to W=2.15 H=3.30 L=13.50, and close both ends with windshield & headlights."""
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

    # Ensure long axis is Blender Y (Babylon Z)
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

    # Downscale embedded train texture if oversized
    for img in bpy.data.images:
        if img.size[0] > 1024:
            img.scale(1024, 1024)
        img.pack()

    # Build clean front & back metro cab end-caps so the train is 100% solid from every angle!
    m_red = make_mat("Train_EndRed", "#d94326", rough=0.45)
    m_green = make_mat("Train_EndGreen", "#84b838", rough=0.48)
    m_glass = make_mat("Train_Windshield", "#7dd3fc", rough=0.14, metal=0.15, emit_hex="#38bdf8", emit_strength=0.16)
    m_frame = make_mat("Train_Frame", "#1e293b", rough=0.50)
    m_headlight = make_mat("Train_Headlight", "#fef08a", rough=0.15, emit_hex="#fde047", emit_strength=2.4)
    m_taillight = make_mat("Train_Taillight", "#f87171", rough=0.20, emit_hex="#ef4444", emit_strength=1.8)

    extras = [train]
    for end_sign in (1.0, -1.0):
        ey = end_sign * (L * 0.488)
        # Main solid bulkhead
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, ey, H * 0.53))
        cap = bpy.context.active_object
        cap.scale = (W * 0.94, 0.28, H * 0.86)
        cap.data.materials.append(m_red)
        extras.append(cap)

        # Lower green metro stripe matching side livery
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, ey + end_sign * 0.03, H * 0.22))
        stripe = bpy.context.active_object
        stripe.scale = (W * 0.96, 0.26, H * 0.22)
        stripe.data.materials.append(m_green)
        extras.append(stripe)

        # Twin subway cab windshields
        for wx in (-0.48, 0.48):
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(wx, ey + end_sign * 0.14, H * 0.66))
            win_f = bpy.context.active_object
            win_f.scale = (0.76, 0.06, 0.92)
            win_f.data.materials.append(m_frame)
            extras.append(win_f)

            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(wx, ey + end_sign * 0.16, H * 0.66))
            win = bpy.context.active_object
            win.scale = (0.64, 0.05, 0.80)
            win.data.materials.append(m_glass)
            extras.append(win)

        # Glowing headlights (front +Y -> Babylon -Z facing player) / taillights (rear)
        lmat = m_headlight if end_sign > 0 else m_taillight
        for lx in (-0.64, 0.64):
            bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.14, depth=0.10, location=(lx, ey + end_sign * 0.16, 0.96), rotation=(math.radians(90), 0, 0))
            lamp = bpy.context.active_object
            lamp.data.materials.append(lmat)
            extras.append(lamp)

    out_path = os.path.join(OUT_DIR, "train.glb")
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
    print(f"Exported train.glb ({os.path.getsize(out_path)/1024.0:.1f} KB)")


SKINS = [
    # Classic Subway-Surfers look: bright orange-red cap, crisp light-grey/blue hoodie!
    {"id": "kai",  "height": 1.86, "cap_hsv": None,               "hoodie_rgb": (0.85, 0.94, 1.00)},
    {"id": "mia",  "height": 1.80, "cap_hsv": (0.91, 1.05, 1.05), "hoodie_rgb": (1.00, 0.68, 0.88)},
    {"id": "leo",  "height": 1.88, "cap_hsv": (0.37, 1.05, 0.95), "hoodie_rgb": (0.68, 0.98, 0.76)},
    {"id": "hana", "height": 1.80, "cap_hsv": (0.95, 0.85, 1.08), "hoodie_rgb": (1.00, 0.82, 0.90)},
    {"id": "zoe",  "height": 1.82, "cap_hsv": (0.77, 1.05, 1.02), "hoodie_rgb": (0.84, 0.72, 1.00)},
    {"id": "rex",  "height": 1.88, "cap_hsv": (0.55, 1.05, 1.05), "hoodie_rgb": (0.64, 0.92, 1.00)},
    # Burly Deep-Navy Subway Inspector with moustache & gold badge!
    {"id": "chaser", "is_chaser": True, "height": 2.00, "width_mul": 1.20, "depth_mul": 1.16},
]

if __name__ == "__main__":
    for cfg in SKINS:
        build_character_skin(cfg)
    build_painted_subway_train()
    print("=== All hand-painted textured Subway Surfers GLBs exported! ===")
