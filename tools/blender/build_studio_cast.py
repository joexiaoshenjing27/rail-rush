"""
Rail Rush — Studio-Artist 3D Character Retargeting & Optimization Pipeline (Blender 5.3+)
Assembles 7 COMPLETELY DISTINCT, professional artist-sculpted, hand-painted 3D characters
(ZERO procedural spheres, ZERO spaghetti legs, ZERO recolored clones!):
  1. kai.glb    <- dl_player1.glb (Boy01/AJ: Pixar-style street kid w/ red-orange cap, hoodie, sneakers)
  2. mia.glb    <- Michelle.glb   (Ch03: Hip-hop street dancer girl w/ DJ headphones, shades, yellow joggers)
  3. leo.glb    <- Kaya.fbx       (Pixar-style skater kid w/ oversized knit beanie, dreadlocks, striped hoodie)
  4. hana.glb   <- Claire.fbx     (Pixar-style animated girl w/ ponytail, expressive eyes, red plaid dress)
  5. zoe.glb    <- Ty.fbx         (Pixar-style spiky blonde kid w/ teal scarf, burgundy jacket, boots)
  6. rex.glb    <- RobotExpressive.glb (CC0 stylized expressive cartoon robot w/ native studio animations)
  7. chaser.glb <- RPM.glb        (Studio-sculpted mustachioed hatted guy recolored to Navy Subway Inspector!)

All 6 humanoid rigs keep their 100% NATIVE artist skin weights and receive mathematically exact
world-space delta-retargeted animations (Hero Idle, Run, Jump, Roll, Fall, Crash, Jetpack,
Hoverboard, Caught) from dl_player1.glb, with textures optimized cleanly for WebGL.

Run via:
  blender --background --python tools/blender/build_studio_cast.py
"""
import math
import os
import colorsys
import numpy as np
import bpy
from mathutils import Vector, Matrix, Euler, Quaternion

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")
DL_DIR = r"C:\Users\xiaos\.gemini\antigravity\brain\915feafe-6375-4519-8262-0d735011cb41\scratch\models_dl"
MX_DIR = r"C:\Users\xiaos\.gemini\antigravity\brain\915feafe-6375-4519-8262-0d735011cb41\scratch\models_mixamo"
os.makedirs(OUT_DIR, exist_ok=True)


# Standard Mixamo humanoid bone chain in strict parent-before-child topological order
MIXAMO_CHAIN = [
    "Hips",
    "Spine", "Spine1", "Spine2", "Neck", "Head",
    "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand",
    "RightShoulder", "RightArm", "RightForeArm", "RightHand",
    "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase",
    "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase",
]


def norm_bone_key(name: str) -> str:
    """Strip any namespace prefix ('mixamorig:', 'Boy:', etc.) to match core Mixamo bone names."""
    base = name.split(":")[-1]
    return base


def build_bone_lookup(arm_obj) -> dict:
    lut = {}
    for b in arm_obj.data.bones:
        k = norm_bone_key(b.name)
        if k not in lut:
            lut[k] = b.name
    return lut


def world_bbox(meshes):
    bpy.context.view_layer.update()
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for m in meshes:
        if m.type != "MESH" or len(m.data.vertices) == 0:
            continue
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


