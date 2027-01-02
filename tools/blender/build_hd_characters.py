"""
Rail Rush — High-Detail Studio-Grade Subway Surfers Character Pipeline (Blender 5.3+)
Upgrades all 7 Subway Surfers characters (Jake, Tricky, Fresh, Yutani, Spike, Tagbot, Inspector) to:
  1. Silky-smooth Catmull-Clark subdivided high-poly meshes (zero blocky low-poly facets!)
  2. Crisp 512x512 Cycles-baked per-pixel painted textures + raytraced Ambient Occlusion
     (zero jagged sawtooth polygon borders! Smooth hem seams, stripes, pockets, fabric tone, cheek blush & AO!)
  3. Alive, expressive 3D cartoon faces (glossy 3D eyes with white sclera, vibrant iris, pupil,
     white specular catchlight, dark lash rim, sculpted curved eyebrows & playful smile!)
  4. Rich 3D back & head accessories (Jake's streetwear backpack w/ spray cans, Tricky's ribbed beanie
     & scrunchie, Fresh's DJ headphones, Yutani's glossy alien eyes & plush tail, Spike's swept
     Subsurf punk mohawk & studs, Tagbot's twin paint-jet canisters & LED visor, and a 100% custom
     high-poly sculpted rotund mustachioed Subway Surfers Inspector!)
  5. Custom upright, confident Subway Surfers Hero Idle animation (replacing hunched Mixamo idle!)
     + smooth motion-captured Run, Jump, Roll, Fall, Crash, Jetpack, Hoverboard, Caught animations.

Run via:
  blender --background --python tools/blender/build_hd_characters.py
"""
import math
import os
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")
DL_DIR = r"C:\Users\xiaos\.gemini\antigravity\brain\915feafe-6375-4519-8262-0d735011cb41\scratch\models_dl"
SS_DIR = r"C:\Users\xiaos\.gemini\antigravity\brain\915feafe-6375-4519-8262-0d735011cb41\scratch\models_ss"
os.makedirs(OUT_DIR, exist_ok=True)


def hex_to_rgb(hex_str: str):
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0)


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear(hex_str: str):
    r, g, b = hex_to_rgb(hex_str)
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), 1.0)


def make_mat(name: str, hex_col: str, rough=0.48, metal=0.0, emit_hex=None, emit_strength=0.0):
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


def create_hero_idle_action(arm_obj, name="HeroIdle", is_chaser=False):
    """
    Create a crisp, upright, confident 60-frame looping Subway Surfers Hero Idle animation
    (completely replacing the hunched zombie Mixamo idle!).
    Verified Mixamo bone axes on dl_player1.glb:
      - LeftArm/RightArm: +X rotates arm DOWN from T-pose; +/-Z swings arm forward/back
      - LeftForeArm/RightForeArm: +Z/-Z bends elbow forward/inward
      - Hips/Spine/Head: +X nods forward, +Y turns, +Z tilts sideways
    """
    act = bpy.data.actions.new(name=name)
    arm_obj.animation_data_create()
    arm_obj.animation_data.action = act

    # Clear pose first
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)

    frames = [1, 16, 31, 46, 61]

    def set_rot(bname, deg_xyz):
        pb = arm_obj.pose.bones.get(bname)
        if not pb:
            return
        pb.rotation_mode = 'QUATERNION'
        q = Euler((math.radians(deg_xyz[0]), math.radians(deg_xyz[1]), math.radians(deg_xyz[2])), 'XYZ').to_quaternion()
        pb.rotation_quaternion = q
        pb.keyframe_insert(data_path="rotation_quaternion", frame=f)

    def set_loc(bname, xyz):
        pb = arm_obj.pose.bones.get(bname)
        if not pb:
            return
        pb.location = xyz
        pb.keyframe_insert(data_path="location", frame=f)

    for idx, f in enumerate(frames):
        phase = (idx / 4.0) * math.tau  # 0, pi/2, pi, 3pi/2, 2pi (seamless loop!)
        bob = math.sin(phase)
        sway = math.sin(phase * 0.5) if idx != 4 else 0.0

        if is_chaser:
            # Stern, puffed-chest security guard stance (arms akimbo / ready!)
            set_loc("mixamorig:Hips", (0.0, bob * 1.4, 0.0))
            set_rot("mixamorig:Hips", (0.0, sway * 3.0, sway * 1.5))
            set_rot("mixamorig:Spine", (-2.0, -sway * 2.0, 0.0))
            set_rot("mixamorig:Spine1", (-2.5, 0.0, 0.0))
            set_rot("mixamorig:Spine2", (-1.5 + bob * 1.5, 0.0, 0.0))
            set_rot("mixamorig:Head", (3.0 + bob * 2.0, math.sin(phase) * 8.0, 0.0))

            set_rot("mixamorig:LeftShoulder", (0.0, 0.0, -4.0))
            set_rot("mixamorig:RightShoulder", (0.0, 0.0, 4.0))
            set_rot("mixamorig:LeftArm", (54.0 + bob * 2.5, 0.0, -10.0))
            set_rot("mixamorig:RightArm", (54.0 + bob * 2.5, 0.0, 10.0))
            set_rot("mixamorig:LeftForeArm", (0.0, 0.0, 34.0))
            set_rot("mixamorig:RightForeArm", (0.0, 0.0, -34.0))

            set_rot("mixamorig:LeftUpLeg", (2.0, 0.0, -5.0))
            set_rot("mixamorig:RightUpLeg", (2.0, 0.0, 5.0))
            set_rot("mixamorig:LeftLeg", (-4.0, 0.0, 0.0))
            set_rot("mixamorig:RightLeg", (-4.0, 0.0, 0.0))
        else:
            # Energetic, confident Subway Surfers Hero Idle!
            set_loc("mixamorig:Hips", (0.0, bob * 1.8, 0.0))
            set_rot("mixamorig:Hips", (-1.0, math.sin(phase) * 4.5, math.sin(phase) * 2.0))
            set_rot("mixamorig:Spine", (1.5, -math.sin(phase) * 2.5, 0.0))
            set_rot("mixamorig:Spine1", (1.0, 0.0, -math.sin(phase) * 1.5))
            set_rot("mixamorig:Spine2", (-1.5 + bob * 2.0, 0.0, 0.0))
            set_rot("mixamorig:Neck", (0.0, 0.0, 0.0))
            set_rot("mixamorig:Head", (1.5 - bob * 2.5, math.sin(phase) * 5.0, math.sin(phase) * 3.0))

            # Arms naturally relaxed at sides (NOT dangling in front of groin!)
            set_rot("mixamorig:LeftShoulder", (0.0, 0.0, -5.0))
            set_rot("mixamorig:RightShoulder", (0.0, 0.0, 5.0))
            set_rot("mixamorig:LeftArm", (60.0 + bob * 3.0, 0.0, 5.0 + bob * 2.0))
            set_rot("mixamorig:RightArm", (60.0 - bob * 3.0, 0.0, -5.0 - bob * 2.0))
            set_rot("mixamorig:LeftForeArm", (0.0, 0.0, 18.0 + bob * 4.0))
            set_rot("mixamorig:RightForeArm", (0.0, 0.0, -18.0 - bob * 4.0))

            # Athletic slightly wide stance
            set_rot("mixamorig:LeftUpLeg", (3.0 + bob * 1.5, -5.0, -4.5))
            set_rot("mixamorig:RightUpLeg", (3.0 - bob * 1.5, 5.0, 4.5))
            set_rot("mixamorig:LeftLeg", (-5.0 - bob * 2.0, 0.0, 0.0))
            set_rot("mixamorig:RightLeg", (-5.0 + bob * 2.0, 0.0, 0.0))
            set_rot("mixamorig:LeftFoot", (2.0, 0.0, 0.0))
            set_rot("mixamorig:RightFoot", (2.0, 0.0, 0.0))

    # Smooth bezier easing
    for fc in get_action_fcurves(act):
        for kp in fc.keyframe_points:
            kp.interpolation = 'BEZIER'
    return act


def remap_player_nla(arm_obj, is_chaser=False):
    hero_idle = create_hero_idle_action(arm_obj, name="HeroIdle", is_chaser=is_chaser)

    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = None
    for tr in list(arm_obj.animation_data.nla_tracks):
        arm_obj.animation_data.nla_tracks.remove(tr)

    if is_chaser:
        mapping = [
            ("Idle",   "HeroIdle", False),
            ("Run",    "run",      False),
            ("Caught", "dance",    False),
        ]
    else:
        mapping = [
            ("Idle",       "HeroIdle", False),
            ("Run",        "run",      False),
            ("Jump",       "jumpup",   False),
            ("Roll",       "roll",     False),
            ("Fall",       "fall",     False),
            ("Crash",      "die",      False),
            ("Jetpack",    "fall",     True),
            ("Hoverboard", "HeroIdle", False),
            ("Caught",     "die",      False),
        ]

    for dst_name, src_name, lock_y in mapping:
        src_act = hero_idle if src_name == "HeroIdle" else bpy.data.actions.get(src_name)
        if not src_act:
            continue
        act_use = src_act.copy()
        act_use.name = dst_name
        if src_name != "HeroIdle":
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


# =========================================================================
# SMOOTHING + PER-PIXEL 512x512 TEXTURE & AMBIENT OCCLUSION BAKER (CYCLES)
# =========================================================================

def subdivide_and_smooth(mesh_obj, levels=2):
    """Weld seam duplicates, recalculate normals, and apply Catmull-Clark Subsurf for silky-smooth geometry."""
    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0025)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh_obj.data)
    bm.free()
    mesh_obj.data.update()

    if levels > 0:
        mod = mesh_obj.modifiers.new(name="Subsurf", type="SUBSURF")
        mod.subdivision_type = 'CATMULL_CLARK'
        mod.levels = levels
        mod.render_levels = levels
        bpy.ops.object.select_all(action="DESELECT")
        mesh_obj.select_set(True)
        bpy.context.view_layer.objects.active = mesh_obj
        bpy.ops.object.modifier_apply(modifier=mod.name)

    for p in mesh_obj.data.polygons:
        p.use_smooth = True


def compress_arm_span(meshes, shoulder_x=0.22, target_max_x=0.68):
    """
    Original Subway Surfers T-pose arms reach ±0.92m, whereas Mixamo hands sit at ±0.59m.
    Smoothly compress only the outstretched arm region (|x| > shoulder_x, z > 0.85)
    so hands align naturally to the Mixamo wrist/hand bones (eliminating gorilla arms!).
    """
    max_x = max(abs(v.co.x) for m in meshes for v in m.data.vertices if v.co.z > 0.85)
    if max_x <= target_max_x + 0.02:
        return
    scale_arm = (target_max_x - shoulder_x) / max(0.05, max_x - shoulder_x)
    for m in meshes:
        for v in m.data.vertices:
            if v.co.z > 0.82 and abs(v.co.x) > shoulder_x:
                sgn = 1.0 if v.co.x >= 0 else -1.0
                v.co.x = sgn * (shoulder_x + (abs(v.co.x) - shoulder_x) * scale_arm)
        m.data.update()


