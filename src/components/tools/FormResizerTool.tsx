import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Download, Upload } from 'lucide-react';
import { FileDropZone } from '../FileDropZone';
import { cn, downloadBlob, formatBytes, loadImageElement } from '../../lib/utils';

interface Preset {
  id: string;
  label: string;
  width: number;
  height: number;
  maxKb: number;
  hint: string;
}

const PRESETS: Preset[] = [
  {
    id: 'passport',
    label: 'Passport Photo',
    width: 413,
    height: 531,
    maxKb: 100,
    hint: '3.5 × 4.5 cm @ 300 DPI',
  },
  {
    id: 'visa-square',
    label: 'US Visa / Square ID',
    width: 600,
    height: 600,
    maxKb: 240,
    hint: '2 × 2 in square portrait',
  },
  {
    id: 'exam-photo',
    label: 'Exam Portal Photo',
    width: 200,
    height: 230,
    maxKb: 50,
    hint: 'Compact application photo',
  },
  {
    id: 'signature-box',
    label: 'Signature Box',
    width: 140,
    height: 60,
    maxKb: 20,
    hint: 'Standard exam signature',
  },
  {
    id: 'signature-wide',
    label: 'Wide Signature Strip',
    width: 300,
    height: 100,
    maxKb: 50,
    hint: 'High-clarity signature',
  },
  {
    id: 'custom',
    label: 'Custom Size',
    width: 400,
    height: 400,
    maxKb: 100,
    hint: 'Define your own px & KB',
  },
];

type FitMode = 'cover' | 'contain';

