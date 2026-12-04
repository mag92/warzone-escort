"""Fast numpy-based PBR image texture generator for Blender -> glTF export.
All generated textures are packed into the Blender data-block as PNG images
so glTF export embeds genuine image-based PBR maps (sRGB base color/emissive,
Non-Color roughness/metallic/normal) with zero procedural-node dependencies.
"""
import bpy
import numpy as np


def _hash_noise(h, w, scale, seed=0):
    rng = np.random.default_rng(seed)
    gh = max(2, h // scale)
    gw = max(2, w // scale)
    grid = rng.random((gh, gw), dtype=np.float32)
    # Bilinear upsample via repeat + smoothstep interpolation
    y = np.linspace(0, gh, h, endpoint=False, dtype=np.float32)
    x = np.linspace(0, gw, w, endpoint=False, dtype=np.float32)
    yi = np.floor(y).astype(np.int32)
    xi = np.floor(x).astype(np.int32)
    yf = y - yi
    xf = x - xi
    # smoothstep
    yf = yf * yf * (3.0 - 2.0 * yf)
    xf = xf * xf * (3.0 - 2.0 * xf)
    yi1 = (yi + 1) % gh
    xi1 = (xi + 1) % gw
    v00 = grid[yi[:, None], xi[None, :]]
    v10 = grid[yi[:, None], xi1[None, :]]
    v01 = grid[yi1[:, None], xi[None, :]]
    v11 = grid[yi1[:, None], xi1[None, :]]
    top = v00 * (1.0 - xf[None, :]) + v10 * xf[None, :]
    bot = v01 * (1.0 - xf[None, :]) + v11 * xf[None, :]
    return top * (1.0 - yf[:, None]) + bot * yf[:, None]


def fbm(size, octaves=(64, 32, 16, 8, 4), weights=(0.38, 0.26, 0.18, 0.11, 0.07), seed=42):
    out = np.zeros((size, size), dtype=np.float32)
    wsum = sum(weights)
    for i, (sc, wt) in enumerate(zip(octaves, weights)):
        out += _hash_noise(size, size, sc, seed=seed + i * 17) * (wt / wsum)
    return out


def height_to_normal(height, strength=2.0):
    """Convert [0..1] heightfield (H, W) into OpenGL tangent-space normal map [0..1] RGB."""
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx = -dx
    ny = -dy
    nz = np.ones_like(height)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([nx * inv_len * 0.5 + 0.5,
                    ny * inv_len * 0.5 + 0.5,
                    nz * inv_len * 0.5 + 0.5], axis=-1)
    return np.clip(rgb, 0.0, 1.0).astype(np.float32)


def make_blender_image(name, rgb_or_gray, colorspace="sRGB"):
    """Create and pack a Blender image from a float32 numpy array (H, W) or (H, W, 3/4)."""
    if name in bpy.data.images:
        bpy.data.images.remove(bpy.data.images[name])
    arr = np.asarray(rgb_or_gray, dtype=np.float32)
    if arr.ndim == 2:
        h, w = arr.shape
        rgba = np.ones((h, w, 4), dtype=np.float32)
        rgba[:, :, 0] = arr
        rgba[:, :, 1] = arr
        rgba[:, :, 2] = arr
    elif arr.shape[2] == 3:
        h, w, _ = arr.shape
        rgba = np.ones((h, w, 4), dtype=np.float32)
        rgba[:, :, :3] = arr
    else:
        h, w, _ = arr.shape
        rgba = arr
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).ravel())
    img.pack()
    return img


