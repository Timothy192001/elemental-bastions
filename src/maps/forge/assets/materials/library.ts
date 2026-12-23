import {
  ClampToEdgeWrapping, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial,
  NoColorSpace, RepeatWrapping, RGBAFormat, ShaderChunk, SRGBColorSpace, UnsignedByteType, Vector2,
} from 'three';
import type { ColorSpace, Texture } from 'three';
import { ALPHA_TEST, generateFoliage } from './foliage.ts';
import { generateSurface } from './surfaces.ts';
import type { OpaqueSurface, SurfaceMaps } from './surfaces.ts';

export type MaterialId = 'basalt' | 'obsidian' | 'cliff' | 'rock' | 'bark' | 'timber' | 'masonry' | 'grass' | 'pine-foliage' | 'oak-foliage';

/** A photo-scanned surface: glTF-style maps (albedo sRGB, OpenGL normals, AO / roughness / metal). */
export interface ScanMaps {
  size: number;
  albedo: Uint8Array;
  normal: Uint8Array;
  orm: Uint8Array;
}

export interface MaterialScan {
  maps: ScanMaps;
  /** Texture repeats per UV unit (UVs are in metres over the generator's own tile). */
  repeat: number;
  /** Multiplies the scan's colour (linear RGB). */
  tint: readonly [number, number, number];
  roughness: number;
  normal: number;
}

export type MaterialScans = Partial<Record<MaterialId, MaterialScan>>;

/** Uniforms shared by every swaying material. Set `time` once per frame. */
export interface WindUniforms {
  time: { value: number };
  /** Horizontal wind direction times strength, in metres of tip sway. */
  wind: { value: Vector2 };
}

const SURFACE_OF: Record<Exclude<MaterialId, 'pine-foliage' | 'oak-foliage'>, OpaqueSurface> = {
  basalt: 'granite',
  obsidian: 'granite',
  cliff: 'strata',
  rock: 'granite',
  bark: 'bark',
  timber: 'timber',
  masonry: 'masonry',
  grass: 'blade',
};

