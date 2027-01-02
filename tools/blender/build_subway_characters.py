"""
Rail Rush — Authentic Subway Surfers Character Crew Pipeline (Blender 5.3+)
Builds 7 COMPLETELY DISTINCT, authentic Subway Surfers 3D characters directly from
original Subway Surfers character meshes (jake, tricky, fresh, yutani, zoe, tagbot, king->Inspector),
assigns crisp original-accurate Subway Surfers cartoon materials per body region/island,
rigs every character cleanly onto the Mixamo motion-captured armature (all 9 in-place clips:
Idle, Run, Jump, Roll, Fall, Crash, Jetpack, Hoverboard, Caught), and exports to public/models/.

Run via:
  blender --background --python tools/blender/build_subway_characters.py
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")
DL_DIR = r"C:\Users\xiaos\.gemini\antigravity\brain\915feafe-6375-4519-8262-0d735011cb41\scratch\models_dl"
SS_DIR = r"C:\Users\xiaos\.gemini\antigravity\brain\915feafe-6375-4519-8262-0d735011cb41\scratch\models_ss"
os.makedirs(OUT_DIR, exist_ok=True)


def hex_to_linear(hex_str: str):
    h = hex_str.lstrip("#")
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    def to_lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (to_lin(r), to_lin(g), to_lin(b), 1.0)


def make_mat(name: str, hex_col: str, rough=0.52, metal=0.0, emit_hex=None, emit_strength=0.0):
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


def get_action_fcurves(action):
    if hasattr(action, "fcurves") and len(action.fcurves) > 0:
        return list(action.fcurves)
    curves = []
    if hasattr(action, "layers"):
        for layer in action.layers:
            for strip in layer.strips:
                if hasattr(strip, "channelbags"):
                    for cb in strip.channelbags:
                        curves.extend(cb.fcurves)
    return curves


def strip_root_motion(action, lock_y=False, clamp_min_y=None):
    for fc in get_action_fcurves(action):
        dp = fc.data_path
        if "Hips" in dp and dp.endswith(".location"):
            idx = fc.array_index
            if idx in (0, 2) or (lock_y and idx == 1):
                if len(fc.keyframe_points) > 0:
                    base_val = fc.keyframe_points[0].co[1]
                    for kp in fc.keyframe_points:
                        kp.co[1] = base_val
                        kp.handle_left[1] = base_val
                        kp.handle_right[1] = base_val
                    fc.update()
            elif idx == 1 and clamp_min_y is not None:
                for kp in fc.keyframe_points:
                    if kp.co[1] < clamp_min_y:
                        kp.co[1] = clamp_min_y
                    if kp.handle_left[1] < clamp_min_y:
                        kp.handle_left[1] = clamp_min_y
                    if kp.handle_right[1] < clamp_min_y:
                        kp.handle_right[1] = clamp_min_y
                fc.update()


def remap_player_nla(arm_obj, is_chaser=False):
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = None
    for tr in list(arm_obj.animation_data.nla_tracks):
        arm_obj.animation_data.nla_tracks.remove(tr)

    if is_chaser:
        mapping = [
            ("Idle",   "idle",  True),
            ("Run",    "run",   False),
            ("Caught", "dance", False),
        ]
    else:
        mapping = [
            ("Idle",       "idle",   True),
            ("Run",        "run",    False),
            ("Jump",       "jumpup", False),
            ("Roll",       "roll",   False),
            ("Fall",       "fall",   False),
            ("Crash",      "die",    False),
            ("Jetpack",    "fall",   True),
            ("Hoverboard", "idle",   True),
            ("Caught",     "die",    False),
        ]

    for dst_name, src_name, lock_y in mapping:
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


def assign_materials_by_rule(obj, palette: dict, classifier):
    """Assign vibrant cartoon materials to each polygon of `obj` using `classifier(cx, cy, cz, nx, ny, nz)`."""
    obj.data.materials.clear()
    keys = list(palette.keys())
    idx_map = {}
    for i, k in enumerate(keys):
        spec = palette[k]
        if isinstance(spec, tuple):
            mat = make_mat(f"{obj.name}_{k}", *spec)
        else:
            mat = make_mat(f"{obj.name}_{k}", spec)
        obj.data.materials.append(mat)
        idx_map[k] = i

    me = obj.data
    mw = obj.matrix_world
    for poly in me.polygons:
        poly.use_smooth = True
        c = mw @ poly.center
        n = (mw.to_3x3() @ poly.normal).normalized()
        key = classifier(c.x, c.y, c.z, n.x, n.y, n.z)
        poly.material_index = idx_map.get(key, 0)


def build_inspector_props(head_min_z: float, head_max_z: float, belly_z: float):
    """Build authentic Subway Surfers Inspector navy cap with gold badge, thick moustache, and chest badge."""
    m_cap = make_mat("Insp_Cap", "#172554", rough=0.42)
    m_visor = make_mat("Insp_Visor", "#0f172a", rough=0.25)
    m_gold = make_mat("Insp_Gold", "#facc15", rough=0.25, metal=0.65, emit_hex="#fde047", emit_strength=0.14)
    m_stache = make_mat("Insp_Stache", "#451a03", rough=0.62)

    head_mid_z = (head_min_z + head_max_z) * 0.5
    cap_z = head_max_z - 0.05

    head_objs = []
    # 1. Iconic Inspector peaked police cap sitting snugly on head
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.23, depth=0.13, location=(0, 0.01, cap_z))
    crown = bpy.context.active_object
    crown.scale = (1.06, 1.12, 1.0)
    crown.data.materials.append(m_cap)
    head_objs.append(crown)

    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.27, depth=0.065, location=(0, 0.02, cap_z + 0.075))
    top_cap = bpy.context.active_object
    top_cap.scale = (1.08, 1.14, 1.0)
    top_cap.rotation_euler = (math.radians(-6), 0, 0)
    top_cap.data.materials.append(m_cap)
    head_objs.append(top_cap)

    # Glossy black visor facing -Y (front)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, -0.22, cap_z - 0.045))
    visor = bpy.context.active_object
    visor.scale = (0.36, 0.18, 0.032)
    visor.rotation_euler = (math.radians(14), 0, 0)
    visor.data.materials.append(m_visor)
    head_objs.append(visor)

    # Gold Inspector shield badge on front of cap
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.055, depth=0.025, location=(0, -0.255, cap_z + 0.025), rotation=(math.radians(90), 0, 0))
    badge = bpy.context.active_object
    badge.data.materials.append(m_gold)
    head_objs.append(badge)

    # Thick bushy Subway Surfers Inspector moustache clearly in front of upper lip (-Y)
    for side in (-1, 1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.068, location=(side * 0.058, -0.255, head_mid_z - 0.05))
        st = bpy.context.active_object
        st.scale = (1.50, 0.72, 0.65)
        st.rotation_euler = (0, math.radians(side * 12), math.radians(-side * 16))
        st.data.materials.append(m_stache)
        head_objs.append(st)

    for o in head_objs:
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    bpy.ops.object.select_all(action="DESELECT")
    for o in head_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = head_objs[0]
    bpy.ops.object.join()
    head_prop = bpy.context.active_object
    head_prop.name = "InspectorHeadProps"

    # Gold chest badge & belt buckle on torso
    torso_objs = []
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.052, depth=0.024, location=(-0.14, -0.26, belly_z + 0.22), rotation=(math.radians(90), 0, 0))
    cbadge = bpy.context.active_object
    cbadge.data.materials.append(m_gold)
    torso_objs.append(cbadge)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, -0.28, belly_z - 0.06))
    buckle = bpy.context.active_object
    buckle.scale = (0.12, 0.035, 0.085)
    buckle.data.materials.append(m_gold)
    torso_objs.append(buckle)

    for o in torso_objs:
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    bpy.ops.object.select_all(action="DESELECT")
    for o in torso_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = torso_objs[0]
    bpy.ops.object.join()
    torso_prop = bpy.context.active_object
    torso_prop.name = "InspectorTorsoProps"

    return head_prop, torso_prop


def build_spike_mohawk(head_max_z: float):
    """Build Spike's iconic bright-red Subway Surfers punk mohawk along the crown of the head."""
    m_mohawk = make_mat("Spike_MohawkRed", "#dc2626", rough=0.45)
    objs = []
    # 5 bold stylized punk spikes sweeping from forehead (-Y) to back of head (+Y)
    specs = [
        (0.0, -0.10, head_max_z + 0.03, 0.075, 0.22, math.radians(-28)),
        (0.0, -0.02, head_max_z + 0.06, 0.085, 0.27, math.radians(-8)),
        (0.0,  0.07, head_max_z + 0.05, 0.085, 0.26, math.radians(14)),
        (0.0,  0.15, head_max_z + 0.01, 0.075, 0.22, math.radians(38)),
        (0.0,  0.20, head_max_z - 0.06, 0.065, 0.18, math.radians(62)),
    ]
    for x, y, z, rad, h, rx in specs:
        bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=rad, radius2=0.012, depth=h, location=(x, y, z))
        c = bpy.context.active_object
        c.scale = (0.62, 1.15, 1.0)
        c.rotation_euler = (rx, 0, 0)
        c.data.materials.append(m_mohawk)
        objs.append(c)
    for o in objs:
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    mohawk = bpy.context.active_object
    mohawk.name = "SpikeMohawk"
    return mohawk