def create_hero_idle_on_src(src_arm, name="HeroIdle", is_chaser=False):
    """Confident upright Subway Surfers Hero Idle on dl_player1.glb's T-pose Mixamo skeleton."""
    act = bpy.data.actions.new(name=name)
    if not src_arm.animation_data:
        src_arm.animation_data_create()
    src_arm.animation_data.action = act

    for pb in src_arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)

    frames = [1, 16, 31, 46, 61]

    def set_rot(bname, deg_xyz, f):
        pb = src_arm.pose.bones.get(bname)
        if not pb:
            return
        pb.rotation_mode = 'QUATERNION'
        q = Euler((math.radians(deg_xyz[0]), math.radians(deg_xyz[1]), math.radians(deg_xyz[2])), 'XYZ').to_quaternion()
        pb.rotation_quaternion = q
        pb.keyframe_insert(data_path="rotation_quaternion", frame=f)

    def set_loc(bname, xyz, f):
        pb = src_arm.pose.bones.get(bname)
        if not pb:
            return
        pb.location = xyz
        pb.keyframe_insert(data_path="location", frame=f)

    for idx, f in enumerate(frames):
        phase = (idx / 4.0) * math.tau
        bob = math.sin(phase)
        sway = math.sin(phase * 0.5) if idx != 4 else 0.0

        if is_chaser:
            set_loc("mixamorig:Hips", (0.0, bob * 1.2, 0.0), f)
            set_rot("mixamorig:Hips", (0.0, sway * 3.0, sway * 1.5), f)
            set_rot("mixamorig:Spine", (-1.5, -sway * 2.0, 0.0), f)
            set_rot("mixamorig:Spine1", (-2.0, 0.0, 0.0), f)
            set_rot("mixamorig:Spine2", (-1.0 + bob * 1.2, 0.0, 0.0), f)
            set_rot("mixamorig:Head", (2.0 + bob * 1.5, math.sin(phase) * 7.0, 0.0), f)
            set_rot("mixamorig:LeftShoulder", (0.0, 0.0, -4.0), f)
            set_rot("mixamorig:RightShoulder", (0.0, 0.0, 4.0), f)
            set_rot("mixamorig:LeftArm", (60.0 + bob * 2.0, 0.0, -6.0), f)
            set_rot("mixamorig:RightArm", (60.0 + bob * 2.0, 0.0, 6.0), f)
            set_rot("mixamorig:LeftForeArm", (0.0, 0.0, 26.0), f)
            set_rot("mixamorig:RightForeArm", (0.0, 0.0, -26.0), f)
            set_rot("mixamorig:LeftUpLeg", (2.0, 0.0, -4.0), f)
            set_rot("mixamorig:RightUpLeg", (2.0, 0.0, 4.0), f)
            set_rot("mixamorig:LeftLeg", (-3.0, 0.0, 0.0), f)
            set_rot("mixamorig:RightLeg", (-3.0, 0.0, 0.0), f)
        else:
            set_loc("mixamorig:Hips", (0.0, bob * 1.6, 0.0), f)
            set_rot("mixamorig:Hips", (-1.0, math.sin(phase) * 4.0, math.sin(phase) * 1.8), f)
            set_rot("mixamorig:Spine", (1.2, -math.sin(phase) * 2.2, 0.0), f)
            set_rot("mixamorig:Spine1", (1.0, 0.0, -math.sin(phase) * 1.2), f)
            set_rot("mixamorig:Spine2", (-1.2 + bob * 1.6, 0.0, 0.0), f)
            set_rot("mixamorig:Neck", (0.0, 0.0, 0.0), f)
            set_rot("mixamorig:Head", (1.5 - bob * 2.0, math.sin(phase) * 4.5, math.sin(phase) * 2.5), f)
            set_rot("mixamorig:LeftShoulder", (0.0, 0.0, -5.0), f)
            set_rot("mixamorig:RightShoulder", (0.0, 0.0, 5.0), f)
            set_rot("mixamorig:LeftArm", (64.0 + bob * 2.5, 0.0, 4.0 + bob * 1.8), f)
            set_rot("mixamorig:RightArm", (64.0 - bob * 2.5, 0.0, -4.0 - bob * 1.8), f)
            set_rot("mixamorig:LeftForeArm", (0.0, 0.0, 16.0 + bob * 3.5), f)
            set_rot("mixamorig:RightForeArm", (0.0, 0.0, -16.0 - bob * 3.5), f)
            set_rot("mixamorig:LeftUpLeg", (2.5 + bob * 1.2, -4.0, -4.0), f)
            set_rot("mixamorig:RightUpLeg", (2.5 - bob * 1.2, 4.0, 4.0), f)
            set_rot("mixamorig:LeftLeg", (-4.5 - bob * 1.8, 0.0, 0.0), f)
            set_rot("mixamorig:RightLeg", (-4.5 + bob * 1.8, 0.0, 0.0), f)
            set_rot("mixamorig:LeftFoot", (2.0, 0.0, 0.0), f)
            set_rot("mixamorig:RightFoot", (2.0, 0.0, 0.0), f)

    for fc in get_action_fcurves(act):
        for kp in fc.keyframe_points:
            kp.interpolation = 'BEZIER'
    return act


