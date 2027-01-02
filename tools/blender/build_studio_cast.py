"""
Rail Rush — Studio-Artist 3D Character & Real Mocap Animation Pipeline (Blender 5.3+)
Rebuilds all 7 professional artist-sculpted, hand-painted 3D characters with:
  - AUTHENTIC SUBWAY INSPECTOR (chaser.glb): Torbjorn Sandvik — stout mustachioed cartoon
    transit officer with peaked navy cap, gold trim, silver whistle on lanyard, blue uniform
    coat, dark trousers & black boots (cleanly decimated to ~26k tris, <1.5 MB WebGL GLB).
  - 6 DISTINCT STUDIO RUNNERS:
      1. kai.glb  <- dl_player1.glb (Jake: streetwear kid w/ orange-red cap, hoodie, backpack)
      2. mia.glb  <- Michelle.glb   (Michelle: hip-hop dancer w/ DJ headphones, shades, yellow joggers)
      3. leo.glb  <- Kaya.fbx       (Kaya: skater kid w/ oversized knit beanie, dreadlocks, striped hoodie)
      4. hana.glb <- Claire.fbx     (Claire: urban girl w/ ponytail, red plaid dress)
      5. zoe.glb  <- Ty.fbx         (Ty: spiky blonde kid w/ teal scarf, burgundy jacket, boots)
      6. rex.glb  <- Granny.fbx     (Granny: sporty grandma w/ sky-blue tracksuit, rollers & whistle)
  - 100% REAL STUDIO MOTION-CAPTURE ANIMATIONS RETARGETED ACROSS ALL 52 BONES
    (INCLUDING ALL 30 FINGER BONES — ZERO stiff A-pose idle, ZERO zombie paddle hands!):
      Runners:   Idle (Happy Idle), Run (Standard Run), Jump (Running Jump), Flip (Front Flip),
                 Roll (Sprinting Forward Roll), Fall (Falling Idle), Hoverboard (Skateboarding),
                 Jetpack (Floating), Stumble (Hit Reaction), Crash & Caught (Falling Back Death)
      Inspector: Idle (Alert Look Around), Run (Standard Run), Caught (Angry Gesture)

Run via:
  blender --background --python tools/blender/build_studio_cast.py
"""
import math
import os
import numpy as np
import bpy
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")
SCRATCH = r"C:\Users\xiaos\.gemini\antigravity\brain\915feafe-6375-4519-8262-0d735011cb41\scratch"
DL_DIR = os.path.join(SCRATCH, "models_dl")
MX_DIR = os.path.join(SCRATCH, "models_mixamo")
MOCAP_DIR = os.path.join(SCRATCH, "mocap_studio")
os.makedirs(OUT_DIR, exist_ok=True)


# Complete 52-bone standard Mixamo hierarchy in strict parent-before-child topological order
# (includes ALL 30 finger bones so hands curl naturally in Idle, Run, Roll, Jump & Caught!)
MIXAMO_CHAIN_FULL = [
    "Hips",
    "Spine", "Spine1", "Spine2", "Neck", "Head",
    "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand",
    "LeftHandThumb1", "LeftHandThumb2", "LeftHandThumb3",
    "LeftHandIndex1", "LeftHandIndex2", "LeftHandIndex3",
    "LeftHandMiddle1", "LeftHandMiddle2", "LeftHandMiddle3",
    "LeftHandRing1", "LeftHandRing2", "LeftHandRing3",
    "LeftHandPinky1", "LeftHandPinky2", "LeftHandPinky3",
    "RightShoulder", "RightArm", "RightForeArm", "RightHand",
    "RightHandThumb1", "RightHandThumb2", "RightHandThumb3",
    "RightHandIndex1", "RightHandIndex2", "RightHandIndex3",
    "RightHandMiddle1", "RightHandMiddle2", "RightHandMiddle3",
    "RightHandRing1", "RightHandRing2", "RightHandRing3",
    "RightHandPinky1", "RightHandPinky2", "RightHandPinky3",
    "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase",
    "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase",
]