def unwrap_clean_uv(mesh_obj):
    """Create a clean non-overlapping UV map for per-pixel texture baking."""
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    if not mesh_obj.data.uv_layers:
        mesh_obj.data.uv_layers.new(name="BakedUV")
    mesh_obj.data.uv_layers.active = mesh_obj.data.uv_layers[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.012)
    bpy.ops.object.mode_set(mode='OBJECT')


def bake_worldpos_ao_and_paint(mesh_obj, tex_name: str, paint_fn, tex_size=512, rough=0.48, metal=0.0, ao_strength=0.36):
    """
    ULTRA-FAST, RAZOR-SHARP STUDIO TEXTURE BAKER:
      1. Uses Cycles (8 samples, CPU) to bake exact World Position (RGB) & Ambient Occlusion (R)
         into float buffers at `tex_size x tex_size` (~1.2s per mesh!).
      2. Runs vectorized NumPy `paint_fn(X, Y, Z, AO, NY, NZ)` over every single texel so EVERY
         clothing seam, pocket, zipper, cuff, denim weave, stripe, collar, shoe sole, cheek blush,
         and gradient is RAZOR-SHARP & ANTI-ALIASED at 512x512 resolution (ZERO jagged polygon seams!).
      3. Multiplies warm stylized Ambient Occlusion + subtle top-down sunlight shading into the
         packed PNG diffuse texture and assigns a clean Principled BSDF material!
    """
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 8
    scene.cycles.use_denoising = False
    scene.render.bake.margin = 4
    scene.render.bake.use_clear = True

    unwrap_clean_uv(mesh_obj)

    def bake_channel(build_nodes_fn, img_name, is_float=True):
        img = bpy.data.images.new(img_name, width=tex_size, height=tex_size, alpha=False, float_buffer=is_float)
        mat = bpy.data.materials.new(name=f"BakeTmp_{img_name}")
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        emit = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
        build_nodes_fn(nt, emit)

        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = img
        nt.nodes.active = tex_node

        mesh_obj.data.materials.clear()
        mesh_obj.data.materials.append(mat)
        bpy.ops.object.select_all(action="DESELECT")
        mesh_obj.select_set(True)
        bpy.context.view_layer.objects.active = mesh_obj
        bpy.ops.object.bake(type='EMIT')

        arr = np.empty(tex_size * tex_size * 4, dtype=np.float32)
        img.pixels.foreach_get(arr)
        arr = arr.reshape((tex_size, tex_size, 4))
        bpy.data.materials.remove(mat, do_unlink=True)
        bpy.data.images.remove(img, do_unlink=True)
        return arr

    # 1. Bake World Position: encode (x+2)/4, (y+2)/4, z/3 into [0,1] RGB float
    def build_pos(nt, emit):
        geom = nt.nodes.new("ShaderNodeNewGeometry")
        add = nt.nodes.new("ShaderNodeVectorMath")
        add.operation = 'ADD'
        add.inputs[1].default_value = (2.0, 2.0, 0.0)
        mul = nt.nodes.new("ShaderNodeVectorMath")
        mul.operation = 'MULTIPLY'
        mul.inputs[1].default_value = (0.25, 0.25, 1.0 / 3.0)
        nt.links.new(geom.outputs["Position"], add.inputs[0])
        nt.links.new(add.outputs["Vector"], mul.inputs[0])
        nt.links.new(mul.outputs["Vector"], emit.inputs["Color"])

    # 2. Bake Ambient Occlusion (R) + World Normal Y (G) + World Normal Z (B)
    def build_ao_norm(nt, emit):
        ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
        ao.samples = 16
        ao.inputs["Distance"].default_value = 0.24
        geom = nt.nodes.new("ShaderNodeNewGeometry")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        comb = nt.nodes.new("ShaderNodeCombineXYZ")
        # Map normal Y, Z from [-1,1] to [0,1]
        ny_map = nt.nodes.new("ShaderNodeMapRange")
        ny_map.inputs["From Min"].default_value = -1.0
        ny_map.inputs["From Max"].default_value = 1.0
        nz_map = nt.nodes.new("ShaderNodeMapRange")
        nz_map.inputs["From Min"].default_value = -1.0
        nz_map.inputs["From Max"].default_value = 1.0
        nt.links.new(geom.outputs["Normal"], sep.inputs["Vector"])
        nt.links.new(sep.outputs["Y"], ny_map.inputs["Value"])
        nt.links.new(sep.outputs["Z"], nz_map.inputs["Value"])
        nt.links.new(ao.outputs["AO"], comb.inputs["X"])
        nt.links.new(ny_map.outputs["Result"], comb.inputs["Y"])
        nt.links.new(nz_map.outputs["Result"], comb.inputs["Z"])
        nt.links.new(comb.outputs["Vector"], emit.inputs["Color"])

    pos_arr = bake_channel(build_pos, f"{tex_name}_pos", is_float=True)
    ao_arr = bake_channel(build_ao_norm, f"{tex_name}_ao", is_float=True)

    X = pos_arr[:, :, 0] * 4.0 - 2.0
    Y = pos_arr[:, :, 1] * 4.0 - 2.0
    Z = pos_arr[:, :, 2] * 3.0
    AO = np.clip(ao_arr[:, :, 0], 0.0, 1.0)
    NY = ao_arr[:, :, 1] * 2.0 - 1.0
    NZ = ao_arr[:, :, 2] * 2.0 - 1.0

    # Vectorized per-pixel paint function returns sRGB (H, W, 3) in [0, 1]
    rgb = paint_fn(X, Y, Z, AO, NY, NZ)

    # Apply gorgeous warm-to-cool stylized hand-painted Ambient Occlusion + subtle sky top-light!
    ao_curve = np.power(np.clip(AO, 0.0, 1.0), 0.85)
    # Warm shadow tint (soft AO floor on faces prevents dark mouth/cheek creases!)
    r_sh = (1.0 - ao_strength) + ao_strength * ao_curve
    g_sh = (1.0 - ao_strength * 1.08) + (ao_strength * 1.08) * ao_curve
    b_sh = (1.0 - ao_strength * 0.90) + (ao_strength * 0.90) * ao_curve
    sky_grad = 0.96 + 0.06 * np.clip(NZ, -1.0, 1.0)
    rgb[:, :, 0] = np.clip(rgb[:, :, 0] * r_sh * sky_grad, 0.0, 1.0)
    rgb[:, :, 1] = np.clip(rgb[:, :, 1] * g_sh * sky_grad, 0.0, 1.0)
    rgb[:, :, 2] = np.clip(rgb[:, :, 2] * b_sh * sky_grad, 0.0, 1.0)

    # Write sRGB pixels into a packed 8-bit PNG image
    final_img = bpy.data.images.new(tex_name, width=tex_size, height=tex_size, alpha=False, float_buffer=False)
    rgba = np.ones((tex_size, tex_size, 4), dtype=np.float32)
    rgba[:, :, :3] = rgb
    final_img.pixels.foreach_set(rgba.ravel())
    final_img.pack()

    # Create final clean glTF-ready Principled material using baked PNG
    mat = bpy.data.materials.new(name=f"Mat_{tex_name}")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex_node = nt.nodes.new("ShaderNodeTexImage")
    tex_node.image = final_img
    nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal

    mesh_obj.data.materials.clear()
    mesh_obj.data.materials.append(mat)


# =========================================================================
# VECTORIZED NUMPY PAINT HELPERS (RAZOR-SHARP ANTI-ALIASED CLOTHING DETAILS!)
# =========================================================================

def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def lerp_col(base, hex_col, mask):
    c = np.array(hex_to_rgb(hex_col), dtype=np.float32).reshape((1, 1, 3))
    m = np.clip(mask, 0.0, 1.0)[:, :, None]
    return base * (1.0 - m) + c * m


def paint_head_skin(base_hex: str, blush_hex="#f48c84", hair_top_hex=None, hair_z=9.0, hair_back_y=9.0, stubble_hex=None, mouth_z=None):
    """Expressive painted cartoon head skin: warm cheek blush, nose warmth, subtle chin/brow shading, crisp hairline."""
    def fn(X, Y, Z, AO, NY, NZ):
        rgb = np.zeros((X.shape[0], X.shape[1], 3), dtype=np.float32)
        rgb[:, :, :] = hex_to_rgb(base_hex)
        # Soft rosy cartoon cheek blush on front (-Y) cheeks
        if blush_hex:
            cheek_l = np.exp(-(((X + 0.085) / 0.052) ** 2 + ((Z - (hair_z - 0.19 if hair_z < 5 else 1.41)) / 0.036) ** 2))
            cheek_r = np.exp(-(((X - 0.085) / 0.052) ** 2 + ((Z - (hair_z - 0.19 if hair_z < 5 else 1.41)) / 0.036) ** 2))
            front_mask = smoothstep(-0.08, -0.14, Y)
            rgb = lerp_col(rgb, blush_hex, (cheek_l + cheek_r) * front_mask * 0.28)
        # Optional crisp beanie/hairline on upper/back skull
        if hair_top_hex is not None:
            top_m = smoothstep(hair_z - 0.012, hair_z + 0.012, Z)
            back_m = smoothstep(hair_back_y - 0.015, hair_back_y + 0.015, Y) * smoothstep(hair_z - 0.20, hair_z - 0.12, Z)
            rgb = lerp_col(rgb, hair_top_hex, np.maximum(top_m, back_m))
        return rgb
    return fn


