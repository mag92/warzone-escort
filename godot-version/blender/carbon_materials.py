"""PBR image texture generator for charCarbon scavenger characters (raider_a, raider_b).
Generates genuine 512-1024px packed PNG textures (sRGB Base Color & Emissive,
Non-Color Roughness, Metallic, and OpenGL Normal maps) connected to Principled BSDF
with zero procedural shader nodes so glTF export embeds 100% of material detail.
"""
import bpy
import numpy as np


def _hash_noise(h, w, scale, seed=0):
    rng = np.random.default_rng(seed)
    gh = max(2, h // scale)
    gw = max(2, w // scale)
    grid = rng.random((gh, gw), dtype=np.float32)
    y = np.linspace(0, gh, h, endpoint=False, dtype=np.float32)
    x = np.linspace(0, gw, w, endpoint=False, dtype=np.float32)
    yi = np.floor(y).astype(np.int32)
    xi = np.floor(x).astype(np.int32)
    yf = y - yi
    xf = x - xi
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
    wsum = float(sum(weights))
    for i, (sc, wt) in enumerate(zip(octaves, weights)):
        out += _hash_noise(size, size, sc, seed=seed + i * 19) * (wt / wsum)
    return out


def height_to_normal(height, strength=2.0):
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx = -dx
    ny = -dy
    nz = np.ones_like(height)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([
        nx * inv_len * 0.5 + 0.5,
        ny * inv_len * 0.5 + 0.5,
        nz * inv_len * 0.5 + 0.5,
    ], axis=-1)
    return np.clip(rgb, 0.0, 1.0).astype(np.float32)


def make_packed_image(name, arr, colorspace="sRGB"):
    if name in bpy.data.images:
        bpy.data.images.remove(bpy.data.images[name])
    a = np.asarray(arr, dtype=np.float32)
    if a.ndim == 2:
        h, w = a.shape
        rgba = np.ones((h, w, 4), dtype=np.float32)
        rgba[:, :, 0] = a
        rgba[:, :, 1] = a
        rgba[:, :, 2] = a
    elif a.shape[2] == 3:
        h, w, _ = a.shape
        rgba = np.ones((h, w, 4), dtype=np.float32)
        rgba[:, :, :3] = a
    else:
        h, w, _ = a.shape
        rgba = a
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).ravel())
    img.pack()
    return img