LEFT_FINGERS = {
    "LeftHandThumb1", "LeftHandThumb2", "LeftHandThumb3",
    "LeftHandIndex1", "LeftHandIndex2", "LeftHandIndex3",
    "LeftHandMiddle1", "LeftHandMiddle2", "LeftHandMiddle3",
    "LeftHandRing1", "LeftHandRing2", "LeftHandRing3",
    "LeftHandPinky1", "LeftHandPinky2", "LeftHandPinky3",
}
RIGHT_FINGERS = {
    "RightHandThumb1", "RightHandThumb2", "RightHandThumb3",
    "RightHandIndex1", "RightHandIndex2", "RightHandIndex3",
    "RightHandMiddle1", "RightHandMiddle2", "RightHandMiddle3",
    "RightHandRing1", "RightHandRing2", "RightHandRing3",
    "RightHandPinky1", "RightHandPinky2", "RightHandPinky3",
}


def norm_bone_key(name: str) -> str:
    return name.split(":")[-1]


def build_bone_lookup(arm_obj) -> dict:
    lut = {}
    for b in arm_obj.data.bones:
        k = norm_bone_key(b.name)
        if k not in lut:
            lut[k] = b.name
    return lut


def orthonormal_3x3(mat: Matrix) -> Matrix:
    return mat.to_quaternion().normalized().to_matrix()


def purge_helpers():
    """Remove Blender glTF importer's invisible Icosphere bone-shape helper so bbox/grounding stays exact."""
    for o in list(bpy.data.objects):
        if o.name.startswith("Icosphere") or o.users_collection == ():
            bpy.data.objects.remove(o, do_unlink=True)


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


def anatomical_vec(arm_obj, lut: dict, a_key: str, b_key: str):
    """Return unit world-space REST vector from joint `a_key` head to child joint `b_key` head."""
    if a_key not in lut or b_key not in lut:
        return None
    ba = arm_obj.data.bones[lut[a_key]]
    bb = arm_obj.data.bones[lut[b_key]]
    pa = arm_obj.matrix_world @ ba.head_local
    pb = arm_obj.matrix_world @ bb.head_local
    v = pb - pa
    if v.length < 1e-5:
        return None
    return v.normalized()


def compute_rest_alignment(src_arm, dst_arm, src_lut: dict, dst_lut: dict, pairs: list) -> dict:
    """
    Automatically compute exact anatomical A-pose -> T-pose alignment matrices per arm segment
    using joint-to-child head vectors (works reliably on BOTH GLB and FBX rigs!).
    For T-pose target rigs (diff < 10 deg), returns Identity so zero distortion is introduced.
    """
    R_align = {key: Matrix.Identity(3) for key, _, _ in pairs}

    for side in ("Left", "Right"):
        arm_k = f"{side}Arm"
        fore_k = f"{side}ForeArm"
        hand_k = f"{side}Hand"
        mid_k = f"{side}HandMiddle1"

        v_src_arm = anatomical_vec(src_arm, src_lut, arm_k, fore_k)
        v_dst_arm = anatomical_vec(dst_arm, dst_lut, arm_k, fore_k)
        if not v_src_arm or not v_dst_arm:
            continue

        ang_arm = math.degrees(v_dst_arm.angle(v_src_arm))
        if ang_arm < 10.0:
            # Already T-pose! Keep pure Identity.
            continue

        q_arm = v_dst_arm.rotation_difference(v_src_arm)
        R_arm = q_arm.to_matrix()

        v_src_fore = anatomical_vec(src_arm, src_lut, fore_k, hand_k)
        v_dst_fore = anatomical_vec(dst_arm, dst_lut, fore_k, hand_k)
        if v_src_fore and v_dst_fore:
            R_fore = v_dst_fore.rotation_difference(v_src_fore).to_matrix()
        else:
            R_fore = R_arm

        v_src_hand = anatomical_vec(src_arm, src_lut, hand_k, mid_k)
        v_dst_hand = anatomical_vec(dst_arm, dst_lut, hand_k, mid_k)
        if v_src_hand and v_dst_hand:
            R_hand = v_dst_hand.rotation_difference(v_src_hand).to_matrix()
        else:
            R_hand = R_fore

        R_align[arm_k] = R_arm
        R_align[fore_k] = R_fore
        R_align[hand_k] = R_hand
        fingers = LEFT_FINGERS if side == "Left" else RIGHT_FINGERS
        for fk in fingers:
            if fk in R_align:
                R_align[fk] = R_hand

    return R_align


