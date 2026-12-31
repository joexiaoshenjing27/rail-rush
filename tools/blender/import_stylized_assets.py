"""
Rail Rush — Stylized 3D Asset Pipeline (Blender 5.3+)
Imports CC0-1.0 Quaternius sculpted stylized 3D characters, guard dog, and modular train,
applies smooth shading, vibrant Subway-Surfers-inspired streetwear & metro liveries,
adds iconic character accessories (backward cap, backpack, headphones, inspector badge),
transfers artist-keyed Quaternius skeletal animations + athletic runner clips,
normalizes scale/grounding/facing, and exports optimized .glb files to public/models/.

CC0 1.0 Public Domain base meshes by Quaternius (quaternius.com).
Run via:
  blender --background --python tools/blender/import_stylized_assets.py
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Euler, Quaternion, Matrix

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


def make_mat(name: str, hex_col: str, rough=0.58, metal=0.0, emit_hex=None, emit_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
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


def recolor_material(mat, hex_col: str, rough=0.58, metal=0.0, emit_hex=None, emit_strength=0.0):
    if not mat:
        return
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        # Unlink any texture if overriding solid color
        bc = bsdf.inputs["Base Color"]
        for link in list(bc.links):
            mat.node_tree.links.remove(link)
        bc.default_value = hex_to_linear(hex_col)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        if emit_hex and emit_strength > 0:
            if "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = hex_to_linear(emit_hex)
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = emit_strength


def clean_stray_helpers():
    for o in list(bpy.data.objects):
        if o.name.startswith("Icosphere") or (o.type == "MESH" and len(o.data.vertices) < 50 and o.parent is None):
            bpy.data.objects.remove(o, do_unlink=True)


def smooth_all_meshes(meshes):
    for m in meshes:
        if m.type != "MESH":
            continue
        mesh = m.data
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        mesh.update()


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


def get_action_fcurves(act):
    if hasattr(act, "layers") and len(act.layers) > 0:
        fcs = []
        for layer in act.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    fcs.extend(bag.fcurves)
        return fcs
    if hasattr(act, "fcurves"):
        return list(act.fcurves)
    return []


def push_action_to_nla(arm_obj, act, clip_name):
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    act.name = clip_name
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = clip_name
    start = int(round(act.frame_range[0]))
    end = int(round(act.frame_range[1]))
    if end <= start:
        end = start + 1
    strip = track.strips.new(clip_name, start, act)
    strip.name = clip_name
    strip.action_frame_start = start
    strip.action_frame_end = end
    arm_obj.animation_data.action = None


def copy_action_for_armature(src_act, target_arm, clip_name, loc_scale=1.0, is_same_rig=False):
    """Copy fcurves from src_act into a fresh slotted Action bound to target_arm."""
    new_act = bpy.data.actions.new(name=clip_name)
    if not target_arm.animation_data:
        target_arm.animation_data_create()
    target_arm.animation_data.action = new_act

    # Create slot/layer/strip/channelbag for Blender 5.x
    slot = new_act.slots.new(id_type="OBJECT", name=target_arm.name)
    target_arm.animation_data.action_slot = slot
    layer = new_act.layers.new(name="Layer")
    strip = layer.strips.new(type="KEYFRAME")
    bag = strip.channelbag(slot, ensure=True)

    valid_bones = set(target_arm.pose.bones.keys())
    src_fcs = get_action_fcurves(src_act)

    # Track created (data_path, index) to avoid duplicates
    seen = set()
    for fc in src_fcs:
        dp = fc.data_path
        if not dp.startswith('pose.bones["'):
            continue
        bname = dp.split('pose.bones["', 1)[1].split('"]', 1)[0]
        prop = dp.split('"].', 1)[1]

        # Skip scale tracks (prevents distortion across rigs)
        if prop == "scale":
            continue

        target_bone = bname
        if not is_same_rig and bname == "Body" and "Hips" in valid_bones:
            target_bone = "Hips"
        if target_bone not in valid_bones:
            continue

        new_dp = f'pose.bones["{target_bone}"].{prop}'
        key = (new_dp, fc.array_index)
        if key in seen:
            continue
        seen.add(key)

        new_fc = bag.fcurves.new(data_path=new_dp, index=fc.array_index)
        kfs = fc.keyframe_points
        new_fc.keyframe_points.add(len(kfs))
        for i, kp in enumerate(kfs):
            x, y = kp.co[0], kp.co[1]
            if prop == "location":
                # Keep subtle vertical bob (Y in bone space for Quaternius), suppress horizontal drift
                if fc.array_index in (0, 2):
                    y = 0.0
                else:
                    y = y * loc_scale
            new_fc.keyframe_points[i].co = (x, y)
            new_fc.keyframe_points[i].interpolation = "LINEAR"
        new_fc.update()

    target_arm.animation_data.action = None
    return new_act


def create_pose_clip(arm_obj, clip_name, keyframes_by_frame):
    """Create a clean cyclic/single pose Action using pose bone Euler/Quat deltas in Blender 5.x."""
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    act = bpy.data.actions.new(name=clip_name)
    arm_obj.animation_data.action = act
    slot = act.slots.new(id_type="OBJECT", name=arm_obj.name)
    arm_obj.animation_data.action_slot = slot
    layer = act.layers.new(name="Layer")
    strip = layer.strips.new(type="KEYFRAME")
    bag = strip.channelbag(slot, ensure=True)

    # Collect all bone channels needed
    channels = {}  # (bname, prop, idx) -> [(frame, val)]
    valid_bones = set(arm_obj.pose.bones.keys())

    for frame, bone_map in sorted(keyframes_by_frame.items()):
        for bname, vals in bone_map.items():
            if bname not in valid_bones:
                continue
            if "rot" in vals:
                ex, ey, ez = [math.radians(a) for a in vals["rot"]]
                q = Euler((ex, ey, ez), "XYZ").to_quaternion()
                for idx in range(4):
                    channels.setdefault((bname, "rotation_quaternion", idx), []).append((frame, q[idx]))
            if "loc" in vals:
                lx, ly, lz = vals["loc"]
                for idx, v in enumerate((lx, ly, lz)):
                    channels.setdefault((bname, "location", idx), []).append((frame, v))

    for (bname, prop, idx), pts in channels.items():
        dp = f'pose.bones["{bname}"].{prop}'
        fc = bag.fcurves.new(data_path=dp, index=idx)
        fc.keyframe_points.add(len(pts))
        for i, (f, v) in enumerate(pts):
            fc.keyframe_points[i].co = (f, v)
            fc.keyframe_points[i].interpolation = "BEZIER"
        fc.update()

    arm_obj.animation_data.action = None
    push_action_to_nla(arm_obj, act, clip_name)


def add_athletic_clips(arm_obj, is_cyber=False):
    """Add crisp Subway-Surfers athletic Jump, Flip, Hoverboard, and Jetpack NLA clips."""
    hips = "Body" if is_cyber and "Body" in arm_obj.pose.bones else "Hips"
    # Note: In Quaternius CharacterArmature rest pose:
    # Arms extend out along +/-X in T-pose, so rotating UpperArm.L around Z/Y brings arms down!
    # Let's use clean natural angles tested against Quaternius T-pose:
    # UpperArm.L/R: rot Z = +/-55 deg drops arms down, rot X tilts forward/back.

    # 0. Idle: relaxed street-runner swagger stance using verified Quaternius local bone axes
    # (UpperArm X = -76 deg lowers arms naturally down to sides; LowerArm X = -28 deg bends elbows)
    create_pose_clip(arm_obj, "Idle", {
        0: {
            hips: {"rot": (0, 6, 0)},
            "Torso": {"rot": (3, -4, 0)},
            "Head": {"rot": (-2, -2, 0)},
            "Shoulder.L": {"rot": (-8, 0, 0)},
            "UpperArm.L": {"rot": (-78, 0, -10)},
            "LowerArm.L": {"rot": (-28, 12, -10)},
            "Shoulder.R": {"rot": (-8, 0, 0)},
            "UpperArm.R": {"rot": (-78, 0, 10)},
            "LowerArm.R": {"rot": (-28, -12, 10)},
            "UpperLeg.L": {"rot": (0, 0, -6)},
            "LowerLeg.L": {"rot": (10, 0, 0)},
            "UpperLeg.R": {"rot": (0, 0, 6)},
            "LowerLeg.R": {"rot": (6, 0, 0)},
        },
        15: {
            hips: {"rot": (2, -6, 0)},
            "Torso": {"rot": (6, 4, 0)},
            "Head": {"rot": (2, 2, 0)},
            "Shoulder.L": {"rot": (-8, 0, 0)},
            "UpperArm.L": {"rot": (-74, 0, -6)},
            "LowerArm.L": {"rot": (-34, 14, -12)},
            "Shoulder.R": {"rot": (-8, 0, 0)},
            "UpperArm.R": {"rot": (-74, 0, 6)},
            "LowerArm.R": {"rot": (-34, -14, 12)},
            "UpperLeg.L": {"rot": (0, 0, 4)},
            "LowerLeg.L": {"rot": (6, 0, 0)},
            "UpperLeg.R": {"rot": (0, 0, -6)},
            "LowerLeg.R": {"rot": (10, 0, 0)},
        },
        30: {
            hips: {"rot": (0, 6, 0)},
            "Torso": {"rot": (3, -4, 0)},
            "Head": {"rot": (-2, -2, 0)},
            "Shoulder.L": {"rot": (-8, 0, 0)},
            "UpperArm.L": {"rot": (-78, 0, -10)},
            "LowerArm.L": {"rot": (-28, 12, -10)},
            "Shoulder.R": {"rot": (-8, 0, 0)},
            "UpperArm.R": {"rot": (-78, 0, 10)},
            "LowerArm.R": {"rot": (-28, -12, 10)},
            "UpperLeg.L": {"rot": (0, 0, -6)},
            "LowerLeg.L": {"rot": (10, 0, 0)},
            "UpperLeg.R": {"rot": (0, 0, 6)},
            "LowerLeg.R": {"rot": (6, 0, 0)},
        },
    })

    # 1. Jump: energetic mid-air athletic tuck
    create_pose_clip(arm_obj, "Jump", {
        0: {
            hips: {"rot": (10, 0, 0)},
            "Torso": {"rot": (12, 0, 0)},
            "UpperLeg.L": {"rot": (0, 0, -62)},
            "LowerLeg.L": {"rot": (78, 0, 0)},
            "UpperLeg.R": {"rot": (0, 0, 24)},
            "LowerLeg.R": {"rot": (42, 0, 0)},
            "UpperArm.L": {"rot": (-25, 0, -32)},
            "LowerArm.L": {"rot": (-45, 0, 0)},
            "UpperArm.R": {"rot": (-35, 0, 28)},
            "LowerArm.R": {"rot": (-50, 0, 0)},
        },
        14: {
            hips: {"rot": (14, 0, 0)},
            "Torso": {"rot": (16, 0, 0)},
            "UpperLeg.L": {"rot": (0, 0, -72)},
            "LowerLeg.L": {"rot": (88, 0, 0)},
            "UpperLeg.R": {"rot": (0, 0, 32)},
            "LowerLeg.R": {"rot": (52, 0, 0)},
            "UpperArm.L": {"rot": (-18, 0, -38)},
            "LowerArm.L": {"rot": (-55, 0, 0)},
            "UpperArm.R": {"rot": (-28, 0, 34)},
            "LowerArm.R": {"rot": (-55, 0, 0)},
        },
        24: {
            hips: {"rot": (10, 0, 0)},
            "Torso": {"rot": (12, 0, 0)},
            "UpperLeg.L": {"rot": (0, 0, -50)},
            "LowerLeg.L": {"rot": (65, 0, 0)},
            "UpperLeg.R": {"rot": (0, 0, 18)},
            "LowerLeg.R": {"rot": (34, 0, 0)},
            "UpperArm.L": {"rot": (-30, 0, -25)},
            "LowerArm.L": {"rot": (-40, 0, 0)},
            "UpperArm.R": {"rot": (-38, 0, 22)},
            "LowerArm.R": {"rot": (-45, 0, 0)},
        },
    })

    # 2. Flip: Super Sneakers 360-degree tucked front somersault
    create_pose_clip(arm_obj, "Flip", {
        0: {
            hips: {"rot": (0, 0, 0)},
            "Torso": {"rot": (35, 0, 0)},
            "UpperLeg.L": {"rot": (0, 0, -85)},
            "LowerLeg.L": {"rot": (105, 0, 0)},
            "UpperLeg.R": {"rot": (0, 0, -85)},
            "LowerLeg.R": {"rot": (105, 0, 0)},
            "UpperArm.L": {"rot": (-58, 0, -25)},
            "UpperArm.R": {"rot": (-58, 0, 25)},
        },
        6: {hips: {"rot": (120, 0, 0)}},
        12: {hips: {"rot": (240, 0, 0)}},
        18: {
            hips: {"rot": (360, 0, 0)},
            "Torso": {"rot": (15, 0, 0)},
            "UpperLeg.L": {"rot": (0, 0, -35)},
            "LowerLeg.L": {"rot": (45, 0, 0)},
            "UpperLeg.R": {"rot": (0, 0, -25)},
            "LowerLeg.R": {"rot": (35, 0, 0)},
            "UpperArm.L": {"rot": (-48, 0, -15)},
            "UpperArm.R": {"rot": (-48, 0, 15)},
        },
    })

    # 3. Hoverboard: cool sideways skater carving stance
    create_pose_clip(arm_obj, "Hoverboard", {
        0: {
            hips: {"rot": (8, 38, 0)},
            "Torso": {"rot": (10, -24, 0)},
            "Head": {"rot": (-6, -14, 0)},
            "UpperLeg.L": {"rot": (0, 0, -26)},
            "LowerLeg.L": {"rot": (40, 0, 0)},
            "UpperLeg.R": {"rot": (0, 0, 18)},
            "LowerLeg.R": {"rot": (32, 0, 0)},
            "UpperArm.L": {"rot": (-32, 0, -12)},
            "LowerArm.L": {"rot": (-24, 0, 0)},
            "UpperArm.R": {"rot": (-32, 0, 12)},
            "LowerArm.R": {"rot": (-24, 0, 0)},
        },
        12: {
            hips: {"rot": (11, 44, -4)},
            "Torso": {"rot": (12, -28, 4)},
            "Head": {"rot": (-6, -16, 0)},
            "UpperLeg.L": {"rot": (0, 0, -30)},
            "LowerLeg.L": {"rot": (46, 0, 0)},
            "UpperLeg.R": {"rot": (0, 0, 22)},
            "LowerLeg.R": {"rot": (36, 0, 0)},
            "UpperArm.L": {"rot": (-26, 0, -16)},
            "LowerArm.L": {"rot": (-30, 0, 0)},
            "UpperArm.R": {"rot": (-26, 0, 16)},
            "LowerArm.R": {"rot": (-30, 0, 0)},
        },
        24: {
            hips: {"rot": (8, 38, 0)},
            "Torso": {"rot": (10, -24, 0)},
            "Head": {"rot": (-6, -14, 0)},
            "UpperLeg.L": {"rot": (0, 0, -26)},
            "LowerLeg.L": {"rot": (40, 0, 0)},
            "UpperLeg.R": {"rot": (0, 0, 18)},
            "LowerLeg.R": {"rot": (32, 0, 0)},
            "UpperArm.L": {"rot": (-32, 0, -12)},
            "LowerArm.L": {"rot": (-24, 0, 0)},
            "UpperArm.R": {"rot": (-32, 0, 12)},
            "LowerArm.R": {"rot": (-24, 0, 0)},
        },
    })

    # 4. Jetpack: heroic forward flight pose
    create_pose_clip(arm_obj, "Jetpack", {
        0: {
            hips: {"rot": (34, 0, 0)},
            "Torso": {"rot": (-14, 0, 0)},
            "Head": {"rot": (-24, 0, 0)},
            "UpperLeg.L": {"rot": (0, 0, 16)},
            "LowerLeg.L": {"rot": (28, 0, 0)},
            "UpperLeg.R": {"rot": (0, 0, 24)},
            "LowerLeg.R": {"rot": (38, 0, 0)},
            "UpperArm.L": {"rot": (-58, 0, 24)},
            "LowerArm.L": {"rot": (-22, 0, 0)},
            "UpperArm.R": {"rot": (-58, 0, -24)},
            "LowerArm.R": {"rot": (-22, 0, 0)},
        },
        12: {
            hips: {"rot": (38, 0, 0)},
            "Torso": {"rot": (-16, 0, 0)},
            "Head": {"rot": (-26, 0, 0)},
            "UpperLeg.L": {"rot": (0, 0, 24)},
            "LowerLeg.L": {"rot": (38, 0, 0)},
            "UpperLeg.R": {"rot": (0, 0, 16)},
            "LowerLeg.R": {"rot": (28, 0, 0)},
            "UpperArm.L": {"rot": (-54, 0, 28)},
            "LowerArm.L": {"rot": (-26, 0, 0)},
            "UpperArm.R": {"rot": (-54, 0, -28)},
            "LowerArm.R": {"rot": (-26, 0, 0)},
        },
        24: {
            hips: {"rot": (34, 0, 0)},
            "Torso": {"rot": (-14, 0, 0)},
            "Head": {"rot": (-24, 0, 0)},
            "UpperLeg.L": {"rot": (0, 0, 16)},
            "LowerLeg.L": {"rot": (28, 0, 0)},
            "UpperLeg.R": {"rot": (0, 0, 24)},
            "LowerLeg.R": {"rot": (38, 0, 0)},
            "UpperArm.L": {"rot": (-58, 0, 24)},
            "LowerArm.L": {"rot": (-22, 0, 0)},
            "UpperArm.R": {"rot": (-58, 0, -24)},
            "LowerArm.R": {"rot": (-22, 0, 0)},
        },
    })


def attach_bone_prop(arm_obj, bone_name, prop_obj):
    """Skin a sculpted prop mesh rigidly to a bone on arm_obj, preserving exact world-space scale."""
    bpy.context.view_layer.update()
    world_mat = prop_obj.matrix_world.copy()
    # Transform prop vertices into arm_obj's local space so arm.scale (~99x) never blows up the prop!
    inv_arm = arm_obj.matrix_world.inverted()
    local_mat = inv_arm @ world_mat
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


def add_snapback_cap(arm_obj, head_top_z, head_center_y, cap_hex="#ef4444", brim_hex="#facc15"):
    """Add a sculpted backward Subway-Surfers snapback cap rigidly skinned to Head."""
    m_cap = make_mat("Cap_Main", cap_hex, rough=0.52)
    m_brim = make_mat("Cap_Brim", brim_hex, rough=0.48)

    # Dome (snug fit on top of sculpted hair)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=0.132, location=(0.0, head_center_y + 0.008, head_top_z - 0.112))
    dome = bpy.context.active_object
    dome.name = "Prop_CapDome"
    bm = bmesh.new()
    bm.from_mesh(dome.data)
    for v in bm.verts:
        if v.co.z < -0.015:
            v.co.z = -0.015
        v.co.y *= 1.10
        v.co.x *= 1.00
        v.co.z *= 0.85
    bm.to_mesh(dome.data)
    bm.free()
    dome.data.materials.append(m_cap)
    dome.data.polygons.foreach_set("use_smooth", [True] * len(dome.data.polygons))
    attach_bone_prop(arm_obj, "Head", dome)

    # Backward brim (+Y is back in Blender since character faces -Y)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, head_center_y + 0.152, head_top_z - 0.125))
    brim = bpy.context.active_object
    brim.name = "Prop_CapBrim"
    brim.scale = (0.19, 0.16, 0.024)
    brim.rotation_euler = (math.radians(-8), 0, 0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bev = brim.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.01
    bev.segments = 2
    bpy.ops.object.modifier_apply(modifier=bev.name)
    brim.data.materials.append(m_brim)
    brim.data.polygons.foreach_set("use_smooth", [True] * len(brim.data.polygons))
    attach_bone_prop(arm_obj, "Head", brim)
    return [dome, brim]


def add_street_backpack(arm_obj, chest_z, pack_hex="#dc2626", trim_hex="#facc15"):
    """Add a sleek beveled street backpack on the character's back (+Y), skinned to Chest."""
    m_pack = make_mat("Pack_Main", pack_hex, rough=0.55)
    m_trim = make_mat("Pack_Trim", trim_hex, rough=0.45)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.19, chest_z - 0.04))
    pack = bpy.context.active_object
    pack.name = "Prop_Backpack"
    pack.scale = (0.28, 0.16, 0.36)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bev = pack.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.038
    bev.segments = 3
    bpy.ops.object.modifier_apply(modifier=bev.name)
    pack.data.materials.append(m_pack)
    pack.data.polygons.foreach_set("use_smooth", [True] * len(pack.data.polygons))
    attach_bone_prop(arm_obj, "Chest", pack)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.27, chest_z - 0.11))
    pkt = bpy.context.active_object
    pkt.name = "Prop_PackPocket"
    pkt.scale = (0.20, 0.06, 0.14)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bev2 = pkt.modifiers.new("Bevel", "BEVEL")
    bev2.width = 0.02
    bev2.segments = 2
    bpy.ops.object.modifier_apply(modifier=bev2.name)
    pkt.data.materials.append(m_trim)
    pkt.data.polygons.foreach_set("use_smooth", [True] * len(pkt.data.polygons))
    attach_bone_prop(arm_obj, "Chest", pkt)
    return [pack, pkt]