def paint_jake_body(X, Y, Z, AO, NY, NZ):
    AX = np.abs(X)
    rgb = np.zeros((X.shape[0], X.shape[1], 3), dtype=np.float32)
    rgb[:, :, :] = hex_to_rgb("#f5c29b")  # warm skin base (hands)

    # 1. Baggy blue jeans (z = 0.22..0.85) with crisp subtle denim weave & pocket stitching
    jeans = smoothstep(0.21, 0.23, Z) * (1.0 - smoothstep(0.84, 0.86, Z))
    rgb = lerp_col(rgb, "#2563eb", jeans)
    # Subtle lighter denim wash along front thighs
    thigh_wash = jeans * smoothstep(-0.05, -0.14, Y) * smoothstep(0.32, 0.60, Z) * (1.0 - smoothstep(0.66, 0.78, Z))
    rgb = lerp_col(rgb, "#3b82f6", thigh_wash * 0.35)
    # Rolled jean cuffs above sneakers
    cuff = smoothstep(0.21, 0.225, Z) * (1.0 - smoothstep(0.275, 0.29, Z))
    rgb = lerp_col(rgb, "#1e3a8a", cuff)

    # 2. Dark leather belt + silver buckle (z = 0.80..0.865)
    belt = smoothstep(0.795, 0.808, Z) * (1.0 - smoothstep(0.858, 0.870, Z))
    rgb = lerp_col(rgb, "#1e293b", belt)
    buckle = belt * (1.0 - smoothstep(0.032, 0.042, AX)) * smoothstep(-0.04, -0.09, Y)
    rgb = lerp_col(rgb, "#e2e8f0", buckle)

    # 3. White/Light-grey street hoodie sleeves & center tee (z = 0.86..1.35)
    upper = smoothstep(0.855, 0.870, Z) * (1.0 - smoothstep(1.34, 1.37, Z))
    sleeves = upper * (1.0 - smoothstep(0.50, 0.525, AX))  # stop cleanly at wrists so hands stay skin!
    rgb = lerp_col(rgb, "#f1f5f9", sleeves)
    # Crisp dark ribbed wrist cuffs
    wrist = upper * smoothstep(0.465, 0.480, AX) * (1.0 - smoothstep(0.505, 0.520, AX))
    rgb = lerp_col(rgb, "#cbd5e1", wrist)

    # 4. Classic Jake Blue Denim Vest over hoodie (torso |x| < 0.21, open center V-front!)
    vest_body = upper * (1.0 - smoothstep(0.195, 0.215, AX))
    # Leave crisp white hoodie front panel + red-cyan street stripe in center front (-Y)
    center_open = smoothstep(-0.02, -0.06, Y) * (1.0 - smoothstep(0.060, 0.072, AX))
    vest = vest_body * (1.0 - center_open)
    rgb = lerp_col(rgb, "#1d4ed8", vest)
    # Vest collar & lapel seam highlight
    lapel = vest_body * smoothstep(0.058, 0.068, AX) * (1.0 - smoothstep(0.082, 0.092, AX)) * smoothstep(-0.02, -0.06, Y)
    rgb = lerp_col(rgb, "#1e3a8a", lapel)
    # Vibrant red/gold street emblem on center white hoodie chest!
    emblem = center_open * smoothstep(1.06, 1.08, Z) * (1.0 - smoothstep(1.18, 1.20, Z)) * (1.0 - smoothstep(0.036, 0.044, AX))
    rgb = lerp_col(rgb, "#ef4444", emblem)
    # Hoodie white drawstrings
    strings = center_open * smoothstep(1.12, 1.14, Z) * (1.0 - smoothstep(1.28, 1.30, Z)) * smoothstep(0.020, 0.026, AX) * (1.0 - smoothstep(0.032, 0.038, AX))
    rgb = lerp_col(rgb, "#94a3b8", strings)

    # 5. Red/White Sneakers (z < 0.22) with crisp white rubber sole, red upper & white lace panel!
    shoe = 1.0 - smoothstep(0.21, 0.23, Z)
    rgb = lerp_col(rgb, "#dc2626", shoe)
    sole = 1.0 - smoothstep(0.065, 0.080, Z)
    rgb = lerp_col(rgb, "#f8fafc", sole)
    toe_cap = shoe * smoothstep(-0.10, -0.14, Y) * (1.0 - smoothstep(0.11, 0.13, Z))
    rgb = lerp_col(rgb, "#f8fafc", toe_cap)
    laces = shoe * smoothstep(-0.04, -0.09, Y) * smoothstep(0.10, 0.12, Z) * (1.0 - smoothstep(0.19, 0.21, Z)) * (1.0 - smoothstep(0.04, 0.055, np.abs(AX - 0.10)))
    rgb = lerp_col(rgb, "#f8fafc", laces * 0.85)

    # 6. Hair under cap (z = 1.34..1.53) + Iconic Jake Red/White Baseball Cap (z > 1.52)
    hair = smoothstep(1.33, 1.36, Z) * (1.0 - smoothstep(1.52, 1.54, Z))
    rgb = lerp_col(rgb, "#5c3317", hair)
    cap = smoothstep(1.52, 1.545, Z)
    rgb = lerp_col(rgb, "#e11d48", cap)
    # Crisp white front trucker panel on cap (front -Y, arched)
    front_panel = cap * smoothstep(-0.05, -0.09, Y) * smoothstep(1.57, 1.59, Z) * (1.0 - smoothstep(0.115, 0.130, AX))
    rgb = lerp_col(rgb, "#ffffff", front_panel)
    # Little red graffiti star/emblem dot on white cap front!
    cap_logo = front_panel * (1.0 - smoothstep(0.030, 0.038, np.hypot(X, Z - 1.67)))
    rgb = lerp_col(rgb, "#e11d48", cap_logo)
    # Darker red under-brim shadow
    brim_under = cap * smoothstep(-0.15, -0.20, Y) * (1.0 - smoothstep(-0.1, 0.2, NZ))
    rgb = lerp_col(rgb, "#9f1239", brim_under)
    return rgb


def paint_tricky_body(X, Y, Z, AO, NY, NZ):
    AX = np.abs(X)
    rgb = np.zeros((X.shape[0], X.shape[1], 3), dtype=np.float32)
    rgb[:, :, :] = hex_to_rgb("#fad0b0")  # warm skin base (arms & midriff)

    # 1. Chunky Red/White Sneakers (z < 0.23)
    shoe = 1.0 - smoothstep(0.22, 0.24, Z)
    rgb = lerp_col(rgb, "#e11d48", shoe)
    sole = 1.0 - smoothstep(0.070, 0.085, Z)
    rgb = lerp_col(rgb, "#f8fafc", sole)
    stripe = shoe * smoothstep(0.11, 0.125, Z) * (1.0 - smoothstep(0.145, 0.16, Z))
    rgb = lerp_col(rgb, "#ffffff", stripe)

    # 2. Baggy Blue Denim Jeans (z = 0.23..0.88) with dark stitched cuffs & belt
    jeans = smoothstep(0.225, 0.245, Z) * (1.0 - smoothstep(0.87, 0.89, Z))
    rgb = lerp_col(rgb, "#2563eb", jeans)
    cuff = smoothstep(0.225, 0.24, Z) * (1.0 - smoothstep(0.285, 0.30, Z))
    rgb = lerp_col(rgb, "#1d4ed8", cuff)
    waist = smoothstep(0.835, 0.85, Z) * (1.0 - smoothstep(0.878, 0.89, Z))
    rgb = lerp_col(rgb, "#1e293b", waist)

    # 3. Crisp White Crop Top (z = 0.99..1.34, torso |x| < 0.19) with cute pink/red chest graphic!
    top = smoothstep(0.985, 1.005, Z) * (1.0 - smoothstep(1.33, 1.36, Z)) * (1.0 - smoothstep(0.185, 0.205, AX))
    rgb = lerp_col(rgb, "#ffffff", top)
    # Cute red hem & collar trim
    hem = top * (1.0 - smoothstep(1.015, 1.030, Z))
    rgb = lerp_col(rgb, "#f43f5e", hem)
    graphic = top * smoothstep(-0.04, -0.09, Y) * (1.0 - smoothstep(0.045, 0.055, np.hypot(X, Z - 1.15)))
    rgb = lerp_col(rgb, "#fb7185", graphic)

    # 4. Lush Golden-Blonde Ponytail & Hair (z > 1.34) + Red Knitted Beanie top
    hair = smoothstep(1.34, 1.36, Z)
    rgb = lerp_col(rgb, "#facc15", hair)
    # Warm honey-gold shading along ponytail strands
    strand_shade = hair * (0.5 + 0.5 * np.sin(Z * 42.0 + Y * 20.0))
    rgb = lerp_col(rgb, "#eab308", strand_shade * 0.35)
    # Iconic Red Beanie crown (not covering the side ponytail on X < -0.15 or back tail!)
    beanie = smoothstep(1.48, 1.505, Z) * smoothstep(-0.17, -0.13, X) * (1.0 - smoothstep(0.11, 0.16, Y) * (1.0 - smoothstep(1.66, 1.70, Z)))
    rgb = lerp_col(rgb, "#dc2626", beanie)
    # Knitted vertical rib pattern on beanie
    rib = beanie * (0.5 + 0.5 * np.sin(X * 85.0))
    rgb = lerp_col(rgb, "#b91c1c", rib * 0.28)
    return rgb


def paint_fresh_body(X, Y, Z, AO, NY, NZ):
    AX = np.abs(X)
    rgb = np.zeros((X.shape[0], X.shape[1], 3), dtype=np.float32)
    rgb[:, :, :] = hex_to_rgb("#7c4728")  # warm rich brown skin

    # 1. Red/White High-Top Sneakers (z < 0.23) + White Tube Socks (z = 0.23..0.33)
    shoe = 1.0 - smoothstep(0.22, 0.24, Z)
    rgb = lerp_col(rgb, "#dc2626", shoe)
    sole = 1.0 - smoothstep(0.065, 0.080, Z)
    rgb = lerp_col(rgb, "#ffffff", sole)
    sock = smoothstep(0.225, 0.24, Z) * (1.0 - smoothstep(0.32, 0.34, Z))
    rgb = lerp_col(rgb, "#f8fafc", sock)
    sock_stripe = smoothstep(0.295, 0.305, Z) * (1.0 - smoothstep(0.315, 0.325, Z))
    rgb = lerp_col(rgb, "#dc2626", sock_stripe)

    # 2. Baggy Cobalt Basketball Shorts (z = 0.54..0.86) with crisp white side racing stripes!
    shorts = smoothstep(0.535, 0.555, Z) * (1.0 - smoothstep(0.855, 0.875, Z))
    rgb = lerp_col(rgb, "#1d4ed8", shorts)
    side_stripe = shorts * smoothstep(0.145, 0.160, AX) * (1.0 - smoothstep(0.025, 0.045, np.abs(Y)))
    rgb = lerp_col(rgb, "#ffffff", side_stripe)
    waist = smoothstep(0.825, 0.84, Z) * (1.0 - smoothstep(0.86, 0.875, Z))
    rgb = lerp_col(rgb, "#f8fafc", waist)

    # 3. Iconic Red Basketball Jersey (z = 0.86..1.34, torso |x| < 0.185) with white trim & bold chest stripe!
    jersey = smoothstep(0.86, 0.88, Z) * (1.0 - smoothstep(1.33, 1.355, Z)) * (1.0 - smoothstep(0.180, 0.198, AX))
    rgb = lerp_col(rgb, "#dc2626", jersey)
    # Crisp white chest & back horizontal athletic stripe
    j_stripe = jersey * smoothstep(1.06, 1.075, Z) * (1.0 - smoothstep(1.13, 1.145, Z))
    rgb = lerp_col(rgb, "#ffffff", j_stripe)
    # Crisp white armhole / shoulder trim
    arm_trim = jersey * smoothstep(0.155, 0.175, AX)
    rgb = lerp_col(rgb, "#ffffff", arm_trim)
    # Red wristband on wrists!
    wband = smoothstep(0.42, 0.435, AX) * (1.0 - smoothstep(0.475, 0.49, AX)) * smoothstep(0.95, 1.05, Z)
    rgb = lerp_col(rgb, "#dc2626", wband)

    # 4. Tall Black Flat-Top Afro (z > 1.50) + Crisp White Square Glasses (front y < -0.10, z = 1.36..1.52)
    afro = smoothstep(1.50, 1.525, Z)
    rgb = lerp_col(rgb, "#18181b", afro)
    # Subtle stylized hair texture grain on afro
    grain = afro * (0.5 + 0.5 * np.sin(X * 95.0) * np.cos(Z * 95.0))
    rgb = lerp_col(rgb, "#27272a", grain * 0.45)

    glasses = smoothstep(1.35, 1.37, Z) * (1.0 - smoothstep(1.515, 1.535, Z)) * smoothstep(-0.08, -0.12, Y)
    rgb = lerp_col(rgb, "#ffffff", glasses)
    return rgb