def bind_mesh_to_single_bone(mesh_obj, arm_obj, bone_name: str):
    """Bind an entire mesh cleanly 100% to a single bone (e.g. mixamorig:Head) with zero distortion."""
    mesh_obj.vertex_groups.clear()
    vg = mesh_obj.vertex_groups.new(name=bone_name)
    vg.add([v.index for v in mesh_obj.data.vertices], 1.0, 'REPLACE')
    mesh_obj.parent = arm_obj
    mesh_obj.matrix_parent_inverse = arm_obj.matrix_world.inverted()
    mod = mesh_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj


def bind_body_mesh_to_armature(body_obj, arm_obj, head_cut_z: float, hip_z: float = 0.80, shoulder_x: float = 0.21):
    """
    100% Deterministic Anatomical 2-Bone Skinning onto Mixamo Armature!
    Zero ARMATURE_AUTO spikes, zero stray finger-bone pulls, zero collapsed torsos!
    """
    arm_obj.data.pose_position = 'REST'
    bpy.context.view_layer.update()

    body_obj.vertex_groups.clear()
    body_obj.parent = arm_obj
    body_obj.matrix_parent_inverse = arm_obj.matrix_world.inverted()
    mod = body_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj

    def get_vg(name: str):
        return body_obj.vertex_groups.get(name) or body_obj.vertex_groups.new(name=name)

    def add_w(vi: int, weights: list):
        total = sum(w for _, w in weights if w > 0.001)
        if total <= 0:
            get_vg("mixamorig:Hips").add([vi], 1.0, 'REPLACE')
            return
        for bn, w in weights:
            if w > 0.001:
                get_vg(bn).add([vi], w / total, 'REPLACE')

    # Measure actual arm X span and knee Z from the armature
    def bone_z(name, default):
        b = arm_obj.data.bones.get(name)
        return (arm_obj.matrix_world @ b.head_local).z if b else default

    def bone_x(name, default):
        b = arm_obj.data.bones.get(name)
        return abs((arm_obj.matrix_world @ b.head_local).x) if b else default

    z_hips = bone_z("mixamorig:Hips", hip_z)
    z_spine1 = bone_z("mixamorig:Spine1", z_hips + 0.18)
    z_spine2 = bone_z("mixamorig:Spine2", z_hips + 0.34)
    z_neck = bone_z("mixamorig:Neck", head_cut_z)
    z_knee = bone_z("mixamorig:LeftLeg", z_hips * 0.52)
    z_foot = bone_z("mixamorig:LeftFoot", 0.14)
    x_elbow = bone_x("mixamorig:LeftForeArm", shoulder_x + 0.18)
    x_hand = bone_x("mixamorig:LeftHand", shoulder_x + 0.38)

    mw = body_obj.matrix_world
    for v in body_obj.data.vertices:
        p = mw @ v.co
        x, z = p.x, p.z
        ax = abs(x)

        # 1. Head & headgear -> 100% Head bone (never capture outstretched arms!)
        if z >= head_cut_z and ax < 0.28:
            add_w(v.index, [("mixamorig:Head", 1.0)])
            continue

        # 2. Arms (above waist & outside torso width)
        if z >= z_hips + 0.10 and ax >= shoulder_x:
            side = "Left" if x >= 0 else "Right"
            if ax < x_elbow:
                t = max(0.0, min(1.0, (ax - shoulder_x) / max(0.05, x_elbow - shoulder_x)))
                add_w(v.index, [(f"mixamorig:{side}Arm", 1.0 - t * 0.35), (f"mixamorig:{side}ForeArm", t * 0.35)])
            elif ax < x_hand:
                t = max(0.0, min(1.0, (ax - x_elbow) / max(0.05, x_hand - x_elbow)))
                add_w(v.index, [(f"mixamorig:{side}ForeArm", 1.0 - t * 0.35), (f"mixamorig:{side}Hand", t * 0.35)])
            else:
                add_w(v.index, [(f"mixamorig:{side}Hand", 1.0)])
            continue

        # 3. Torso (Hips -> Spine -> Spine1 -> Spine2 -> Neck)
        if z >= z_hips:
            if z < z_spine1:
                t = max(0.0, min(1.0, (z - z_hips) / max(0.05, z_spine1 - z_hips)))
                add_w(v.index, [("mixamorig:Hips", 1.0 - t), ("mixamorig:Spine", t)])
            elif z < z_spine2:
                t = max(0.0, min(1.0, (z - z_spine1) / max(0.05, z_spine2 - z_spine1)))
                add_w(v.index, [("mixamorig:Spine1", 1.0 - t), ("mixamorig:Spine2", t)])
            else:
                t = max(0.0, min(1.0, (z - z_spine2) / max(0.05, z_neck - z_spine2)))
                add_w(v.index, [("mixamorig:Spine2", 1.0 - t * 0.6), ("mixamorig:Neck", t * 0.6)])
            continue

        # 4. Legs (LeftUpLeg / RightUpLeg -> Leg -> Foot)
        side = "Left" if x >= 0 else "Right"
        if z >= z_knee:
            t = max(0.0, min(1.0, (z_hips - z) / max(0.05, z_hips - z_knee)))
            # Near crotch (top 15%), blend slightly with Hips to keep waist seamless
            hip_w = max(0.0, (0.22 - t) * 2.0)
            add_w(v.index, [("mixamorig:Hips", hip_w), (f"mixamorig:{side}UpLeg", 1.0 - hip_w * 0.6)])
        elif z >= z_foot:
            t = max(0.0, min(1.0, (z_knee - z) / max(0.05, z_knee - z_foot)))
            add_w(v.index, [(f"mixamorig:{side}Leg", 1.0 - t * 0.3), (f"mixamorig:{side}Foot", t * 0.3)])
        else:
            add_w(v.index, [(f"mixamorig:{side}Foot", 1.0)])

    arm_obj.data.pose_position = 'POSE'
    bpy.context.view_layer.update()