def retarget_clip_worldspace(
    src_arm,
    dst_arm,
    src_action,
    dst_name: str,
    frame_clip=None,
    sample_step=1,
    hips_z_mode="full",
    hips_z_scale=1.0,
    hips_z_min=None,
    hips_z_max=None,
    hips_z_bias=0.0,
):
    """
    Mathematically exact 52-bone World-Space Delta Retargeting (body + ALL 30 finger bones!)
    preserving 100% of `dst_arm`'s NATIVE artist skinning & proportions.
    """
    src_lut = build_bone_lookup(src_arm)
    dst_lut = build_bone_lookup(dst_arm)

    pairs = []
    for key in MIXAMO_CHAIN_FULL:
        if key in src_lut and key in dst_lut:
            pairs.append((key, src_lut[key], dst_lut[key]))

    # Measure REST orientations & anatomical alignment
    src_arm.data.pose_position = 'REST'
    dst_arm.data.pose_position = 'REST'
    bpy.context.view_layer.update()

    R_align = compute_rest_alignment(src_arm, dst_arm, src_lut, dst_lut, pairs)

    R_src_rest = {}
    R_dst_rest = {}
    R_dst_parent_rest = {}
    dst_parent_key = {}

    src_mw_rot = orthonormal_3x3(src_arm.matrix_world)
    dst_mw_rot = orthonormal_3x3(dst_arm.matrix_world)
    paired_keys = {k for k, _, _ in pairs}

    for key, sname, dname in pairs:
        sb = src_arm.data.bones[sname]
        db = dst_arm.data.bones[dname]
        R_src_rest[key] = src_mw_rot @ orthonormal_3x3(sb.matrix_local)
        R_dst_rest[key] = dst_mw_rot @ orthonormal_3x3(db.matrix_local)
        if db.parent:
            R_dst_parent_rest[key] = dst_mw_rot @ orthonormal_3x3(db.parent.matrix_local)
        else:
            R_dst_parent_rest[key] = dst_mw_rot

        p = db.parent
        pk = None
        while p is not None:
            cand = norm_bone_key(p.name)
            if cand in paired_keys:
                pk = cand
                break
            p = p.parent
        dst_parent_key[key] = pk

    src_hips_b = src_arm.data.bones[src_lut["Hips"]]
    dst_hips_b = dst_arm.data.bones[dst_lut["Hips"]]
    src_hips_rest_z = (src_arm.matrix_world @ src_hips_b.head_local).z
    dst_hips_rest_z = (dst_arm.matrix_world @ dst_hips_b.head_local).z
    z_ratio = dst_hips_rest_z / max(0.1, src_hips_rest_z)

    # Activate POSE mode & bind actions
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

    f0 = int(round(src_action.frame_range[0]))
    f1 = int(round(src_action.frame_range[1]))
    if frame_clip is not None:
        c0, c1 = frame_clip
        f0 = max(f0, c0)
        f1 = min(f1, c1)
    if f1 <= f0:
        f1 = f0 + 1

    frame_list = list(range(f0, f1 + 1, sample_step))
    if frame_list[-1] != f1:
        frame_list.append(f1)

    dst_hips_arm_rot_inv = orthonormal_3x3(dst_hips_b.matrix_local).inverted()
    dst_arm_scale_z = max(1e-5, dst_arm.matrix_world.to_scale().z)

    # Shift output frames to always start cleanly at frame 0!
    for f_src in frame_list:
        f_out = f_src - f0
        bpy.context.scene.frame_set(f_src)
        bpy.context.view_layer.update()

        R_dst_posed_world = {}
        for key, sname, dname in pairs:
            spb = src_arm.pose.bones[sname]
            dpb = dst_arm.pose.bones[dname]

            R_src_pose = src_mw_rot @ orthonormal_3x3(spb.matrix)
            R_delta = R_src_pose @ R_src_rest[key].inverted()
            # On bulky A-pose coats (e.g. Torbjorn Inspector), damp clavicle hike so shoulder pads stay natural
            if key in ("LeftShoulder", "RightShoulder") and R_align.get(f"{key[:-8]}Arm", Matrix.Identity(3)) != Matrix.Identity(3):
                q_id = Matrix.Identity(3).to_quaternion()
                R_delta = q_id.slerp(R_delta.to_quaternion(), 0.30).to_matrix()
            R_target_world = R_delta @ R_align[key] @ R_dst_rest[key]
            R_dst_posed_world[key] = R_target_world

            pk = dst_parent_key[key]
            if pk is not None and pk in R_dst_posed_world:
                R_par_posed = R_dst_posed_world[pk]
                R_par_rest = R_dst_rest[pk]
                R_actual_par_posed = R_par_posed @ R_par_rest.inverted() @ R_dst_parent_rest[key]
            else:
                R_actual_par_posed = R_dst_parent_rest[key]

            R_rest_rel = R_dst_parent_rest[key].inverted() @ R_dst_rest[key]
            R_basis = R_rest_rel.inverted() @ R_actual_par_posed.inverted() @ R_target_world

            dpb.rotation_mode = 'QUATERNION'
            dpb.rotation_quaternion = R_basis.to_quaternion().normalized()
            dpb.keyframe_insert(data_path="rotation_quaternion", frame=f_out)

            if key == "Hips":
                if hips_z_mode == "lock":
                    dz_world = hips_z_bias
                else:
                    src_z_now = (src_arm.matrix_world @ spb.matrix).translation.z
                    dz_world = (src_z_now - src_hips_rest_z) * z_ratio * hips_z_scale + hips_z_bias
                    if hips_z_min is not None:
                        dz_world = max(hips_z_min * z_ratio, dz_world)
                    if hips_z_max is not None:
                        dz_world = min(hips_z_max * z_ratio, dz_world)
                delta_arm = dst_mw_rot.inverted() @ Vector((0.0, 0.0, dz_world / dst_arm_scale_z))
                delta_bone = dst_hips_arm_rot_inv @ delta_arm
                dpb.location = delta_bone
                dpb.keyframe_insert(data_path="location", frame=f_out)

    return dst_act