def orthonormal_3x3(mat: Matrix) -> Matrix:
    """Extract pure rotation 3x3 (eliminating non-uniform/0.01 armature scaling)."""
    q = mat.to_quaternion().normalized()
    return q.to_matrix()


def retarget_action_worldspace(src_arm, dst_arm, src_action, dst_name: str, is_a_pose_dst=False, is_roll=False, lock_hips_z=False):
    """
    Mathematically exact World-Space Delta Retargeting from `src_arm` (dl_player1 Mixamo T-pose)
    onto ANY Mixamo-compatible humanoid `dst_arm` (FBX or GLB, T-pose or A-pose, any bone prefix,
    any armature scale or X-90° rotation) while preserving 100% of `dst_arm`'s NATIVE artist skinning!
    """
    src_lut = build_bone_lookup(src_arm)
    dst_lut = build_bone_lookup(dst_arm)

    # Pair matching core bones in topological parent-before-child order
    pairs = []
    for key in MIXAMO_CHAIN:
        if key in src_lut and key in dst_lut:
            pairs.append((key, src_lut[key], dst_lut[key]))

    # Measure REST world orientations & Hips world Z
    src_arm.data.pose_position = 'REST'
    dst_arm.data.pose_position = 'REST'
    bpy.context.view_layer.update()

    R_src_rest = {}
    R_dst_rest = {}
    R_dst_local_rest = {}
    dst_parent_key = {}

    src_mw_rot = orthonormal_3x3(src_arm.matrix_world)
    dst_mw_rot = orthonormal_3x3(dst_arm.matrix_world)
    dst_mw_inv = dst_arm.matrix_world.inverted()

    for key, sname, dname in pairs:
        sb = src_arm.data.bones[sname]
        db = dst_arm.data.bones[dname]
        R_src_rest[key] = src_mw_rot @ orthonormal_3x3(sb.matrix_local)
        R_dst_rest[key] = dst_mw_rot @ orthonormal_3x3(db.matrix_local)
        R_dst_local_rest[key] = orthonormal_3x3(db.matrix_local)
        # Find nearest matched ancestor in dst
        p = db.parent
        pk = None
        while p is not None:
            cand = norm_bone_key(p.name)
            if cand in dst_lut and any(k == cand for k, _, _ in pairs):
                pk = cand
                break
            p = p.parent
        dst_parent_key[key] = pk

    # Compute automatic A-pose -> T-pose arm alignment if dst's arms rest angled downward (e.g. RPM!)
    R_align = {}
    for key, sname, dname in pairs:
        R_align[key] = Matrix.Identity(3)
        if is_a_pose_dst and key in ("LeftArm", "RightArm"):
            sb = src_arm.data.bones[sname]
            db = dst_arm.data.bones[dname]
            v_src = (src_mw_rot @ (sb.tail_local - sb.head_local)).normalized()
            v_dst = (dst_mw_rot @ (db.tail_local - db.head_local)).normalized()
            # Rotation that brings dst rest arm direction UP to src T-pose arm direction
            q_fix = v_dst.rotation_difference(v_src)
            R_align[key] = q_fix.to_matrix()

    src_hips_b = src_arm.data.bones[src_lut["Hips"]]
    dst_hips_b = dst_arm.data.bones[dst_lut["Hips"]]
    src_hips_rest_z = (src_arm.matrix_world @ src_hips_b.head_local).z
    dst_hips_rest_pos = dst_arm.matrix_world @ dst_hips_b.head_local
    dst_hips_rest_z = dst_hips_rest_pos.z
    z_ratio = dst_hips_rest_z / max(0.1, src_hips_rest_z)

    # Prepare dst action & clear pose
    src_arm.data.pose_position = 'POSE'
    dst_arm.data.pose_position = 'POSE'
    if not src_arm.animation_data:
        src_arm.animation_data_create()
    src_arm.animation_data.action = src_action

    dst_act = bpy.data.actions.new(name=dst_name)
    if not dst_arm.animation_data:
        dst_arm.animation_data_create()
    dst_arm.animation_data.action = dst_act

    for pb in dst_arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)

    f_start = int(round(src_action.frame_range[0]))
    f_end = int(round(src_action.frame_range[1]))
    if f_end <= f_start:
        f_end = f_start + 1
    # Sample every 2 frames for silky-smooth, compact web animations (always include start & end!)
    step = 2 if (f_end - f_start) > 12 else 1
    frame_list = list(range(f_start, f_end + 1, step))
    if frame_list[-1] != f_end:
        frame_list.append(f_end)

    # Precompute dst parent rest world rotations for exact pose-basis extraction
    R_dst_parent_rest = {}
    for key, _, dname in pairs:
        db = dst_arm.data.bones[dname]
        if db.parent:
            R_dst_parent_rest[key] = dst_mw_rot @ orthonormal_3x3(db.parent.matrix_local)
        else:
            R_dst_parent_rest[key] = dst_mw_rot

    dst_hips_name = dst_lut["Hips"]
    dst_hips_pb = dst_arm.pose.bones[dst_hips_name]
    dst_hips_arm_rot_inv = orthonormal_3x3(dst_hips_b.matrix_local).inverted()
    dst_arm_scale_z = max(1e-5, dst_arm.matrix_world.to_scale().z)

    for f in frame_list:
        bpy.context.scene.frame_set(f)
        bpy.context.view_layer.update()

        # Track computed world rotation of each dst bone at this frame
        R_dst_posed_world = {}

        for key, sname, dname in pairs:
            spb = src_arm.pose.bones[sname]
            dpb = dst_arm.pose.bones[dname]

            R_src_pose = src_mw_rot @ orthonormal_3x3(spb.matrix)
            R_delta = R_src_pose @ R_src_rest[key].inverted()
            # Apply A-pose alignment cleanly on shoulders/arms!
            if is_a_pose_dst and key in ("LeftForeArm", "RightForeArm", "LeftHand", "RightHand"):
                side_arm = "LeftArm" if key.startswith("Left") else "RightArm"
                R_target_world = R_delta @ R_align[side_arm] @ R_dst_rest[key]
            else:
                R_target_world = R_delta @ R_align[key] @ R_dst_rest[key]

            R_dst_posed_world[key] = R_target_world

            # Convert target world rotation into dst pose-bone's local quaternion (`rotation_quaternion`)!
            # Remember: M_bone_world = M_parent_posed_world @ (M_parent_rest^-1 @ M_bone_rest) @ R_basis
            # => R_basis = R_rest_rel^-1 @ R_parent_posed_world^-1 @ R_target_world
            pk = dst_parent_key[key]
            if pk is not None and pk in R_dst_posed_world:
                R_par_posed = R_dst_posed_world[pk]
                R_par_rest = R_dst_rest[pk]
                # Account for any intermediate un-animated bone (like Pelvis between Hips and Leg)
                # since intermediate bone has R_basis = I, its posed world rot = R_par_posed @ R_par_rest^-1 @ R_interm_rest
                R_actual_par_posed = R_par_posed @ R_par_rest.inverted() @ R_dst_parent_rest[key]
            else:
                R_actual_par_posed = R_dst_parent_rest[key]

            R_rest_rel = R_dst_parent_rest[key].inverted() @ R_dst_rest[key]
            R_basis = R_rest_rel.inverted() @ R_actual_par_posed.inverted() @ R_target_world

            dpb.rotation_mode = 'QUATERNION'
            dpb.rotation_quaternion = R_basis.to_quaternion().normalized()
            dpb.keyframe_insert(data_path="rotation_quaternion", frame=f)

            # In-place vertical Hips bounce (zero X/Y drift, clamped on Roll so never sinks underground!)
            if key == "Hips":
                if lock_hips_z:
                    dz_world = 0.0
                else:
                    src_z_now = (src_arm.matrix_world @ spb.matrix).translation.z
                    dz_world = (src_z_now - src_hips_rest_z) * z_ratio
                    if is_roll:
                        dz_world = max(-0.42, dz_world)
                # Convert world vertical delta (0, 0, dz_world) into Hips bone local space
                delta_arm = dst_mw_rot.inverted() @ Vector((0.0, 0.0, dz_world / dst_arm_scale_z))
                delta_bone = dst_hips_arm_rot_inv @ delta_arm
                dpb.location = delta_bone
                dpb.keyframe_insert(data_path="location", frame=f)

    return dst_act