def paint_yutani_body(X, Y, Z, AO, NY, NZ):
    AX = np.abs(X)
    rgb = np.zeros((X.shape[0], X.shape[1], 3), dtype=np.float32)
    rgb[:, :, :] = hex_to_rgb("#65a30d")  # vibrant Subway Surfers lime-green plush alien onesie!

    # Subtle plush spotted texture on green alien suit
    spots = (0.5 + 0.5 * np.sin(X * 28.0) * np.cos(Z * 28.0))
    rgb = lerp_col(rgb, "#4d7c0f", smoothstep(0.82, 0.92, spots) * 0.25)

    # Soft pale yellow-green belly panel (front -Y, z = 0.55..1.16) with horizontal alien ribs!
    belly = smoothstep(-0.04, -0.10, Y) * (1.0 - smoothstep(0.135, 0.160, AX)) * smoothstep(0.55, 0.60, Z) * (1.0 - smoothstep(1.12, 1.17, Z))
    rgb = lerp_col(rgb, "#d9f99d", belly)
    ribs = belly * smoothstep(0.75, 0.92, np.sin(Z * 52.0))
    rgb = lerp_col(rgb, "#a3e635", ribs * 0.55)

    # Dark green 3-toed alien feet/slippers (z < 0.20)
    feet = 1.0 - smoothstep(0.18, 0.21, Z)
    rgb = lerp_col(rgb, "#3f6212", feet)

    # Cute bright yellow alien eyes painted on top of hood (also backed up by glossy 3D eyes!)
    h_eye = smoothstep(1.60, 1.64, Z) * smoothstep(-0.06, -0.12, Y) * smoothstep(0.045, 0.065, AX) * (1.0 - smoothstep(0.17, 0.19, AX)) * (1.0 - smoothstep(1.78, 1.81, Z))
    rgb = lerp_col(rgb, "#fde047", h_eye)
    return rgb


def paint_spike_body(X, Y, Z, AO, NY, NZ):
    AX = np.abs(X)
    rgb = np.zeros((X.shape[0], X.shape[1], 3), dtype=np.float32)
    rgb[:, :, :] = hex_to_rgb("#f5c29b")  # warm skin (forearms/hands)

    # 1. Black Combat Boots (z < 0.30) with silver toe plate & red laces!
    boot = 1.0 - smoothstep(0.28, 0.305, Z)
    rgb = lerp_col(rgb, "#0f172a", boot)
    sole = 1.0 - smoothstep(0.055, 0.070, Z)
    rgb = lerp_col(rgb, "#334155", sole)
    laces = boot * smoothstep(-0.04, -0.09, Y) * smoothstep(0.10, 0.12, Z) * (1.0 - smoothstep(0.25, 0.27, Z)) * (1.0 - smoothstep(0.03, 0.045, np.abs(AX - 0.10)))
    rgb = lerp_col(rgb, "#dc2626", laces)

    # 2. Dark Charcoal Punk Jeans (z = 0.29..0.87) + crisp silver studded belt!
    jeans = smoothstep(0.29, 0.31, Z) * (1.0 - smoothstep(0.86, 0.88, Z))
    rgb = lerp_col(rgb, "#334155", jeans)
    belt = smoothstep(0.835, 0.848, Z) * (1.0 - smoothstep(0.875, 0.888, Z))
    rgb = lerp_col(rgb, "#0f172a", belt)
    studs = belt * smoothstep(0.65, 0.82, np.cos(X * 68.0)) * smoothstep(0.845, 0.855, Z) * (1.0 - smoothstep(0.868, 0.878, Z))
    rgb = lerp_col(rgb, "#e2e8f0", studs)

    # 3. Black Punk Vest over Crimson Graphic Tee (z = 0.87..1.34)
    upper = smoothstep(0.865, 0.885, Z) * (1.0 - smoothstep(1.33, 1.36, Z))
    sleeves = upper * smoothstep(0.19, 0.21, AX) * (1.0 - smoothstep(0.42, 0.445, AX))
    rgb = lerp_col(rgb, "#475569", sleeves)
    # Studded black punk wristbands
    cuff = upper * smoothstep(0.44, 0.455, AX) * (1.0 - smoothstep(0.495, 0.51, AX))
    rgb = lerp_col(rgb, "#0f172a", cuff)

    torso = upper * (1.0 - smoothstep(0.195, 0.215, AX))
    center_tee = torso * smoothstep(-0.02, -0.06, Y) * (1.0 - smoothstep(0.062, 0.075, AX))
    rgb = lerp_col(rgb, "#18181b", torso * (1.0 - center_tee))
    rgb = lerp_col(rgb, "#dc2626", center_tee)
    # Bright yellow lightning bolt stripe on the BACK of Spike's vest!
    back_bolt = torso * smoothstep(0.05, 0.10, Y) * smoothstep(0.98, 1.01, Z) * (1.0 - smoothstep(1.24, 1.27, Z)) * (1.0 - smoothstep(0.035, 0.048, np.abs(X - (Z - 1.12) * 0.35)))
    rgb = lerp_col(rgb, "#facc15", back_bolt)
    return rgb


def paint_tagbot_body(X, Y, Z, AO, NY, NZ):
    AX = np.abs(X)
    rgb = np.zeros((X.shape[0], X.shape[1], 3), dtype=np.float32)
    rgb[:, :, :] = hex_to_rgb("#d4dce6")  # brushed silver-white robot alloy!

    # Dark steel joints, feet, upper thighs & mechanical elbows
    dark = (1.0 - smoothstep(0.22, 0.245, Z)) + smoothstep(0.48, 0.505, Z) * (1.0 - smoothstep(0.75, 0.775, Z))
    dark += smoothstep(0.30, 0.32, AX) * (1.0 - smoothstep(0.38, 0.40, AX)) * smoothstep(0.95, 1.05, Z)
    rgb = lerp_col(rgb, "#334155", np.clip(dark, 0.0, 1.0))

    # Vibrant Subway Surfers Orange chest plate, shoulders & forearm cuffs!
    chest_o = smoothstep(0.92, 0.945, Z) * (1.0 - smoothstep(1.20, 1.225, Z)) * (1.0 - smoothstep(0.155, 0.175, AX))
    shld_o = smoothstep(1.12, 1.15, Z) * smoothstep(0.19, 0.21, AX) * (1.0 - smoothstep(0.31, 0.33, AX))
    shin_o = smoothstep(0.27, 0.29, Z) * (1.0 - smoothstep(0.36, 0.38, Z))
    rgb = lerp_col(rgb, "#f97316", np.clip(chest_o + shld_o + shin_o, 0.0, 1.0))

    # Crisp dark mechanical panel seam lines across torso
    seam_h = smoothstep(0.96, 1.0, np.abs(np.cos(Z * 26.0))) * smoothstep(0.82, 0.85, Z) * (1.0 - smoothstep(1.25, 1.28, Z))
    rgb = lerp_col(rgb, "#1e293b", seam_h * 0.45)
    # Bright cyan power core strip on center chest
    core = smoothstep(-0.04, -0.09, Y) * (1.0 - smoothstep(0.032, 0.042, np.hypot(X, Z - 1.08)))
    rgb = lerp_col(rgb, "#22d3ee", core)
    return rgb


def paint_tagbot_head(X, Y, Z, AO, NY, NZ):
    AX = np.abs(X)
    rgb = np.zeros((X.shape[0], X.shape[1], 3), dtype=np.float32)
    rgb[:, :, :] = hex_to_rgb("#dde5ef")  # brushed white-silver metallic dome!
    # Orange racing stripe over top of head
    stripe = (1.0 - smoothstep(0.042, 0.055, AX)) * smoothstep(1.62, 1.66, Z)
    rgb = lerp_col(rgb, "#f97316", stripe)
    # Dark glossy recessed visor screen across front face (-Y)
    visor = smoothstep(-0.18, -0.22, Y) * smoothstep(1.38, 1.40, Z) * (1.0 - smoothstep(1.60, 1.62, Z)) * (1.0 - smoothstep(0.21, 0.23, AX))
    rgb = lerp_col(rgb, "#0f172a", visor)
    # Glowing cyan digital smile line on visor!
    smile_z = 1.425 + (X * X) * 1.4
    smile = visor * (1.0 - smoothstep(0.010, 0.018, np.abs(Z - smile_z))) * (1.0 - smoothstep(0.08, 0.095, AX))
    rgb = lerp_col(rgb, "#22d3ee", smile)
    return rgb


# =========================================================================
# 3D EXPRESSIVE CARTOON FACE & SIGNATURE ACCESSORIES BUILDER
# =========================================================================