export function FormResizerTool() {
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [sourceName, setSourceName] = useState<string>('photo.jpg');
  const [sourceMeta, setSourceMeta] = useState<{ w: number; h: number; size: number } | null>(null);

  const [presetId, setPresetId] = useState<string>('passport');
  const [targetW, setTargetW] = useState<number>(413);
  const [targetH, setTargetH] = useState<number>(531);
  const [maxKb, setMaxKb] = useState<number>(100);
  const [fitMode, setFitMode] = useState<FitMode>('cover');
  const [zoom, setZoom] = useState<number>(1);
  const [panX, setPanX] = useState<number>(0); // -50 to 50
  const [panY, setPanY] = useState<number>(0); // -50 to 50

  const [outputBlob, setOutputBlob] = useState<Blob | null>(null);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [qualityUsed, setQualityUsed] = useState<number>(90);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    };
  }, [sourceUrl]);

  useEffect(() => {
    return () => {
      if (outputUrl) URL.revokeObjectURL(outputUrl);
    };
  }, [outputUrl]);

  const handlePresetChange = (preset: Preset) => {
    setPresetId(preset.id);
    if (preset.id !== 'custom') {
      setTargetW(preset.width);
      setTargetH(preset.height);
      setMaxKb(preset.maxKb);
    }
  };

  const handleUpload = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please upload a valid image file (JPG, PNG, or WebP).');
      return;
    }

    setError(null);
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImageElement(url);
      setSourceUrl(url);
      setSourceName(file.name);
      setSourceMeta({ w: img.naturalWidth, h: img.naturalHeight, size: file.size });
      setZoom(1);
      setPanX(0);
      setPanY(0);
    } catch (err) {
      URL.revokeObjectURL(url);
      setError(err instanceof Error ? err.message : 'Unable to open image.');
    }
  };

  const processResize = useCallback(async () => {
    if (!sourceUrl) return;
    const safeW = Math.max(20, Math.min(4000, Math.round(targetW || 200)));
    const safeH = Math.max(20, Math.min(4000, Math.round(targetH || 200)));
    const maxBytes = Math.max(2, Number(maxKb) || 50) * 1024;

    setIsProcessing(true);
    setError(null);

    try {
      const img = await loadImageElement(sourceUrl);
      const canvas = document.createElement('canvas');
      canvas.width = safeW;
      canvas.height = safeH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, safeW, safeH);

      const srcW = img.naturalWidth;
      const srcH = img.naturalHeight;

      if (fitMode === 'cover') {
        const baseScale = Math.max(safeW / srcW, safeH / srcH);
        const scale = baseScale * zoom;
        const drawW = srcW * scale;
        const drawH = srcH * scale;
        const maxOffsetX = Math.max(0, (drawW - safeW) / 2);
        const maxOffsetY = Math.max(0, (drawH - safeH) / 2);
        const offsetX = (safeW - drawW) / 2 + (panX / 50) * maxOffsetX;
        const offsetY = (safeH - drawH) / 2 + (panY / 50) * maxOffsetY;
        ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
      } else {
        const scale = Math.min(safeW / srcW, safeH / srcH);
        const drawW = srcW * scale;
        const drawH = srcH * scale;
        const offsetX = (safeW - drawW) / 2;
        const offsetY = (safeH - drawH) / 2;
        ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
      }

      const toJpeg = (q: number) =>
        new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Encoding failed.'))), 'image/jpeg', q)
        );

      // Binary search JPEG quality to fit strictly under maxBytes
      let low = 0.08;
      let high = 0.96;
      let bestBlob: Blob | null = null;
      let bestQ = 0.9;

      const topTry = await toJpeg(high);
      if (topTry.size <= maxBytes) {
        bestBlob = topTry;
        bestQ = high;
      } else {
        for (let i = 0; i < 9; i++) {
          const mid = (low + high) / 2;
          const candidate = await toJpeg(mid);
          if (candidate.size <= maxBytes) {
            bestBlob = candidate;
            bestQ = mid;
            low = mid;
          } else {
            high = mid;
          }
        }
        if (!bestBlob) {
          bestBlob = await toJpeg(0.08);
          bestQ = 0.08;
        }
      }

      const nextUrl = URL.createObjectURL(bestBlob);
      setOutputBlob(bestBlob);
      setOutputUrl(nextUrl);
      setQualityUsed(Math.round(bestQ * 100));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resize image.');
    } finally {
      setIsProcessing(false);
    }
  }, [sourceUrl, targetW, targetH, maxKb, fitMode, zoom, panX, panY]);

  useEffect(() => {
    if (!sourceUrl) return;
    const t = setTimeout(() => {
      processResize();
    }, 90);
    return () => clearTimeout(t);
  }, [sourceUrl, targetW, targetH, maxKb, fitMode, zoom, panX, panY, processResize]);

  const handleDownload = () => {
    if (!outputBlob) return;
    const base = sourceName.replace(/\.[^.]+$/, '');
    downloadBlob(outputBlob, `${base}-${targetW}x${targetH}.jpg`);
  };

  const underLimit = outputBlob ? outputBlob.size <= maxKb * 1024 : true;

  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm"
        >
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Presets Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Application Form Presets</h2>
          <span className="text-xs text-slate-500 tabular-nums">
            Target: {targetW} × {targetH} px · Max {maxKb} KB
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handlePresetChange(preset)}
              className={cn(
                'flex flex-col items-start text-left p-2.5 rounded-lg border transition-colors cursor-pointer min-h-[60px]',
                presetId === preset.id
                  ? 'border-blue-600 bg-blue-50/70'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              )}
            >
              <span className="text-xs font-semibold text-slate-900 leading-tight">{preset.label}</span>
              <span className="text-[11px] text-slate-500 tabular-nums mt-1">
                {preset.id === 'custom'
                  ? 'Custom px/KB'
                  : `${preset.width}×${preset.height} · ≤${preset.maxKb}KB`}
              </span>
            </button>
          ))}
        </div>
      </div>

      {!sourceUrl ? (
        <FileDropZone
          accept="image/*"
          onFiles={handleUpload}
          title="Upload a photo or scanned signature"
          subtitle="Crop cleanly to exact pixel dimensions and auto-compress below strict portal KB limits."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Preview Column */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate max-w-[240px]">
                  {sourceName}
                </p>
                {sourceMeta && (
                  <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                    Source: {sourceMeta.w} × {sourceMeta.h} px · {formatBytes(sourceMeta.size)}
                  </p>
                )}
              </div>

              <label className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>Replace Photo</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) handleUpload(Array.from(e.target.files));
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <div className="bg-slate-100 border border-slate-200 rounded-lg p-6 flex items-center justify-center min-h-[280px]">
              {outputUrl && (
                <div className="flex flex-col items-center gap-3">
                  <div className="bg-white p-1.5 rounded border border-slate-300 shadow-sm">
                    <img
                      src={outputUrl}
                      alt="Resized form output"
                      className="max-w-full max-h-[320px] object-contain block"
                    />
                  </div>
                  <p className="text-xs text-slate-600 tabular-nums">
                    Output preview: {targetW} × {targetH} px
                  </p>
                </div>
              )}
            </div>

            {outputBlob && (
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <p className="text-[11px] text-slate-500">Output Dimensions</p>
                  <p className="text-sm font-semibold text-slate-900 tabular-nums mt-0.5">
                    {targetW} × {targetH} px
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <p className="text-[11px] text-slate-500">Final File Size</p>
                  <p
                    className={cn(
                      'text-sm font-semibold tabular-nums mt-0.5',
                      underLimit ? 'text-emerald-700' : 'text-amber-700'
                    )}
                  >
                    {formatBytes(outputBlob.size)}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <p className="text-[11px] text-slate-500">JPEG Quality</p>
                  <p className="text-sm font-semibold text-slate-900 tabular-nums mt-0.5">
                    {qualityUsed}%
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Controls Column */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Dimensions & Framing</h2>
              <p className="text-xs text-slate-500 mt-1">
                Fine-tune pixel dimensions, KB limit, and crop framing.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="res-w" className="block text-xs font-medium text-slate-700 mb-1">
                  Width (px)
                </label>
                <input
                  id="res-w"
                  type="number"
                  min={20}
                  max={4000}
                  value={targetW}
                  onChange={(e) => {
                    setPresetId('custom');
                    setTargetW(Number(e.target.value));
                  }}
                  className="w-full min-h-[40px] px-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label htmlFor="res-h" className="block text-xs font-medium text-slate-700 mb-1">
                  Height (px)
                </label>
                <input
                  id="res-h"
                  type="number"
                  min={20}
                  max={4000}
                  value={targetH}
                  onChange={(e) => {
                    setPresetId('custom');
                    setTargetH(Number(e.target.value));
                  }}
                  className="w-full min-h-[40px] px-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label htmlFor="res-kb" className="block text-xs font-medium text-slate-700 mb-1">
                  Max (KB)
                </label>
                <input
                  id="res-kb"
                  type="number"
                  min={5}
                  max={5000}
                  value={maxKb}
                  onChange={(e) => {
                    setPresetId('custom');
                    setMaxKb(Number(e.target.value));
                  }}
                  className="w-full min-h-[40px] px-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-700">Fit Behavior</span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setFitMode('cover')}
                  className={cn(
                    'min-h-[38px] px-3 text-xs font-medium rounded-md transition-colors cursor-pointer',
                    fitMode === 'cover'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  Crop to Fill
                </button>
                <button
                  type="button"
                  onClick={() => setFitMode('contain')}
                  className={cn(
                    'min-h-[38px] px-3 text-xs font-medium rounded-md transition-colors cursor-pointer',
                    fitMode === 'contain'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  Fit Inside (White BG)
                </button>
              </div>
            </div>

            {fitMode === 'cover' && (
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700">Zoom</span>
                    <span className="font-mono text-slate-600 tabular-nums">{zoom.toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={2.5}
                    step={0.05}
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                    className="w-full"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700">Horizontal Pan</span>
                    <span className="font-mono text-slate-600 tabular-nums">{panX}%</span>
                  </div>
                  <input
                    type="range"
                    min={-50}
                    max={50}
                    step={1}
                    value={panX}
                    onChange={(e) => setPanX(Number(e.target.value))}
                    className="w-full"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700">Vertical Pan</span>
                    <span className="font-mono text-slate-600 tabular-nums">{panY}%</span>
                  </div>
                  <input
                    type="range"
                    min={-50}
                    max={50}
                    step={1}
                    value={panY}
                    onChange={(e) => setPanY(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
              </div>
            )}

            {!underLimit && outputBlob && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                Even at minimum JPEG quality, {targetW}×{targetH} px is {formatBytes(outputBlob.size)}.
                Increase Max KB slightly or reduce dimensions.
              </p>
            )}

            <button
              type="button"
              disabled={!outputBlob || isProcessing}
              onClick={handleDownload}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Download className="w-4 h-4" />
              <span>{isProcessing ? 'Resizing...' : 'Download Resized JPEG'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