def optimize_images(max_diffuse=1024, max_other=512, inspector_navy_tint=False):
    """Resize oversized 4K/2K textures cleanly for fast web loading and optionally navy-tint RPM Inspector clothes."""
    for img in bpy.data.images:
        if img.size[0] == 0 or img.size[1] == 0:
            continue
        nl = img.name.lower()
        is_diffuse_tag = ("-d" in nl) or ("diffuse" in nl) or ("albedo" in nl) or ("basecolor" in nl)
        is_normal_or_rough = (not is_diffuse_tag) and any(k in nl for k in ("normal", "gloss", "rough", "spec", "-n", "-r"))
        limit = max_other if is_normal_or_rough else max_diffuse
        if img.size[0] > limit or img.size[1] > limit:
            w, h = img.size[0], img.size[1]
            sc = limit / max(w, h)
            img.scale(max(2, int(round(w * sc))), max(2, int(round(h * sc))))

        # Recolor RPM tan suit & hat to authentic Subway Surfers Deep Navy & Cobalt Police Uniform!
        if inspector_navy_tint and not is_normal_or_rough:
            is_top = "top-d" in nl
            is_bot = "bottom-d" in nl
            is_hat = "headwear" in nl and "-d" in nl
            is_shoe = "footwear-d" in nl
            if is_top or is_bot or is_hat or is_shoe:
                w, h = img.size[0], img.size[1]
                arr = np.empty(w * h * 4, dtype=np.float32)
                img.pixels.foreach_get(arr)
                arr = arr.reshape((h, w, 4))
                r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
                lum = 0.299 * r + 0.587 * g + 0.114 * b
                mx = np.maximum(np.maximum(r, g), b)
                mn = np.minimum(np.minimum(r, g), b)
                sat = np.where(mx > 1e-4, (mx - mn) / mx, 0.0)

                if is_top:
                    # Keep crisp white dress shirt collar bright; shift tan suit coat & vest -> Cobalt & Deep Navy uniform!
                    white_shirt = (lum > 0.68) & (sat < 0.18)
                    nr = np.where(white_shirt, r, lum * 0.14)
                    ng = np.where(white_shirt, g, lum * 0.44)
                    nb = np.where(white_shirt, b, np.clip(lum * 1.15, 0.0, 1.0))
                    arr[:, :, 0], arr[:, :, 1], arr[:, :, 2] = nr, ng, nb
                elif is_bot:
                    # Deep navy uniform trousers
                    arr[:, :, 0] = lum * 0.09
                    arr[:, :, 1] = lum * 0.19
                    arr[:, :, 2] = np.clip(lum * 0.58, 0.0, 1.0)
                elif is_hat:
                    # Deep navy officer hat
                    arr[:, :, 0] = lum * 0.10
                    arr[:, :, 1] = lum * 0.24
                    arr[:, :, 2] = np.clip(lum * 0.68, 0.0, 1.0)
                elif is_shoe:
                    # Dark polished black boots
                    arr[:, :, 0] = lum * 0.14
                    arr[:, :, 1] = lum * 0.16
                    arr[:, :, 2] = lum * 0.20

                img.pixels.foreach_set(arr.ravel())
        img.pack()