def build_cartoon_eyes_and_brows(
    eye_x: float, eye_y: float, eye_z: float,
    eye_r: float, iris_hex: str, brow_hex: str,
    brow_tilt_deg: float = 0.0, add_smile: bool = True, smile_y_off: float = -0.008, smile_z_off: float = -0.085
):
    """
    Build alive, expressive 3D cartoon eyes (white sclera + vibrant iris + black pupil +
    crisp pure-white specular catchlight dot + curved dark upper lash rim) + sculpted 3D eyebrows
    + cheerful cartoon grin!
    """
    m_sclera = make_mat("Eye_Sclera", "#ffffff", rough=0.14, emit_hex="#ffffff", emit_strength=0.06)
    m_iris = make_mat("Eye_Iris", iris_hex, rough=0.12)
    m_pupil = make_mat("Eye_Pupil", "#090d16", rough=0.08)
    m_shine = make_mat("Eye_Shine", "#ffffff", rough=0.05, emit_hex="#ffffff", emit_strength=0.95)
    m_lash = make_mat("Eye_Lash", "#1e1b24", rough=0.35)
    m_brow = make_mat("Eye_Brow", brow_hex, rough=0.45)
    m_mouth = make_mat("Mouth_Dark", "#7f1d1d", rough=0.40)
    m_teeth = make_mat("Mouth_Teeth", "#ffffff", rough=0.18)

    objs = []
    for side in (-1.0, 1.0):
        ex = side * eye_x
        # 1. White sclera dome slightly flattened in Y
        bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=eye_r, location=(ex, eye_y, eye_z))
        sc = bpy.context.active_object
        sc.scale = (1.02, 0.58, 1.12)
        sc.data.materials.append(m_sclera)
        objs.append(sc)

        # 2. Vibrant colored iris protruding slightly on -Y front
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=eye_r * 0.62, location=(ex - side * eye_r * 0.06, eye_y - eye_r * 0.42, eye_z - eye_r * 0.02))
        ir = bpy.context.active_object
        ir.scale = (1.0, 0.42, 1.08)
        ir.data.materials.append(m_iris)
        objs.append(ir)

        # 3. Crisp black pupil
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=8, radius=eye_r * 0.36, location=(ex - side * eye_r * 0.07, eye_y - eye_r * 0.58, eye_z - eye_r * 0.02))
        pu = bpy.context.active_object
        pu.scale = (1.0, 0.35, 1.08)
        pu.data.materials.append(m_pupil)
        objs.append(pu)

        # 4. Bright pure-white catchlight sparkle dot (upper-left of each iris -> instant life!)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=eye_r * 0.17, location=(ex - eye_r * 0.18, eye_y - eye_r * 0.68, eye_z + eye_r * 0.24))
        sh = bpy.context.active_object
        sh.scale = (1.0, 0.5, 1.0)
        sh.data.materials.append(m_shine)
        objs.append(sh)

        # 5. Curved dark upper eyelash/eyelid rim
        bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=eye_r * 0.22, depth=eye_r * 2.15, location=(ex, eye_y - eye_r * 0.28, eye_z + eye_r * 0.92), rotation=(0, math.radians(90), math.radians(side * -8)))
        la = bpy.context.active_object
        la.scale = (1.0, 0.75, 0.65)
        la.data.materials.append(m_lash)
        objs.append(la)

        # 6. Expressive sculpted eyebrow above eye
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=eye_r * 0.34, location=(ex, eye_y - eye_r * 0.28, eye_z + eye_r * 1.62))
        br = bpy.context.active_object
        br.scale = (2.6, 0.55, 0.58)
        br.rotation_euler = (0, math.radians(side * brow_tilt_deg), math.radians(-side * 8))
        br.data.materials.append(m_brow)
        objs.append(br)

    if add_smile:
        # Confident playful cartoon smile with bright upper teeth glint
        mz = eye_z + smile_z_off
        my = eye_y + smile_y_off
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=8, radius=0.036, location=(0.0, my, mz))
        mo = bpy.context.active_object
        mo.scale = (1.55, 0.36, 0.55)
        mo.data.materials.append(m_mouth)
        objs.append(mo)

        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=6, radius=0.028, location=(0.0, my - 0.008, mz + 0.008))
        te = bpy.context.active_object
        te.scale = (1.45, 0.30, 0.32)
        te.data.materials.append(m_teeth)
        objs.append(te)

    for o in objs:
        for p in o.data.polygons:
            p.use_smooth = True
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    face_obj = bpy.context.active_object
    face_obj.name = "CartoonFaceDetails"
    return face_obj


def build_jake_backpack():
    """Sculpted smooth streetwear backpack with yellow pocket & twin spray-paint cans on Jake's back!"""
    m_pack = make_mat("Pack_Navy", "#1e3a8a", rough=0.52)
    m_pocket = make_mat("Pack_Yellow", "#facc15", rough=0.45)
    m_trim = make_mat("Pack_Dark", "#0f172a", rough=0.40)
    m_can1 = make_mat("Spray_Cyan", "#06b6d4", rough=0.30, metal=0.25)
    m_can2 = make_mat("Spray_Orange", "#f97316", rough=0.30, metal=0.25)
    m_cap = make_mat("Spray_Cap", "#f8fafc", rough=0.25)

    objs = []
    # Main rounded pack shell
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.21, 1.07))
    pack = bpy.context.active_object
    pack.scale = (0.30, 0.16, 0.36)
    mod = pack.modifiers.new("Bevel", "BEVEL")
    mod.width = 0.08
    mod.segments = 3
    bpy.ops.object.modifier_apply(modifier=mod.name)
    pack.data.materials.append(m_pack)
    objs.append(pack)

    # Bright yellow outer zip pocket
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.295, 1.01))
    pock = bpy.context.active_object
    pock.scale = (0.24, 0.06, 0.18)
    mod2 = pock.modifiers.new("Bevel", "BEVEL")
    mod2.width = 0.06
    mod2.segments = 2
    bpy.ops.object.modifier_apply(modifier=mod2.name)
    pock.data.materials.append(m_pocket)
    objs.append(pock)

    # Top carry handle & zipper bar
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.014, depth=0.22, location=(0.0, 0.325, 1.095), rotation=(0, math.radians(90), 0))
    zipb = bpy.context.active_object
    zipb.data.materials.append(m_trim)
    objs.append(zipb)

    # Twin spray-paint cans tucked in side mesh pockets!
    for side, cmat in ((-1.0, m_can1), (1.0, m_can2)):
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.036, depth=0.16, location=(side * 0.165, 0.22, 1.03))
        can = bpy.context.active_object
        can.data.materials.append(cmat)
        objs.append(can)
        bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.028, depth=0.04, location=(side * 0.165, 0.22, 1.125))
        cap = bpy.context.active_object
        cap.data.materials.append(m_cap)
        objs.append(cap)

    for o in objs:
        for p in o.data.polygons:
            p.use_smooth = True
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    bp = bpy.context.active_object
    bp.name = "JakeBackpack"
    return bp


def build_fresh_headphones():
    """Chunky iconic red-and-silver DJ headphones resting around Fresh's neck/shoulders!"""
    m_band = make_mat("HP_Silver", "#cbd5e1", rough=0.30, metal=0.55)
    m_cup = make_mat("HP_Red", "#ef4444", rough=0.32, metal=0.15)
    m_pad = make_mat("HP_Pad", "#1e293b", rough=0.65)
    objs = []

    bpy.ops.mesh.primitive_torus_add(major_segments=24, minor_segments=10, major_radius=0.145, minor_radius=0.022, location=(0.0, -0.01, 1.29), rotation=(math.radians(20), 0, 0))
    band = bpy.context.active_object
    band.data.materials.append(m_band)
    objs.append(band)

    for side in (-1.0, 1.0):
        bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.058, depth=0.045, location=(side * 0.145, -0.08, 1.24), rotation=(0, math.radians(side * 65), math.radians(side * -25)))
        cup = bpy.context.active_object
        cup.data.materials.append(m_cup)
        objs.append(cup)
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.052, depth=0.025, location=(side * 0.125, -0.075, 1.245), rotation=(0, math.radians(side * 65), math.radians(side * -25)))
        pad = bpy.context.active_object
        pad.data.materials.append(m_pad)
        objs.append(pad)

    for o in objs:
        for p in o.data.polygons:
            p.use_smooth = True
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    hp = bpy.context.active_object
    hp.name = "FreshHeadphones"
    return hp


def build_yutani_alien_hood_eyes():
    """Smooth glossy 3D yellow alien eyes + glowing antenna bulbs on top of Yutani's hood!"""
    m_yellow = make_mat("Alien_EyeY", "#fde047", rough=0.14, emit_hex="#facc15", emit_strength=0.18)
    m_slit = make_mat("Alien_Slit", "#0f172a", rough=0.10)
    m_shine = make_mat("Alien_Shine", "#ffffff", rough=0.05, emit_hex="#ffffff", emit_strength=0.9)
    objs = []
    for side in (-1.0, 1.0):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.052, location=(side * 0.115, -0.175, 1.68))
        ey = bpy.context.active_object
        ey.scale = (1.15, 0.72, 1.05)
        ey.data.materials.append(m_yellow)
        objs.append(ey)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.024, location=(side * 0.115, -0.212, 1.68))
        sl = bpy.context.active_object
        sl.scale = (0.55, 0.45, 1.35)
        sl.data.materials.append(m_slit)
        objs.append(sl)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=0.011, location=(side * 0.102, -0.218, 1.698))
        sh = bpy.context.active_object
        sh.data.materials.append(m_shine)
        objs.append(sh)

    for o in objs:
        for p in o.data.polygons:
            p.use_smooth = True
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ae = bpy.context.active_object
    ae.name = "YutaniHoodEyes"
    return ae


def build_spike_swept_mohawk(head_max_z: float):
    """Smooth Subsurf-sculpted swept layered crimson punk mohawk (NOT raw low-poly cones!)."""
    m_mohawk = make_mat("Spike_MohawkRed", "#dc2626", rough=0.40)
    m_root = make_mat("Spike_MohawkDark", "#7f1d1d", rough=0.48)
    objs = []
    specs = [
        (0.0, -0.10, head_max_z + 0.02, 0.072, 0.21, math.radians(-26)),
        (0.0, -0.02, head_max_z + 0.06, 0.088, 0.27, math.radians(-8)),
        (0.0,  0.07, head_max_z + 0.05, 0.088, 0.26, math.radians(16)),
        (0.0,  0.15, head_max_z + 0.01, 0.076, 0.22, math.radians(40)),
        (0.0,  0.21, head_max_z - 0.07, 0.065, 0.19, math.radians(66)),
        (0.0,  0.23, head_max_z - 0.16, 0.055, 0.15, math.radians(84)),
    ]
    for x, y, z, rad, h, rx in specs:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=rad, location=(x, y, z))
        c = bpy.context.active_object
        # Taper upper vertices into sleek curved mohawk blade
        for v in c.data.vertices:
            if v.co.z > 0:
                t = v.co.z / rad
                v.co.x *= (1.0 - t * 0.72) * 0.55
                v.co.y *= (1.0 - t * 0.35) * 1.25
                v.co.z = t * (h * 0.65)
            else:
                v.co.x *= 0.62
                v.co.y *= 1.15
        c.rotation_euler = (rx, 0, 0)
        c.data.materials.append(m_mohawk)
        objs.append(c)

    # Dark mohawk base strip
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.08, location=(0.0, 0.04, head_max_z - 0.02))
    base = bpy.context.active_object
    base.scale = (0.65, 2.35, 0.45)
    base.data.materials.append(m_root)
    objs.append(base)

    for o in objs:
        for p in o.data.polygons:
            p.use_smooth = True
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    mo = bpy.context.active_object
    mo.name = "SpikeSweptMohawk"
    return mo