def build_principled_pbr(name, albedo_rgb, rough_gray, metal_gray, normal_rgb,
                         emissive_rgb=None, emission_strength=0.0, normal_strength=0.85):
    if name in bpy.data.materials:
        bpy.data.materials.remove(bpy.data.materials[name])
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.blend_method = "OPAQUE"
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (520, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (180, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    img_a = make_packed_image(f"{name}_albedo", albedo_rgb, "sRGB")
    ta = nt.nodes.new("ShaderNodeTexImage")
    ta.image = img_a
    ta.location = (-320, 280)
    nt.links.new(ta.outputs["Color"], bsdf.inputs["Base Color"])

    img_r = make_packed_image(f"{name}_rough", rough_gray, "Non-Color")
    tr = nt.nodes.new("ShaderNodeTexImage")
    tr.image = img_r
    tr.location = (-320, 20)
    nt.links.new(tr.outputs["Color"], bsdf.inputs["Roughness"])

    img_m = make_packed_image(f"{name}_metal", metal_gray, "Non-Color")
    tm = nt.nodes.new("ShaderNodeTexImage")
    tm.image = img_m
    tm.location = (-320, -240)
    nt.links.new(tm.outputs["Color"], bsdf.inputs["Metallic"])

    img_n = make_packed_image(f"{name}_normal", normal_rgb, "Non-Color")
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = img_n
    tn.location = (-520, -500)
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.location = (-180, -500)
    nm.inputs["Strength"].default_value = normal_strength
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    if emissive_rgb is not None and emission_strength > 0.0:
        img_e = make_packed_image(f"{name}_emissive", emissive_rgb, "sRGB")
        te = nt.nodes.new("ShaderNodeTexImage")
        te.image = img_e
        te.location = (-320, -760)
        nt.links.new(te.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    return mat


def mat_red_armband(name="Carbon_RedArmband", base=(0.86, 0.075, 0.055), size=512, seed=701):
    """Readable crimson/scarlet woven scavenger cloth armband with folds, hem grime,
    and restrained dusk emissive lift so hostile markings read cleanly at 25m."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    v = yy / float(size)
    n = fbm(size, (64, 32, 16, 8), seed=seed)
    twill = 0.5 + 0.30 * np.sin((xx + yy * 0.7) * (2.0 * np.pi / 4.5))
    folds = 0.5 + 0.35 * np.sin(v * np.pi * 3.0 + n * 1.4)
    border_grime = np.clip(1.0 - 3.2 * np.minimum(v, 1.0 - v), 0.0, 1.0)
    grime = np.clip((n - 0.58) * 2.0, 0.0, 1.0) * 0.35 + border_grime * 0.45

    alb = np.zeros((size, size, 3), dtype=np.float32)
    shade = (0.82 + 0.24 * folds + 0.10 * twill) * (1.0 - 0.52 * grime)
    for c in range(3):
        alb[:, :, c] = np.clip(base[c] * shade, 0.02, 1.0)

    r = np.clip(0.84 + (0.5 - twill) * 0.10 + grime * 0.10, 0.60, 0.97)
    m = np.full((size, size), 0.02, dtype=np.float32)
    norm = height_to_normal(twill * 0.45 + folds * 0.40 + n * 0.15, strength=2.3)

    emis = np.zeros((size, size, 3), dtype=np.float32)
    center_mask = np.clip(1.0 - border_grime * 0.85, 0.2, 1.0)
    for c in range(3):
        emis[:, :, c] = base[c] * center_mask * (0.75 + 0.25 * folds)

    return build_principled_pbr(
        name, alb, r, m, norm,
        emissive_rgb=emis, emission_strength=0.42, normal_strength=0.90
    )


def mat_scrap_iron(name="Carbon_ScrapIron", base=(0.13, 0.138, 0.148),
                   rust_amt=0.28, rough=0.45, metal=0.80, size=1024, seed=710):
    """Dark scavenged ballistic/scrap iron with brushed scratches, bare-steel edge wear, and rust patches."""
    n = fbm(size, (128, 64, 32, 16, 8), seed=seed)
    fine = _hash_noise(size, size, 3, seed=seed + 31)
    # Directional battle scratches
    scr1 = _hash_noise(size, size, 4, seed=seed + 53)
    scr1 = np.mean([np.roll(scr1, k, axis=1) for k in range(-4, 5)], axis=0)
    scr2 = _hash_noise(size, size, 4, seed=seed + 79)
    scr2 = np.mean([np.roll(scr2, k, axis=0) for k in range(-3, 4)], axis=0)
    scratches = np.clip((np.maximum(scr1, scr2) - 0.62) * 3.8, 0.0, 1.0)

    rust_mask = np.clip((fbm(size, (64, 32, 16), seed=seed + 113) - (0.68 - 0.25 * rust_amt)) * 3.4, 0.0, 1.0)
    edge_wear = np.clip((n - 0.64) * 2.8 + scratches * 0.65, 0.0, 1.0) * (1.0 - rust_mask * 0.7)

    rust_col = (0.30, 0.13, 0.065)
    bare_steel = (0.44, 0.46, 0.49)
    alb = np.zeros((size, size, 3), dtype=np.float32)
    for c in range(3):
        painted = base[c] * (0.80 + 0.34 * n)
        col = painted * (1.0 - rust_mask) + rust_col[c] * rust_mask
        col = col * (1.0 - edge_wear * 0.55) + bare_steel[c] * (edge_wear * 0.55)
        alb[:, :, c] = np.clip(col, 0.02, 1.0)

    r = np.clip(rough + rust_mask * 0.36 - edge_wear * 0.18 + (fine - 0.5) * 0.10, 0.18, 0.95)
    m = np.clip(metal * (1.0 - rust_mask * 0.75) + edge_wear * 0.18, 0.08, 1.0)
    h = n * 0.40 + fine * 0.25 - scratches * 0.25 + rust_mask * 0.35
    norm = height_to_normal(h, strength=1.8)
    return build_principled_pbr(name, alb, r, m, norm, normal_strength=0.75)


def mat_worn_leather(name="Carbon_WornLeather", base=(0.11, 0.085, 0.068), rough=0.70, size=512, seed=720):
    """Dark distressed leather straps, harnesses, bracers, and pouches."""
    n = fbm(size, (64, 32, 16, 8, 4), seed=seed)
    pebble = _hash_noise(size, size, 3, seed=seed + 17)
    scuff = np.clip((n - 0.62) * 2.5, 0.0, 1.0)
    alb = np.zeros((size, size, 3), dtype=np.float32)
    scuff_col = (base[0] * 1.65 + 0.03, base[1] * 1.55 + 0.02, base[2] * 1.40 + 0.015)
    for c in range(3):
        alb[:, :, c] = np.clip(base[c] * (0.84 + 0.28 * n) * (1.0 - scuff * 0.5) + scuff_col[c] * scuff * 0.5, 0.02, 1.0)
    r = np.clip(rough + scuff * 0.14 + (pebble - 0.5) * 0.12, 0.42, 0.94)
    m = np.full((size, size), 0.03, dtype=np.float32)
    norm = height_to_normal(pebble * 0.60 + n * 0.40, strength=2.0)
    return build_principled_pbr(name, alb, r, m, norm, normal_strength=0.80)


def mat_grimy_cloth(name="Carbon_GrimyCloth", base=(0.11, 0.115, 0.125), rough=0.86, size=512, seed=730):
    """Dark charcoal/slate woven scavenger cloth/cordura with soot & dust patches."""
    n = fbm(size, (64, 32, 16, 8), seed=seed)
    dirt = fbm(size, (48, 24, 12), seed=seed + 41)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    weave = 0.5 + 0.25 * np.sin(xx * (2.0 * np.pi / 4.0)) * np.sin(yy * (2.0 * np.pi / 4.0))
    dust = np.clip((dirt - 0.60) * 2.2, 0.0, 1.0)
    alb = np.zeros((size, size, 3), dtype=np.float32)
    dust_col = (0.24, 0.21, 0.18)
    for c in range(3):
        fab = base[c] * (0.80 + 0.32 * n + 0.08 * weave)
        alb[:, :, c] = np.clip(fab * (1.0 - dust * 0.35) + dust_col[c] * (dust * 0.35), 0.02, 1.0)
    r = np.clip(rough + dust * 0.08 + (0.5 - weave) * 0.08, 0.62, 0.98)
    m = np.full((size, size), 0.02, dtype=np.float32)
    norm = height_to_normal(weave * 0.65 + n * 0.35, strength=2.4)
    return build_principled_pbr(name, alb, r, m, norm, normal_strength=0.85)


def mat_hostile_lens(name="Carbon_HostileLens", color=(0.95, 0.20, 0.07), strength=1.25, size=256, seed=740):
    """Tinted crimson-orange ballistic goggle/visor lens."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    v = yy / float(size)
    grad = 0.65 + 0.35 * np.sin(v * np.pi)
    n = fbm(size, (32, 16), seed=seed)
    alb = np.zeros((size, size, 3), dtype=np.float32)
    emis = np.zeros((size, size, 3), dtype=np.float32)
    for c in range(3):
        alb[:, :, c] = np.clip(color[c] * (0.55 + 0.45 * grad), 0.02, 1.0)
        emis[:, :, c] = np.clip(color[c] * grad * (0.85 + 0.25 * n), 0.0, 1.0)
    r = np.full((size, size), 0.16, dtype=np.float32)
    m = np.full((size, size), 0.35, dtype=np.float32)
    norm = height_to_normal(n, strength=0.35)
    return build_principled_pbr(
        name, alb, r, m, norm,
        emissive_rgb=emis, emission_strength=strength, normal_strength=0.25
    )


def retint_grimy_mpfb_material(obj, tint_rgb=(0.16, 0.17, 0.18), brightness=0.88,
                               grime_amount=0.30, roughness_val=0.85, metallic_val=0.02,
                               new_name=None, seed=800):
    """Bake scavenger tint + organic grime/soot + non-color roughness image into MPFB GAMEENGINE material."""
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

        for lnk in list(bsdf.inputs["Alpha"].links):
            nt.links.remove(lnk)
        bsdf.inputs["Alpha"].default_value = 1.0
        mat.blend_method = "OPAQUE"
        bsdf.inputs["Metallic"].default_value = metallic_val

        if bsdf.inputs["Base Color"].links:
            src_node = bsdf.inputs["Base Color"].links[0].from_node
            if src_node.type == "TEX_IMAGE" and src_node.image:
                orig = src_node.image
                w, h = orig.size
                if w > 0 and h > 0:
                    pix = np.empty(w * h * 4, dtype=np.float32)
                    orig.pixels.foreach_get(pix)
                    arr = pix.reshape((h, w, 4))
                    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
                    mean_l = max(0.14, float(np.mean(lum)))
                    detail = np.clip(lum / mean_l, 0.28, 1.70)

                    # Organic soot/mud blotches baked into image
                    g_sz = min(512, w)
                    grime = fbm(g_sz, (64, 32, 16, 8), seed=seed)
                    if g_sz != h or g_sz != w:
                        yi = (np.linspace(0, g_sz, h, endpoint=False)).astype(np.int32)
                        xi = (np.linspace(0, g_sz, w, endpoint=False)).astype(np.int32)
                        grime = grime[yi[:, None], xi[None, :]]
                    soot = np.clip((grime - 0.52) * 2.2, 0.0, 1.0) * grime_amount
                    dust = np.clip((0.42 - grime) * 2.0, 0.0, 1.0) * (grime_amount * 0.55)

                    tinted = np.zeros((h, w, 3), dtype=np.float32)
                    for c in range(3):
                        col = tint_rgb[c] * detail * brightness
                        col = col * (1.0 - soot * 0.65) + (0.22 if c == 0 else (0.19 if c == 1 else 0.16)) * dust * 0.45
                        tinted[:, :, c] = np.clip(col, 0.015, 1.0)

                    img_new = make_packed_image(f"{mat.name}_albedo", tinted, "sRGB")
                    src_node.image = img_new

                    # Also connect a genuine baked Non-Color roughness map derived from detail + grime
                    rough_map = np.clip(roughness_val + soot * 0.12 - (detail - 1.0) * 0.10, 0.25, 0.98)
                    img_r = make_packed_image(f"{mat.name}_rough", rough_map, "Non-Color")
                    for lnk in list(bsdf.inputs["Roughness"].links):
                        nt.links.remove(lnk)
                    tr = nt.nodes.new("ShaderNodeTexImage")
                    tr.image = img_r
                    tr.location = (-350, -120)
                    nt.links.new(tr.outputs["Color"], bsdf.inputs["Roughness"])
        else:
            bsdf.inputs["Roughness"].default_value = roughness_val

        for n in nt.nodes:
            if n.type == "TEX_IMAGE" and n.image and not n.image.packed_file:
                try:
                    n.image.pack()
                except Exception:
                    pass