def make_pbr_material(name, albedo_rgb, roughness_gray=None, metallic_gray=None,
                      normal_rgb=None, emissive_rgb=None, emission_strength=0.0,
                      metallic_val=0.0, roughness_val=0.5, normal_strength=0.8):
    """Build a glTF-clean Principled BSDF material backed by packed PNG images."""
    if name in bpy.data.materials:
        bpy.data.materials.remove(bpy.data.materials[name])
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (500, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (180, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # Base Color (sRGB image)
    img_alb = make_blender_image(f"{name}_albedo", albedo_rgb, "sRGB")
    tex_alb = nt.nodes.new("ShaderNodeTexImage")
    tex_alb.image = img_alb
    tex_alb.location = (-300, 260)
    nt.links.new(tex_alb.outputs["Color"], bsdf.inputs["Base Color"])

    # Roughness / Metallic (glTF packs them cleanly when connected to Roughness & Metallic)
    if roughness_gray is not None:
        img_r = make_blender_image(f"{name}_rough", roughness_gray, "Non-Color")
        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.image = img_r
        tex_r.location = (-300, 0)
        nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Roughness"].default_value = roughness_val

    if metallic_gray is not None:
        img_m = make_blender_image(f"{name}_metal", metallic_gray, "Non-Color")
        tex_m = nt.nodes.new("ShaderNodeTexImage")
        tex_m.image = img_m
        tex_m.location = (-300, -240)
        nt.links.new(tex_m.outputs["Color"], bsdf.inputs["Metallic"])
    else:
        bsdf.inputs["Metallic"].default_value = metallic_val

    if normal_rgb is not None:
        img_n = make_blender_image(f"{name}_normal", normal_rgb, "Non-Color")
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = img_n
        tex_n.location = (-460, -480)
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.location = (-160, -480)
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if emissive_rgb is not None and emission_strength > 0.0:
        img_e = make_blender_image(f"{name}_emissive", emissive_rgb, "sRGB")
        tex_e = nt.nodes.new("ShaderNodeTexImage")
        tex_e.image = img_e
        tex_e.location = (-300, -720)
        nt.links.new(tex_e.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    return mat


# --- Preset tactical / industrial PBR material factories (1024x1024) ---

def mat_gunmetal(name="Gunmetal", base=(0.14, 0.155, 0.17), rough=0.38, metal=0.82, size=512, seed=10):
    n = fbm(size, (64, 32, 16, 8, 4), seed=seed)
    fine = _hash_noise(size, size, 2, seed=seed + 99)
    # Brushed directional streaks
    streak = _hash_noise(size, size, 4, seed=seed + 33)
    streak = np.mean(np.stack([np.roll(streak, k, axis=1) for k in (-2, -1, 0, 1, 2)], axis=0), axis=0)
    wear = np.clip((n - 0.55) * 2.2, 0.0, 1.0)
    alb = np.zeros((size, size, 3), dtype=np.float32)
    for c in range(3):
        alb[:, :, c] = base[c] * (0.85 + 0.30 * n) + wear * 0.08
    r = np.clip(rough + (0.5 - n) * 0.22 - wear * 0.10 + (fine - 0.5) * 0.06, 0.15, 0.85)
    m = np.clip(metal + wear * 0.12 - (0.5 - n) * 0.08, 0.4, 1.0)
    h = n * 0.45 + streak * 0.35 + fine * 0.20
    norm = height_to_normal(h, strength=1.4)
    return make_pbr_material(name, alb, r, m, norm, normal_strength=0.6)


def mat_polymer(name="Polymer", base=(0.085, 0.09, 0.095), rough=0.62, stipple=True, size=512, seed=20):
    n = fbm(size, (32, 16, 8, 4), (0.35, 0.3, 0.2, 0.15), seed=seed)
    fine = _hash_noise(size, size, 2, seed=seed + 7)
    alb = np.zeros((size, size, 3), dtype=np.float32)
    for c in range(3):
        alb[:, :, c] = base[c] * (0.88 + 0.24 * n)
    r = np.clip(rough + (n - 0.5) * 0.16 + (fine - 0.5) * 0.08, 0.35, 0.92)
    m = np.full((size, size), 0.04, dtype=np.float32)
    h = (fine * 0.7 + n * 0.3) if stipple else (n * 0.7 + fine * 0.3)
    norm = height_to_normal(h, strength=2.2 if stipple else 0.9)
    return make_pbr_material(name, alb, r, m, norm, normal_strength=0.7)


def mat_cordura(name="Cordura", base=(0.21, 0.25, 0.18), rough=0.82, size=512, seed=30):
    """Woven tactical nylon Cordura fabric with ripstop grid & subtle grime."""
    n = fbm(size, (64, 32, 16, 8), (0.4, 0.3, 0.2, 0.1), seed=seed)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    weave = 0.5 + 0.25 * np.sin(xx * (2.0 * np.pi / 4.0)) * np.sin(yy * (2.0 * np.pi / 4.0))
    rip = ((xx % 24) < 1.5).astype(np.float32) * 0.25 + ((yy % 24) < 1.5).astype(np.float32) * 0.25
    alb = np.zeros((size, size, 3), dtype=np.float32)
    for c in range(3):
        alb[:, :, c] = base[c] * (0.82 + 0.30 * n + 0.06 * weave)
    r = np.clip(rough + (0.5 - n) * 0.14 - rip * 0.08, 0.55, 0.96)
    m = np.full((size, size), 0.02, dtype=np.float32)
    h = weave * 0.5 + rip * 0.3 + n * 0.2
    norm = height_to_normal(h, strength=2.4)
    return make_pbr_material(name, alb, r, m, norm, normal_strength=0.85)


def mat_helmet_shell(name="HelmetShell", base=(0.36, 0.40, 0.33), rough=0.46, size=512, seed=40):
    """Painted matte composite shell with subtle micro-pebble & edge dust."""
    n = fbm(size, (64, 32, 16, 8, 4), seed=seed)
    speck = _hash_noise(size, size, 2, seed=seed + 11)
    alb = np.zeros((size, size, 3), dtype=np.float32)
    for c in range(3):
        alb[:, :, c] = base[c] * (0.88 + 0.22 * n) + (speck - 0.5) * 0.025
    r = np.clip(rough + (n - 0.5) * 0.18, 0.25, 0.78)
    m = np.full((size, size), 0.08, dtype=np.float32)
    norm = height_to_normal(n * 0.5 + speck * 0.5, strength=1.1)
    return make_pbr_material(name, alb, r, m, norm, normal_strength=0.45)


def mat_hivis_vest(name="HiVisVest", base=(0.88, 0.68, 0.04), stripe_col=(0.86, 0.90, 0.94), size=512, seed=50):
    """High-visibility safety vest fabric with horizontal silver reflective bands."""
    n = fbm(size, (64, 32, 16, 8), (0.4, 0.3, 0.2, 0.1), seed=seed)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    v = yy / float(size)
    # Two horizontal reflective stripes across the vest UV height
    stripe = (((v > 0.24) & (v < 0.34)) | ((v > 0.56) & (v < 0.66))).astype(np.float32)
    # Subtle mesh pores on fabric, diamond micro-prism on reflective tape
    mesh = 0.5 + 0.25 * np.sin(xx * (2.0 * np.pi / 5.0)) * np.sin(yy * (2.0 * np.pi / 5.0))
    prism = 0.5 + 0.25 * np.sin((xx + yy) * (2.0 * np.pi / 6.0)) * np.sin((xx - yy) * (2.0 * np.pi / 6.0))
    alb = np.zeros((size, size, 3), dtype=np.float32)
    for c in range(3):
        fab = base[c] * (0.86 + 0.22 * n + 0.05 * mesh)
        ref = stripe_col[c] * (0.90 + 0.12 * prism)
        alb[:, :, c] = fab * (1.0 - stripe) + ref * stripe
    r = np.clip(0.76 * (1.0 - stripe) + 0.22 * stripe + (0.5 - n) * 0.08, 0.15, 0.92)
    m = np.clip(0.02 * (1.0 - stripe) + 0.65 * stripe, 0.0, 0.8)
    h = mesh * (1.0 - stripe) + prism * stripe
    norm = height_to_normal(h, strength=1.8)
    # Slight emissive lift on reflective tape so it stays readable at dusk
    emis = np.zeros((size, size, 3), dtype=np.float32)
    for c in range(3):
        emis[:, :, c] = stripe_col[c] * stripe * 0.35
    return make_pbr_material(name, alb, r, m, norm, emissive_rgb=emis, emission_strength=0.45, normal_strength=0.65)


def mat_emissive_core(name="CyanCore", color=(0.12, 0.92, 1.0), strength=3.2, size=512, seed=60):
    """Luminous cyan energy/ignition cell core with subtle hexagonal/banded tech pattern."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    n = fbm(size, (32, 16, 8), (0.5, 0.3, 0.2), seed=seed)
    bands = 0.72 + 0.28 * np.abs(np.sin(yy * (np.pi * 6.0 / size)))
    grid = 0.85 + 0.15 * np.cos(xx * (np.pi * 12.0 / size))
    pulse = np.clip(bands * grid * (0.85 + 0.30 * n), 0.35, 1.0)
    alb = np.zeros((size, size, 3), dtype=np.float32)
    emis = np.zeros((size, size, 3), dtype=np.float32)
    for c in range(3):
        alb[:, :, c] = color[c] * (0.55 + 0.45 * pulse)
        emis[:, :, c] = color[c] * pulse
    r = np.full((size, size), 0.18, dtype=np.float32)
    m = np.full((size, size), 0.15, dtype=np.float32)
    norm = height_to_normal(bands * 0.6 + grid * 0.4, strength=1.2)
    return make_pbr_material(name, alb, r, m, norm, emissive_rgb=emis, emission_strength=strength, normal_strength=0.4)


def mat_emissive_patch(name="AmberIFF", color=(1.0, 0.55, 0.12), strength=1.6, size=256):
    alb = np.ones((size, size, 3), dtype=np.float32) * np.array(color, dtype=np.float32)
    r = np.full((size, size), 0.35, dtype=np.float32)
    m = np.full((size, size), 0.10, dtype=np.float32)
    return make_pbr_material(name, alb, r, m, emissive_rgb=alb, emission_strength=strength)


def retint_mpfb_material(obj, tint_rgb=(0.45, 0.52, 0.38), brightness=0.85,
                         roughness_val=0.84, metallic_val=0.02, unlink_alpha=True,
                         new_name=None):
    """Take an MPFB GAMEENGINE material, bake tint into its diffuse image (packed PNG),
    and disconnect Alpha on opaque clothing/body to prevent sorting glitches in Godot."""
    for slot in obj.material_slots:
        mat = slot.material
        if not mat or not mat.use_nodes:
            continue
        if new_name:
            mat = mat.copy()
            mat.name = new_name
            slot.material = mat
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        bsdf.inputs["Roughness"].default_value = roughness_val
        bsdf.inputs["Metallic"].default_value = metallic_val
        if unlink_alpha:
            for lnk in list(bsdf.inputs["Alpha"].links):
                nt.links.remove(lnk)
            bsdf.inputs["Alpha"].default_value = 1.0
            mat.blend_method = "OPAQUE"
        # Retint diffuse image into a new packed image
        if bsdf.inputs["Base Color"].links:
            src_node = bsdf.inputs["Base Color"].links[0].from_node
            if src_node.type == "TEX_IMAGE" and src_node.image:
                orig = src_node.image
                w, h = orig.size
                if w > 0 and h > 0:
                    pix = np.empty(w * h * 4, dtype=np.float32)
                    orig.pixels.foreach_get(pix)
                    arr = pix.reshape((h, w, 4))
                    # Preserve luminance variation/wrinkles while applying target color
                    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
                    # Normalize luminance around 0.55 so dark/bright cloth still gets clear wrinkles
                    mean_l = max(0.15, float(np.mean(lum)))
                    detail = np.clip(lum / mean_l, 0.30, 1.65)
                    tinted = np.zeros((h, w, 3), dtype=np.float32)
                    for c in range(3):
                        tinted[:, :, c] = np.clip(tint_rgb[c] * detail * brightness, 0.0, 1.0)
                    img_new = make_blender_image(f"{mat.name}_diff_tinted", tinted, "sRGB")
                    src_node.image = img_new
        # Ensure all remaining image textures are packed
        for n in nt.nodes:
            if n.type == "TEX_IMAGE" and n.image and not n.image.packed_file:
                try:
                    n.image.pack()
                except Exception:
                    pass