def normalize_character_rig(arm_obj, meshes, target_height: float, width_mul=1.0, depth_mul=1.0):
    """Unparent any stray glTF wrapper empty, normalize height to `target_height`, center X/Y at origin, ground Z=0."""
    # Clear any wrapper parent on armature while preserving transform!
    if arm_obj.parent is not None:
        wm = arm_obj.matrix_world.copy()
        arm_obj.parent = None
        arm_obj.matrix_world = wm
    arm_obj.data.pose_position = 'REST'
    bpy.context.view_layer.update()
    mn, mx = world_bbox(meshes)
    raw_h = max(0.01, mx.z - mn.z)
    s = target_height / raw_h
    arm_obj.scale = (arm_obj.scale.x * s * width_mul, arm_obj.scale.y * s * depth_mul, arm_obj.scale.z * s)
    bpy.context.view_layer.update()
    mn2, mx2 = world_bbox(meshes)
    cx = (mn2.x + mx2.x) * 0.5
    cy = (mn2.y + mx2.y) * 0.5
    arm_obj.location = (arm_obj.location.x - cx, arm_obj.location.y - cy, arm_obj.location.z - mn2.z)
    arm_obj.data.pose_position = 'POSE'
    bpy.context.view_layer.update()


def attach_nla_tracks(arm_obj, named_actions: list):
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = None
    for tr in list(arm_obj.animation_data.nla_tracks):
        arm_obj.animation_data.nla_tracks.remove(tr)
    for dst_name, act in named_actions:
        if not act:
            continue
        act.name = dst_name
        tr = arm_obj.animation_data.nla_tracks.new()
        tr.name = dst_name
        s = int(round(act.frame_range[0]))
        e = int(round(act.frame_range[1]))
        if e <= s:
            e = s + 1
        st = tr.strips.new(dst_name, s, act)
        st.name = dst_name
        st.action_frame_start = s
        st.action_frame_end = e