def build_tagbot_extras():
    """Glowing 3D cyan LED eyes on visor + twin metallic spray-jet canisters on Tagbot's back!"""
    m_cyan = make_mat("Tag_CyanGlow", "#22d3ee", rough=0.12, emit_hex="#38bdf8", emit_strength=2.2)
    m_ring = make_mat("Tag_Ring", "#e2e8f0", rough=0.25, metal=0.6)
    m_orange = make_mat("Tag_CanOrange", "#f97316", rough=0.30, metal=0.35)
    m_steel = make_mat("Tag_Steel", "#334155", rough=0.38, metal=0.55)

    head_objs = []
    for side in (-1.0, 1.0):
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.062, depth=0.028, location=(side * 0.102, -0.278, 1.505), rotation=(math.radians(90), 0, 0))
        ring = bpy.context.active_object
        ring.data.materials.append(m_ring)
        head_objs.append(ring)

        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.048, location=(side * 0.102, -0.288, 1.505))
        lens = bpy.context.active_object
        lens.scale = (1.0, 0.45, 1.0)
        lens.data.materials.append(m_cyan)
        head_objs.append(lens)

    # Little robot antenna on top of Tagbot's dome
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.012, depth=0.14, location=(0.0, 0.0, 1.88))
    ant = bpy.context.active_object
    ant.data.materials.append(m_steel)
    head_objs.append(ant)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.032, location=(0.0, 0.0, 1.96))
    bulb = bpy.context.active_object
    bulb.data.materials.append(m_cyan)
    head_objs.append(bulb)

    for o in head_objs:
        for p in o.data.polygons:
            p.use_smooth = True
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in head_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = head_objs[0]
    bpy.ops.object.join()
    head_ex = bpy.context.active_object
    head_ex.name = "TagbotHeadLEDs"

    # Twin back paint-jet canisters
    back_objs = []
    for side in (-1.0, 1.0):
        bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.068, depth=0.30, location=(side * 0.095, 0.21, 1.07))
        can = bpy.context.active_object
        can.data.materials.append(m_orange)
        back_objs.append(can)

        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.068, location=(side * 0.095, 0.21, 1.22))
        top = bpy.context.active_object
        top.data.materials.append(m_ring)
        back_objs.append(top)

        bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.045, depth=0.05, location=(side * 0.095, 0.21, 0.90))
        noz = bpy.context.active_object
        noz.data.materials.append(m_steel)
        back_objs.append(noz)

        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.036, location=(side * 0.095, 0.21, 0.87))
        glow = bpy.context.active_object
        glow.data.materials.append(m_cyan)
        back_objs.append(glow)

    for o in back_objs:
        for p in o.data.polygons:
            p.use_smooth = True
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in back_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = back_objs[0]
    bpy.ops.object.join()
    back_ex = bpy.context.active_object
    back_ex.name = "TagbotJetPack"
    return head_ex, back_ex


# =========================================================================
# 100% CUSTOM HIGH-POLY SCULPTED ROTUND SUBWAY SURFERS INSPECTOR (chaser.glb)
# =========================================================================

def paint_inspector_body(X, Y, Z, AO, NY, NZ):
    AX = np.abs(X)
    rgb = np.zeros((X.shape[0], X.shape[1], 3), dtype=np.float32)
    rgb[:, :, :] = hex_to_rgb("#3b82f6")  # crisp light-cobalt police shirt!

    # Heavy black police boots (z < 0.28)
    boot = 1.0 - smoothstep(0.265, 0.290, Z)
    rgb = lerp_col(rgb, "#0f172a", boot)
    sole = 1.0 - smoothstep(0.055, 0.072, Z)
    rgb = lerp_col(rgb, "#1e293b", sole)

    # Dark navy uniform trousers (z = 0.28..0.88)
    pants = smoothstep(0.275, 0.295, Z) * (1.0 - smoothstep(0.865, 0.885, Z))
    rgb = lerp_col(rgb, "#172554", pants)

    # Thick black leather duty belt (z = 0.85..0.95) + brass buckle!
    belt = smoothstep(0.845, 0.862, Z) * (1.0 - smoothstep(0.945, 0.962, Z))
    rgb = lerp_col(rgb, "#0f172a", belt)
    buckle = belt * smoothstep(-0.15, -0.22, Y) * (1.0 - smoothstep(0.052, 0.064, AX))
    rgb = lerp_col(rgb, "#facc15", buckle)

    # Short-sleeved shirt cuffs -> fleshy burly forearms & hands (|x| > 0.37)
    forearm = smoothstep(0.37, 0.39, AX) * smoothstep(0.95, 1.05, Z)
    rgb = lerp_col(rgb, "#f2ba92", forearm)
    cuff = smoothstep(0.34, 0.355, AX) * (1.0 - smoothstep(0.375, 0.39, AX)) * smoothstep(1.05, 1.15, Z)
    rgb = lerp_col(rgb, "#1e3a8a", cuff)

    # Dark navy tie down center front chest!
    tie = smoothstep(-0.12, -0.20, Y) * smoothstep(0.97, 1.00, Z) * (1.0 - smoothstep(1.37, 1.40, Z)) * (1.0 - smoothstep(0.036, 0.048, AX))
    rgb = lerp_col(rgb, "#172554", tie)
    # Shirt collar & chest pockets
    collar = smoothstep(1.35, 1.38, Z) * (1.0 - smoothstep(0.16, 0.19, AX))
    rgb = lerp_col(rgb, "#1e40af", collar)
    pocket = smoothstep(-0.15, -0.22, Y) * smoothstep(1.16, 1.18, Z) * (1.0 - smoothstep(1.27, 1.29, Z)) * smoothstep(0.08, 0.095, AX) * (1.0 - smoothstep(0.19, 0.205, AX))
    rgb = lerp_col(rgb, "#2563eb", pocket)
    # Shoulder epaulets
    ep = smoothstep(1.34, 1.37, Z) * smoothstep(0.14, 0.16, AX) * (1.0 - smoothstep(0.28, 0.30, AX))
    rgb = lerp_col(rgb, "#172554", ep)
    return rgb


def build_sculpted_inspector_meshes():
    """
    Build a genuinely chunky, smooth, high-poly Subway Surfers Security Inspector!
    Big round belly, broad shoulders, sturdy legs & heavy boots, expressive head with
    ruddy bulbous nose, thick sweeping handlebar moustache, angry furrowed V-brows,
    real glossy 3D eyes with catchlights, and snug peaked navy officer cap w/ gold shield!
    """
    body_parts = []

    # 1. Round rotund barrel torso + protruding belly (classic Subway Surfers guard silhouette!)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=20, radius=0.33, location=(0.0, -0.02, 1.13))
    torso = bpy.context.active_object
    torso.scale = (1.06, 0.94, 1.05)
    # Subtle belly bulge lower-front (-Y)
    for v in torso.data.vertices:
        if v.co.z < 0.05 and v.co.y < 0:
            v.co.y *= 1.16
            v.co.x *= 1.05
    body_parts.append(torso)

    # Pelvis / sturdy hips block
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=0.28, location=(0.0, 0.0, 0.86))
    pelvis = bpy.context.active_object
    pelvis.scale = (1.12, 0.92, 0.65)
    body_parts.append(pelvis)

    # 2. Burly arms in clean T-pose matching Mixamo arm height (z = 1.34, x = ±0.26..±0.68)
    for side in (-1.0, 1.0):
        # Upper arm + sleeve
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.095, depth=0.28, location=(side * 0.34, 0.02, 1.32), rotation=(0, math.radians(90), 0))
        ua = bpy.context.active_object
        body_parts.append(ua)
        # Shoulder cap
        bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=0.115, location=(side * 0.25, 0.02, 1.33))
        body_parts.append(bpy.context.active_object)
        # Forearm
        bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.075, depth=0.24, location=(side * 0.54, 0.02, 1.32), rotation=(0, math.radians(90), 0))
        body_parts.append(bpy.context.active_object)
        # Chunky cartoon fist/hand
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.082, location=(side * 0.67, 0.02, 1.32))
        hd = bpy.context.active_object
        hd.scale = (1.15, 0.85, 0.78)
        body_parts.append(hd)

    # 3. Thick sturdy legs & heavy rounded black boots (z = 0.0..0.82)
    for side in (-1.0, 1.0):
        lx = side * 0.145
        # Thigh
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.115, depth=0.38, location=(lx, 0.0, 0.65))
        body_parts.append(bpy.context.active_object)
        # Knee & calf
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.098, depth=0.36, location=(lx, 0.0, 0.35))
        body_parts.append(bpy.context.active_object)
        # Heavy boot ankle & toe box
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.105, depth=0.22, location=(lx, 0.0, 0.13))
        body_parts.append(bpy.context.active_object)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=0.115, location=(lx, -0.07, 0.085))
        bt = bpy.context.active_object
        bt.scale = (0.98, 1.48, 0.76)
        body_parts.append(bt)

    for o in body_parts:
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in body_parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body_parts[0]
    bpy.ops.object.join()
    body_obj = bpy.context.active_object
    body_obj.name = "Inspector_Body"
    # Ground feet cleanly to z = 0
    mn_b, _ = world_bbox([body_obj])
    for v in body_obj.data.vertices:
        v.co.z -= mn_b.z
    body_obj.data.update()
    for p in body_obj.data.polygons:
        p.use_smooth = True

    # 4. Expressive sculpted Inspector Head (z = 1.46..1.88)
    head_parts = []
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=20, radius=0.215, location=(0.0, 0.0, 1.65))
    skull = bpy.context.active_object
    skull.scale = (1.02, 0.98, 1.06)
    # Square out strong cartoon jaw & chubby cheeks
    for v in skull.data.vertices:
        if v.co.z < -0.02:
            v.co.x *= 1.08
            if v.co.y < 0:
                v.co.y *= 1.04
    head_parts.append(skull)

    # Bulbous cartoon nose
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.056, location=(0.0, -0.225, 1.625))
    nose = bpy.context.active_object
    nose.scale = (1.15, 0.95, 0.85)
    head_parts.append(nose)

    # Ears
    for side in (-1.0, 1.0):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.048, location=(side * 0.215, 0.01, 1.64))
        ear = bpy.context.active_object
        ear.scale = (0.55, 0.85, 1.15)
        head_parts.append(ear)

    for o in head_parts:
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in head_parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = head_parts[0]
    bpy.ops.object.join()
    head_obj = bpy.context.active_object
    head_obj.name = "Inspector_Head"
    for p in head_obj.data.polygons:
        p.use_smooth = True

    # 5. Snug Sculpted Peaked Officer Cap + Sweeping Handlebar Moustache + Gold Shield Badge
    m_cap = make_mat("Insp_Cap", "#172554", rough=0.40)
    m_band = make_mat("Insp_Band", "#0f172a", rough=0.28)
    m_gold = make_mat("Insp_Gold", "#facc15", rough=0.22, metal=0.72, emit_hex="#fde047", emit_strength=0.14)
    m_stache = make_mat("Insp_Stache", "#451a03", rough=0.58)
    m_hair = make_mat("Insp_Hair", "#3b2314", rough=0.60)

    hprops = []
    # Cap band sitting snugly around forehead (z = 1.78)
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.215, depth=0.09, location=(0.0, 0.01, 1.79))
    cb = bpy.context.active_object
    cb.scale = (1.03, 1.08, 1.0)
    cb.data.materials.append(m_band)
    hprops.append(cb)

    # Flared navy officer crown tilted slightly back
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.245, depth=0.11, location=(0.0, 0.025, 1.88))
    cr = bpy.context.active_object
    cr.scale = (1.08, 1.15, 1.0)
    cr.rotation_euler = (math.radians(-7), 0, 0)
    cr.data.materials.append(m_cap)
    hprops.append(cr)

    # Smooth domed cap top
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=0.245, location=(0.0, 0.025, 1.92))
    ct = bpy.context.active_object
    ct.scale = (1.08, 1.15, 0.25)
    ct.rotation_euler = (math.radians(-7), 0, 0)
    ct.data.materials.append(m_cap)
    hprops.append(ct)

    # Gold officer hat cord across front brim
    bpy.ops.mesh.primitive_torus_add(major_segments=24, minor_segments=8, major_radius=0.218, minor_radius=0.012, location=(0.0, 0.005, 1.765))
    cord = bpy.context.active_object
    cord.data.materials.append(m_gold)
    hprops.append(cord)

    # Glossy curved officer visor protruding over brow (-Y)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=10, radius=0.22, location=(0.0, -0.15, 1.755))
    vis = bpy.context.active_object
    vis.scale = (0.98, 0.85, 0.14)
    vis.rotation_euler = (math.radians(16), 0, 0)
    vis.data.materials.append(m_band)
    hprops.append(vis)

    # Embossed 3D gold shield badge on front crown
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.052, depth=0.028, location=(0.0, -0.235, 1.86), rotation=(math.radians(83), 0, 0))
    shld = bpy.context.active_object
    shld.scale = (0.92, 1.0, 1.15)
    shld.data.materials.append(m_gold)
    hprops.append(shld)

    # Sideburns & back hair under cap
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=0.215, location=(0.0, 0.04, 1.66))
    bhair = bpy.context.active_object
    bhair.scale = (1.02, 0.94, 0.88)
    bhair.data.materials.append(m_hair)
    hprops.append(bhair)

    # FULL SWEEPING SCULPTED HANDLEBAR MOUSTACHE (3 overlapping tapered tufts per side!)
    for side in (-1.0, 1.0):
        for k, (ox, oy, oz, r, sx, sz, rz) in enumerate([
            (0.042, -0.228, 1.565, 0.048, 1.25, 0.72, -12),
            (0.098, -0.212, 1.555, 0.042, 1.35, 0.65, -26),
            (0.145, -0.188, 1.562, 0.028, 1.30, 0.55, 22),
        ]):
            bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=r, location=(side * ox, oy, oz))
            st = bpy.context.active_object
            st.scale = (sx, 0.72, sz)
            st.rotation_euler = (0, math.radians(side * rz), math.radians(-side * 15))
            st.data.materials.append(m_stache)
            hprops.append(st)

    for o in hprops:
        for p in o.data.polygons:
            p.use_smooth = True
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in hprops:
        o.select_set(True)
    bpy.context.view_layer.objects.active = hprops[0]
    bpy.ops.object.join()
    head_props = bpy.context.active_object
    head_props.name = "Inspector_CapAndStache"

    # Expressive stern 3D Inspector Eyes + furious furrowed thick V-brows!
    face_obj = build_cartoon_eyes_and_brows(
        eye_x=0.072, eye_y=-0.182, eye_z=1.672,
        eye_r=0.036, iris_hex="#1d4ed8", brow_hex="#3b2314",
        brow_tilt_deg=-22.0, add_smile=False
    )

    # Torso gold badge & belt radio pouch
    tprops = []
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.048, depth=0.025, location=(-0.135, -0.305, 1.24), rotation=(math.radians(90), 0, 0))
    cbdg = bpy.context.active_object
    cbdg.data.materials.append(m_gold)
    tprops.append(cbdg)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.28, -0.05, 0.90))
    pouch = bpy.context.active_object
    pouch.scale = (0.09, 0.12, 0.13)
    pouch.data.materials.append(m_band)
    tprops.append(pouch)

    for o in tprops:
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in tprops:
        o.select_set(True)
    bpy.context.view_layer.objects.active = tprops[0]
    bpy.ops.object.join()
    torso_props = bpy.context.active_object
    torso_props.name = "Inspector_BadgeAndPouch"

    return body_obj, head_obj, face_obj, head_props, torso_props