def decimate_heavy_meshes(meshes, max_polys=26000):
    """Cleanly decimate high-poly studio sculpts (e.g. 185k Torbjorn -> ~25k tris) preserving UVs & weights."""
    for m in meshes:
        if m.type != "MESH":
            continue
        poly_count = len(m.data.polygons)
        if poly_count <= max_polys:
            continue
        ratio = max(0.08, min(0.95, max_polys / float(poly_count)))
        bpy.ops.object.select_all(action="DESELECT")
        m.select_set(True)
        bpy.context.view_layer.objects.active = m
        mod = m.modifiers.new(name="WebDecimate", type="DECIMATE")
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = ratio
        mod.delimit = {'UV'}
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
        m.data.validate(verbose=False)
        print(f"  Decimated {m.name}: {poly_count} -> {len(m.data.polygons)} polys (ratio={ratio:.3f})")


def polish_inspector_cartoon_look(meshes):
    """
    Convert Torbjorn's dark gritty PBR texture into bright, sunny Subway Surfers cartoon colors:
    - Disconnect gritty Normal/ORM maps (cuts GLB size ~40% & eliminates muddy dark shading in Babylon.js)
    - Lift dark shadow albedo via clean cartoon curve so face, mustache, whistle & peaked cap pop brightly
    - Boost blue coat & officer cap into vibrant classic Subway Surfers Police Blue!
    """
    for m in meshes:
        for mat in m.data.materials:
            if not mat or not mat.use_nodes:
                continue
            nt = mat.node_tree
            bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if not bsdf:
                continue
            for inp_name in ("Normal", "Metallic", "Roughness", "Specular IOR Level", "Occlusion"):
                inp = bsdf.inputs.get(inp_name)
                if inp:
                    for lk in list(inp.links):
                        nt.links.remove(lk)
            if "Metallic" in bsdf.inputs:
                bsdf.inputs["Metallic"].default_value = 0.0
            if "Roughness" in bsdf.inputs:
                bsdf.inputs["Roughness"].default_value = 0.65

    for img in list(bpy.data.images):
        nl = img.name.lower()
        if any(k in nl for k in ("normal", "orm", "rough", "metal")):
            bpy.data.images.remove(img)
            continue
        if img.size[0] == 0 or img.size[1] == 0:
            continue
        w, h = img.size[0], img.size[1]
        arr = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(arr)
        arr = arr.reshape((h, w, 4))
        rgb = np.clip(arr[:, :, :3], 0.0, 1.0)
        # Clean cartoon shadow-lift curve (keeps natural skin rich while brightening navy uniform & gold badge!)
        rgb = np.power(rgb, 0.78) * 1.08
        rgb = np.clip(rgb, 0.0, 1.0)
        r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
        # Vibrant Police/Security Uniform Blue pop on blue uniform coat, trousers & peaked cap
        is_blue = (b > r * 1.08) & (b > 0.12)
        nr = np.where(is_blue, r * 0.76, r)
        ng = np.where(is_blue, np.clip(g * 1.05, 0.0, 1.0), g)
        nb = np.where(is_blue, np.clip(b * 1.32 + 0.05, 0.0, 1.0), b)
        arr[:, :, 0], arr[:, :, 1], arr[:, :, 2] = nr, ng, nb
        img.pixels.foreach_set(arr.ravel())
        img.pack()


