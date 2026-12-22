"""
Build sculpted, Armature-rigged, Bézier-animated cartoon runner .glb models
for Rail Rush: kai.glb, mia.glb, leo.glb.

Run via:
  blender --background --python tools/blender/build_characters.py
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)

CHARACTERS = [
    {
        "id": "kai",
        "jacket": "#2563eb",
        "pants": "#1e293b",
        "skin": "#f6c59f",
        "cap": "#ef4444",
        "shoes": "#facc15",
        "accent": "#38bdf8",
        "iris": "#0284c7",
        "hair": "#3b2314",
    },
    {
        "id": "mia",
        "jacket": "#ec4899",
        "pants": "#312e81",
        "skin": "#f3c3a1",
        "cap": "#22d3ee",
        "shoes": "#f43f5e",
        "accent": "#fde047",
        "iris": "#a855f7",
        "hair": "#4c1d95",
    },
    {
        "id": "leo",
        "jacket": "#10b981",
        "pants": "#0f172a",
        "skin": "#e6b48a",
        "cap": "#a855f7",
        "shoes": "#22d3ee",
        "accent": "#4ade80",
        "iris": "#10b981",
        "hair": "#1e1b4b",
    },
]


def hex_to_linear_rgba(hex_str: str, alpha: float = 1.0):
    h = hex_str.lstrip("#")
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    # sRGB to linear
    def to_lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (to_lin(r), to_lin(g), to_lin(b), alpha)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name: str, hex_str: str, roughness: float = 0.55, metallic: float = 0.0, emissive: float = 0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    rgba = hex_to_linear_rgba(hex_str)
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emissive > 0.0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = rgba
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emissive
    return mat


def apply_subsurf_and_smooth(obj, levels: int = 2):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    if levels > 0:
        mod = obj.modifiers.new(name="Subsurf", type="SUBSURF")
        mod.levels = levels
        mod.render_levels = levels
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.shade_smooth()
    obj.select_set(False)


def create_lathe_mesh(name: str, profile_rz, segments: int, scale_xyz=(1.0, 1.0, 1.0), loc=(0, 0, 0), mat=None, subsurf=1):
    """Create a smooth revolved solid around Z from (radius, z) profile points."""
    bm = bmesh.new()
    rings = []
    for r, z in profile_rz:
        ring = []
        for i in range(segments):
            ang = (i / segments) * math.tau
            v = bm.verts.new((math.cos(ang) * r * scale_xyz[0], math.sin(ang) * r * scale_xyz[1], z * scale_xyz[2]))
            ring.append(v)
        rings.append(ring)

    for ri in range(len(rings) - 1):
        r0 = rings[ri]
        r1 = rings[ri + 1]
        for i in range(segments):
            ni = (i + 1) % segments
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))

    # Cap bottom & top
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(loc)
    if mat:
        obj.data.materials.append(mat)
    apply_subsurf_and_smooth(obj, subsurf)
    return obj


def create_sphere(name: str, radius: float, scale=(1, 1, 1), loc=(0, 0, 0), rot=(0, 0, 0), mat=None, segs=14, rings=9, subsurf=0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = Vector(scale)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat:
        obj.data.materials.append(mat)
    apply_subsurf_and_smooth(obj, subsurf)
    return obj


def create_capsule(name: str, radius: float, height: float, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, segs=12, subsurf=0):
    """Smooth rounded capsule oriented along Z."""
    half = max(0.001, (height - 2 * radius) * 0.5)
    profile = []
    # Bottom hemisphere
    for i in range(4):
        a = -math.pi * 0.5 + (i / 3.0) * (math.pi * 0.5)
        profile.append((max(0.002, math.cos(a) * radius), -half + math.sin(a) * radius))
    # Middle rings for smooth deformation
    profile.append((radius, -half * 0.35))
    profile.append((radius, half * 0.35))
    # Top hemisphere
    for i in range(4):
        a = (i / 3.0) * (math.pi * 0.5)
        profile.append((max(0.002, math.cos(a) * radius), half + math.sin(a) * radius))
    obj = create_lathe_mesh(name, profile, segs, scale_xyz=scale, loc=loc, mat=mat, subsurf=subsurf)
    obj.rotation_euler = Euler(rot, "XYZ")
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    obj.select_set(False)
    return obj


def create_torus(name: str, major_r: float, minor_r: float, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, maj_seg=20, min_seg=10):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major_r,
        minor_radius=minor_r,
        major_segments=maj_seg,
        minor_segments=min_seg,
        location=loc,
        rotation=rot,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = Vector(scale)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if mat:
        obj.data.materials.append(mat)
    apply_subsurf_and_smooth(obj, 0)
    return obj


def create_tapered_limb(name: str, r_top: float, r_bot: float, length: float, z_top: float, x_pos: float, mat=None, segs=12, rings=8):
    """Continuous tapered limb segment along Z from z_top down to z_top - length, with rounded joint caps."""
    profile = []
    # Bottom rounded cap
    z_bot = z_top - length
    for i in range(3):
        a = -math.pi * 0.5 + (i / 2.0) * (math.pi * 0.5)
        profile.append((max(0.003, math.cos(a) * r_bot), z_bot + math.sin(a) * r_bot * 0.85))
    # Intermediate rings for smooth knee/elbow/hip skinning
    for i in range(1, rings):
        t = i / float(rings)
        r = r_bot + (r_top - r_bot) * t
        z = z_bot + length * t
        profile.append((r, z))
    # Top rounded cap
    for i in range(3):
        a = (i / 2.0) * (math.pi * 0.5)
        profile.append((max(0.003, math.cos(a) * r_top), z_top + math.sin(a) * r_top * 0.85))
    return create_lathe_mesh(name, profile, segs, loc=(x_pos, 0.0, 0.0), mat=mat, subsurf=0)


def set_bone_weights_rigid(obj, bone_name: str):
    vg = obj.vertex_groups.get(bone_name) or obj.vertex_groups.new(name=bone_name)
    idx = [v.index for v in obj.data.vertices]
    vg.add(idx, 1.0, "REPLACE")


def set_bone_weights_z_blend(obj, zones):
    """
    Smoothly weight vertices by world Z coordinate across ordered (z_center, bone_name) zones.
    Produces silky-smooth joint bending with zero pinching.
    """
    for _, bname in zones:
        if not obj.vertex_groups.get(bname):
            obj.vertex_groups.new(name=bname)

    mat_w = obj.matrix_world
    for v in obj.data.vertices:
        wz = (mat_w @ v.co).z
        if wz <= zones[0][0]:
            obj.vertex_groups[zones[0][1]].add([v.index], 1.0, "REPLACE")
        elif wz >= zones[-1][0]:
            obj.vertex_groups[zones[-1][1]].add([v.index], 1.0, "REPLACE")
        else:
            for i in range(len(zones) - 1):
                z0, b0 = zones[i]
                z1, b1 = zones[i + 1]
                if z0 <= wz <= z1:
                    t = (wz - z0) / max(1e-5, (z1 - z0))
                    # Smoothstep for organic bend
                    s = t * t * (3.0 - 2.0 * t)
                    obj.vertex_groups[b0].add([v.index], 1.0 - s, "REPLACE")
                    obj.vertex_groups[b1].add([v.index], s, "REPLACE")
                    break


def build_armature(name: str):
    arm_data = bpy.data.armatures.new(name)
    arm_obj = bpy.data.objects.new(name, arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(bname, head, tail, parent_name=None, roll=0.0):
        b = eb.new(bname)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.roll = roll
        if parent_name:
            b.parent = eb[parent_name]
        return b

    # Blender Z-up, facing -Y (glTF +Z forward, +Y up)
    add_bone("hips", (0, 0, 0.80), (0, 0, 0.92))
    add_bone("spine", (0, 0, 0.92), (0, 0, 1.08), "hips")
    add_bone("chest", (0, 0, 1.08), (0, 0, 1.38), "spine")
    add_bone("neck", (0, 0, 1.38), (0, 0, 1.48), "chest")
    add_bone("head", (0, 0, 1.48), (0, 0, 1.92), "neck")

    for side_label, sx in [("L", 1.0), ("R", -1.0)]:
        # Arms (note: character faces -Y, so character's LEFT is +X in Blender!)
        add_bone(f"upperArm.{side_label}", (sx * 0.29, 0, 1.33), (sx * 0.30, 0, 1.08), "chest")
        add_bone(f"foreArm.{side_label}", (sx * 0.30, 0, 1.08), (sx * 0.30, 0, 0.84), f"upperArm.{side_label}")
        add_bone(f"hand.{side_label}", (sx * 0.30, 0, 0.84), (sx * 0.30, 0, 0.72), f"foreArm.{side_label}")

        # Legs
        add_bone(f"thigh.{side_label}", (sx * 0.14, 0, 0.78), (sx * 0.14, 0, 0.44), "hips")
        add_bone(f"shin.{side_label}", (sx * 0.14, 0, 0.44), (sx * 0.14, 0, 0.12), f"thigh.{side_label}")
        add_bone(f"foot.{side_label}", (sx * 0.14, 0, 0.12), (sx * 0.14, -0.22, 0.06), f"shin.{side_label}")

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def pose_reset(arm_obj):
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.location = Vector((0, 0, 0))
        pb.rotation_euler = Euler((0, 0, 0), "XYZ")
        pb.scale = Vector((1, 1, 1))


def key_all(arm_obj, frame: int):
    for pb in arm_obj.pose.bones:
        pb.keyframe_insert(data_path="rotation_euler", frame=frame)
        if pb.name == "hips":
            pb.keyframe_insert(data_path="location", frame=frame)
            pb.keyframe_insert(data_path="scale", frame=frame)


def set_rot(arm_obj, bname: str, rx_deg: float, ry_deg: float = 0.0, rz_deg: float = 0.0):
    pb = arm_obj.pose.bones[bname]
    pb.rotation_euler = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ")


def bake_nla_action(arm_obj, anim_name: str, start_frame: int, end_frame: int, key_fn):
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    action = bpy.data.actions.new(name=anim_name)
    arm_obj.animation_data.action = action

    pose_reset(arm_obj)
    key_fn(arm_obj)

    track = arm_obj.animation_data.nla_tracks.new()
    track.name = anim_name
    strip = track.strips.new(anim_name, start_frame, action)
    strip.action_frame_start = start_frame
    strip.action_frame_end = end_frame
    arm_obj.animation_data.action = None


def create_character_animations(arm_obj):
    """
    Create 9 smooth Bézier NLA AnimationGroups:
    Idle, Run, Jump, Flip, Roll, Hoverboard, Jetpack, Stumble, Caught.

    Bone local axes note (for bones pointing +Z or -Z with roll=0, character facing -Y):
    - Spine/Chest/Neck/Head point +Z: +X tilts forward toward -Y! Wait: right-hand rule around +X:
      +Y -> +Z -> -Y -> -Z! So -X tilts +Z toward -Y (forward lean)!
      Let's double check! Thumb along +X: fingers curl +Y -> +Z -> -Y -> -Z.
      So rotating +Z by +theta around +X moves +Z toward -Y (FORWARD)!
      WAIT: let's verify with cross product: X x Z = -Y! Yes!
      For a vector (0, 0, +1):
        R_x(theta) * (0, 0, 1) = (0, -sin(theta), cos(theta)) -> moves toward -Y (FORWARD)!
      And for downward-pointing limb bones (pointing -Z, i.e. (0, 0, -1)):
        Bone local +Y is along the bone (-Z world), local +X is +X world, local +Z is +Y world (BACKWARD).
        Rotating around local +X by +theta moves local +Y (down) toward local +Z (+Y world = BACKWARD)!
        Wait: X x Y = +Z!
        Let's verify! For a downward bone, local Y = (0, 0, -1), local X = (1, 0, 0).
        Right-hand rule: local Z = local X x local Y = (1,0,0) x (0,0,-1) = (0, +1, 0) = +Y world (BACKWARD)!
        So for downward limb bones (upperArm, foreArm, thigh, shin):
        - POSITIVE local X rotation swings the limb BACKWARD (+Y world)!
        - NEGATIVE local X rotation swings the limb FORWARD (-Y world)!
        Therefore:
        - Thigh lifting forward = NEGATIVE rx!
        - Knee bending backward = POSITIVE rx (+105° = deep sprint recovery tuck)!
        - Forearm/Elbow bending forward = NEGATIVE rx (-90° = energetic sprint pump)!
        - Spine/Chest/Hips leaning forward (upward bones, local Y = +Z, local Z = -Y forward):
          POSITIVE local X rotation moves local +Y (+Z up) toward local +Z (-Y forward) = FORWARD LEAN!
    """
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")

    # 1. IDLE (60 frames = 2.0s looping)
    def anim_idle(arm):
        frames = [1, 16, 31, 46, 61]
        for idx, f in enumerate(frames):
            t = (idx / 4.0) * math.tau
            breath = math.sin(t)
            sway = math.sin(t * 0.5)
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((0.025 + sway * 0.015, 0, -0.015 + breath * 0.015))
            set_rot(arm, "hips", 2, -10 + sway * 4, -3)
            set_rot(arm, "spine", breath * 1.5, 5, 2)
            set_rot(arm, "chest", breath * 2.0, 5 - sway * 3, 1.5)
            set_rot(arm, "head", math.sin(t) * 3, math.sin(t) * 14, math.sin(t) * 3)
            # Relaxed athletic arms
            set_rot(arm, "upperArm.L", 6 + breath * 3, 0, 12 + breath * 2)
            set_rot(arm, "foreArm.L", -26 - breath * 5, 0, -6)
            set_rot(arm, "upperArm.R", -5 - breath * 3, 0, -14 - breath * 2)
            set_rot(arm, "foreArm.R", -32 + breath * 5, 0, 6)
            # Weight-shifted hero legs
            set_rot(arm, "thigh.L", -10, 4, 4)
            set_rot(arm, "shin.L", 14, 0, 0)
            set_rot(arm, "foot.L", -4, 0, 0)
            set_rot(arm, "thigh.R", 5, -4, -3)
            set_rot(arm, "shin.R", 6, 0, 0)
            set_rot(arm, "foot.R", -6, 0, 0)
            key_all(arm, f)

    bake_nla_action(arm_obj, "Idle", 1, 61, anim_idle)

    # 2. RUN (24 frames @ 30fps = 0.80s looping — biomechanical 8-phase street sprint!)
    # Every keyframe follows true contact -> absorb -> passing -> toe-off -> heel-kick recovery
    # so feet push cleanly backward with zero moonwalking, paired with brisk arm pump.
    def anim_run(arm):
        # Leg pose table per 1/8th cycle: (hip_z_bob, thigh_rx, shin_rx, foot_rx)
        # Remember for downward bones (thigh, shin): NEGATIVE rx = FORWARD (-Y), POSITIVE rx = BACKWARD (+Y).
        leg_table = [
            (-0.04, -56,  10, -18),  # 0/8: Contact (heel strike extended ahead)
            (-0.09, -24,  34,   0),  # 1/8: Down / Absorb (flat planted, knee bends)
            (-0.01,   4,  12,   2),  # 2/8: Passing (stance vertical directly under hip)
            ( 0.08,  42,  10,  34),  # 3/8: Toe-off / Flight push (full rear extension)
            ( 0.04,  32,  94,  18),  # 4/8: Initial recovery (heel kicks up high behind)
            (-0.05,   4, 112,   4),  # 5/8: Mid-flight tuck (tight knee fold passing hip)
            ( 0.03, -44,  86, -12),  # 6/8: High-knee drive (knee punches forward)
            ( 0.06, -62,  34, -20),  # 7/8: Swing extension (reaching out for contact)
        ]
        # Arm pose table synced opposite to same-side leg: (upperArm_rx, foreArm_rx)
        arm_table = [
            ( 44, -68),  # 0/8: Leg forward -> same arm back
            ( 18, -76),  # 1/8
            (-16, -86),  # 2/8
            (-52, -98),  # 3/8: Leg back -> same arm punching forward
            (-42, -94),  # 4/8
            (  2, -82),  # 5/8
            ( 38, -72),  # 6/8
            ( 52, -64),  # 7/8
        ]
        n = len(leg_table)
        for step in range(n + 1):
            i = step % n
            opp = (i + n // 2) % n
            f = 1 + step * 3
            phase = (step / n) * math.tau
            s = math.sin(phase)

            bob_l, th_l, sh_l, ft_l = leg_table[i]
            bob_r, th_r, sh_r, ft_r = leg_table[opp]
            ua_l, fa_l = arm_table[i]
            ua_r, fa_r = arm_table[opp]

            # Double-frequency vertical bounce (peaks at toe-off, dips at absorb)
            bounce = (bob_l + bob_r) * 0.55

            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((s * 0.025, 0, bounce))

            # Athletic forward lean split across hips/spine/chest so legs sweep cleanly
            set_rot(arm, "hips", 6, s * 9, s * 4)
            set_rot(arm, "spine", 5, -s * 7, -s * 2)
            set_rot(arm, "chest", 6, -s * 12, -s * 2)
            set_rot(arm, "neck", -6, s * 4, 0)
            set_rot(arm, "head", -10, s * 6, 0)

            set_rot(arm, "thigh.L", th_l, 0, 2)
            set_rot(arm, "shin.L", sh_l, 0, 0)
            set_rot(arm, "foot.L", ft_l, 0, 0)

            set_rot(arm, "thigh.R", th_r, 0, -2)
            set_rot(arm, "shin.R", sh_r, 0, 0)
            set_rot(arm, "foot.R", ft_r, 0, 0)

            set_rot(arm, "upperArm.L", ua_l, 0, 10)
            set_rot(arm, "foreArm.L", fa_l, 0, -6)
            set_rot(arm, "upperArm.R", ua_r, 0, -10)
            set_rot(arm, "foreArm.R", fa_r, 0, 6)
            key_all(arm, f)

    bake_nla_action(arm_obj, "Run", 1, 25, anim_run)

    # 3. JUMP (20 frames — parkour tuck leap)
    def anim_jump(arm):
        for f, lift in [(1, 0.0), (8, 1.0), (20, 0.85)]:
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((0, 0, 0.06 * lift))
            set_rot(arm, "hips", 10 * lift, -6 * lift, 0)
            set_rot(arm, "spine", 5 * lift, 4 * lift, 0)
            set_rot(arm, "chest", 5 * lift, 6 * lift, 0)
            set_rot(arm, "head", -8 * lift, 0, 0)
            set_rot(arm, "upperArm.L", -72 * lift, 0, 22 * lift)
            set_rot(arm, "foreArm.L", -52 * lift, 0, 0)
            set_rot(arm, "upperArm.R", 40 * lift, 0, -22 * lift)
            set_rot(arm, "foreArm.R", -68 * lift, 0, 0)
            set_rot(arm, "thigh.L", -68 * lift, 0, 3)
            set_rot(arm, "shin.L", 92 * lift, 0, 0)
            set_rot(arm, "foot.L", 16 * lift, 0, 0)
            set_rot(arm, "thigh.R", 30 * lift, 0, -3)
            set_rot(arm, "shin.R", 54 * lift, 0, 0)
            set_rot(arm, "foot.R", 25 * lift, 0, 0)
            key_all(arm, f)

    bake_nla_action(arm_obj, "Jump", 1, 20, anim_jump)

    # 4. FLIP (24 frames — Super Sneakers 360° tucked forward somersault)
    def anim_flip(arm):
        for step in range(5):
            f = 1 + step * 6
            ang = step * 90.0
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((0, 0, 0.1))
            set_rot(arm, "hips", ang, 0, 0)
            set_rot(arm, "spine", 22, 0, 0)
            set_rot(arm, "chest", 22, 0, 0)
            set_rot(arm, "head", 16, 0, 0)
            set_rot(arm, "upperArm.L", -72, 0, 12)
            set_rot(arm, "foreArm.L", -92, 0, 0)
            set_rot(arm, "upperArm.R", -72, 0, -12)
            set_rot(arm, "foreArm.R", -92, 0, 0)
            set_rot(arm, "thigh.L", -86, 0, 4)
            set_rot(arm, "shin.L", 115, 0, 0)
            set_rot(arm, "thigh.R", -82, 0, -4)
            set_rot(arm, "shin.R", 110, 0, 0)
            key_all(arm, f)

    bake_nla_action(arm_obj, "Flip", 1, 25, anim_flip)

    # 5. ROLL (18 frames = 0.6s — true 360° tucked forward somersault low to track)
    def anim_roll(arm):
        for step in range(5):
            f = 1 + step * 4.5
            ang = step * 90.0
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((0, 0, -0.32))
            set_rot(arm, "hips", ang, 0, 0)
            set_rot(arm, "spine", 26, 0, 0)
            set_rot(arm, "chest", 28, 0, 0)
            set_rot(arm, "head", 22, 0, 0)
            set_rot(arm, "upperArm.L", -75, 0, 12)
            set_rot(arm, "foreArm.L", -96, 0, -14)
            set_rot(arm, "upperArm.R", -75, 0, -12)
            set_rot(arm, "foreArm.R", -96, 0, 14)
            set_rot(arm, "thigh.L", -92, 0, 5)
            set_rot(arm, "shin.L", 122, 0, 0)
            set_rot(arm, "thigh.R", -92, 0, -5)
            set_rot(arm, "shin.R", 122, 0, 0)
            key_all(arm, int(round(f)))

    bake_nla_action(arm_obj, "Roll", 1, 19, anim_roll)

    # 6. HOVERBOARD (30 frames looping — stylish sideways bent-knee surf stance)
    def anim_hoverboard(arm):
        for step in range(5):
            f = 1 + step * 7.5
            t = (step / 4.0) * math.tau
            sway = math.sin(t)
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((0, 0, 0.12 + sway * 0.04))
            set_rot(arm, "hips", 6, -38, sway * 4)
            set_rot(arm, "spine", 4, 10, 0)
            set_rot(arm, "chest", 4, 12, -sway * 3)
            set_rot(arm, "head", -4, 18, 0)
            set_rot(arm, "upperArm.L", -8, 0, 52 + sway * 6)
            set_rot(arm, "foreArm.L", -26, 0, 0)
            set_rot(arm, "upperArm.R", 8, 0, -52 - sway * 6)
            set_rot(arm, "foreArm.R", -26, 0, 0)
            set_rot(arm, "thigh.L", -22, 0, 12)
            set_rot(arm, "shin.L", 34, 0, 0)
            set_rot(arm, "foot.L", -12, 0, 0)
            set_rot(arm, "thigh.R", 14, 0, -12)
            set_rot(arm, "shin.R", 26, 0, 0)
            set_rot(arm, "foot.R", -14, 0, 0)
            key_all(arm, int(round(f)))

    bake_nla_action(arm_obj, "Hoverboard", 1, 31, anim_hoverboard)

    # 7. JETPACK (30 frames looping — superhero flight pose)
    def anim_jetpack(arm):
        for step in range(5):
            f = 1 + step * 7.5
            t = (step / 4.0) * math.tau
            bob = math.sin(t)
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((0, 0, 0.08 * bob))
            set_rot(arm, "hips", 32, 0, bob * 3)
            set_rot(arm, "spine", 8, 0, 0)
            set_rot(arm, "chest", 6, 0, 0)
            set_rot(arm, "neck", -14, 0, 0)
            set_rot(arm, "head", -22, 0, 0)
            set_rot(arm, "upperArm.L", 38, 0, 24)
            set_rot(arm, "foreArm.L", -18, 0, 0)
            set_rot(arm, "upperArm.R", 38, 0, -24)
            set_rot(arm, "foreArm.R", -18, 0, 0)
            set_rot(arm, "thigh.L", 16 + bob * 4, 0, 4)
            set_rot(arm, "shin.L", 26, 0, 0)
            set_rot(arm, "foot.L", 28, 0, 0)
            set_rot(arm, "thigh.R", 6 - bob * 4, 0, -4)
            set_rot(arm, "shin.R", 16, 0, 0)
            set_rot(arm, "foot.R", 22, 0, 0)
            key_all(arm, int(round(f)))

    bake_nla_action(arm_obj, "Jetpack", 1, 31, anim_jetpack)

    # 8. STUMBLE (18 frames — off-balance stagger with flailing arms)
    def anim_stumble(arm):
        for step in range(5):
            f = 1 + step * 4.5
            t = (step / 4.0) * math.tau
            w = math.sin(t)
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((w * 0.08, 0, -0.05))
            set_rot(arm, "hips", 16 + w * 12, w * 16, w * 14)
            set_rot(arm, "chest", 6, -w * 18, -w * 10)
            set_rot(arm, "head", -8, w * 14, 0)
            set_rot(arm, "upperArm.L", -45 + w * 40, 0, 55)
            set_rot(arm, "foreArm.L", -40, 0, 0)
            set_rot(arm, "upperArm.R", -45 - w * 40, 0, -55)
            set_rot(arm, "foreArm.R", -40, 0, 0)
            set_rot(arm, "thigh.L", -w * 48, 0, 6)
            set_rot(arm, "shin.L", 45, 0, 0)
            set_rot(arm, "thigh.R", w * 48, 0, -6)
            set_rot(arm, "shin.R", 45, 0, 0)
            key_all(arm, int(round(f)))

    bake_nla_action(arm_obj, "Stumble", 1, 19, anim_stumble)

    # 9. CAUGHT (24 frames — expressive backward tumble/slump)
    def anim_caught(arm):
        for f, p in [(1, 0.0), (10, 0.8), (24, 1.0)]:
            pose_reset(arm)
            arm.pose.bones["hips"].location = Vector((0, 0.1 * p, -0.45 * p))
            set_rot(arm, "hips", -78 * p, 12 * p, 14 * p)
            set_rot(arm, "spine", -14 * p, 0, 0)
            set_rot(arm, "chest", -14 * p, 0, 0)
            set_rot(arm, "head", 18 * p, -16 * p, 12 * p)
            set_rot(arm, "upperArm.L", -95 * p, 0, 32 * p)
            set_rot(arm, "foreArm.L", -35 * p, 0, 0)
            set_rot(arm, "upperArm.R", -80 * p, 0, -32 * p)
            set_rot(arm, "foreArm.R", -42 * p, 0, 0)
            set_rot(arm, "thigh.L", -32 * p, 0, 8 * p)
            set_rot(arm, "shin.L", 52 * p, 0, 0)
            set_rot(arm, "thigh.R", -16 * p, 0, -8 * p)
            set_rot(arm, "shin.R", 34 * p, 0, 0)
            key_all(arm, f)

    bake_nla_action(arm_obj, "Caught", 1, 24, anim_caught)

    bpy.ops.object.mode_set(mode="OBJECT")


def build_character(char_cfg):
    clear_scene()
    cid = char_cfg["id"]
    print(f"Building character: {cid}...")

    # Materials
    m_jacket = make_mat(f"{cid}_jacket", char_cfg["jacket"], roughness=0.62)
    m_pants = make_mat(f"{cid}_pants", char_cfg["pants"], roughness=0.68)
    m_skin = make_mat(f"{cid}_skin", char_cfg["skin"], roughness=0.52)
    m_cap = make_mat(f"{cid}_cap", char_cfg["cap"], roughness=0.55)
    m_shoes = make_mat(f"{cid}_shoes", char_cfg["shoes"], roughness=0.45)
    m_accent = make_mat(f"{cid}_accent", char_cfg["accent"], roughness=0.45)
    m_white = make_mat(f"{cid}_white", "#f8fafc", roughness=0.48)
    m_dark = make_mat(f"{cid}_dark", "#1e293b", roughness=0.55)
    m_metal = make_mat(f"{cid}_metal", "#cbd5e1", roughness=0.3, metallic=0.6)
    m_eye_w = make_mat(f"{cid}_eyew", "#ffffff", roughness=0.18)
    m_iris = make_mat(f"{cid}_iris", char_cfg["iris"], roughness=0.22)
    m_pupil = make_mat(f"{cid}_pupil", "#0f172a", roughness=0.12)
    m_hair = make_mat(f"{cid}_hair", char_cfg["hair"], roughness=0.6)
    m_mouth = make_mat(f"{cid}_mouth", "#9a3412", roughness=0.45)
    m_cheek = make_mat(f"{cid}_cheek", "#fca5a5", roughness=0.6)
    m_glow_cyan = make_mat(f"{cid}_glow_cyan", "#22d3ee", roughness=0.2, emissive=1.4)

    arm_obj = build_armature(f"{cid}_armature")
    parts = []

    def add_rigid(obj, bone_name):
        set_bone_weights_rigid(obj, bone_name)
        parts.append(obj)

    def add_blended(obj, zones):
        set_bone_weights_z_blend(obj, zones)
        parts.append(obj)

    # --- 1. ORGANIC SCULPTED TORSO / HOODIE (hips -> spine -> chest) ---
    # Pelvis & lower shorts
    pelvis_obj = create_sphere("Pelvis", 0.22, scale=(1.04, 0.78, 0.72), loc=(0, 0, 0.80), mat=m_pants, subsurf=0)
    add_rigid(pelvis_obj, "hips")

    belt = create_torus("Belt", 0.21, 0.028, loc=(0, 0, 0.87), scale=(1.04, 0.78, 1.0), mat=m_dark, maj_seg=16, min_seg=8)
    add_rigid(belt, "hips")

    # Sculpted Hoodie Lathe (z = 0.86 to 1.40)
    hoodie_profile = [
        (0.02, 0.86),
        (0.225, 0.87),
        (0.245, 0.96),
        (0.255, 1.08),
        (0.285, 1.24),
        (0.245, 1.35),
        (0.14, 1.40),
        (0.02, 1.40),
    ]
    torso_obj = create_lathe_mesh("Torso", hoodie_profile, 16, scale_xyz=(1.02, 0.76, 1.0), mat=m_jacket, subsurf=1)
    add_blended(torso_obj, [(0.88, "hips"), (1.00, "spine"), (1.16, "chest")])

    # White ribbed hem + graphic chest band + kangaroo pocket
    hem = create_torus("HoodieHem", 0.218, 0.028, loc=(0, 0, 0.88), scale=(1.02, 0.76, 1.0), mat=m_white, maj_seg=16, min_seg=8)
    add_rigid(hem, "spine")

    stripe = create_lathe_mesh(
        "ChestStripe",
        [(0.268, 1.13), (0.278, 1.22)],
        16,
        scale_xyz=(1.03, 0.78, 1.0),
        mat=m_accent,
        subsurf=0,
    )
    add_rigid(stripe, "chest")

    pocket = create_sphere("Pocket", 0.14, scale=(1.15, 0.48, 0.56), loc=(0, -0.17, 0.99), mat=m_jacket, subsurf=0)
    add_rigid(pocket, "spine")

    # Collar, draped back hood (+Y is back!), drawstrings (-Y is front!)
    collar = create_torus("Collar", 0.135, 0.04, loc=(0, -0.01, 1.39), rot=(math.radians(-10), 0, 0), mat=m_jacket, maj_seg=16, min_seg=8)
    add_rigid(collar, "chest")

    hood_back = create_sphere("HoodBack", 0.15, scale=(1.15, 0.75, 0.62), loc=(0, 0.17, 1.35), mat=m_jacket, subsurf=0)
    add_rigid(hood_back, "chest")

    for sx in (-1, 1):
        cord = create_capsule(f"Drawstring_{sx}", 0.012, 0.16, loc=(sx * 0.052, -0.215, 1.26), rot=(0, sx * 0.08, 0), mat=m_white, segs=8, subsurf=0)
        add_rigid(cord, "chest")

    # Street Headphones neatly around neck
    hp_band = create_torus("HpBand", 0.148, 0.019, loc=(0, -0.02, 1.38), rot=(math.radians(-16), 0, 0), mat=m_dark, maj_seg=16, min_seg=8)
    add_rigid(hp_band, "chest")
    for sx in (-1, 1):
        cup = create_sphere(f"HpCup_{sx}", 0.056, scale=(0.62, 1.0, 1.0), loc=(sx * 0.14, -0.13, 1.34), rot=(0, 0, sx * -0.4), mat=m_accent, segs=12, rings=8, subsurf=0)
        add_rigid(cup, "chest")

    # Backpack on back (+Y)
    pack = create_sphere("Backpack", 0.19, scale=(0.95, 0.62, 1.12), loc=(0, 0.22, 1.15), mat=m_cap, subsurf=0)
    add_rigid(pack, "chest")
    pouch = create_sphere("PackPouch", 0.12, scale=(1.05, 0.52, 0.78), loc=(0, 0.30, 1.08), mat=m_accent, subsurf=0)
    add_rigid(pouch, "chest")
    for sx in (-1, 1):
        strap = create_capsule(f"PackStrap_{sx}", 0.024, 0.24, loc=(sx * 0.17, 0.04, 1.35), rot=(math.pi * 0.5, 0, 0), mat=m_dark, segs=8, subsurf=0)
        add_rigid(strap, "chest")

    # --- 2. NECK + SCULPTED HEAD & EXPRESSIVE FACE ---
    neck_obj = create_capsule("Neck", 0.078, 0.17, loc=(0, 0, 1.43), mat=m_skin, segs=12, subsurf=0)
    add_blended(neck_obj, [(1.38, "chest"), (1.44, "neck"), (1.50, "head")])

    # Sculpted cartoon head via Lathe (soft chin, full cheeks, rounded cranium)
    head_profile = [
        (0.015, 1.48),
        (0.115, 1.50),
        (0.205, 1.57),
        (0.248, 1.67),
        (0.246, 1.78),
        (0.21, 1.88),
        (0.12, 1.94),
        (0.015, 1.96),
    ]
    head_obj = create_lathe_mesh("Head", head_profile, 16, scale_xyz=(0.98, 0.94, 1.0), mat=m_skin, subsurf=1)
    add_rigid(head_obj, "head")

    for sx in (-1, 1):
        ear = create_sphere(f"Ear_{sx}", 0.052, scale=(0.78, 0.68, 1.08), loc=(sx * 0.232, 0.01, 1.70), mat=m_skin, subsurf=0)
        add_rigid(ear, "head")
        cheek = create_sphere(f"Cheek_{sx}", 0.044, scale=(1.0, 0.35, 0.58), loc=(sx * 0.135, -0.195, 1.655), mat=m_cheek, subsurf=0)
        add_rigid(cheek, "head")

    nose = create_sphere("Nose", 0.03, scale=(0.95, 1.05, 0.8), loc=(0, -0.232, 1.685), mat=m_skin, subsurf=0)
    add_rigid(nose, "head")

    # Glossy cartoon eyes facing -Y (front)
    for sx in (-1, 1):
        ex = sx * 0.095
        ez = 1.735
        sclera = create_sphere(f"EyeW_{sx}", 0.056, scale=(0.94, 0.48, 1.12), loc=(ex, -0.20, ez), mat=m_eye_w, subsurf=0)
        add_rigid(sclera, "head")
        iris = create_sphere(f"Iris_{sx}", 0.039, scale=(0.94, 0.48, 1.12), loc=(ex, -0.218, ez - 0.002), mat=m_iris, subsurf=0)
        add_rigid(iris, "head")
        pupil = create_sphere(f"Pupil_{sx}", 0.025, scale=(0.94, 0.48, 1.12), loc=(ex, -0.228, ez - 0.002), mat=m_pupil, subsurf=0)
        add_rigid(pupil, "head")
        shine = create_sphere(f"Shine_{sx}", 0.012, loc=(ex - 0.016, -0.241, ez + 0.022), mat=m_eye_w, subsurf=0)
        add_rigid(shine, "head")
        brow = create_capsule(f"Brow_{sx}", 0.017, 0.105, loc=(ex, -0.205, ez + 0.088), rot=(0, math.pi * 0.5 + sx * 0.14, 0), mat=m_hair, subsurf=0)
        add_rigid(brow, "head")

    # Warm curved smile
    smile_c = create_capsule("SmileC", 0.013, 0.072, loc=(0, -0.214, 1.61), rot=(0, math.pi * 0.5, 0), mat=m_mouth, subsurf=0)
    add_rigid(smile_c, "head")
    for sx in (-1, 1):
        sc = create_capsule(f"SmileCorner_{sx}", 0.012, 0.044, loc=(sx * 0.044, -0.208, 1.621), rot=(0, math.pi * 0.5 - sx * 0.45, 0), mat=m_mouth, subsurf=0)
        add_rigid(sc, "head")

    # --- Character-Specific Headgear & Hair ---
    if cid == "mia":
        cuff = create_torus("BeanieCuff", 0.225, 0.048, loc=(0, 0.02, 1.86), rot=(math.radians(12), math.radians(-4), 0), mat=m_cap)
        add_rigid(cuff, "head")
        dome = create_sphere("BeanieDome", 0.24, scale=(1.0, 1.04, 0.76), loc=(0, 0.05, 1.92), mat=m_cap, subsurf=1)
        add_rigid(dome, "head")
        pom = create_sphere("BeaniePom", 0.074, loc=(0.02, 0.18, 2.06), mat=m_accent, subsurf=1)
        add_rigid(pom, "head")
        for sx in (-1, 1):
            bang = create_capsule(f"Bang_{sx}", 0.052, 0.20, loc=(sx * 0.115, -0.185, 1.845), rot=(math.radians(-20), sx * -0.7, sx * 0.2), mat=m_hair, subsurf=1)
            add_rigid(bang, "head")
            tail = create_capsule(f"Tail_{sx}", 0.072, 0.34, loc=(sx * 0.27, 0.14, 1.76), rot=(math.radians(-20), sx * -0.45, 0), mat=m_hair, subsurf=1)
            add_rigid(tail, "head")
    elif cid == "leo":
        visor = create_capsule("CyberVisor", 0.062, 0.34, loc=(0, -0.22, 1.745), rot=(0, math.pi * 0.5, 0), scale=(1.0, 0.62, 1.0), mat=m_glow_cyan, subsurf=1)
        add_rigid(visor, "head")
        band = create_torus("CyberBand", 0.23, 0.034, loc=(0, 0.01, 1.86), mat=m_cap)
        add_rigid(band, "head")
        for i, (lx, ly, lz, rx, ry) in enumerate([
            (0.0, -0.10, 1.96, -0.42, 0.0),
            (0.12, -0.06, 1.95, -0.30, -0.38),
            (-0.12, -0.06, 1.95, -0.30, 0.38),
            (0.0, 0.07, 1.97, 0.32, 0.0),
            (0.15, 0.08, 1.92, 0.20, -0.52),
            (-0.15, 0.08, 1.92, 0.20, 0.52),
        ]):
            sp = create_capsule(f"Spike_{i}", 0.06, 0.23, loc=(lx, ly, lz), rot=(rx, ry, 0), mat=(m_hair if i % 2 == 0 else m_cap), subsurf=1)
            add_rigid(sp, "head")
    else:
        # Kai: Iconic slightly tilted backward street cap + curved layered bangs
        dome = create_sphere("CapDome", 0.25, scale=(1.0, 1.0, 0.68), loc=(0, 0.015, 1.88), rot=(math.radians(5), math.radians(4), 0), mat=m_cap, subsurf=1)
        add_rigid(dome, "head")
        band = create_torus("CapBand", 0.232, 0.024, loc=(0, 0.015, 1.84), rot=(math.radians(5), math.radians(4), 0), mat=m_white)
        add_rigid(band, "head")
        btn = create_sphere("CapBtn", 0.032, loc=(-0.01, 0.015, 2.05), mat=m_accent, subsurf=0)
        add_rigid(btn, "head")
        # Backward brim (+Y is back!)
        brim = create_sphere("CapBrim", 0.19, scale=(1.06, 0.92, 0.16), loc=(0, 0.25, 1.84), rot=(math.radians(-8), 0, 0), mat=m_cap, subsurf=1)
        add_rigid(brim, "head")
        for i, (bx, by, bz, rx, ry, rz) in enumerate([
            (0.04, -0.205, 1.85, -0.32, -0.78, -0.18),
            (-0.09, -0.195, 1.845, -0.36, 0.68, 0.25),
            (0.17, -0.125, 1.81, -0.18, -0.92, -0.55),
            (-0.18, -0.12, 1.805, -0.18, 0.92, 0.55),
        ]):
            lock = create_capsule(f"Bang_{i}", 0.052, 0.19, loc=(bx, by, bz), rot=(rx, ry, rz), mat=m_hair, subsurf=1)
            add_rigid(lock, "head")
        back_hair = create_sphere("BackHair", 0.21, scale=(1.02, 0.58, 0.62), loc=(0, 0.14, 1.73), mat=m_dark, subsurf=1)
        add_rigid(back_hair, "head")

    # --- 3. CONTINUOUS SCULPTED ARMS (smooth shoulder->elbow->wrist deformation!) ---
    for side_label, sx in [("L", 1.0), ("R", -1.0)]:
        arm_mat = m_skin if cid == "mia" else m_jacket
        # Continuous arm mesh from shoulder (z=1.33) down to wrist (z=0.84)
        arm_mesh = create_tapered_limb(
            f"Arm_{side_label}",
            r_top=0.092,
            r_bot=0.062,
            length=0.49,
            z_top=1.33,
            x_pos=sx * 0.295,
            mat=arm_mat,
            segs=14,
            rings=10,
        )
        add_blended(arm_mesh, [(0.86, f"foreArm.{side_label}"), (1.08, f"upperArm.{side_label}"), (1.33, f"upperArm.{side_label}")])
        # Smooth shoulder cap
        sh_cap = create_sphere(f"Shoulder_{side_label}", 0.098, loc=(sx * 0.29, 0, 1.33), mat=m_jacket, subsurf=1)
        add_blended(sh_cap, [(1.26, f"upperArm.{side_label}"), (1.38, "chest")])
        # Sporty wristband
        wrist = create_torus(f"Wrist_{side_label}", 0.064, 0.02, loc=(sx * 0.295, 0, 0.87), mat=m_accent)
        add_rigid(wrist, f"foreArm.{side_label}")
        # Sculpted cartoon hand + thumb
        palm = create_sphere(f"Hand_{side_label}", 0.072, scale=(0.94, 0.88, 1.06), loc=(sx * 0.295, 0, 0.79), mat=m_skin, subsurf=1)
        add_rigid(palm, f"hand.{side_label}")
        thumb = create_sphere(f"Thumb_{side_label}", 0.032, loc=(sx * 0.24, -0.048, 0.81), mat=m_skin, subsurf=0)
        add_rigid(thumb, f"hand.{side_label}")

    # --- 4. CONTINUOUS BAGGY JOGGER LEGS + CHUNKY OVERSIZED SNEAKERS ---
    for side_label, sx in [("L", 1.0), ("R", -1.0)]:
        # Continuous leg mesh from hip (z=0.78) to ankle (z=0.14) with smooth knee bend!
        leg_mesh = create_tapered_limb(
            f"Leg_{side_label}",
            r_top=0.118,
            r_bot=0.076,
            length=0.64,
            z_top=0.78,
            x_pos=sx * 0.14,
            mat=m_pants,
            segs=14,
            rings=12,
        )
        add_blended(leg_mesh, [(0.16, f"shin.{side_label}"), (0.38, f"shin.{side_label}"), (0.50, f"thigh.{side_label}"), (0.78, f"thigh.{side_label}")])

        # Rolled jogger cuff
        cuff = create_torus(f"Cuff_{side_label}", 0.082, 0.026, loc=(sx * 0.14, 0, 0.155), mat=m_white)
        add_rigid(cuff, f"shin.{side_label}")

        # Chunky Oversized Stylized Sneaker (sole bottom sits right at Z = 0.0!)
        fx = sx * 0.14
        sole = create_capsule(
            f"Sole_{side_label}",
            0.135,
            0.46,
            loc=(fx, -0.075, 0.055),
            rot=(math.pi * 0.5, 0, 0),
            scale=(1.04, 0.42, 1.0),
            mat=m_white,
            subsurf=0,
        )
        add_rigid(sole, f"foot.{side_label}")

        shoe_up = create_sphere(
            f"ShoeUpper_{side_label}",
            0.14,
            scale=(0.98, 1.56, 0.72),
            loc=(fx, -0.065, 0.12),
            mat=m_shoes,
            subsurf=0,
        )
        add_rigid(shoe_up, f"foot.{side_label}")

        toe_cap = create_sphere(
            f"ToeCap_{side_label}",
            0.12,
            scale=(1.04, 0.85, 0.62),
            loc=(fx, -0.21, 0.095),
            mat=m_accent,
            subsurf=0,
        )
        add_rigid(toe_cap, f"foot.{side_label}")

        tongue = create_sphere(
            f"Tongue_{side_label}",
            0.08,
            scale=(1.0, 0.65, 0.88),
            loc=(fx, -0.105, 0.205),
            mat=m_white,
            subsurf=0,
        )
        add_rigid(tongue, f"foot.{side_label}")

        for ly in (-0.11, -0.165):
            lace = create_capsule(
                f"Lace_{side_label}_{ly}",
                0.015,
                0.15,
                loc=(fx, ly - 0.03, 0.19 - (-0.11 - ly) * 0.4),
                rot=(0, math.pi * 0.5, 0),
                mat=m_white,
                subsurf=0,
            )
            add_rigid(lace, f"foot.{side_label}")

    # --- 5. JOIN ALL CHARACTER MESHES INTO ONE CLEAN SKINNED MESH ---
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    body_mesh = bpy.context.active_object
    body_mesh.name = f"{cid}_mesh"

    # Bind to Armature via modifier + parent
    body_mesh.parent = arm_obj
    arm_mod = body_mesh.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = arm_obj

    # Bake 9 smooth Bézier NLA animations
    create_character_animations(arm_obj)

    # Export GLB
    out_path = os.path.join(OUT_DIR, f"{cid}.glb")
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    body_mesh.select_set(True)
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
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"Exported {out_path} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    for cfg in CHARACTERS:
        build_character(cfg)
    print("All characters built successfully.")
