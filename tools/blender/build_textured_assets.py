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
    """Add classic forward-brim dark-navy peaked police cap, gold badges, and thick moustache to Inspector."""
    m_stache = make_mat("Insp_Moustache", "#4a2c18", rough=0.65)
    m_gold = make_mat("Insp_Gold", "#facc15", rough=0.22, metal=0.75)
    m_navy = make_mat("Insp_CapNavy", "#172554", rough=0.45)
    m_visor = make_mat("Insp_CapVisor", "#0f172a", rough=0.25, metal=0.15)

    props = []

    # 1. Classic forward-brim police cap crown covering the sideways cap
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.195, depth=0.13, location=(0.0, 0.005, head_z - 0.085))
    crown = bpy.context.active_object
    crown.name = "Prop_PoliceCrown"
    crown.scale = (1.02, 1.12, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bev = crown.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.025
    bev.segments = 2
    bpy.ops.object.modifier_apply(modifier=bev.name)
    crown.data.materials.append(m_navy)
    crown.data.polygons.foreach_set("use_smooth", [True] * len(crown.data.polygons))
    props.append(attach_bone_prop(arm_obj, "mixamorig:Head", crown))

    # Glossy black front visor pointing forward (-Y)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, -0.21, head_z - 0.145))
    visor = bpy.context.active_object
    visor.name = "Prop_PoliceVisor"
    visor.scale = (0.30, 0.18, 0.024)
    visor.rotation_euler = (math.radians(10), 0, 0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bev2 = visor.modifiers.new("Bevel", "BEVEL")
    bev2.width = 0.01
    bev2.segments = 2
    bpy.ops.object.modifier_apply(modifier=bev2.name)
    visor.data.materials.append(m_visor)
    visor.data.polygons.foreach_set("use_smooth", [True] * len(visor.data.polygons))
    props.append(attach_bone_prop(arm_obj, "mixamorig:Head", visor))

    # Gold cap emblem centered on front crown
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.042, depth=0.02, location=(0.0, -0.215, head_z - 0.08), rotation=(math.radians(90), 0, 0))
    cap_badge = bpy.context.active_object
    cap_badge.name = "Prop_CapBadge"
    cap_badge.data.materials.append(m_gold)
    props.append(attach_bone_prop(arm_obj, "mixamorig:Head", cap_badge))

    # 2. Thick cartoon moustache right under nose (-Y is front!)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=8, radius=0.052, location=(0.0, -0.175, head_z - 0.305))
    stache = bpy.context.active_object
    stache.name = "Prop_Moustache"
    stache.scale = (1.75, 0.55, 0.42)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    stache.data.materials.append(m_stache)
    stache.data.polygons.foreach_set("use_smooth", [True] * len(stache.data.polygons))
    props.append(attach_bone_prop(arm_obj, "mixamorig:Head", stache))

    # 3. Gold police badge on left chest
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.046, depth=0.018, location=(0.11, -0.155, chest_z + 0.06), rotation=(math.radians(90), 0, 0))
    badge = bpy.context.active_object
    badge.name = "Prop_GoldBadge"
    badge.data.materials.append(m_gold)
    props.append(attach_bone_prop(arm_obj, "mixamorig:Spine2", badge))
    return props


def strip_root_motion(act, lock_y=False, clamp_min_y=None):
    """Zero out horizontal X/Z root drift on mixamorig:Hips so every clip plays cleanly in-place."""
    if not hasattr(act, "layers"):
        return
    for layer in act.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for fc in bag.fcurves:
                    if 'pose.bones["mixamorig:Hips"].location' in fc.data_path:
                        if fc.array_index in (0, 2) or (lock_y and fc.array_index == 1):
                            for kp in fc.keyframe_points:
                                kp.co[1] = 0.0
                            fc.update()
                        elif clamp_min_y is not None and fc.array_index == 1:
                            for kp in fc.keyframe_points:
                                if kp.co[1] < clamp_min_y:
                                    kp.co[1] = clamp_min_y
                            fc.update()


