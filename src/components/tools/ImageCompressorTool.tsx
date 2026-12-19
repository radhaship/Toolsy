import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Download, Image as ImageIcon, RefreshCw, Upload } from 'lucide-react';
import { FileDropZone } from '../FileDropZone';
import { cn, downloadBlob, formatBytes, loadImageElement } from '../../lib/utils';

type OutputFormat = 'image/webp' | 'image/jpeg' | 'image/png';

interface ImageInfo {
  file: File;
  url: string;
  width: number;
  height: number;
  size: number;
  name: string;
  mime: string;
}

interface CompressedResult {
  blob: Blob;
  url: string;
  width: number;
  height: number;
  size: number;
  qualityUsed: number;
  scaledDown: boolean;
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Compression failed in browser canvas.'));
        else resolve(blob);
      },
      mime,
      mime === 'image/png' ? undefined : quality
    );
  });
}

export function ImageCompressorTool() {
  const [original, setOriginal] = useState<ImageInfo | null>(null);
  const [format, setFormat] = useState<OutputFormat>('image/webp');
  const [quality, setQuality] = useState<number>(80);
  const [useTargetSize, setUseTargetSize] = useState<boolean>(false);
  const [targetKb, setTargetKb] = useState<string>('150');
  const [result, setResult] = useState<CompressedResult | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<'compressed' | 'original'>('compressed');

  useEffect(() => {
    return () => {
      if (original?.url) URL.revokeObjectURL(original.url);
    };
  }, [original]);

  useEffect(() => {
    return () => {
      if (result?.url) URL.revokeObjectURL(result.url);
    };
  }, [result]);

  const handleUpload = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      setError('Please upload a JPG, PNG, or WebP image.');
      return;
    }

    setError(null);
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImageElement(url);
      setOriginal({
        file,
        url,
        width: img.naturalWidth,
        height: img.naturalHeight,
        size: file.size,
        name: file.name,
        mime: file.type,
      });
      if (file.type === 'image/jpeg') setFormat('image/jpeg');
      else if (file.type === 'image/webp') setFormat('image/webp');
      else setFormat('image/webp');
    } catch (err) {
      URL.revokeObjectURL(url);
      setError(err instanceof Error ? err.message : 'Unable to read image.');
    }
  };

  const compressImage = useCallback(async () => {
    if (!original) return;
    setIsProcessing(true);
    setError(null);

    try {
      const img = await loadImageElement(original.url);
      const effectiveMime: OutputFormat =
        useTargetSize && format === 'image/png' ? 'image/webp' : format;

      let width = img.naturalWidth;
      let height = img.naturalHeight;

      const drawAtScale = (w: number, h: number): HTMLCanvasElement => {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w));
        canvas.height = Math.max(1, Math.round(h));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas context unavailable.');
        if (effectiveMime === 'image/jpeg') {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas;
      };

      let finalBlob: Blob;
      let usedQuality = quality / 100;
      let scaledDown = false;

      if (useTargetSize) {
        const maxBytes = Math.max(5, Number(targetKb) || 100) * 1024;
        let canvas = drawAtScale(width, height);
        let low = 0.08;
        let high = 0.96;
        let bestBlob: Blob | null = null;
        let bestQ = 0.75;

        // Binary search over quality
        for (let i = 0; i < 8; i++) {
          const mid = (low + high) / 2;
          const blob = await canvasToBlob(canvas, effectiveMime, mid);
          if (blob.size <= maxBytes) {
            bestBlob = blob;
            bestQ = mid;
            low = mid;
          } else {
            high = mid;
          }
        }

        // If even lowest quality exceeds target, downscale dimensions gradually
        let scale = 1;
        while (!bestBlob && scale > 0.2) {
          scale *= 0.8;
          scaledDown = true;
          width = Math.max(16, Math.round(img.naturalWidth * scale));
          height = Math.max(16, Math.round(img.naturalHeight * scale));
          canvas = drawAtScale(width, height);
          const candidate = await canvasToBlob(canvas, effectiveMime, 0.55);
          if (candidate.size <= maxBytes) {
            bestBlob = candidate;
            bestQ = 0.55;
            break;
          }
          const minCandidate = await canvasToBlob(canvas, effectiveMime, 0.12);
          if (minCandidate.size <= maxBytes) {
            bestBlob = minCandidate;
            bestQ = 0.12;
            break;
          }
        }

        finalBlob = bestBlob || (await canvasToBlob(canvas, effectiveMime, 0.12));
        usedQuality = bestQ;
      } else {
        const canvas = drawAtScale(width, height);
        finalBlob = await canvasToBlob(canvas, effectiveMime, quality / 100);
      }

      const nextUrl = URL.createObjectURL(finalBlob);
      setResult({
        blob: finalBlob,
        url: nextUrl,
        width,
        height,
        size: finalBlob.size,
        qualityUsed: Math.round(usedQuality * 100),
        scaledDown,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compress image.');
    } finally {
      setIsProcessing(false);
    }
  }, [original, format, quality, useTargetSize, targetKb]);

  useEffect(() => {
    if (!original) return;
    const timer = setTimeout(() => {
      compressImage();
    }, 120);
    return () => clearTimeout(timer);
  }, [original, format, quality, useTargetSize, targetKb, compressImage]);

  const handleDownload = () => {
    if (!result || !original) return;
    const ext = result.blob.type.split('/')[1] || 'webp';
    const base = original.name.replace(/\.[^.]+$/, '');
    downloadBlob(result.blob, `${base}-compressed.${ext === 'jpeg' ? 'jpg' : ext}`);
  };

  const savedPercent =
    original && result
      ? Math.round(((original.size - result.size) / original.size) * 1000) / 10
      : 0;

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

      {!original ? (
        <FileDropZone
          accept="image/jpeg,image/png,image/webp"
          onFiles={handleUpload}
          title="Drop a JPG, PNG, or WebP image here"
          subtitle="Instant client-side compression using HTML5 Canvas. Nothing is uploaded to any server."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Preview */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate max-w-[240px] sm:max-w-sm">
                  {original.name}
                </p>
                <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                  Original: {formatBytes(original.size)} · {original.width} × {original.height} px
                </p>
              </div>

              <label className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>New Image</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) handleUpload(Array.from(e.target.files));
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPreviewTab('compressed')}
                  className={cn(
                    'min-h-[36px] px-3 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap',
                    previewTab === 'compressed'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  Compressed Preview
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('original')}
                  className={cn(
                    'min-h-[36px] px-3 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap',
                    previewTab === 'original'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  Original
                </button>
              </div>

              {isProcessing && (
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Compressing...
                </span>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-100 p-4 flex items-center justify-center min-h-[280px] max-h-[460px] overflow-hidden">
              {previewTab === 'compressed' && result ? (
                <img
                  src={result.url}
                  alt="Compressed preview"
                  className="max-w-full max-h-[420px] object-contain rounded"
                />
              ) : (
                <img
                  src={original.url}
                  alt="Original preview"
                  className="max-w-full max-h-[420px] object-contain rounded"
                />
              )}
            </div>

            {result && (
              <div className="grid grid-cols-3 gap-3 pt-1">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <p className="text-[11px] text-slate-500">Original Size</p>
                  <p className="text-sm font-semibold text-slate-900 tabular-nums mt-0.5">
                    {formatBytes(original.size)}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <p className="text-[11px] text-slate-500">New Size</p>
                  <p className="text-sm font-semibold text-slate-900 tabular-nums mt-0.5">
                    {formatBytes(result.size)}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <p className="text-[11px] text-slate-500">Space Saved</p>
                  <p
                    className={cn(
                      'text-sm font-semibold tabular-nums mt-0.5',
                      savedPercent > 0 ? 'text-emerald-700' : 'text-amber-700'
                    )}
                  >
                    {savedPercent > 0 ? `${savedPercent}% saved` : `+${Math.abs(savedPercent)}% larger`}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Right Settings */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Compression Settings</h2>
              <p className="text-xs text-slate-500 mt-1">
                Adjust quality manually or lock an exact target KB limit.
              </p>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-700">Output Format</span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { label: 'WebP', value: 'image/webp' },
                    { label: 'JPEG', value: 'image/jpeg' },
                    { label: 'PNG', value: 'image/png' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFormat(opt.value)}
                    className={cn(
                      'min-h-[38px] px-3 text-xs font-medium rounded-md transition-colors cursor-pointer',
                      format === opt.value
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {format === 'image/png' && !useTargetSize && (
                <p className="text-[11px] text-slate-500">
                  PNG is lossless. Switch to WebP or JPEG for maximum size reduction.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="quality-slider" className="text-xs font-medium text-slate-700">
                  Quality
                </label>
                <span className="text-xs font-mono font-medium text-slate-900 tabular-nums">
                  {useTargetSize && result ? `Auto (${result.qualityUsed}%)` : `${quality}%`}
                </span>
              </div>
              <input
                id="quality-slider"
                type="range"
                min={10}
                max={100}
                step={1}
                disabled={useTargetSize || format === 'image/png'}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                className="w-full disabled:opacity-45"
              />
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-3">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <span className="block text-xs font-medium text-slate-900">Target File Size (KB)</span>
                  <span className="block text-[11px] text-slate-500">
                    Automatically tune compression to stay under limit
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={useTargetSize}
                  onChange={(e) => setUseTargetSize(e.target.checked)}
                  className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                />
              </label>

              {useTargetSize && (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={10}
                    max={10000}
                    value={targetKb}
                    onChange={(e) => setTargetKb(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    placeholder="e.g. 150"
                  />
                  <span className="text-xs font-medium text-slate-500 shrink-0">KB max</span>
                </div>
              )}

              {useTargetSize && format === 'image/png' && (
                <p className="text-[11px] text-amber-700">
                  Using WebP output automatically so target KB sizing can take effect.
                </p>
              )}
              {result?.scaledDown && (
                <p className="text-[11px] text-slate-600 tabular-nums">
                  Dimensions scaled to {result.width} × {result.height} px to meet the {targetKb} KB limit.
                </p>
              )}
            </div>

            {result && (
              <div className="text-xs text-slate-500 flex items-center gap-2 tabular-nums">
                <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Output: {result.width} × {result.height} px · {result.blob.type.replace('image/', '').toUpperCase()}
                </span>
              </div>
            )}

            <button
              type="button"
              disabled={!result || isProcessing}
              onClick={handleDownload}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Download className="w-4 h-4" />
              <span>Download Compressed Image</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