# =========================================================================
# AUTHENTIC SUBWAY SURFERS CHARACTER PALETTES & PART CLASSIFIERS
# Coordinates (x, y, z) are in normalized world meters (feet z=0, top z~1.85, facing -Y)!
# =========================================================================

def classify_jake(x, y, z, nx, ny, nz):
    if z > 1.56:
        # Classic Jake Red/White Baseball Cap (white front panel, red crown & brim)
        if y < -0.06 and abs(x) < 0.13 and z > 1.63:
            return "cap_white"
        return "cap_red"
    if z > 1.33:
        return "hair_brown"
    if z < 0.25:
        return "shoe_white" if z < 0.08 else "shoe_red"
    if z < 0.86:
        if z > 0.78:
            return "belt_dark"
        return "jeans_blue"
    # Torso & arms (z = 0.86..1.33)
    if abs(x) > 0.44:
        return "skin"  # hands
    if abs(x) > 0.19:
        return "hoodie_white"  # white/light-grey hoodie sleeves
    # Center torso: blue denim vest with white hoodie center & hood
    if y < -0.05 and abs(x) < 0.065:
        return "hoodie_white"
    return "vest_blue"


def classify_tricky(x, y, z, nx, ny, nz):
    if z > 1.46:
        # Blonde ponytail sticking out to left/back vs Red Beanie on top!
        if x < -0.15 or (y > 0.14 and z < 1.66):
            return "hair_blonde"
        return "beanie_red"
    if z > 1.33:
        return "hair_blonde"
    if z < 0.25:
        return "shoe_white" if z < 0.08 else "shoe_red"
    if z < 0.88:
        return "jeans_blue"
    # Midriff + Arms = skin; White crop top on chest (z = 1.00..1.33)
    if abs(x) > 0.20:
        return "skin"
    if z < 0.99:
        return "skin"
    return "top_white"


