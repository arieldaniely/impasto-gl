export declare const VERSION: string;

export type ImpastoPresetName = 'impasto' | 'palette-knife' | 'impressionist' | 'fine-oil';

export interface ImpastoVisualOptions {
  preset?: ImpastoPresetName;
  brushScale?: number;
  relief?: number;
  specular?: number;
  canvasWeave?: number;
  vibrancy?: number;
  flowStrength?: number;
  curvature?: number;
  mouseStrength?: number;
  adaptiveQuality?: boolean;
  playbackRate?: number;
  cropZoom?: number;
  focalY?: number;
  mobileFocalX?: number;
  desktopFocalX?: number;
  mobileBreakpoint?: number;
  liveCanvas?: boolean;
}

export interface ImpastoCreateOptions extends ImpastoVisualOptions {
  canvas: HTMLCanvasElement;
  source?: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement | null;
  poster?: string;
  container?: HTMLElement;
  interactionTarget?: HTMLElement;
  terrainMap?: HTMLCanvasElement | HTMLImageElement | null;
  maxDpr?: number;
  maxWidth?: number;
  maxHeight?: number;
  autoPlay?: boolean;
  respectReducedMotion?: boolean;
  onReady?: (instance: ImpastoInstance) => void;
  onFallback?: (reason: 'webgl-unavailable' | 'vtf-unavailable' | 'shader-error' | 'context-lost', error?: unknown) => void;
  onPlaybackChange?: (isPlaying: boolean) => void;
}

export interface ImpastoStats {
  fps: number;
  activeStrokes: number;
  totalStrokes: number;
  detailFraction: number;
  width: number;
  height: number;
}

export interface ImpastoInstance {
  readonly version: string;
  setOptions(nextOpts: Partial<ImpastoVisualOptions>): this;
  setSource(el: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement | null): this;
  uploadFrame(el?: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement): this;
  setTerrainMap(mapEl: HTMLCanvasElement | HTMLImageElement | null): this;
  play(): this;
  pause(): this;
  isPlaying(): boolean;
  resize(): void;
  render(): this;
  getStats(): ImpastoStats;
  destroy(): void;
}

export declare const PRESETS: Readonly<Record<ImpastoPresetName, Readonly<Required<Pick<
  ImpastoVisualOptions,
  'brushScale' | 'relief' | 'specular' | 'canvasWeave' | 'vibrancy' | 'flowStrength' | 'curvature' | 'mouseStrength'
>>>>>;

export declare function createImpastoBrushAtlas(): HTMLCanvasElement;
export declare function create(options: ImpastoCreateOptions): ImpastoInstance | null;

declare const ImpastoGL: {
  VERSION: typeof VERSION;
  PRESETS: typeof PRESETS;
  create: typeof create;
  createImpastoBrushAtlas: typeof createImpastoBrushAtlas;
};

export default ImpastoGL;
