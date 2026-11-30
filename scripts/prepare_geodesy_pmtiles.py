#!/usr/bin/env python3
"""
Konversi GeoTIFF Tim Geodesi Desa Kemitir menjadi arsip tunggal .pmtiles (Opsi B).

Mode yang didukung:
  - rgb         : Orthofoto drone 8-bit RGB/RGBA -> WebP/PNG PMTiles (Peta Dasar L-06)
  - hillshade   : DTM 1-band -> proyeksi UTM 49S -> Hillshade -> WebP/PNG PMTiles (Peta Dasar L-06)
  - terrain-rgb : DTM 1-band -> Mapbox Terrain-RGB PNG Lossless PMTiles (3D Terrain Lokal)

Contoh pakai via Docker (dari folder bekemitir):
  docker compose --profile tools run --rm raster-tools rgb "/work/raw/Orthomosaik final rgb 1.tif" --slug orthofoto-rgb-kemitir
"""

import argparse
import json
import math
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

import numpy as np
from osgeo import gdal

gdal.UseExceptions()

GTIFF_OPTS = ["TILED=YES", "COMPRESS=DEFLATE", "BIGTIFF=IF_SAFER"]
MAX_PIXELS = 600_000_000  # Pengaman agar RAM/disk tidak penuh pada raster raksasa
WEB_MERCATOR_RES_Z0 = 156543.03392804097  # Meter per piksel (tile 256px) pada z=0 di ekuator

DEFAULT_SLUGS = {
    "rgb": "orthofoto-rgb-kemitir",
    "hillshade": "hillshade-dtm-kemitir",
    "terrain-rgb": "dtm-terrain-rgb-kemitir",
}
DEFAULT_ZOOM = {
    "rgb": (12, 19),
    "hillshade": (12, 17),
    "terrain-rgb": (11, 15),
}


def zoom_to_mercator_res(zoom: int) -> float:
    return WEB_MERCATOR_RES_Z0 / (2**zoom)


def compute_wgs84_bbox(path: Path) -> list[float]:
    info = gdal.Info(str(path), format="json")
    coords = info["wgs84Extent"]["coordinates"][0]
    lons = [p[0] for p in coords]
    lats = [p[1] for p in coords]
    return [round(min(lons), 6), round(min(lats), 6), round(max(lons), 6), round(max(lats), 6)]


def resolve_effective_resolution(
    source: gdal.Dataset, dst_srs: str, requested_res: float | None, max_zoom: int
) -> float:
    vrt = gdal.AutoCreateWarpedVRT(source, None, dst_srs)
    _, px, _, _, _, py = vrt.GetGeoTransform()
    native_res = min(abs(px), abs(py))
    zoom_res = zoom_to_mercator_res(max_zoom)
    effective_res = requested_res if requested_res is not None else max(native_res, zoom_res)

    w = math.ceil(vrt.RasterXSize * abs(px) / effective_res)
    h = math.ceil(vrt.RasterYSize * abs(py) / effective_res)
    pixels = w * h
    vrt = None
    if pixels > MAX_PIXELS:
        raise ValueError(
            f"Grid target terlalu besar ({pixels:,} piksel > batas {MAX_PIXELS:,}). "
            "Turunkan --max-zoom (mis. --max-zoom 18) atau naikkan --resolution."
        )
    return effective_res


def detect_rgb_collar_mode(src: gdal.Dataset) -> str | None:
    """Deteksi apakah citra RGB 3-band memiliki latar tepi putih atau hitam (mis. kompresi JPEG)."""
    if src.RasterCount != 3:
        return None
    if any(src.GetRasterBand(i).GetNoDataValue() is not None for i in (1, 2, 3)):
        return None
    w, h = src.RasterXSize, src.RasterYSize
    corners = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]
    samples = []
    for cx, cy in corners:
        rgb = [int(src.GetRasterBand(i).ReadAsArray(cx, cy, 1, 1)[0, 0]) for i in (1, 2, 3)]
        samples.append(rgb)
    if all(min(rgb) >= 245 for rgb in samples):
        return "white"
    if all(max(rgb) <= 10 for rgb in samples):
        return "black"
    return None