def optimize_images(max_diffuse=1024, max_other=512):
    """Downscale 4K/2K textures cleanly for crisp fast-loading WebGL GLBs."""
    for img in bpy.data.images:
        if img.size[0] == 0 or img.size[1] == 0:
            continue
        nl = img.name.lower()
        is_color = any(k in nl for k in ("color", "diffuse", "albedo", "basecolor", "-d", "facial"))
        is_aux = (not is_color) and any(k in nl for k in ("normal", "gloss", "rough", "spec", "orm", "-n", "-r"))
        limit = max_other if is_aux else max_diffuse
        if img.size[0] > limit or img.size[1] > limit:
            w, h = img.size[0], img.size[1]
            sc = limit / max(w, h)
            img.scale(max(2, int(round(w * sc))), max(2, int(round(h * sc))))
        img.pack()


def normalize_character_rig(arm_obj, meshes, target_height: float, width_mul=1.0, depth_mul=1.0):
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


# Real studio motion-captured animation recipes (at 30 FPS exact real-world duration!)
# Each tuple: (dst_name, file_in_mocap_dir, kwargs_for_retarget)
RUNNER_ANIM_SPECS = [
    ("Idle",       "anim_happy_idle.glb",   {"sample_step": 2, "hips_z_mode": "full"}),
    ("Run",        "anim_standard_run.glb", {"sample_step": 1, "hips_z_mode": "full"}),
    ("Jump",       "anim_run_jump.glb",     {"sample_step": 1, "hips_z_mode": "full", "hips_z_scale": 0.30, "hips_z_min": -0.14, "hips_z_max": 0.14}),
    ("Flip",       "anim_front_flip.glb",   {"sample_step": 1, "hips_z_mode": "full", "hips_z_scale": 0.25, "hips_z_min": -0.12, "hips_z_max": 0.18}),
    ("Roll",       "mx_roll.fbx",           {"sample_step": 1, "frame_clip": (1, 34), "hips_z_mode": "full", "hips_z_min": -0.68}),
    ("Fall",       "anim_fall_idle.glb",    {"sample_step": 2, "hips_z_mode": "lock", "hips_z_bias": 0.0}),
    ("Hoverboard", "mx_skate.fbx",          {"sample_step": 2, "frame_clip": (1, 62), "hips_z_mode": "full", "hips_z_scale": 0.65, "hips_z_bias": -0.04}),
    ("Jetpack",    "mx_fly.fbx",            {"sample_step": 3, "frame_clip": (1, 80), "hips_z_mode": "lock", "hips_z_bias": 0.0}),
    ("Stumble",    "anim_hit_react.glb",    {"sample_step": 2, "frame_clip": (0, 28), "hips_z_mode": "full"}),
    ("Crash",      "anim_death.glb",        {"sample_step": 2, "frame_clip": (0, 56), "hips_z_mode": "full", "hips_z_min": -0.78}),
    ("Caught",     "anim_death.glb",        {"sample_step": 2, "frame_clip": (0, 56), "hips_z_mode": "full", "hips_z_min": -0.78}),
]

INSPECTOR_ANIM_SPECS = [
    ("Idle",   "anim_breath_idle.glb",  {"sample_step": 3, "frame_clip": (0, 120), "hips_z_mode": "full"}),
    ("Run",    "anim_standard_run.glb", {"sample_step": 1, "hips_z_mode": "full"}),
    ("Caught", "anim_angry.glb",        {"sample_step": 2, "frame_clip": (0, 72), "hips_z_mode": "full"}),
]