def remap_player_nla(arm_obj, is_chaser=False):
    """Map dl_player1's real motion-captured Mixamo Actions to Rail Rush AnimationGroup names."""
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = None
    for t in list(arm_obj.animation_data.nla_tracks):
        arm_obj.animation_data.nla_tracks.remove(t)

    if is_chaser:
        mapping = [
            ("idle", "Idle", False),
            ("run", "Run", False),
            ("lookback", "Caught", False),
        ]
    else:
        mapping = [
            ("idle", "Idle", False),
            ("run", "Run", False),
            ("jump", "Jump", True),
            ("jumpup", "Flip", True),
            ("roll", "Roll", False),
            ("fall", "Hoverboard", True),
            ("fall", "Jetpack", True),
            ("runlookback", "Stumble", False),
            ("die", "Caught", False),
        ]

    for src_name, dst_name, lock_y in mapping:
        src_act = bpy.data.actions.get(src_name)
        if not src_act:
            continue
        act_use = src_act.copy()
        act_use.name = dst_name
        clamp_y = -40.0 if dst_name == "Roll" else None
        strip_root_motion(act_use, lock_y=lock_y, clamp_min_y=clamp_y)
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
    """
    Import hand-painted dl_train.glb, normalize to W=2.15 H=3.30 L=13.50, and build
    100% FLUSH tapered front & back end-caps matching the exact 8-row side/roof silhouette,
    UV-mapped directly onto the hand-painted front cab face inside dl_train_tex.png!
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

    # Exact normalized 8-row tapered cross-section matching dl_train.glb's side walls & curved roof!
    # Each row: (half_x, y_abs, z, u_outer, uv_v)
    # In dl_train_tex.png, the painted front cab face is a TRAPEZOID whose outer left edge slants
    # inward from u=0.428 at bottom (z<=1.134) to u=0.494 at roof top (z=3.300)!
    PROFILE_ROWS = [
        (0.945, 6.578, 0.390, 0.432, 0.008),  # lower chassis skirt
        (0.945, 6.684, 0.740, 0.432, 0.015),  # under-bumper
        (1.054, 6.750, 0.745, 0.428, 0.022),  # bumper lip
        (1.070, 6.684, 0.897, 0.428, 0.060),  # lower green bumper
        (1.075, 6.684, 1.134, 0.428, 0.120),  # green-to-orange beltline
        (0.776, 6.369, 3.030, 0.478, 0.395),  # slanted orange cab wall top (inside painted trapezoid!)
        (0.706, 6.336, 3.206, 0.488, 0.432),  # curved green roof shoulder
        (0.608, 6.328, 3.300, 0.494, 0.450),  # roof top edge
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

    # Flush-mounted headlights on front lower green bumper (y=+6.685, z=0.96) & taillights on rear
    m_headlight = make_mat("Train_Headlight", "#fef08a", rough=0.15, emit_hex="#fde047", emit_strength=2.2)
    m_taillight = make_mat("Train_Taillight", "#f87171", rough=0.20, emit_hex="#ef4444", emit_strength=1.6)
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
    print(f"Exported train.glb ({os.path.getsize(out_path)/1024.0:.1f} KB, flush UV-mapped ends)")


def build_matching_train_ramp():
    """Build industrial loading ramp (W=2.15 H=3.30 L=5.50) matching the green/orange/red Subway Surfers train livery."""
    W, H, L = 2.15, 3.30, 5.50
    bpy.ops.wm.read_factory_settings(use_empty=True)

    m_body = make_mat("Ramp_OrangeRed", "#d94326", rough=0.48)
    m_deck = make_mat("Ramp_Deck", "#475569", rough=0.58, metal=0.20)
    m_yellow = make_mat("Ramp_Yellow", "#facc15", rough=0.38, emit_hex="#fde047", emit_strength=0.18)
    m_green = make_mat("Ramp_Green", "#84b838", rough=0.48)

    mesh = bpy.data.meshes.new("RampWedge")
    bm = bmesh.new()
    hw_bot = W * 0.48
    hw_top = 0.62  # tapers smoothly to match train roof width (0.608m)!
    hl = L * 0.5
    top_y = -hl - 0.44  # extend top edge flush onto the train's slanted roof edge (zero gap!)
    v0 = bm.verts.new((-hw_bot,  hl, 0.0))
    v1 = bm.verts.new(( hw_bot,  hl, 0.0))
    v2 = bm.verts.new(( hw_bot, -hl, 0.0))
    v3 = bm.verts.new((-hw_bot, -hl, 0.0))
    v4 = bm.verts.new((-hw_top, top_y, H))
    v5 = bm.verts.new(( hw_top, top_y, H))
    v6 = bm.verts.new((-hw_bot,  hl, 0.14))
    v7 = bm.verts.new(( hw_bot,  hl, 0.14))
    bm.faces.new((v0, v1, v2, v3))
    bm.faces.new((v3, v2, v5, v4))
    bm.faces.new((v0, v6, v7, v1))
    bm.faces.new((v6, v4, v5, v7))
    bm.faces.new((v0, v3, v4, v6))
    bm.faces.new((v1, v7, v5, v2))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("RampWedge", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(m_body)
    obj.data.materials.append(m_deck)
    for f in obj.data.polygons:
        if f.normal.z > 0.35:
            f.material_index = 1

    objs = [obj]
    slope_angle = math.atan2(H - 0.14, L)
    slope_len = math.hypot(L, H - 0.14)
    # Tapered yellow/green chevron rungs along the slope
    for i in range(6):
        t = (i + 0.5) / 6.0
        ry = hl - t * L
        rz = 0.14 + t * (H - 0.14) + 0.025
        rw = (hw_bot * (1 - t) + hw_top * t) * 1.55
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, ry, rz))
        bar = bpy.context.active_object
        bar.scale = (rw, 0.22, 0.04)
        bar.rotation_euler = (-slope_angle, 0, 0)
        bar.data.materials.append(m_yellow if i % 2 == 0 else m_green)
        objs.append(bar)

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
        export_draco_mesh_compression_enable=False,
    )
    print(f"Exported train_ramp.glb ({os.path.getsize(out_path)/1024.0:.1f} KB, tapered matching livery)")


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
    build_matching_train_ramp()
    print("=== All 7 in-place characters, flush UV-mapped train.glb, and tapered train_ramp.glb exported! ===")