def encode_mapbox_terrain_rgb(src_tif: Path, out_tif: Path) -> None:
    """Encode elevasi Float32 (meter) ke Mapbox Terrain-RGB 8-bit RGB secara blok 512x512."""
    src = gdal.Open(str(src_tif))
    cols, rows = src.RasterXSize, src.RasterYSize
    band = src.GetRasterBand(1)
    nodata = band.GetNoDataValue()

    drv = gdal.GetDriverByName("GTiff")
    dst = drv.Create(str(out_tif), cols, rows, 3, gdal.GDT_Byte, options=GTIFF_OPTS)
    dst.SetGeoTransform(src.GetGeoTransform())
    dst.SetProjection(src.GetProjection())
    for i, interp in enumerate((gdal.GCI_RedBand, gdal.GCI_GreenBand, gdal.GCI_BlueBand), 1):
        dst.GetRasterBand(i).SetColorInterpretation(interp)

    for y in range(0, rows, 512):
        h = min(512, rows - y)
        for x in range(0, cols, 512):
            w = min(512, cols - x)
            arr = band.ReadAsArray(x, y, w, h).astype(np.float64)
            invalid = ~np.isfinite(arr)
            if nodata is not None:
                invalid |= np.isclose(arr, nodata)
            arr = np.where(invalid, 0.0, arr)
            encoded = np.clip(np.rint((arr + 10000.0) * 10.0), 0, 16777215).astype(np.uint32)
            r = ((encoded >> 16) & 255).astype(np.uint8)
            g = ((encoded >> 8) & 255).astype(np.uint8)
            b = (encoded & 255).astype(np.uint8)
            dst.GetRasterBand(1).WriteArray(r, x, y)
            dst.GetRasterBand(2).WriteArray(g, x, y)
            dst.GetRasterBand(3).WriteArray(b, x, y)

    dst.FlushCache()
    dst = None
    src = None