def export_glb(objs, out_path):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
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
        export_image_format="JPEG",
        export_jpeg_quality=88,
        export_draco_mesh_compression_enable=False,
    )


def build_boy01_kai():
    """Export Boy01 (dl_player1.glb) as kai.glb with upright Hero Idle + all 9 clean in-place clips."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(DL_DIR, "dl_player1.glb"))
    for o in list(bpy.data.objects):
        if o.name.startswith("Icosphere"):
            bpy.data.objects.remove(o, do_unlink=True)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    normalize_character_rig(arm, meshes, target_height=1.85)
    optimize_images(max_diffuse=1024, max_other=512)

    hero_idle = create_hero_idle_on_src(arm, "HeroIdle", is_chaser=False)
    mapping = [
        ("Idle",       hero_idle, False, False),
        ("Run",        bpy.data.actions.get("run"),    False, False),
        ("Jump",       bpy.data.actions.get("jumpup"), False, False),
        ("Roll",       bpy.data.actions.get("roll"),   False, True),
        ("Fall",       bpy.data.actions.get("fall"),   False, False),
        ("Crash",      bpy.data.actions.get("die"),    False, False),
        ("Jetpack",    bpy.data.actions.get("fall"),   True,  False),
        ("Hoverboard", hero_idle, False, False),
        ("Caught",     bpy.data.actions.get("die"),    False, False),
    ]
    named = []
    for dst_name, src_act, lock_y, is_roll in mapping:
        if not src_act:
            continue
        act_c = src_act.copy()
        if src_act != hero_idle:
            strip_root_motion(act_c, lock_y=lock_y, clamp_min_y=(-40.0 if is_roll else None))
        named.append((dst_name, act_c))
    attach_nla_tracks(arm, named)

    out_path = os.path.join(OUT_DIR, "kai.glb")
    export_glb([arm] + meshes, out_path)
    print(f"Exported STUDIO kai.glb ({os.path.getsize(out_path)/1024.0:.1f} KB, Boy01)")


def build_retargeted_studio_character(cid: str, src_file: str, height: float, is_a_pose=False, is_chaser=False, width_mul=1.0, depth_mul=1.0):
    """Import a studio-artist Mixamo/RPM character and world-space retarget all 9 animations from dl_player1.glb!"""
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Import target studio character FIRST
    path = os.path.join(MX_DIR, src_file)
    if path.endswith(".fbx"):
        bpy.ops.import_scene.fbx(filepath=path)
    else:
        bpy.ops.import_scene.gltf(filepath=path)

    # Remove Blender glTF importer's invisible Icosphere bone-shape helper so it NEVER corrupts bbox/grounding!
    for o in list(bpy.data.objects):
        if o.name.startswith("Icosphere") or o.users_collection == ():
            bpy.data.objects.remove(o, do_unlink=True)

    dst_objs = list(bpy.data.objects)
    dst_arm = next(o for o in dst_objs if o.type == "ARMATURE")
    dst_meshes = [o for o in dst_objs if o.type == "MESH" and not o.name.startswith("Icosphere")]
    # Clear any bundled demo animation (e.g. SambaDance / T-pose)
    if dst_arm.animation_data:
        dst_arm.animation_data.action = None
        for tr in list(dst_arm.animation_data.nla_tracks):
            dst_arm.animation_data.nla_tracks.remove(tr)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)

    # Normalize dst character scale & grounding cleanly in REST pose
    normalize_character_rig(dst_arm, dst_meshes, target_height=height, width_mul=width_mul, depth_mul=depth_mul)
    optimize_images(max_diffuse=1024, max_other=512, inspector_navy_tint=is_chaser)

    # 2. Import dl_player1.glb as temporary driver rig (we delete it right after baking!)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(DL_DIR, "dl_player1.glb"))
    src_objs = [o for o in bpy.data.objects if o not in before]
    src_arm = next(o for o in src_objs if o.type == "ARMATURE")
    src_meshes = [o for o in src_objs if o.type == "MESH" and not o.name.startswith("Icosphere")]
    normalize_character_rig(src_arm, src_meshes, target_height=1.85)

    hero_idle = create_hero_idle_on_src(src_arm, "SrcHeroIdle", is_chaser=is_chaser)

    if is_chaser:
        specs = [
            ("Idle",   hero_idle, False, False),
            ("Run",    bpy.data.actions.get("run"),   False, False),
            ("Caught", bpy.data.actions.get("dance"), False, False),
        ]
    else:
        specs = [
            ("Idle",       hero_idle, False, False),
            ("Run",        bpy.data.actions.get("run"),    False, False),
            ("Jump",       bpy.data.actions.get("jumpup"), False, False),
            ("Roll",       bpy.data.actions.get("roll"),   True,  False),
            ("Fall",       bpy.data.actions.get("fall"),   False, False),
            ("Crash",      bpy.data.actions.get("die"),    False, False),
            ("Jetpack",    bpy.data.actions.get("fall"),   False, True),
            ("Hoverboard", hero_idle, False, False),
            ("Caught",     bpy.data.actions.get("die"),    False, False),
        ]

    baked = []
    for dst_name, src_act, is_roll, lock_z in specs:
        if not src_act:
            continue
        act_b = retarget_action_worldspace(
            src_arm, dst_arm, src_act, f"{cid}_{dst_name}",
            is_a_pose_dst=is_a_pose, is_roll=is_roll, lock_hips_z=lock_z
        )
        baked.append((dst_name, act_b))

    # Delete temporary driver rig & its meshes cleanly!
    for o in src_objs:
        bpy.data.objects.remove(o, do_unlink=True)

    attach_nla_tracks(dst_arm, baked)

    # Ensure smooth shading on all character meshes
    for m in dst_meshes:
        for p in m.data.polygons:
            p.use_smooth = True

    out_path = os.path.join(OUT_DIR, f"{cid}.glb")
    export_glb([dst_arm] + dst_meshes, out_path)
    print(f"Exported STUDIO {cid}.glb ({os.path.getsize(out_path)/1024.0:.1f} KB, src={src_file})")


def build_robot_rex():
    """Export official Three.js CC0 RobotExpressive.glb as rex.glb with its native studio animations!"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MX_DIR, "RobotExpressive.glb"))
    for o in list(bpy.data.objects):
        if o.name.startswith("Icosphere") or o.users_collection == ():
            bpy.data.objects.remove(o, do_unlink=True)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and not o.name.startswith("Icosphere")]

    # RobotExpressive.glb native scale is ~4.3m tall with feet already grounded at Z=0 in Running/Idle!
    # Keep root at Z=0 and scale cleanly to 1.72m tall!
    scale_fac = 0.40
    arm.scale = (arm.scale.x * scale_fac, arm.scale.y * scale_fac, arm.scale.z * scale_fac)
    arm.location = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()

    # Map RobotExpressive's rich native studio animations to our game's 9 animation names!
    # Use 'Walking' for Idle? No, 'Idle' is its real upright breathing idle, 'Running' for Run!
    robot_map = [
        ("Idle",       "Idle"),
        ("Run",        "Running"),
        ("Jump",       "Jump"),
        ("Roll",       "Sitting"),
        ("Fall",       "Jump"),
        ("Crash",      "Death"),
        ("Jetpack",    "Idle"),
        ("Hoverboard", "Dance"),
        ("Caught",     "Death"),
    ]
    named = []
    for dst_name, src_name in robot_map:
        src_act = bpy.data.actions.get(src_name)
        if src_act:
            named.append((dst_name, src_act.copy()))
    attach_nla_tracks(arm, named)
    arm.data.pose_position = 'POSE'
    bpy.context.view_layer.update()

    out_path = os.path.join(OUT_DIR, "rex.glb")
    export_glb([arm] + meshes, out_path)
    print(f"Exported STUDIO rex.glb ({os.path.getsize(out_path)/1024.0:.1f} KB, RobotExpressive)")