function dataTexture(data: Uint8Array, size: number, colorSpace: ColorSpace, repeat: boolean, mips?: Uint8Array[]): DataTexture {
  const t = new DataTexture(data as Uint8Array<ArrayBuffer>, size, size, RGBAFormat, UnsignedByteType);
  t.colorSpace = colorSpace;
  t.wrapS = t.wrapT = repeat ? RepeatWrapping : ClampToEdgeWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 4;
  if (mips) {
    t.mipmaps = mips.map((level, i) => ({ data: level, width: Math.max(1, size >> i), height: Math.max(1, size >> i) })) as typeof t.mipmaps;
    t.generateMipmaps = false;
  } else t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/**
 * Builds each material on first use and shares it between all assets.
 * Everything is a stock MeshStandardMaterial, so GLTFExporter can export it;
 * the shader patch only adds wind and two-sided foliage lighting.
 */
export class MaterialLibrary {
  readonly wind: WindUniforms = { time: { value: 0 }, wind: { value: new Vector2(0.09, 0.05) } };
  private readonly textureSize: number;
  private readonly materials = new Map<MaterialId, MeshStandardMaterial>();
  private readonly surfaces = new Map<OpaqueSurface, SurfaceMaps>();
  private readonly textures: Texture[] = [];

  private readonly scans: MaterialScans;

  constructor(textureSize = 512, scans: MaterialScans = {}) {
    this.scans = scans;
    if (textureSize < 16 || (textureSize & (textureSize - 1)) !== 0) {
      throw new RangeError(`textureSize must be a power of two of at least 16, got ${textureSize}`);
    }
    this.textureSize = textureSize;
  }

  get(id: MaterialId): MeshStandardMaterial {
    let material = this.materials.get(id);
    if (!material) {
      material = this.build(id);
      material.name = `map-forge/${id}`;
      this.materials.set(id, material);
    }
    return material;
  }

  dispose(): void {
    for (const m of this.materials.values()) m.dispose();
    for (const t of this.textures) t.dispose();
    this.materials.clear();
    this.surfaces.clear();
    this.textures.length = 0;
  }

  private surface(kind: OpaqueSurface): SurfaceMaps {
    let maps = this.surfaces.get(kind);
    if (!maps) {
      maps = generateSurface(kind, kind === 'blade' ? 64 : this.textureSize);
      this.surfaces.set(kind, maps);
    }
    return maps;
  }

  /** Scanned stone: the same stock material, so shadows, fog and export work as before. */
  private fromScan(scan: MaterialScan): MeshStandardMaterial {
    const { maps, repeat, tint, roughness, normal } = scan;
    const texture = (data: Uint8Array, space: ColorSpace): DataTexture => {
      const t = dataTexture(data, maps.size, space, true);
      t.repeat.set(repeat, repeat);
      this.textures.push(t);
      return t;
    };
    const orm = texture(maps.orm, NoColorSpace);
    const material = new MeshStandardMaterial({
      map: texture(maps.albedo, SRGBColorSpace), normalMap: texture(maps.normal, NoColorSpace), normalScale: new Vector2(normal, -normal),
      roughnessMap: orm, aoMap: orm, roughness, metalness: 0, vertexColors: true,
    });
    material.color.setRGB(tint[0], tint[1], tint[2]);
    return material;
  }

  private build(id: MaterialId): MeshStandardMaterial {
    const scan = this.scans[id];
    if (scan) return this.fromScan(scan);
    const cutout = id === 'pine-foliage' || id === 'oak-foliage';
    const foliage = cutout ? generateFoliage(id === 'pine-foliage' ? 'pine' : 'oak', this.textureSize, this.surface('bark')) : null;
    const maps = foliage ?? this.surface(SURFACE_OF[id as keyof typeof SURFACE_OF]);
    const track = (t: DataTexture): DataTexture => {
      this.textures.push(t);
      return t;
    };
    const orm = track(dataTexture(maps.orm, maps.size, NoColorSpace, !cutout));
    const material = new MeshStandardMaterial({
      map: track(dataTexture(maps.albedo, maps.size, SRGBColorSpace, !cutout, foliage?.albedoMips)),
      normalMap: track(dataTexture(maps.normal, maps.size, NoColorSpace, !cutout)),
      // The maps are stored the glTF way round. This is what GLTFLoader sets for
      // them, and it lets GLTFExporter write them without a canvas round trip.
      normalScale: new Vector2(1, -1),
      roughnessMap: orm,
      // B is zero. GLTFExporter needs this to be the same map as roughness.
      metalnessMap: orm,
      aoMap: orm,
      roughness: 1,
      metalness: 0,
      vertexColors: true,
    });
    if (cutout) material.alphaTest = ALPHA_TEST;
    if (cutout || id === 'grass') {
      material.side = DoubleSide;
      this.patchFoliage(material, id === 'grass' ? 'grass' : 'canopy');
    }
    return material;
  }

  private patchFoliage(material: MeshStandardMaterial, mode: 'grass' | 'canopy'): void {
    const uniforms = this.wind;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uniforms.time;
      shader.uniforms.uWind = uniforms.wind;
      const weight = mode === 'grass' ? 'position.y * position.y * 3.0' : 'min(position.y * 0.12, 1.0)';
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform vec2 uWind;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec2 swayAt = instanceMatrix[3].xz;
          #else
            vec2 swayAt = vec2(0.0);
          #endif
          float gust = sin(uTime * 0.9 + dot(swayAt, vec2(0.11, 0.07)));
          float flutter = sin(uTime * 2.7 + dot(swayAt + position.xz, vec2(1.7, 2.3)));
          transformed.xz += uWind * (0.6 * gust + 0.4 * flutter) * ${weight};`);
      // Card normals follow the crown, not the quad, so never flip them on back faces.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'),
      ).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // A crown normal can point away from the eye, where the BRDF breaks
        // down into grey sheen. Bend it back just past the horizon.
        vec3 leafView = normalize( vViewPosition );
        normal = normalize( normal + leafView * max( 0.0, 0.3 - dot( normal, leafView ) ) );`);
    };
    material.customProgramCacheKey = () => `map-forge-${mode}`;
  }
}