def build_mbtiles_and_pmtiles(
    warped_3857: Path,
    out_pmtiles: Path,
    min_zoom: int,
    max_zoom: int,
    tile_format: str,
    quality: int,
    resampling: str,
    pmtiles_bin: str,
    work_dir: Path,
) -> None:
    mbtiles_path = work_dir / "intermediate.mbtiles"
    creation_opts = [
        f"TILE_FORMAT={tile_format.upper()}",
        f"RESAMPLING={resampling.upper()}",
        "ZOOM_LEVEL_STRATEGY=AUTO",
    ]
    if tile_format.lower() in ("webp", "jpeg"):
        creation_opts.append(f"QUALITY={quality}")

    print(f"[1/3] Membuat MBTiles ({tile_format.upper()}, z{min_zoom}..z{max_zoom})...", flush=True)
    ds = gdal.Translate(
        str(mbtiles_path),
        str(warped_3857),
        format="MBTILES",
        creationOptions=creation_opts,
    )
    if ds is None:
        raise RuntimeError("gdal.Translate ke MBTiles gagal.")
    ds = None

    zoom_span = max(0, max_zoom - min_zoom)
    if zoom_span > 0:
        factors = [2**i for i in range(1, zoom_span + 1)]
        print(f"[2/3] Membangun overview zoom pyramid ({factors})...", flush=True)
        mb = gdal.Open(str(mbtiles_path), gdal.GA_Update)
        mb.BuildOverviews(resampling.upper(), factors)
        mb.FlushCache()
        mb = None

    print(f"[3/3] Mengemas MBTiles -> {out_pmtiles.name}...", flush=True)
    out_pmtiles.parent.mkdir(parents=True, exist_ok=True)
    tmp_out = work_dir / f"{out_pmtiles.stem}.pmtiles"
    subprocess.run([pmtiles_bin, "convert", str(mbtiles_path), str(tmp_out)], check=True)
    shutil.move(str(tmp_out), str(out_pmtiles))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kind", choices=("rgb", "hillshade", "terrain-rgb"))
    parser.add_argument("source", type=Path, help="Path file GeoTIFF sumber (.tif)")
    parser.add_argument("--slug", help="Slug layer keluaran (default mengikuti mode)")
    parser.add_argument("--out-dir", type=Path, default=Path("/work/pmtiles"), help="Folder tujuan .pmtiles")
    parser.add_argument("--resolution", type=float, help="Resolusi target dalam meter (default otomatis sesuai --max-zoom)")
    parser.add_argument("--min-zoom", type=int, help="Zoom minimum tile")
    parser.add_argument("--max-zoom", type=int, help="Zoom maksimum tile (default RGB: 19 ≈ 30cm/px)")
    parser.add_argument("--quality", type=int, default=88, help="Kualitas WebP 50-100 (default: 88)")
    parser.add_argument("--format", choices=("webp", "png"), help="Format tile (terrain-rgb wajib png)")
    args = parser.parse_args()

    pmtiles_bin = shutil.which("pmtiles")
    if not pmtiles_bin:
        print("Error: binary 'pmtiles' tidak ditemukan di PATH.", file=sys.stderr)
        return 1

    if not args.source.exists():
        print(f"Error: File sumber tidak ditemukan: {args.source}", file=sys.stderr)
        return 1

    slug = args.slug or DEFAULT_SLUGS[args.kind]
    min_z, max_z = DEFAULT_ZOOM[args.kind]
    if args.min_zoom is not None:
        min_z = args.min_zoom
    if args.max_zoom is not None:
        max_z = args.max_zoom
    if not (0 <= min_z <= max_z <= 21):
        print("Error: rentang zoom tidak valid (0..21).", file=sys.stderr)
        return 1

    tile_format = "png" if args.kind == "terrain-rgb" else (args.format or "webp")
    quality = max(50, min(100, args.quality))
    resampling = "nearest" if args.kind == "terrain-rgb" else "average"

    src = gdal.Open(str(args.source))
    if not src or not src.GetProjection() or src.GetGeoTransform(can_return_null=True) is None:
        print("Error: GeoTIFF harus memiliki CRS dan geotransform yang valid.", file=sys.stderr)
        return 1

    out_pmtiles = args.out_dir / f"{slug}.pmtiles"
    out_manifest = args.out_dir / f"{slug}.manifest.json"

    with tempfile.TemporaryDirectory(prefix="kemitir-raster-") as tmp:
        work = Path(tmp)
        prepared_3857 = work / "prepared_3857.tif"

        if args.kind == "rgb":
            if src.RasterCount not in (3, 4) or any(
                src.GetRasterBand(i).DataType != gdal.GDT_Byte for i in range(1, src.RasterCount + 1)
            ):
                raise ValueError("RGB harus memiliki 3 atau 4 band 8-bit Byte (RGB/RGBA).")

            eff_res = resolve_effective_resolution(src, "EPSG:3857", args.resolution, max_z)
            collar = detect_rgb_collar_mode(src)

            if collar:
                raw_warp = work / "rgb_warped_raw.tif"
                print(
                    f"[0/3] Reproyeksi RGB ke EPSG:3857 ({eff_res:.3f} m/px, z{max_z}) & bersihkan tepi {collar}...",
                    flush=True,
                )
                ds = gdal.Warp(
                    str(raw_warp),
                    src,
                    dstSRS="EPSG:3857",
                    xRes=eff_res,
                    yRes=eff_res,
                    resampleAlg="average",
                    format="GTiff",
                    creationOptions=GTIFF_OPTS,
                    multithread=True,
                )
                ds = None
                nb = gdal.Nearblack(
                    str(prepared_3857),
                    str(raw_warp),
                    white=(collar == "white"),
                    nearDist=12,
                    maxNonBlack=2,
                    setAlpha=True,
                    format="GTiff",
                    creationOptions=GTIFF_OPTS,
                )
                nb = None
                raw_warp.unlink(missing_ok=True)
            else:
                print(f"[0/3] Reproyeksi RGB ke EPSG:3857 ({eff_res:.3f} m/px, z{max_z})...", flush=True)
                ds = gdal.Warp(
                    str(prepared_3857),
                    src,
                    dstSRS="EPSG:3857",
                    xRes=eff_res,
                    yRes=eff_res,
                    dstAlpha=(src.RasterCount == 3),
                    dstNodata="None",
                    resampleAlg="average",
                    format="GTiff",
                    creationOptions=GTIFF_OPTS,
                    warpOptions=["INIT_DEST=0"],
                    multithread=True,
                )
                ds = None

        elif args.kind == "hillshade":
            if src.RasterCount != 1:
                raise ValueError("DTM harus 1 band elevasi (meter).")
            eff_res = resolve_effective_resolution(src, "EPSG:32749", args.resolution, max_z)
            utm_tif = work / "dtm_utm49s.tif"
            hs_tif = work / "hillshade_utm.tif"
            print(f"[0/3] Proyeksi DTM -> UTM 49S ({eff_res:.2f} m/px) & buat Hillshade...", flush=True)
            ds = gdal.Warp(
                str(utm_tif),
                src,
                dstSRS="EPSG:32749",
                xRes=eff_res,
                yRes=eff_res,
                outputType=gdal.GDT_Float32,
                dstNodata=-9999,
                resampleAlg="bilinear",
                format="GTiff",
                creationOptions=GTIFF_OPTS,
                multithread=True,
            )
            ds = None
            ds = gdal.DEMProcessing(str(hs_tif), str(utm_tif), "hillshade", creationOptions=GTIFF_OPTS)
            ds = None
            merc_res = zoom_to_mercator_res(max_z)
            ds = gdal.Warp(
                str(prepared_3857),
                str(hs_tif),
                dstSRS="EPSG:3857",
                xRes=merc_res,
                yRes=merc_res,
                dstAlpha=True,
                resampleAlg="average",
                format="GTiff",
                creationOptions=GTIFF_OPTS,
                multithread=True,
            )
            ds = None

        else:  # terrain-rgb
            if src.RasterCount != 1:
                raise ValueError("DTM harus 1 band elevasi (meter).")
            eff_res = resolve_effective_resolution(src, "EPSG:3857", args.resolution, max_z)
            dtm_3857 = work / "dtm_3857_f32.tif"
            print(f"[0/3] Reproyeksi DTM ({eff_res:.2f} m/px) & encode Mapbox Terrain-RGB...", flush=True)
            ds = gdal.Warp(
                str(dtm_3857),
                src,
                dstSRS="EPSG:3857",
                xRes=eff_res,
                yRes=eff_res,
                outputType=gdal.GDT_Float32,
                dstNodata=-9999,
                resampleAlg="bilinear",
                format="GTiff",
                creationOptions=GTIFF_OPTS,
                multithread=True,
            )
            ds = None
            encode_mapbox_terrain_rgb(dtm_3857, prepared_3857)

        bbox = compute_wgs84_bbox(prepared_3857)
        build_mbtiles_and_pmtiles(
            prepared_3857,
            out_pmtiles,
            min_z,
            max_z,
            tile_format,
            quality,
            resampling,
            pmtiles_bin,
            work,
        )

    size_bytes = out_pmtiles.stat().st_size
    manifest = {
        "slug": slug,
        "kind": args.kind,
        "pmtilesKey": f"pmtiles/{out_pmtiles.name}",
        "minZoom": min_z,
        "maxZoom": max_z,
        "bbox": bbox,
        "tileFormat": tile_format,
        "encoding": "mapbox" if args.kind == "terrain-rgb" else None,
        "sizeBytes": size_bytes,
        "registerPayload": {
            "slug": slug,
            "name": (
                "Orthofoto Drone Desa Kemitir (RGB)"
                if args.kind == "rgb"
                else "Relief Medan / Hillshade DTM Kemitir"
                if args.kind == "hillshade"
                else "DTM 3D Terrain Lokal Kemitir"
            ),
            "pmtilesKey": f"pmtiles/{out_pmtiles.name}",
            "groupCode": "peta_dasar",
            "layerCode": "L-06",
            "defaultOpacity": 1.0 if args.kind == "rgb" else 0.55,
            "minZoom": min_z,
            "maxZoom": max_z,
            "bbox": bbox,
            "tileFormat": tile_format,
            "metadata": {
                "sumber": "Tim Geodesi KKN-T Desa Kemitir",
                "mode": args.kind,
                "quality": quality if tile_format == "webp" else 100,
            },
        },
    }
    out_manifest.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"SELESAI: {out_pmtiles} ({size_bytes / (1024 * 1024):.2f} MB)")
    print(f"Manifest: {out_manifest}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