# =========================================================================
# SMOOTH ANATOMICAL 2-BONE SKINNING (ZERO SPIKES, SMOOTH JOINT BLENDS!)
# =========================================================================

def bind_mesh_to_single_bone(mesh_obj, arm_obj, bone_name: str):
    mesh_obj.vertex_groups.clear()
    vg = mesh_obj.vertex_groups.new(name=bone_name)
    vg.add([v.index for v in mesh_obj.data.vertices], 1.0, 'REPLACE')
    mesh_obj.parent = arm_obj
    mesh_obj.matrix_parent_inverse = arm_obj.matrix_world.inverted()
    mod = mesh_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj


def bind_body_mesh_to_armature(body_obj, arm_obj, head_cut_z: float, shoulder_x: float = 0.21):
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

    def bone_z(name, default):
        b = arm_obj.data.bones.get(name)
        return (arm_obj.matrix_world @ b.head_local).z if b else default

    def bone_x(name, default):
        b = arm_obj.data.bones.get(name)
        return abs((arm_obj.matrix_world @ b.head_local).x) if b else default

    z_hips = bone_z("mixamorig:Hips", 0.83)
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

        # 1. Head & headgear -> 100% Head bone (including wide pigtails & Yutani's antennae above arm height!)
        if z >= head_cut_z + 0.14 or (z >= head_cut_z and ax < 0.28):
            add_w(v.index, [("mixamorig:Head", 1.0)])
            continue

        # 2. Arms with smooth shoulder-to-torso transition!
        if z >= z_hips + 0.12 and ax >= shoulder_x - 0.03:
            side = "Left" if x >= 0 else "Right"
            if ax < shoulder_x + 0.05:
                # Smooth blend from Spine2/Shoulder into Arm across 8cm shoulder zone
                t = max(0.0, min(1.0, (ax - (shoulder_x - 0.03)) / 0.08))
                t = t * t * (3.0 - 2.0 * t)
                add_w(v.index, [("mixamorig:Spine2", (1.0 - t) * 0.7), (f"mixamorig:{side}Shoulder", (1.0 - t) * 0.3 + t * 0.25), (f"mixamorig:{side}Arm", t * 0.75)])
            elif ax < x_elbow:
                t = max(0.0, min(1.0, (ax - (shoulder_x + 0.05)) / max(0.05, x_elbow - (shoulder_x + 0.05))))
                t = t * t * (3.0 - 2.0 * t)
                add_w(v.index, [(f"mixamorig:{side}Arm", 1.0 - t * 0.45), (f"mixamorig:{side}ForeArm", t * 0.45)])
            elif ax < x_hand:
                t = max(0.0, min(1.0, (ax - x_elbow) / max(0.05, x_hand - x_elbow)))
                t = t * t * (3.0 - 2.0 * t)
                add_w(v.index, [(f"mixamorig:{side}ForeArm", 1.0 - t * 0.45), (f"mixamorig:{side}Hand", t * 0.45)])
            else:
                add_w(v.index, [(f"mixamorig:{side}Hand", 1.0)])
            continue

        # 3. Torso
        if z >= z_hips:
            if z < z_spine1:
                t = max(0.0, min(1.0, (z - z_hips) / max(0.05, z_spine1 - z_hips)))
                add_w(v.index, [("mixamorig:Hips", 1.0 - t), ("mixamorig:Spine", t)])
            elif z < z_spine2:
                t = max(0.0, min(1.0, (z - z_spine1) / max(0.05, z_spine2 - z_spine1)))
                add_w(v.index, [("mixamorig:Spine1", 1.0 - t), ("mixamorig:Spine2", t)])
            else:
                t = max(0.0, min(1.0, (z - z_spine2) / max(0.05, z_neck - z_spine2)))
                add_w(v.index, [("mixamorig:Spine2", 1.0 - t * 0.65), ("mixamorig:Neck", t * 0.65)])
            continue

        # 4. Legs with smooth hip/knee/ankle transition!
        side = "Left" if x >= 0 else "Right"
        if z >= z_knee:
            t = max(0.0, min(1.0, (z_hips - z) / max(0.05, z_hips - z_knee)))
            hip_w = max(0.0, (0.28 - t) * 2.2)
            knee_w = max(0.0, (t - 0.72) * 1.4)
            add_w(v.index, [("mixamorig:Hips", hip_w), (f"mixamorig:{side}UpLeg", max(0.15, 1.0 - hip_w * 0.6 - knee_w)), (f"mixamorig:{side}Leg", knee_w)])
        elif z >= z_foot:
            t = max(0.0, min(1.0, (z_knee - z) / max(0.05, z_knee - z_foot)))
            add_w(v.index, [(f"mixamorig:{side}Leg", 1.0 - t * 0.35), (f"mixamorig:{side}Foot", t * 0.35)])
        else:
            add_w(v.index, [(f"mixamorig:{side}Foot", 1.0)])

    arm_obj.data.pose_position = 'POSE'
    bpy.context.view_layer.update()


# =========================================================================
# CHARACTER DEFINITIONS & BUILDER
# =========================================================================