def add_inspector_badge(arm_obj, head_top_z, chest_z):
    """Add a gleaming gold inspector badge on chest & cap."""
    m_gold = make_mat("Inspector_Gold", "#facc15", rough=0.25, metal=0.75)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.042, depth=0.016, location=(0.08, -0.155, chest_z + 0.05), rotation=(math.radians(90), 0, 0))
    badge = bpy.context.active_object
    badge.name = "Prop_ChestBadge"
    badge.data.materials.append(m_gold)
    attach_bone_prop(arm_obj, "Chest", badge)

    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.036, depth=0.018, location=(0.0, -0.155, head_top_z - 0.05), rotation=(math.radians(82), 0, 0))
    cap_badge = bpy.context.active_object
    cap_badge.name = "Prop_CapBadge"
    cap_badge.data.materials.append(m_gold)
    attach_bone_prop(arm_obj, "Head", cap_badge)
    return [badge, cap_badge]


def build_humanoid(cfg):
    """Build one normalized, animated, recolored stylized humanoid GLB."""
    cid = cfg["id"]
    src_file = os.path.join(SRC_DIR, cfg["src"])
    is_cyber = cfg.get("is_cyber", False)
    target_h = cfg.get("height", 1.85)

    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Import animation donor (cyber_char.glb) if not cyber itself
    donor_actions = {}
    if not is_cyber:
        bpy.ops.import_scene.gltf(filepath=os.path.join(SRC_DIR, "cyber_char.glb"))
        donor_objs = list(bpy.data.objects)
        for act in list(bpy.data.actions):
            act.use_fake_user = True
            donor_actions[act.name] = act
        for o in donor_objs:
            bpy.data.objects.remove(o, do_unlink=True)

    # 2. Import target character mesh & armature
    bpy.ops.import_scene.gltf(filepath=src_file)
    clean_stray_helpers()

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    smooth_all_meshes(meshes)

    # 3. Normalize height so character stands cleanly at Z=0 with exact target_h
    mn, mx = world_bbox(meshes)
    raw_h = max(0.01, mx.z - mn.z)
    scale_factor = target_h / raw_h
    arm.scale = (arm.scale.x * scale_factor, arm.scale.y * scale_factor, arm.scale.z * scale_factor)
    bpy.context.view_layer.update()
    mn2, mx2 = world_bbox(meshes)
    cx = (mn2.x + mx2.x) * 0.5
    cy = (mn2.y + mx2.y) * 0.5
    arm.location = (arm.location.x - cx, arm.location.y - cy, arm.location.z - mn2.z)
    bpy.context.view_layer.update()

    # 4. Recolor materials into vibrant Subway Surfers palette
    mat_overrides = cfg.get("materials", {})
    for m in meshes:
        for mat in m.data.materials:
            if not mat:
                continue
            base_name = mat.name.split(".")[0]
            if mat.name in mat_overrides:
                spec = mat_overrides[mat.name]
            elif base_name in mat_overrides:
                spec = mat_overrides[base_name]
            else:
                continue
            if isinstance(spec, str):
                recolor_material(mat, spec)
            else:
                recolor_material(mat, *spec)

    # 5. Add sculpted Subway-Surfers props (skinned to Head / Chest)
    mn3, mx3 = world_bbox(meshes)
    head_top_z = mx3.z
    chest_z = mn3.z + (mx3.z - mn3.z) * 0.67
    extra_props = []
    if cfg.get("cap"):
        extra_props += add_snapback_cap(arm, head_top_z, 0.0, *cfg["cap"])
    if cfg.get("backpack"):
        extra_props += add_street_backpack(arm, chest_z, *cfg["backpack"])
    if cfg.get("inspector_badge"):
        extra_props += add_inspector_badge(arm, head_top_z, chest_z)

    # 6. Clear existing NLA tracks and transfer / build clean NLA animations
    if arm.animation_data:
        arm.animation_data.action = None
        for t in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(t)

    if is_cyber:
        clip_map = {
            "CharacterArmature|Run": "Run",
            "CharacterArmature|Roll": "Roll",
            "CharacterArmature|HitRecieve": "Stumble",
            "CharacterArmature|Death": "Caught",
        }
        for src_name, dst_name in clip_map.items():
            if src_name in bpy.data.actions:
                act_copy = copy_action_for_armature(bpy.data.actions[src_name], arm, dst_name, loc_scale=1.0, is_same_rig=True)
                push_action_to_nla(arm, act_copy, dst_name)
    else:
        if cfg.get("is_chaser"):
            clip_map = {
                "CharacterArmature|Run": "Run",
                "CharacterArmature|Punch_Right": "Caught",
            }
        else:
            clip_map = {
                "CharacterArmature|Run": "Run",
                "CharacterArmature|Roll": "Roll",
                "CharacterArmature|HitRecieve": "Stumble",
                "CharacterArmature|Death": "Caught",
            }
        for src_name, dst_name in clip_map.items():
            if src_name in donor_actions:
                act_copy = copy_action_for_armature(donor_actions[src_name], arm, dst_name, loc_scale=1.15, is_same_rig=False)
                push_action_to_nla(arm, act_copy, dst_name)

    if cfg.get("is_chaser"):
        # Add relaxed authoritative Idle stance for the Inspector
        create_pose_clip(arm, "Idle", {
            0: {
                "Hips": {"rot": (0, -5, 0)},
                "Torso": {"rot": (4, 4, 0)},
                "Shoulder.L": {"rot": (-8, 0, 0)},
                "UpperArm.L": {"rot": (-78, 0, -10)},
                "LowerArm.L": {"rot": (-30, 12, -10)},
                "Shoulder.R": {"rot": (-8, 0, 0)},
                "UpperArm.R": {"rot": (-78, 0, 10)},
                "LowerArm.R": {"rot": (-30, -12, 10)},
                "UpperLeg.L": {"rot": (0, 0, -4)},
                "LowerLeg.L": {"rot": (6, 0, 0)},
                "UpperLeg.R": {"rot": (0, 0, 4)},
                "LowerLeg.R": {"rot": (6, 0, 0)},
            },
            15: {
                "Hips": {"rot": (2, 5, 0)},
                "Torso": {"rot": (6, -4, 0)},
                "Shoulder.L": {"rot": (-8, 0, 0)},
                "UpperArm.L": {"rot": (-74, 0, -6)},
                "LowerArm.L": {"rot": (-36, 14, -12)},
                "Shoulder.R": {"rot": (-8, 0, 0)},
                "UpperArm.R": {"rot": (-74, 0, 6)},
                "LowerArm.R": {"rot": (-36, -14, 12)},
                "UpperLeg.L": {"rot": (0, 0, 4)},
                "LowerLeg.L": {"rot": (6, 0, 0)},
                "UpperLeg.R": {"rot": (0, 0, -4)},
                "LowerLeg.R": {"rot": (6, 0, 0)},
            },
            30: {
                "Hips": {"rot": (0, -5, 0)},
                "Torso": {"rot": (4, 4, 0)},
                "Shoulder.L": {"rot": (-8, 0, 0)},
                "UpperArm.L": {"rot": (-78, 0, -10)},
                "LowerArm.L": {"rot": (-30, 12, -10)},
                "Shoulder.R": {"rot": (-8, 0, 0)},
                "UpperArm.R": {"rot": (-78, 0, 10)},
                "LowerArm.R": {"rot": (-30, -12, 10)},
                "UpperLeg.L": {"rot": (0, 0, -4)},
                "LowerLeg.L": {"rot": (6, 0, 0)},
                "UpperLeg.R": {"rot": (0, 0, 4)},
                "LowerLeg.R": {"rot": (6, 0, 0)},
            },
        })
    else:
        add_athletic_clips(arm, is_cyber=is_cyber)

    # 7. Export GLB
    out_path = os.path.join(OUT_DIR, f"{cid}.glb")
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for m in meshes + extra_props:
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
        export_draco_mesh_compression_enable=False,
    )
    sz = os.path.getsize(out_path) / 1024.0
    print(f"Exported {cid}.glb ({sz:.1f} KB, h={mx3.z-mn3.z:.2f}m)")