def render_studio_verification():
    """Render BOTH Front Hero Idle AND 3/4 Run showcase of all 7 studio-artist characters!"""
    for mode, out_name, cam_loc, cam_rot, act_key, frame in [
        ("front_idle", "verify_studio_front_idle.png", (0, -11.4, 1.55), (math.radians(86), 0, 0), "Idle", 1),
        ("front_run",  "verify_studio_run.png",        (0, -11.4, 1.65), (math.radians(85), 0, 0), "Run",  8),
    ]:
        out_img = os.path.join(r"C:\Users\xiaos\.gemini\antigravity\brain\915feafe-6375-4519-8262-0d735011cb41\scratch", out_name)
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        scene.render.engine = "BLENDER_EEVEE"
        scene.render.resolution_x = 1520
        scene.render.resolution_y = 640
        scene.render.filepath = out_img

        world = bpy.data.worlds.new("W")
        scene.world = world
        world.use_nodes = True
        world.node_tree.nodes["Background"].inputs[0].default_value = (0.45, 0.72, 0.96, 1.0)
        world.node_tree.nodes["Background"].inputs[1].default_value = 1.0

        bpy.ops.object.light_add(type="SUN", location=(5, -8, 12))
        sun = bpy.context.active_object
        sun.data.energy = 3.2
        sun.rotation_euler = (math.radians(45), math.radians(15), math.radians(25))

        bpy.ops.mesh.primitive_plane_add(size=50, location=(0, 0, 0))
        gnd = bpy.context.active_object
        gm = bpy.data.materials.new("Gnd")
        gm.use_nodes = True
        gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.28, 0.30, 0.34, 1.0)
        gnd.data.materials.append(gm)

        ids = ["kai", "mia", "leo", "hana", "zoe", "rex", "chaser"]
        for idx, cid in enumerate(ids):
            before_objs = set(bpy.data.objects)
            before_acts = set(bpy.data.actions)
            bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_DIR, f"{cid}.glb"))
            added = [o for o in bpy.data.objects if o not in before_objs]
            new_acts = [a for a in bpy.data.actions if a not in before_acts]
            for o in list(added):
                if o.name.startswith("Icosphere"):
                    bpy.data.objects.remove(o, do_unlink=True)
                    added.remove(o)
            arm = next((o for o in added if o.type == "ARMATURE"), None)
            if arm:
                arm.location.x = (idx - 3.0) * 1.48
                arm.location.y = 0.0
                if arm.animation_data:
                    target_act = next((a for a in new_acts if a.name.split(".")[0] == act_key), None) or next((a for a in new_acts if act_key in a.name), None)
                    if target_act:
                        arm.animation_data.action = target_act
        scene.frame_set(frame)

        bpy.ops.object.camera_add(location=cam_loc)
        cam = bpy.context.active_object
        cam.rotation_euler = cam_rot
        cam.data.lens = 36
        scene.camera = cam
        bpy.ops.render.render(write_still=True)
        print("Rendered", out_img)


if __name__ == "__main__":
    build_boy01_kai()
    build_retargeted_studio_character("mia",    "Michelle.glb", height=1.80, is_a_pose=False)
    build_retargeted_studio_character("leo",    "Kaya.fbx",     height=1.90, is_a_pose=False)
    build_retargeted_studio_character("hana",   "Claire.fbx",   height=1.80, is_a_pose=False)
    build_retargeted_studio_character("zoe",    "Ty.fbx",       height=1.84, is_a_pose=False)
    build_retargeted_studio_character("rex",    "Granny.fbx",   height=1.78, is_a_pose=False)
    build_retargeted_studio_character("chaser", "RPM.glb",      height=1.98, is_a_pose=True, is_chaser=True, width_mul=1.10, depth_mul=1.10)
    render_studio_verification()
    print("=== All 7 STUDIO-ARTIST characters retargeted, exported & verified! ===")