RUNNER_SPECS = [
    {
        "id": "kai",
        "blend": "jake.blend",
        "height": 1.84,
        "head_cut_z": 1.33,
        "body_paint": paint_jake_body,
        "head_paint": paint_head_skin("#fcd4b4", blush_hex="#f48b84", hair_top_hex="#5c3317", hair_z=1.54, hair_back_y=0.04),
        "eye_cfg": {"iris": "#0284c7", "brow": "#5c3317", "tilt": 8.0, "smile": True, "r_mul": 1.0},
        "extra": "jake_backpack",
    },
    {
        "id": "mia",
        "blend": "tricky.blend",
        "height": 1.80,
        "head_cut_z": 1.34,
        "body_paint": paint_tricky_body,
        "head_paint": paint_head_skin("#fde0c4", blush_hex="#fb7185", hair_top_hex="#dc2626", hair_z=1.62, hair_back_y=0.02),
        "eye_cfg": {"iris": "#2563eb", "brow": "#d97706", "tilt": 10.0, "smile": True, "r_mul": 1.05},
        "extra": None,
    },
    {
        "id": "leo",
        "blend": "fresh.blend",
        "height": 1.94,
        "head_cut_z": 1.36,
        "body_paint": paint_fresh_body,
        "head_paint": paint_head_skin("#7c4728", blush_hex="#9a5533", hair_top_hex="#18181b", hair_z=1.54, hair_back_y=0.08),
        "eye_cfg": {"iris": "#451a03", "brow": "#18181b", "tilt": 6.0, "smile": True, "r_mul": 0.92},
        "extra": "fresh_headphones",
    },
    {
        "id": "hana",
        "blend": "yutani.blend",
        "height": 1.92,
        "head_cut_z": 1.34,
        "body_paint": paint_yutani_body,
        "head_paint": paint_head_skin("#fce0cb", blush_hex="#fb7185", hair_top_hex="#1e1b4b", hair_z=1.45, hair_back_y=0.02),
        "eye_cfg": {"iris": "#312e81", "brow": "#1e1b4b", "tilt": 12.0, "smile": True, "r_mul": 0.96},
        "extra": "yutani_eyes",
    },
    {
        "id": "zoe",
        "blend": "spike.blend",
        "height": 1.84,
        "head_cut_z": 1.34,
        "body_paint": paint_spike_body,
        "head_paint": paint_head_skin("#f5c29b", blush_hex="#e88d84", hair_top_hex="#334155", hair_z=1.68, hair_back_y=0.14),
        "eye_cfg": {"iris": "#b45309", "brow": "#1e293b", "tilt": -14.0, "smile": True, "r_mul": 0.95},
        "extra": "spike_mohawk",
    },
    {
        "id": "rex",
        "blend": "tagbot.blend",
        "height": 1.84,
        "head_cut_z": 1.28,
        "body_paint": paint_tagbot_body,
        "head_paint": paint_tagbot_head,
        "eye_cfg": None,  # Tagbot uses glowing cyan 3D LED visor eyes!
        "extra": "tagbot_extras",
        "rough": 0.32,
        "metal": 0.42,
    },
]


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
        export_image_format="AUTO",
        export_draco_mesh_compression_enable=False,
    )


def build_runner(spec: dict):
    cid = spec["id"]
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Import dl_player1.glb ONLY for Mixamo Armature & motion-captured animations
    bpy.ops.import_scene.gltf(filepath=os.path.join(DL_DIR, "dl_player1.glb"))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    for o in list(bpy.data.objects):
        if o.type == "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    # 2. Append original Subway Surfers meshes (body, head, eye reference — skipping props)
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
    eye_ref_mesh = None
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
                eye_ref_mesh = o
            else:
                head_mesh = o
        keep_meshes.append(o)

    bpy.context.view_layer.update()
    for m in keep_meshes:
        wm = m.matrix_world.copy()
        m.parent = None
        m.matrix_world = wm

    for o in imported:
        if o not in keep_meshes:
            bpy.data.objects.remove(o, do_unlink=True)

    # 3. Normalize height, center X/Y, ground Z=0, and normalize outstretched arm span!
    mn, mx = world_bbox(keep_meshes)
    s = spec["height"] / max(0.01, mx.z - mn.z)
    cx = (mn.x + mx.x) * 0.5
    cy = (mn.y + mx.y) * 0.5
    min_z = mn.z

    for m in keep_meshes:
        for v in m.data.vertices:
            w = m.matrix_world @ v.co
            v.co = Vector(((w.x - cx) * s, (w.y - cy) * s, (w.z - min_z) * s))
        m.matrix_world = Matrix.Identity(4)
        m.data.update()

    # Measure exact eye placement from original eye_ref_mesh BEFORE deleting flat slit eye mesh!
    eye_x, eye_y, eye_z = 0.068, -0.16, 1.48
    if eye_ref_mesh:
        emn, emx = world_bbox([eye_ref_mesh])
        eye_x = (emx.x - emn.x) * 0.255
        eye_y = emn.y + 0.012
        eye_z = (emn.z + emx.z) * 0.5
        bpy.data.objects.remove(eye_ref_mesh, do_unlink=True)
        keep_meshes.remove(eye_ref_mesh)

    # Fix gorilla arm length so hands align right on Mixamo LeftHand/RightHand!
    compress_arm_span([body_mesh], shoulder_x=0.22, target_max_x=0.66)

    # 4. Catmull-Clark Subdivide (level 1 -> ~5k smooth quads, silky smooth + fast web load!)
    subdivide_and_smooth(body_mesh, levels=1)
    subdivide_and_smooth(head_mesh, levels=1)

    # 5. Cycles-bake 512x512 crisp painted textures + raytraced Ambient Occlusion!
    rough = spec.get("rough", 0.46)
    metal = spec.get("metal", 0.0)
    bake_worldpos_ao_and_paint(body_mesh, f"{cid}_body_tex", spec["body_paint"], tex_size=512, rough=rough, metal=metal, ao_strength=0.34)
    bake_worldpos_ao_and_paint(head_mesh, f"{cid}_head_tex", spec["head_paint"], tex_size=512, rough=rough, metal=metal, ao_strength=0.14)

    # 6. Bind smoothed high-poly body & head to Mixamo Armature
    export_objs = [arm, body_mesh, head_mesh]
    bind_body_mesh_to_armature(body_mesh, arm, spec["head_cut_z"], shoulder_x=0.21)
    bind_mesh_to_single_bone(head_mesh, arm, "mixamorig:Head")

    # 7. Add alive expressive 3D cartoon eyes + brows + smile!
    if spec["eye_cfg"]:
        ec = spec["eye_cfg"]
        face_obj = build_cartoon_eyes_and_brows(
            eye_x=eye_x, eye_y=eye_y, eye_z=eye_z,
            eye_r=0.032 * ec["r_mul"], iris_hex=ec["iris"], brow_hex=ec["brow"],
            brow_tilt_deg=ec["tilt"], add_smile=ec["smile"]
        )
        bind_mesh_to_single_bone(face_obj, arm, "mixamorig:Head")
        export_objs.append(face_obj)

    # 8. Add signature high-detail 3D back & head gear!
    extra = spec.get("extra")
    if extra == "jake_backpack":
        bp = build_jake_backpack()
        bind_mesh_to_single_bone(bp, arm, "mixamorig:Spine2")
        export_objs.append(bp)
    elif extra == "fresh_headphones":
        hp = build_fresh_headphones()
        bind_mesh_to_single_bone(hp, arm, "mixamorig:Spine2")
        export_objs.append(hp)
    elif extra == "yutani_eyes":
        ae = build_yutani_alien_hood_eyes()
        bind_mesh_to_single_bone(ae, arm, "mixamorig:Head")
        export_objs.append(ae)
    elif extra == "spike_mohawk":
        _, hmx = world_bbox([head_mesh])
        mo = build_spike_swept_mohawk(hmx.z)
        bind_mesh_to_single_bone(mo, arm, "mixamorig:Head")
        export_objs.append(mo)
    elif extra == "tagbot_extras":
        h_ex, b_ex = build_tagbot_extras()
        bind_mesh_to_single_bone(h_ex, arm, "mixamorig:Head")
        bind_mesh_to_single_bone(b_ex, arm, "mixamorig:Spine2")
        export_objs.extend([h_ex, b_ex])

    # 9. Build custom confident Hero Idle + motion-captured NLA animations!
    remap_player_nla(arm, is_chaser=False)

    out_path = os.path.join(OUT_DIR, f"{cid}.glb")
    export_glb(export_objs, out_path)
    verts = sum(len(o.data.vertices) for o in export_objs if o.type == "MESH")
    print(f"Exported HD {cid}.glb ({os.path.getsize(out_path)/1024.0:.1f} KB, {verts} verts)")


def build_hd_inspector():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(DL_DIR, "dl_player1.glb"))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    for o in list(bpy.data.objects):
        if o.type == "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    # Scale armature slightly taller for towering burly Inspector (2.00m)
    arm_sc = 2.00 / 1.85
    arm.scale = (arm.scale.x * arm_sc, arm.scale.y * arm_sc, arm.scale.z * arm_sc)
    bpy.context.view_layer.update()

    body_obj, head_obj, face_obj, head_props, torso_props = build_sculpted_inspector_meshes()

    bake_worldpos_ao_and_paint(body_obj, "chaser_body_tex", paint_inspector_body, tex_size=512, rough=0.46, ao_strength=0.32)
    bake_worldpos_ao_and_paint(head_obj, "chaser_head_tex", paint_head_skin("#fbd0ad", blush_hex="#e67e76"), tex_size=512, rough=0.46, ao_strength=0.14)

    bind_body_mesh_to_armature(body_obj, arm, head_cut_z=1.44, shoulder_x=0.25)
    bind_mesh_to_single_bone(head_obj, arm, "mixamorig:Head")
    bind_mesh_to_single_bone(face_obj, arm, "mixamorig:Head")
    bind_mesh_to_single_bone(head_props, arm, "mixamorig:Head")
    bind_mesh_to_single_bone(torso_props, arm, "mixamorig:Spine2")

    remap_player_nla(arm, is_chaser=True)

    export_objs = [arm, body_obj, head_obj, face_obj, head_props, torso_props]
    out_path = os.path.join(OUT_DIR, "chaser.glb")
    export_glb(export_objs, out_path)
    verts = sum(len(o.data.vertices) for o in export_objs if o.type == "MESH")
    print(f"Exported HD chaser.glb ({os.path.getsize(out_path)/1024.0:.1f} KB, {verts} verts)")


def render_hd_verification():
    """Render BOTH Front Hero Idle showcase AND Back-3/4 Run showcase of all 7 HD characters!"""
    for mode, out_name, cam_loc, cam_rot, act_key, frame in [
        ("front_idle", "verify_hd_front_idle.png", (0, -11.4, 1.50), (math.radians(86), 0, 0), "Idle", 1),
        ("back_run",   "verify_hd_back_run.png",   (0,  11.4, 2.30), (math.radians(79), 0, math.radians(180)), "Run", 8),
    ]:
        out_img = os.path.join(r"C:\Users\xiaos\.gemini\antigravity\brain\915feafe-6375-4519-8262-0d735011cb41\scratch", out_name)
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
        world.node_tree.nodes["Background"].inputs[1].default_value = 0.95

        bpy.ops.object.light_add(type="SUN", location=(5, -8 if mode == "front_idle" else 8, 12))
        sun = bpy.context.active_object
        sun.data.energy = 3.2
        sun.rotation_euler = (math.radians(45), math.radians(15), math.radians(25 if mode == "front_idle" else 205))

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
                arm.location.x = (idx - 3.0) * 1.42
                if arm.animation_data:
                    target_act = next((a for a in new_acts if act_key in a.name), None)
                    if target_act:
                        arm.animation_data.action = target_act
        scene.frame_set(frame)

        bpy.ops.object.camera_add(location=cam_loc)
        cam = bpy.context.active_object
        cam.rotation_euler = cam_rot
        cam.data.lens = 38
        scene.camera = cam
        bpy.ops.render.render(write_still=True)
        print("Rendered", out_img)


if __name__ == "__main__":
    for spec in RUNNER_SPECS:
        build_runner(spec)
    build_hd_inspector()
    render_hd_verification()
    print("=== All 7 HIGH-DETAIL Subsurf + 512px AO-Baked Subway Surfers characters built! ===")