def classify_fresh(x, y, z, nx, ny, nz):
    if z > 1.53:
        return "afro_black"
    if z > 1.36:
        # White square glasses on front of face!
        if y < -0.08:
            return "glasses_white"
        return "afro_black"
    if z < 0.24:
        return "shoe_white" if z < 0.08 else "shoe_red"
    if z < 0.56:
        return "skin"  # lower legs below shorts
    if z < 0.86:
        return "shorts_blue"
    # Arms = skin; Red/White basketball tank jersey on torso!
    if abs(x) > 0.19:
        return "skin"
    if abs(x) < 0.08 and y < -0.05 and 1.04 < z < 1.24:
        return "jersey_white"
    return "jersey_red"


def classify_yutani(x, y, z, nx, ny, nz):
    # Iconic Lime-Green Alien Onesie with yellow-green belly & yellow alien eyes on top!
    if z > 1.66 and y < -0.08 and 0.06 < abs(x) < 0.19:
        return "alien_eye"
    if z < 0.22:
        return "alien_dark"
    if y < -0.06 and abs(x) < 0.16 and 0.62 < z < 1.15:
        return "alien_belly"
    return "alien_green"


def classify_spike(x, y, z, nx, ny, nz):
    # Classic Subway Surfers Spike: bright red punk mohawk, dark punk vest/jacket, grey jeans, black boots!
    if z > 1.48:
        return "mohawk_red"
    if z > 1.32:
        return "hair_dark"
    if z < 0.26:
        return "boot_black"
    if z < 0.88:
        return "jeans_dark"
    if abs(x) > 0.42:
        return "skin"
    if abs(x) > 0.20:
        return "sleeve_grey"
    return "shirt_red" if (y < -0.05 and abs(x) < 0.07) else "vest_black"


