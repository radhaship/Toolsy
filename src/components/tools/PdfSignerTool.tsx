import { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument } from 'pdf-lib';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  Move,
  PenTool,
  RotateCcw,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { FileDropZone } from '../FileDropZone';
import { cn, downloadUint8Array, formatBytes } from '../../lib/utils';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type SignatureMode = 'draw' | 'type';

interface Point {
  x: number;
  y: number;
}

interface Stroke {
  points: Point[];
  color: string;
  width: number;
}

interface SignaturePlacement {
  pageIndex: number; // 0-based
  xPct: number; // 0..1 from left
  yPct: number; // 0..1 from top
  widthPct: number; // 0..1 of page width
  aspectRatio: number; // width / height
}

const INK_COLORS = [
  { label: 'Ink Black', value: '#0f172a' },
  { label: 'Royal Blue', value: '#1d4ed8' },
  { label: 'Crimson', value: '#991b1b' },
];

const SIGNATURE_FONTS = [
  { label: 'Flowing Script', family: '"Dancing Script", cursive' },
  { label: 'Formal Calligraphy', family: '"Great Vibes", cursive' },
  { label: 'Natural Hand', family: '"Caveat", cursive' },
];

export function PdfSignerTool() {
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfName, setPdfName] = useState<string>('document.pdf');
  const [pdfSize, setPdfSize] = useState<number>(0);
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageViewportSize, setPageViewportSize] = useState<{ width: number; height: number }>({
    width: 612,
    height: 792,
  });
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Signature creation state
  const [sigMode, setSigMode] = useState<SignatureMode>('draw');
  const [inkColor, setInkColor] = useState<string>('#0f172a');
  const [strokeWidth, setStrokeWidth] = useState<number>(3);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [typedText, setTypedText] = useState<string>('Alex Morgan');
  const [selectedFontIdx, setSelectedFontIdx] = useState<number>(0);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);

  // Placement state
  const [placement, setPlacement] = useState<SignaturePlacement | null>(null);

  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const pdfCanvasRef = useRef<HTMLCanvasElement>(null);
  const pageContainerRef = useRef<HTMLDivElement>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement>(null);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const isDrawingRef = useRef<boolean>(false);

  const dragStateRef = useRef<{
    type: 'move' | 'resize';
    startX: number;
    startY: number;
    origXPct: number;
    origYPct: number;
    origWidthPct: number;
  } | null>(null);

  // Load PDF into pdf.js
  const handlePdfUpload = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setError('Please select a valid PDF file.');
      return;
    }

    setError(null);
    setIsLoadingPdf(true);
    try {
      const buffer = await file.arrayBuffer();
      const rawBytes = new Uint8Array(buffer);
      // Verify pdf-lib can read it as well
      const libDoc = await PDFDocument.load(rawBytes, { ignoreEncryption: false });
      if (libDoc.isEncrypted) {
        throw new Error('This PDF is password-protected and cannot be modified in the browser.');
      }

      // Pass a cloned buffer to pdf.js because worker detaches the buffer
      const loadingTask = pdfjsLib.getDocument({ data: rawBytes.slice() });
      const loadedPdf = await loadingTask.promise;

      pdfDocRef.current = loadedPdf;
      setPdfBytes(rawBytes);
      setPdfName(file.name);
      setPdfSize(file.size);
      setNumPages(loadedPdf.numPages);
      setCurrentPage(1);
      setPlacement(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not open this PDF. It may be corrupted or encrypted.'
      );
      setPdfBytes(null);
      setNumPages(0);
    } finally {
      setIsLoadingPdf(false);
    }
  };

  // Render active page to canvas
  const renderPage = useCallback(async (pageNumber: number) => {
    const pdf = pdfDocRef.current;
    const canvas = pdfCanvasRef.current;
    if (!pdf || !canvas) return;

    try {
      const page = await pdf.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetScale = 1.6 * dpr;
      const viewport = page.getViewport({ scale: targetScale });

      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      setPageViewportSize({
        width: baseViewport.width,
        height: baseViewport.height,
      });

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvas,
        canvasContext: ctx,
        viewport,
      }).promise;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to render PDF page.');
    }
  }, []);

  useEffect(() => {
    if (numPages > 0 && currentPage >= 1 && currentPage <= numPages) {
      renderPage(currentPage);
    }
  }, [numPages, currentPage, renderPage]);

  // Redraw signature canvas strokes
  const redrawPad = useCallback((strokeList: Stroke[], pendingStroke?: Stroke | null) => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const all = pendingStroke ? [...strokeList, pendingStroke] : strokeList;

    for (const stroke of all) {
      if (stroke.points.length === 0) continue;
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      ctx.lineWidth = stroke.width * 2; // scaled for 2x retina canvas
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (stroke.points.length === 1) {
        ctx.beginPath();
        ctx.arc(stroke.points[0].x, stroke.points[0].y, stroke.width, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length; i++) {
        const prev = stroke.points[i - 1];
        const curr = stroke.points[i];
        const midX = (prev.x + curr.x) / 2;
        const midY = (prev.y + curr.y) / 2;
        ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
      }
      const last = stroke.points[stroke.points.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
    }
  }, []);

  useEffect(() => {
    if (sigMode === 'draw') {
      redrawPad(strokes);
    }
  }, [strokes, sigMode, redrawPad]);

  const getPadCoords = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = drawCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePadPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getPadCoords(e);
    activeStrokeRef.current = {
      points: [pt],
      color: inkColor,
      width: strokeWidth,
    };
    redrawPad(strokes, activeStrokeRef.current);
  };

  const handlePadPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    const pt = getPadCoords(e);
    activeStrokeRef.current.points.push(pt);
    redrawPad(strokes, activeStrokeRef.current);
  };

  const handlePadPointerUp = () => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    isDrawingRef.current = false;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    setStrokes((prev) => [...prev, finished]);
  };

  // Trim transparent pixels around a canvas and export PNG data URL + aspectRatio
  const exportTrimmedCanvas = (sourceCanvas: HTMLCanvasElement): { dataUrl: string; aspectRatio: number } | null => {
    const ctx = sourceCanvas.getContext('2d');
    if (!ctx) return null;
    const { width, height } = sourceCanvas;
    const imgData = ctx.getImageData(0, 0, width, height).data;

    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const alpha = imgData[(y * width + x) * 4 + 3];
        if (alpha > 8) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < minX || maxY < minY) return null;

    const pad = 12;
    const cropX = Math.max(0, minX - pad);
    const cropY = Math.max(0, minY - pad);
    const cropW = Math.min(width - cropX, maxX - minX + 1 + pad * 2);
    const cropH = Math.min(height - cropY, maxY - minY + 1 + pad * 2);

    const out = document.createElement('canvas');
    out.width = cropW;
    out.height = cropH;
    const outCtx = out.getContext('2d');
    if (!outCtx) return null;
    outCtx.drawImage(sourceCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    return {
      dataUrl: out.toDataURL('image/png'),
      aspectRatio: cropW / cropH,
    };
  };

  // Generate signature PNG from either Draw or Type mode
  const buildSignaturePng = (): { dataUrl: string; aspectRatio: number } | null => {
    if (sigMode === 'draw') {
      if (!drawCanvasRef.current || strokes.length === 0) return null;
      return exportTrimmedCanvas(drawCanvasRef.current);
    }

    const trimmedText = typedText.trim();
    if (!trimmedText) return null;

    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    canvas.height = 280;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const font = SIGNATURE_FONTS[selectedFontIdx] || SIGNATURE_FONTS[0];
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = inkColor;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    let fontSize = 128;
    ctx.font = `600 ${fontSize}px ${font.family}`;
    while (ctx.measureText(trimmedText).width > canvas.width - 60 && fontSize > 44) {
      fontSize -= 6;
      ctx.font = `600 ${fontSize}px ${font.family}`;
    }

    ctx.fillText(trimmedText, canvas.width / 2, canvas.height / 2);
    return exportTrimmedCanvas(canvas);
  };

  const handleApplySignature = () => {
    setError(null);
    const result = buildSignaturePng();
    if (!result) {
      setError(
        sigMode === 'draw'
          ? 'Please draw your signature on the pad first.'
          : 'Please type a signature name first.'
      );
      return;
    }

    setSignatureDataUrl(result.dataUrl);
    setPlacement((prev) => {
      const widthPct = prev ? prev.widthPct : 0.28;
      const pageAspect = pageViewportSize.width / pageViewportSize.height;
      const heightPct = (widthPct * pageAspect) / result.aspectRatio;
      return {
        pageIndex: currentPage - 1,
        xPct: prev ? Math.min(prev.xPct, 1 - widthPct) : 0.62,
        yPct: prev ? Math.min(prev.yPct, Math.max(0.05, 1 - heightPct)) : Math.max(0.05, 0.82 - heightPct),
        widthPct,
        aspectRatio: result.aspectRatio,
      };
    });
  };

  // Pointer dragging / resizing on the PDF page
  const handleOverlayPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    type: 'move' | 'resize'
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (!placement) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      type,
      startX: e.clientX,
      startY: e.clientY,
      origXPct: placement.xPct,
      origYPct: placement.yPct,
      origWidthPct: placement.widthPct,
    };
  };

  const handleOverlayPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    const container = pageContainerRef.current;
    if (!drag || !container || !placement) return;

    const rect = container.getBoundingClientRect();
    const dxPct = (e.clientX - drag.startX) / rect.width;
    const dyPct = (e.clientY - drag.startY) / rect.height;
    const pageAspect = pageViewportSize.width / pageViewportSize.height;

    if (drag.type === 'move') {
      const heightPct = (placement.widthPct * pageAspect) / placement.aspectRatio;
      const nextX = Math.max(0, Math.min(1 - placement.widthPct, drag.origXPct + dxPct));
      const nextY = Math.max(0, Math.min(1 - heightPct, drag.origYPct + dyPct));
      setPlacement({ ...placement, xPct: nextX, yPct: nextY });
    } else {
      const nextW = Math.max(0.1, Math.min(0.85, drag.origWidthPct + dxPct));
      const heightPct = (nextW * pageAspect) / placement.aspectRatio;
      const clampedX = Math.min(placement.xPct, 1 - nextW);
      const clampedY = Math.min(placement.yPct, Math.max(0, 1 - heightPct));
      setPlacement({
        ...placement,
        xPct: clampedX,
        yPct: clampedY,
        widthPct: nextW,
      });
    }
  };

  const handleOverlayPointerUp = () => {
    dragStateRef.current = null;
  };

  // Embed signature using pdf-lib and trigger instant download
  const handleExportSignedPdf = async () => {
    if (!pdfBytes || !signatureDataUrl || !placement) {
      setError('Upload a PDF and place your signature on a page before downloading.');
      return;
    }

    setError(null);
    setIsExporting(true);
    try {
      const pdfDoc = await PDFDocument.load(pdfBytes);
      const pages = pdfDoc.getPages();
      const targetPage = pages[placement.pageIndex];
      if (!targetPage) {
        throw new Error('Selected page could not be found.');
      }

      const sigResponse = await fetch(signatureDataUrl);
      const sigBuffer = await sigResponse.arrayBuffer();
      const embeddedPng = await pdfDoc.embedPng(sigBuffer);

      const { width: pdfW, height: pdfH } = targetPage.getSize();
      const drawW = placement.widthPct * pdfW;
      const drawH = drawW / placement.aspectRatio;
      const drawX = placement.xPct * pdfW;
      // PDF coordinate origin (0,0) is bottom-left
      const drawY = pdfH - placement.yPct * pdfH - drawH;

      targetPage.drawImage(embeddedPng, {
        x: drawX,
        y: drawY,
        width: drawW,
        height: drawH,
      });

      const signedBytes = await pdfDoc.save();
      const outName = pdfName.replace(/\.pdf$/i, '') + '-signed.pdf';
      downloadUint8Array(signedBytes, outName, 'application/pdf');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to embed signature into PDF.');
    } finally {
      setIsExporting(false);
    }
  };

  const pageAspect = pageViewportSize.width / pageViewportSize.height;
  const sigHeightPct =
    placement && pageAspect
      ? (placement.widthPct * pageAspect) / placement.aspectRatio
      : 0.1;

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

      {!pdfBytes ? (
        <FileDropZone
          accept="application/pdf,.pdf"
          onFiles={handlePdfUpload}
          title={isLoadingPdf ? 'Loading PDF document...' : 'Drop a PDF file here, or click to browse'}
          subtitle="100% client-side processing. Your document never leaves your browser."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left / Main PDF Page Viewer */}
          <div className="lg:col-span-7 xl:col-span-8 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate max-w-[260px] sm:max-w-md">
                  {pdfName}
                </p>
                <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                  {formatBytes(pdfSize)} · {numPages} {numPages === 1 ? 'page' : 'pages'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Change PDF</span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files) handlePdfUpload(Array.from(e.target.files));
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>

            {/* Page controls */}
            <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 min-h-[38px] px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Prev</span>
              </button>

              <div className="flex items-center gap-2 text-xs font-medium text-slate-700 tabular-nums">
                <span>
                  Page {currentPage} of {numPages}
                </span>
                {placement && (
                  <span className="text-blue-700">
                    · Signed on Page {placement.pageIndex + 1}
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={currentPage >= numPages}
                onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
                className="inline-flex items-center gap-1 min-h-[38px] px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Interactive PDF Canvas Stage */}
            <div className="bg-slate-100 border border-slate-200 rounded-lg p-3 sm:p-4 flex justify-center overflow-hidden">
              <div
                ref={pageContainerRef}
                className="relative w-full max-w-[600px] bg-white shadow-sm border border-slate-300 select-none overflow-hidden"
                style={{ aspectRatio: `${pageViewportSize.width} / ${pageViewportSize.height}` }}
              >
                <canvas ref={pdfCanvasRef} className="w-full h-full block" />

                {signatureDataUrl && placement && placement.pageIndex === currentPage - 1 && (
                  <div
                    onPointerDown={(e) => handleOverlayPointerDown(e, 'move')}
                    onPointerMove={handleOverlayPointerMove}
                    onPointerUp={handleOverlayPointerUp}
                    style={{
                      left: `${placement.xPct * 100}%`,
                      top: `${placement.yPct * 100}%`,
                      width: `${placement.widthPct * 100}%`,
                      height: `${sigHeightPct * 100}%`,
                      touchAction: 'none',
                    }}
                    className="absolute border-2 border-blue-600 bg-blue-500/5 rounded cursor-move group"
                  >
                    <img
                      src={signatureDataUrl}
                      alt="Placed signature"
                      draggable={false}
                      className="w-full h-full object-contain pointer-events-none select-none"
                    />
                    <div className="absolute -top-6 left-0 flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-medium whitespace-nowrap pointer-events-none">
                      <Move className="w-2.5 h-2.5" />
                      <span>Drag to move</span>
                    </div>
                    <div
                      onPointerDown={(e) => handleOverlayPointerDown(e, 'resize')}
                      onPointerMove={handleOverlayPointerMove}
                      onPointerUp={handleOverlayPointerUp}
                      style={{ touchAction: 'none' }}
                      title="Drag to resize"
                      className="absolute -bottom-2 -right-2 w-5 h-5 rounded-full bg-blue-600 border-2 border-white shadow cursor-nwse-resize"
                    />
                  </div>
                )}
              </div>
            </div>

            {placement && placement.pageIndex !== currentPage - 1 && (
              <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
                <span>
                  Your signature is placed on Page {placement.pageIndex + 1}.
                </span>
                <button
                  type="button"
                  onClick={() => setCurrentPage(placement.pageIndex + 1)}
                  className="font-semibold text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
                >
                  Jump to Page {placement.pageIndex + 1}
                </button>
              </div>
            )}
          </div>

          {/* Right Signature Controls */}
          <div className="lg:col-span-5 xl:col-span-4 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Create Signature</h2>
              <p className="text-xs text-slate-500 mt-1">
                Draw or type your signature, apply it to Page {currentPage}, then drag to adjust.
              </p>
            </div>

            {/* Mode Segmented Toggle */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setSigMode('draw')}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap',
                  sigMode === 'draw'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                <PenTool className="w-3.5 h-3.5" />
                <span>Draw</span>
              </button>
              <button
                type="button"
                onClick={() => setSigMode('type')}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap',
                  sigMode === 'type'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                <Type className="w-3.5 h-3.5" />
                <span>Type</span>
              </button>
            </div>

            {/* Ink Color Picker */}
            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-700">Ink Color</span>
              <div className="flex items-center gap-2">
                {INK_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setInkColor(c.value)}
                    className={cn(
                      'flex-1 inline-flex items-center justify-center gap-2 min-h-[40px] px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap',
                      inkColor === c.value
                        ? 'border-blue-600 bg-blue-50/70 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    )}
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: c.value }}
                    />
                    <span className="truncate">{c.label.split(' ')[1] || c.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {sigMode === 'draw' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700">Signature Pad</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={strokes.length === 0}
                      onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Undo</span>
                    </button>
                    <button
                      type="button"
                      disabled={strokes.length === 0}
                      onClick={() => setStrokes([])}
                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 text-xs font-medium text-slate-600 hover:text-red-600 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Eraser className="w-3.5 h-3.5" />
                      <span>Clear</span>
                    </button>
                  </div>
                </div>

                <div className="relative rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
                  <canvas
                    ref={drawCanvasRef}
                    width={640}
                    height={260}
                    onPointerDown={handlePadPointerDown}
                    onPointerMove={handlePadPointerMove}
                    onPointerUp={handlePadPointerUp}
                    onPointerCancel={handlePadPointerUp}
                    style={{ touchAction: 'none' }}
                    className="w-full h-36 block cursor-crosshair"
                  />
                  {strokes.length === 0 && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                      Sign here using mouse or finger
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="pen-thickness" className="text-xs font-medium text-slate-700">
                    Stroke Thickness
                  </label>
                  <input
                    id="pen-thickness"
                    type="range"
                    min={1.5}
                    max={6}
                    step={0.5}
                    value={strokeWidth}
                    onChange={(e) => setStrokeWidth(Number(e.target.value))}
                    className="w-32"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label htmlFor="typed-sig" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Full Name or Initials
                  </label>
                  <input
                    id="typed-sig"
                    type="text"
                    value={typedText}
                    onChange={(e) => setTypedText(e.target.value)}
                    placeholder="Type your signature"
                    maxLength={40}
                    className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-700">Style</span>
                  <div className="space-y-2">
                    {SIGNATURE_FONTS.map((f, idx) => (
                      <button
                        key={f.label}
                        type="button"
                        onClick={() => setSelectedFontIdx(idx)}
                        className={cn(
                          'w-full flex items-center justify-between min-h-[52px] px-3.5 py-2 rounded-lg border text-left transition-colors cursor-pointer',
                          selectedFontIdx === idx
                            ? 'border-blue-600 bg-blue-50/50'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        )}
                      >
                        <span
                          className="text-2xl truncate pr-2"
                          style={{ fontFamily: f.family, color: inkColor }}
                        >
                          {typedText.trim() || 'Your Name'}
                        </span>
                        <span className="text-[11px] text-slate-500 shrink-0">{f.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleApplySignature}
              className="w-full min-h-[44px] px-4 py-2.5 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              {placement ? `Update Signature on Page ${currentPage}` : `Place Signature on Page ${currentPage}`}
            </button>

            {placement && signatureDataUrl && (
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">
                    Signature Size ({Math.round(placement.widthPct * 100)}%)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPlacement(null);
                      setSignatureDataUrl(null);
                    }}
                    className="inline-flex items-center gap-1 text-red-600 hover:text-red-700 font-medium cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
                <input
                  type="range"
                  min={10}
                  max={70}
                  value={Math.round(placement.widthPct * 100)}
                  onChange={(e) => {
                    const nextW = Number(e.target.value) / 100;
                    const hPct = (nextW * pageAspect) / placement.aspectRatio;
                    setPlacement({
                      ...placement,
                      widthPct: nextW,
                      xPct: Math.min(placement.xPct, 1 - nextW),
                      yPct: Math.min(placement.yPct, Math.max(0, 1 - hPct)),
                    });
                  }}
                  className="w-full"
                />
              </div>
            )}

            <button
              type="button"
              disabled={!placement || !signatureDataUrl || isExporting}
              onClick={handleExportSignedPdf}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Download className="w-4 h-4" />
              <span>{isExporting ? 'Embedding Signature...' : 'Download Signed PDF'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