def build_guard_dog():
    """Export animated CC0 Quaternius Shiba Inu guard dog as drone.glb with Idle + Run (Gallop)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC_DIR, "dog_shiba.glb"))
    clean_stray_helpers()

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    smooth_all_meshes(meshes)

    # Scale to ~0.72m tall guard dog, paws at Z=0
    mn, mx = world_bbox(meshes)
    s = 0.72 / max(0.01, mx.z - mn.z)
    arm.scale = (arm.scale.x * s, arm.scale.y * s, arm.scale.z * s)
    bpy.context.view_layer.update()
    mn2, mx2 = world_bbox(meshes)
    cx = (mn2.x + mx2.x) * 0.5
    cy = (mn2.y + mx2.y) * 0.5
    arm.location = (arm.location.x - cx, arm.location.y - cy, arm.location.z - mn2.z)
    bpy.context.view_layer.update()

    # Vibrant warm golden-brown guard dog coat
    dog_mats = {
        "Main": "#d97706",
        "Main_Light": "#fef3c7",
        "Black": "#1e293b",
        "Eyes_Black": "#0f172a",
        "Eyes_Pupil": "#0f172a",
        "Eyes_White": "#ffffff",
    }
    for m in meshes:
        for mat in m.data.materials:
            if mat and mat.name.split(".")[0] in dog_mats:
                recolor_material(mat, dog_mats[mat.name.split(".")[0]])

    # Keep only Idle & Gallop (-> Run) as clean NLA tracks
    if arm.animation_data:
        arm.animation_data.action = None
        for t in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(t)

    keep_map = {
        "AnimalArmature|Idle": "Idle",
        "AnimalArmature|Gallop": "Run",
    }
    for src_name, dst_name in keep_map.items():
        if src_name in bpy.data.actions:
            act = bpy.data.actions[src_name]
            push_action_to_nla(arm, act, dst_name)

    out_path = os.path.join(OUT_DIR, "drone.glb")
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for m in meshes:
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
        export_draco_mesh_compression_enable=False,
    )
    sz = os.path.getsize(out_path) / 1024.0
    print(f"Exported drone.glb ({sz:.1f} KB, animated guard dog)")


def build_subway_train():
    """Import Quaternius CC0 CargoTrain_Front (9,406 tris), normalize to W=2.15 H=3.30 L=13.50, paint Subway Surfers livery."""
    W, H, L = 2.15, 3.30, 13.50
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC_DIR, "mt_cargo_front.glb"))
    clean_stray_helpers()

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    # Join into one clean mesh so transforms apply cleanly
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

    # Rotate +90 deg around Z so length runs along Blender Y (Babylon Z) and front nose faces +Y (Babylon -Z, toward player!)
    train.rotation_euler = (0, 0, math.radians(-90))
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

    # Recolor to vibrant Subway Surfers Cobalt Blue + Crimson Stripe + Silver Roof + Dark Tinted Windows
    train_mats = {
        "Main": ("#1d4ed8", 0.45, 0.15),          # Vibrant Subway Cobalt Blue
        "DarkMain": ("#ef4444", 0.42, 0.10),      # Iconic Crimson Red Stripe
        "Grey": ("#cbd5e1", 0.48, 0.25),          # Clean Metallic Silver Roof/Trim
        "DarkGrey": ("#1e293b", 0.65, 0.20),      # Dark Bogies & Undercarriage
        "Black": ("#0f172a", 0.55, 0.15),         # Door Frames & Rubber Seals
        "Windows": ("#1e293b", 0.15, 0.20),       # Glossy Tinted Cab Windows
        "Glass": ("#38bdf8", 0.12, 0.10, "#38bdf8", 0.18),  # Bright Sky-Tinted Glass
        "Ventilation": ("#475569", 0.55, 0.30),   # Roof & Side Vents
    }
    for mat in train.data.materials:
        if not mat:
            continue
        k = mat.name.split(".")[0]
        if k in train_mats:
            recolor_material(mat, *train_mats[k])

    # Add two bright glowing yellow headlights on both ends so oncoming trains pop from afar!
    m_headlight = make_mat("Train_Headlight", "#fef08a", rough=0.15, emit_hex="#fde047", emit_strength=2.5)
    m_taillight = make_mat("Train_Taillight", "#f87171", rough=0.20, emit_hex="#ef4444", emit_strength=1.8)
    extras = [train]
    for side in (-0.64, 0.64):
        bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.14, depth=0.10, location=(side, L * 0.495, 1.05), rotation=(math.radians(90), 0, 0))
        hl = bpy.context.active_object
        hl.data.materials.append(m_headlight)
        extras.append(hl)

        bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.12, depth=0.10, location=(side, -L * 0.495, 1.05), rotation=(math.radians(90), 0, 0))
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
        export_draco_mesh_compression_enable=False,
    )
    print(f"Exported train.glb ({os.path.getsize(out_path)/1024.0:.1f} KB)")


def build_train_ramp():
    """Build a crisp industrial subway loading ramp (W=2.15 H=3.30 L=5.50) matching the cobalt/yellow livery."""
    W, H, L = 2.15, 3.30, 5.50
    bpy.ops.wm.read_factory_settings(use_empty=True)

    m_body = make_mat("Ramp_Cobalt", "#1d4ed8", rough=0.48, metal=0.15)
    m_deck = make_mat("Ramp_Deck", "#475569", rough=0.58, metal=0.25)
    m_yellow = make_mat("Ramp_Yellow", "#facc15", rough=0.40, emit_hex="#fde047", emit_strength=0.18)
    m_dark = make_mat("Ramp_Dark", "#1e293b", rough=0.60)

    # Wedge body: in Blender, +Y is player-approach (low end y=+L/2, z=0) -> -Y is train roof end (y=-L/2, z=H)
    # Wait: let's match existing ramp orientation! In Babylon, player runs +Z, ramp starts low at -Z and climbs to +Z.
    # glTF export maps Blender -Y -> Babylon +Z, and Blender +Y -> Babylon -Z!
    # So low end (z=0) is at Blender +Y (+L/2), and high end (z=H) is at Blender -Y (-L/2)!
    mesh = bpy.data.meshes.new("RampWedge")
    bm = bmesh.new()
    hw = W * 0.48
    hl = L * 0.5
    v0 = bm.verts.new((-hw,  hl, 0.0))
    v1 = bm.verts.new(( hw,  hl, 0.0))
    v2 = bm.verts.new(( hw, -hl, 0.0))
    v3 = bm.verts.new((-hw, -hl, 0.0))
    v4 = bm.verts.new((-hw, -hl, H))
    v5 = bm.verts.new(( hw, -hl, H))
    v6 = bm.verts.new((-hw,  hl, 0.14))
    v7 = bm.verts.new(( hw,  hl, 0.14))
    bm.faces.new((v0, v1, v2, v3))  # bottom
    bm.faces.new((v3, v2, v5, v4))  # back vertical
    bm.faces.new((v0, v6, v7, v1))  # front lip
    bm.faces.new((v6, v4, v5, v7))  # sloped top deck
    bm.faces.new((v0, v3, v4, v6))  # left side
    bm.faces.new((v1, v7, v5, v2))  # right side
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
    # Yellow guide rails + glowing chevron rungs along the slope
    slope_angle = math.atan2(H - 0.14, L)
    slope_len = math.hypot(L, H - 0.14)
    for sx in (-hw + 0.07, hw - 0.07):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(sx, 0.0, (H + 0.14) * 0.5 + 0.09))
        rail = bpy.context.active_object
        rail.scale = (0.12, slope_len, 0.16)
        rail.rotation_euler = (-slope_angle, 0, 0)
        rail.data.materials.append(m_yellow)
        objs.append(rail)

    for i in range(6):
        t = (i + 0.5) / 6.0
        ry = hl - t * L
        rz = 0.14 + t * (H - 0.14) + 0.02
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, ry, rz))
        bar = bpy.context.active_object
        bar.scale = (W * 0.72, 0.22, 0.04)
        bar.rotation_euler = (-slope_angle, 0, 0)
        bar.data.materials.append(m_yellow if i % 2 == 0 else m_dark)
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
    print(f"Exported train_ramp.glb ({os.path.getsize(out_path)/1024.0:.1f} KB)")


HUMANOIDS = [
    {
        "id": "kai",
        "src": "man_casual.glb",
        "height": 1.85,
        "cap": ("#ef4444", "#facc15"),       # Iconic Red Backward Snapback Cap!
        "backpack": ("#dc2626", "#facc15"),  # Red Street Backpack!
        "materials": {
            "Purple": "#2563eb",     # Electric Cobalt Hoodie
            "LightBlue": "#1e40af",  # Street Denim Shorts
            "White": "#facc15",      # Bright Yellow Hi-Tops
            "Skin": "#f5c199",       # Warm Sunny Skin
            "Hair": "#4a2c18",       # Chestnut Hair
            "Eyebrows": "#3b2314",
            "Eye": "#0f172a",
        },
    },
    {
        "id": "mia",
        "src": "woman_punk.glb",
        "height": 1.80,
        "backpack": ("#facc15", "#22d3ee"),
        "materials": {
            "Pink": "#ec4899",       # Hot Pink Cropped Jacket
            "Black": "#1e1b4b",      # Deep Indigo Leggings
            "Grey": "#22d3ee",       # Neon Cyan Accents
            "Brown": "#f43f5e",      # Berry Platform Boots
            "Hair_Brown": "#8b5cf6", # Vibrant Violet Punk Hair
            "Skin": "#f7c8a6",
        },
    },
    {
        "id": "leo",
        "src": "man_punk.glb",
        "height": 1.88,
        "backpack": ("#334155", "#facc15"),
        "materials": {
            "Black": "#16a34a",      # Emerald Street Vest
            "White": "#f8fafc",      # Crisp White Tee
            "LightBlue": "#1f2937",  # Charcoal Street Jeans
            "Red": "#f97316",        # Vivid Flame Orange Mohawk
            "Red_Dark": "#ea580c",
            "Earrings": "#facc15",
            "Skin": "#df9e70",
        },
    },
    {
        "id": "hana",
        "src": "woman_casual.glb",
        "height": 1.80,
        "backpack": ("#ef4444", "#fde047"),
        "materials": {
            "Orange": "#f472b6",     # Sakura Street Top
            "Brown": "#1e1b4b",      # Midnight Indigo Pants
            "Grey": "#f43f5e",       # Rose Street Sneakers
            "White": "#ffffff",
            "Hair_Blond": "#1e1b4b", # Deep Navy Hair
            "Hair_Brown": "#1e1b4b",
            "Skin": "#fce0cb",
        },
    },
    {
        "id": "zoe",
        "src": "woman_adv.glb",
        "height": 1.82,
        "materials": {
            "Green": "#9333ea",      # Electric Purple Moto Jacket
            "LightGreen": "#a855f7",
            "Gold": "#facc15",       # Neon Gold Trim
            "Brown": "#334155",      # Slate Street Pants
            "Brown2": "#1e293b",
            "Brown_02": "#f97316",   # Flame Orange Boots
            "Hair_Brown": "#06b6d4", # Aqua Cyan Hair
            "Skin": "#f5c199",
        },
    },
    {
        "id": "rex",
        "src": "cyber_char.glb",
        "is_cyber": True,
        "height": 1.88,
        "materials": {
            "Main": ("#e2e8f0", 0.35, 0.35),
            "Accent": ("#06b6d4", 0.30, 0.20, "#22d3ee", 0.45),
            "Accent_Dark": ("#0f172a", 0.45, 0.25),
            "Black": ("#1e293b", 0.50, 0.20),
            "Blade": ("#fde047", 0.20, 0.50, "#facc15", 0.60),
            "Blade_Edge": ("#38bdf8", 0.15, 0.50, "#38bdf8", 0.80),
        },
    },
    {
        "id": "chaser",
        "src": "man_worker.glb",
        "is_chaser": True,
        "height": 1.96,
        "inspector_badge": True,
        "materials": {
            "Worker_Vest": "#1d4ed8",    # Classic Cobalt Inspector Uniform Coat
            "Worker_Yellow": "#172554",  # Deep Navy Inspector Cap!
            "Brown": "#1e3a8a",          # Navy Inspector Pants
            "Brown2": "#1e3a8a",
            "LightBrown": "#1e3a8a",
            "Grey": "#e2e8f0",           # Silver Buckle
            "Black": "#0f172a",          # Black Boots & Belt
            "Moustache": "#5c3a21",      # Iconic Inspector Moustache!
            "Skin": "#f0b88f",
            "Eyebrows": "#3b2314",
            "Eye": "#0f172a",
        },
    },
]


if __name__ == "__main__":
    for cfg in HUMANOIDS:
        build_humanoid(cfg)
    build_guard_dog()
    build_subway_train()
    build_train_ramp()
    print("=== All 10 Quaternius-based stylized GLB assets exported cleanly! ===")