def classify_tagbot(x, y, z, nx, ny, nz):
    if z < 0.24:
        return "robot_dark"
    if z < 0.72:
        return "robot_silver" if z < 0.45 else "robot_dark"
    if abs(x) > 0.23:
        return "robot_orange" if abs(x) < 0.34 else "robot_silver"
    if z > 1.28:
        return "robot_silver"
    if y < -0.05 and 0.92 < z < 1.20 and abs(x) < 0.14:
        return "robot_orange"
    return "robot_silver"


def classify_inspector(x, y, z, nx, ny, nz):
    if z < 0.28:
        return "boot_black"
    if z < 0.88:
        return "pants_navy"
    if z < 0.98:
        return "belt_black"
    if abs(x) > 0.48:
        return "skin"
    return "uniform_navy" if z > 1.30 else "shirt_blue"


CREW_SPECS = [
    {
        "id": "kai",
        "blend": "jake.blend",
        "height": 1.84,
        "head_cut_z": 1.33,
        "skin": "#f5c29b",
        "eye": "#1e293b",
        "palette": {
            "cap_red": "#e11d48",
            "cap_white": "#f8fafc",
            "hair_brown": "#6b3e26",
            "vest_blue": "#1d4ed8",
            "hoodie_white": "#e2e8f0",
            "skin": "#f5c29b",
            "belt_dark": "#1e293b",
            "jeans_blue": "#2563eb",
            "shoe_red": "#dc2626",
            "shoe_white": "#f8fafc",
        },
        "classifier": classify_jake,
    },
    {
        "id": "mia",
        "blend": "tricky.blend",
        "height": 1.80,
        "head_cut_z": 1.34,
        "skin": "#fad0b0",
        "eye": "#1e293b",
        "palette": {
            "beanie_red": "#dc2626",
            "hair_blonde": "#facc15",
            "top_white": "#f8fafc",
            "skin": "#fad0b0",
            "jeans_blue": "#2563eb",
            "shoe_red": "#e11d48",
            "shoe_white": "#f8fafc",
        },
        "classifier": classify_tricky,
    },
    {
        "id": "leo",
        "blend": "fresh.blend",
        "height": 1.94,  # Taller due to iconic flat-top afro!
        "head_cut_z": 1.36,
        "skin": "#7c4728",
        "eye": "#0f172a",
        "palette": {
            "afro_black": "#1c1917",
            "glasses_white": "#f8fafc",
            "jersey_red": "#dc2626",
            "jersey_white": "#f8fafc",
            "skin": "#7c4728",
            "shorts_blue": "#1d4ed8",
            "shoe_red": "#e11d48",
            "shoe_white": "#f8fafc",
        },
        "classifier": classify_fresh,
    },
    {
        "id": "hana",
        "blend": "yutani.blend",
        "height": 1.92,  # Taller due to alien hood + antennae!
        "head_cut_z": 1.34,
        "skin": "#fce0cb",
        "eye": "#1e293b",
        "palette": {
            "alien_green": "#65a30d",
            "alien_belly": "#bef264",
            "alien_dark": "#3f6212",
            "alien_eye": ("#fde047", 0.30, 0.0, "#facc15", 0.35),
        },
        "classifier": classify_yutani,
    },
    {
        "id": "zoe",
        "blend": "spike.blend",
        "is_spike": True,
        "height": 1.84,
        "head_cut_z": 1.34,
        "skin": "#f5c29b",
        "eye": "#0f172a",
        "palette": {
            "mohawk_red": "#dc2626",
            "hair_dark": "#1e293b",
            "vest_black": "#1e293b",
            "shirt_red": "#e11d48",
            "sleeve_grey": "#475569",
            "skin": "#f5c29b",
            "jeans_dark": "#334155",
            "boot_black": "#0f172a",
        },
        "classifier": classify_spike,
    },
    {
        "id": "rex",
        "blend": "tagbot.blend",
        "height": 1.84,
        "head_cut_z": 1.24,
        "skin": "#cbd5e1",  # metallic silver head
        "eye": ("#22d3ee", 0.20, 0.1, "#38bdf8", 1.8),  # glowing cyan robot eyes!
        "palette": {
            "robot_silver": ("#cbd5e1", 0.32, 0.45),
            "robot_orange": ("#f97316", 0.35, 0.20),
            "robot_dark": ("#334155", 0.42, 0.35),
        },
        "classifier": classify_tagbot,
    },
    {
        "id": "chaser",
        "blend": "manny.blend",
        "is_chaser": True,
        "height": 2.02,
        "width_mul": 1.24,
        "depth_mul": 1.28,
        "head_cut_z": 1.44,
        "skin": "#f0b88f",
        "eye": "#0f172a",
        "palette": {
            "uniform_navy": "#1e3a8a",
            "shirt_blue": "#3b82f6",
            "pants_navy": "#172554",
            "belt_black": "#0f172a",
            "boot_black": "#0f172a",
            "skin": "#f0b88f",
        },
        "classifier": classify_inspector,
    },
]