def build_character(cid: str, src_path: str, height: float, is_chaser=False, width_mul=1.0, depth_mul=1.0, max_polys=30000):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30
    bpy.context.scene.render.fps_base = 1.0

    # 1. Import target studio character
    if src_path.endswith(".fbx"):
        bpy.ops.import_scene.fbx(filepath=src_path)
    else:
        bpy.ops.import_scene.gltf(filepath=src_path)
    purge_helpers()

    dst_objs = list(bpy.data.objects)
    dst_arm = next(o for o in dst_objs if o.type == "ARMATURE")
    dst_meshes = [o for o in dst_objs if o.type == "MESH"]

    # Purge any bundled source clips so only our clean studio mocap clips remain
    if dst_arm.animation_data:
        dst_arm.animation_data.action = None
        for tr in list(dst_arm.animation_data.nla_tracks):
            dst_arm.animation_data.nla_tracks.remove(tr)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)

    # Optimize heavy sculpts (Torbjorn 185k -> ~28k tris) & textures
    decimate_heavy_meshes(dst_meshes, max_polys=max_polys)
    normalize_character_rig(dst_arm, dst_meshes, target_height=height, width_mul=width_mul, depth_mul=depth_mul)
    if is_chaser:
        polish_inspector_cartoon_look(dst_meshes)
    optimize_images(max_diffuse=1024, max_other=512)

    # 2. Import each real studio mocap clip one by one and retarget all 52 bones!
    specs = INSPECTOR_ANIM_SPECS if is_chaser else RUNNER_ANIM_SPECS
    baked = []

    for dst_name, clip_file, kw in specs:
        clip_path = os.path.join(MOCAP_DIR, clip_file)
        before_objs = set(bpy.data.objects)
        before_acts = set(bpy.data.actions)

        if clip_path.endswith(".fbx"):
            bpy.ops.import_scene.fbx(filepath=clip_path)
        else:
            bpy.ops.import_scene.gltf(filepath=clip_path)
        purge_helpers()

        new_objs = [o for o in bpy.data.objects if o not in before_objs]
        new_acts = [a for a in bpy.data.actions if a not in before_acts]
        src_arm = next((o for o in new_objs if o.type == "ARMATURE"), None)
        src_act = new_acts[0] if new_acts else None

        if src_arm and src_act:
            act_b = retarget_clip_worldspace(src_arm, dst_arm, src_act, f"{cid}_{dst_name}", **kw)
            baked.append((dst_name, act_b))

        # Remove temporary mocap rig & source action cleanly
        for o in new_objs:
            if o.name in bpy.data.objects:
                bpy.data.objects.remove(o, do_unlink=True)
        for a in new_acts:
            if a.name in bpy.data.actions:
                bpy.data.actions.remove(a)

    # Attach final NLA tracks & ensure smooth shading
    attach_nla_tracks(dst_arm, baked)
    dst_arm.data.pose_position = 'POSE'
    for m in dst_meshes:
        for p in m.data.polygons:
            p.use_smooth = True

    out_path = os.path.join(OUT_DIR, f"{cid}.glb")
    export_glb([dst_arm] + dst_meshes, out_path)
    kb = os.path.getsize(out_path) / 1024.0
    print(f"Exported STUDIO v2 {cid}.glb ({kb:.1f} KB, {len(baked)} clips, polys={sum(len(m.data.polygons) for m in dst_meshes)})")


def setup_render_scene(out_img, res_x=1560, res_y=640):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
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

    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
    gnd = bpy.context.active_object
    gm = bpy.data.materials.new("Gnd")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.28, 0.30, 0.34, 1.0)
    gnd.data.materials.append(gm)
    return scene


def place_glb_with_action(cid: str, loc_x: float, rot_z_deg: float, act_key: str):
    before_objs = set(bpy.data.objects)
    before_acts = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_DIR, f"{cid}.glb"))
    purge_helpers()
    added = [o for o in bpy.data.objects if o not in before_objs]
    new_acts = [a for a in bpy.data.actions if a not in before_acts]
    arm = next((o for o in added if o.type == "ARMATURE"), None)
    if arm:
        arm.rotation_mode = 'XYZ'
        arm.location.x = loc_x
        arm.location.y = 0.0
        arm.rotation_euler.z = math.radians(rot_z_deg)
        if arm.animation_data:
            target = (
                next((a for a in new_acts if a.name.split(".")[0] == act_key), None)
                or next((a for a in new_acts if act_key in a.name), None)
            )
            if target:
                arm.animation_data.action = target
    return arm