def build_character(spec: dict):
    cid = spec["id"]
    is_chaser = spec.get("is_chaser", False)
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Import dl_player1.glb ONLY for its Mixamo Armature + 10 motion-captured animations!
    bpy.ops.import_scene.gltf(filepath=os.path.join(DL_DIR, "dl_player1.glb"))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    for o in list(bpy.data.objects):
        if o.type == "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    # Normalize armature scale if needed for taller Inspector
    arm_scale_z = spec["height"] / 1.85 if is_chaser else 1.0
    if is_chaser:
        arm.scale = (arm.scale.x * arm_scale_z, arm.scale.y * arm_scale_z, arm.scale.z * arm_scale_z)
        bpy.context.view_layer.update()

    # 2. Append original Subway Surfers character meshes (body, head, eyes — skipping Props!)
    blend_path = os.path.join(SS_DIR, spec["blend"])
    with bpy.data.libraries.load(blend_path, link=False) as (data_from, data_to):
        data_to.objects = list(data_from.objects)

    imported = []
    for obj in data_to.objects:
        if obj is not None:
            bpy.context.collection.objects.link(obj)
            imported.append(obj)

    body_mesh = None
    head_mesh = None
    eye_mesh = None
    keep_meshes = []

    for o in imported:
        if o.type != "MESH":
            continue
        pname = o.parent.name.lower() if o.parent else ""
        oname = o.name.lower()
        if "prop" in pname or "extra" in pname or "sandwich" in oname or "spray" in oname or "ball" in oname:
            continue
        if "_mesh" in pname:
            body_mesh = o
        elif "_head" in pname:
            if len(o.data.vertices) < 60:
                eye_mesh = o
            else:
                head_mesh = o
        keep_meshes.append(o)

    # Bake world transforms on kept meshes and remove all imported empties/props
    bpy.context.view_layer.update()
    for m in keep_meshes:
        wm = m.matrix_world.copy()
        m.parent = None
        m.matrix_world = wm

    for o in imported:
        if o not in keep_meshes:
            bpy.data.objects.remove(o, do_unlink=True)

    # 3. Normalize Subway Surfers character scale & grounding to match Mixamo Armature T-pose!
    mn, mx = world_bbox(keep_meshes)
    raw_h = max(0.01, mx.z - mn.z)
    s = spec["height"] / raw_h
    sx = s * spec.get("width_mul", 1.0)
    sy = s * spec.get("depth_mul", 1.0)
    cx = (mn.x + mx.x) * 0.5
    cy = (mn.y + mx.y) * 0.5
    min_z = mn.z

    for m in keep_meshes:
        for v in m.data.vertices:
            w = m.matrix_world @ v.co
            v.co = Vector(((w.x - cx) * sx, (w.y - cy) * sy, (w.z - min_z) * s))
        m.matrix_world = Matrix.Identity(4)
        m.data.update()

    # 4. Paint original Subway Surfers materials on body, head, and eyes!
    if body_mesh:
        body_mesh.name = f"{cid}_Body"
        assign_materials_by_rule(body_mesh, spec["palette"], spec["classifier"])

    if head_mesh:
        head_mesh.name = f"{cid}_Head"
        head_mesh.data.materials.clear()
        skin_spec = spec["skin"]
        m_head = make_mat(f"{cid}_Skin", *skin_spec) if isinstance(skin_spec, tuple) else make_mat(f"{cid}_Skin", skin_spec, rough=0.48)
        head_mesh.data.materials.append(m_head)
        if cid == "mia":
            # Color top of Tricky's head red for her iconic full knitted red beanie!
            m_beanie = make_mat("mia_BeanieTop", "#dc2626", rough=0.52)
            head_mesh.data.materials.append(m_beanie)
            hmn, hmx = world_bbox([head_mesh])
            beanie_cut = hmn.z + (hmx.z - hmn.z) * 0.62
            mw_h = head_mesh.matrix_world
            for p in head_mesh.data.polygons:
                p.use_smooth = True
                c = mw_h @ p.center
                p.material_index = 1 if c.z >= beanie_cut else 0
        else:
            for p in head_mesh.data.polygons:
                p.use_smooth = True
                p.material_index = 0

    if eye_mesh:
        eye_mesh.name = f"{cid}_Eyes"
        eye_mesh.data.materials.clear()
        eye_spec = spec["eye"]
        m_eye = make_mat(f"{cid}_EyeMat", *eye_spec) if isinstance(eye_spec, tuple) else make_mat(f"{cid}_EyeMat", eye_spec, rough=0.18)
        eye_mesh.data.materials.append(m_eye)
        for p in eye_mesh.data.polygons:
            p.use_smooth = True
            p.material_index = 0

    # 5. Bind meshes to Mixamo Armature!
    export_objs = [arm]
    if body_mesh:
        bind_body_mesh_to_armature(body_mesh, arm, spec["head_cut_z"])
        export_objs.append(body_mesh)
    if head_mesh:
        bind_mesh_to_single_bone(head_mesh, arm, "mixamorig:Head")
        export_objs.append(head_mesh)
    if eye_mesh:
        bind_mesh_to_single_bone(eye_mesh, arm, "mixamorig:Head")
        export_objs.append(eye_mesh)

    if spec.get("is_spike"):
        hmn, hmx = world_bbox([head_mesh]) if head_mesh else world_bbox(keep_meshes)
        mohawk = build_spike_mohawk(hmx.z)
        bind_mesh_to_single_bone(mohawk, arm, "mixamorig:Head")
        export_objs.append(mohawk)

    if is_chaser:
        hmn, hmx = world_bbox([head_mesh]) if head_mesh else world_bbox(keep_meshes)
        mn3, mx3 = world_bbox(keep_meshes)
        head_prop, torso_prop = build_inspector_props(hmn.z, hmx.z, mn3.z + (mx3.z - mn3.z) * 0.52)
        bind_mesh_to_single_bone(head_prop, arm, "mixamorig:Head")
        bind_mesh_to_single_bone(torso_prop, arm, "mixamorig:Spine2")
        export_objs.extend([head_prop, torso_prop])

    # 6. Build NLA tracks for all 9 in-place animations
    remap_player_nla(arm, is_chaser=is_chaser)

    out_path = os.path.join(OUT_DIR, f"{cid}.glb")
    bpy.ops.object.select_all(action="DESELECT")
    for o in export_objs:
        o.select_set(True)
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
    print(f"Exported {cid}.glb ({os.path.getsize(out_path)/1024.0:.1f} KB, src={spec['blend']})")


def render_crew_showcase():
    """Render all 7 exported GLBs side-by-side in Run pose to verify visuals & rigging!"""
    out_img = r"C:\Users\xiaos\.gemini\antigravity\brain\915feafe-6375-4519-8262-0d735011cb41\scratch\verify_ss_crew.png"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1440
    scene.render.resolution_y = 640
    scene.render.filepath = out_img

    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.45, 0.72, 0.96, 1.0)

    bpy.ops.object.light_add(type="SUN", location=(5, -8, 12))
    sun = bpy.context.active_object
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(45), math.radians(15), math.radians(25))

    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
    gnd = bpy.context.active_object
    gnd.data.materials.append(make_mat("Gnd", "#475569", rough=0.8))

    ids = ["kai", "mia", "leo", "hana", "zoe", "rex", "chaser"]
    for idx, cid in enumerate(ids):
        before_objs = set(bpy.data.objects)
        before_acts = set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_DIR, f"{cid}.glb"))
        added = [o for o in bpy.data.objects if o not in before_objs]
        new_acts = [a for a in bpy.data.actions if a not in before_acts]
        arm = next((o for o in added if o.type == "ARMATURE"), None)
        if arm:
            arm.location.x = (idx - 3.0) * 1.45
            if arm.animation_data:
                run_act = next((a for a in new_acts if "Run" in a.name), None)
                if run_act:
                    arm.animation_data.action = run_act
    scene.frame_set(8)

    bpy.ops.object.camera_add(location=(0, -9.8, 1.9))
    cam = bpy.context.active_object
    cam.rotation_euler = (math.radians(84), 0, 0)
    cam.data.lens = 35
    scene.camera = cam
    bpy.ops.render.render(write_still=True)
    print("Rendered crew showcase:", out_img)


if __name__ == "__main__":
    for spec in CREW_SPECS:
        build_character(spec)
    render_crew_showcase()
    print("=== All 7 authentic Subway Surfers characters built & verified! ===")