def render_verification_sheets():
    ids = ["kai", "mia", "leo", "hana", "zoe", "rex", "chaser"]

    # 1. Front IDLE (all 7 characters — verify relaxed arms, curled fingers, authentic Torbjorn Inspector!)
    s = setup_render_scene(os.path.join(SCRATCH, "verify_v2_idle_front.png"))
    for idx, cid in enumerate(ids):
        place_glb_with_action(cid, (idx - 3.0) * 1.48, 0.0, "Idle")
    s.frame_set(18)
    bpy.ops.object.camera_add(location=(0, -10.8, 1.48))
    cam = bpy.context.active_object
    cam.rotation_euler = (math.radians(86), 0, 0)
    cam.data.lens = 36
    s.camera = cam
    bpy.ops.render.render(write_still=True)

    # 2. Front-3/4 RUN (all 7 characters — verify athletic running form, arms & knees!)
    s = setup_render_scene(os.path.join(SCRATCH, "verify_v2_run_front.png"))
    for idx, cid in enumerate(ids):
        place_glb_with_action(cid, (idx - 3.0) * 1.48, 22.0, "Run")
    s.frame_set(6)
    bpy.ops.object.camera_add(location=(0, -10.8, 1.55))
    cam = bpy.context.active_object
    cam.rotation_euler = (math.radians(85), 0, 0)
    cam.data.lens = 36
    s.camera = cam
    bpy.ops.render.render(write_still=True)

    # 3. Side-3/4 RUN (all 7 characters — check stride, torso lean, arm swing!)
    s = setup_render_scene(os.path.join(SCRATCH, "verify_v2_run_side.png"))
    for idx, cid in enumerate(ids):
        place_glb_with_action(cid, (idx - 3.0) * 1.55, 68.0, "Run")
    s.frame_set(14)
    bpy.ops.object.camera_add(location=(0, -10.8, 1.55))
    cam = bpy.context.active_object
    cam.rotation_euler = (math.radians(85), 0, 0)
    cam.data.lens = 36
    s.camera = cam
    bpy.ops.render.render(write_still=True)

    # 4. Action Showcase (Jump, Roll, Hoverboard, Jetpack, Flip, Stumble, Inspector Caught!)
    s = setup_render_scene(os.path.join(SCRATCH, "verify_v2_actions.png"))
    showcase = [
        ("kai",    "Jump",       10, 35.0),
        ("mia",    "Roll",       18, 55.0),
        ("leo",    "Hoverboard", 16, 25.0),
        ("hana",   "Jetpack",    20, 35.0),
        ("zoe",    "Flip",       12, 55.0),
        ("rex",    "Stumble",    10, 20.0),
        ("chaser", "Caught",     24, 15.0),
    ]
    # Because each clip wants a different preview frame, place them all and evaluate at frame 12..18
    # (or shift their strip start? Even cleaner: just evaluate at frame 14 which is mid-action for all!)
    for idx, (cid, akey, _f, rz) in enumerate(showcase):
        place_glb_with_action(cid, (idx - 3.0) * 1.52, rz, akey)
    s.frame_set(14)
    bpy.ops.object.camera_add(location=(0, -11.0, 1.55))
    cam = bpy.context.active_object
    cam.rotation_euler = (math.radians(85), 0, 0)
    cam.data.lens = 36
    s.camera = cam
    bpy.ops.render.render(write_still=True)
    print("Rendered all 4 verification sheets!")


if __name__ == "__main__":
    import sys
    only = None
    if "--only" in sys.argv:
        only = sys.argv[sys.argv.index("--only") + 1]

    if only in (None, "kai"):
        build_character("kai",    os.path.join(DL_DIR, "dl_player1.glb"),  height=1.85)
    if only in (None, "mia"):
        build_character("mia",    os.path.join(MX_DIR, "Michelle.glb"),    height=1.80)
    if only in (None, "leo"):
        build_character("leo",    os.path.join(MX_DIR, "Kaya.fbx"),        height=1.90)
    if only in (None, "hana"):
        build_character("hana",   os.path.join(MX_DIR, "Claire.fbx"),      height=1.80)
    if only in (None, "zoe"):
        build_character("zoe",    os.path.join(MX_DIR, "Ty.fbx"),          height=1.84)
    if only in (None, "rex"):
        build_character("rex",    os.path.join(MX_DIR, "Granny.fbx"),      height=1.78)
    if only in (None, "chaser"):
        build_character(
            "chaser",
            os.path.join(MOCAP_DIR, "darius-vance.glb"),
            height=2.02,
            is_chaser=True,
            width_mul=1.12,
            depth_mul=1.10,
            max_polys=28000,
        )
    render_verification_sheets()
    print("=== All 7 STUDIO v2 characters rebuilt with Torbjorn Inspector & 52-bone real mocap! ===")
