import { useState } from 'react';
import { PDFDocument, PageSizes } from 'pdf-lib';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Download,
  FilePlus2,
  Files,
  ImagePlus,
  Trash2,
} from 'lucide-react';
import { FileDropZone } from '../FileDropZone';
import { cn, downloadUint8Array, formatBytes, loadImageElement } from '../../lib/utils';

type SubTab = 'images-to-pdf' | 'pdf-merge';
type Orientation = 'auto' | 'portrait' | 'landscape';
type PageFormat = 'a4' | 'letter' | 'fit';
type MarginPreset = 0 | 20 | 40 | 64;

interface QueuedImage {
  id: string;
  file: File;
  url: string;
  name: string;
  size: number;
  width: number;
  height: number;
}

interface QueuedPdf {
  id: string;
  file: File;
  name: string;
  size: number;
  pageCount: number;
  bytes: Uint8Array;
}

export function PdfToolsTool() {
  const [subTab, setSubTab] = useState<SubTab>('images-to-pdf');

  // Sub-tab A: Images to PDF state
  const [images, setImages] = useState<QueuedImage[]>([]);
  const [orientation, setOrientation] = useState<Orientation>('auto');
  const [pageFormat, setPageFormat] = useState<PageFormat>('a4');
  const [margin, setMargin] = useState<MarginPreset>(20);
  const [isBuildingImgPdf, setIsBuildingImgPdf] = useState(false);

  // Sub-tab B: PDF Merge state
  const [pdfs, setPdfs] = useState<QueuedPdf[]>([]);
  const [isMerging, setIsMerging] = useState(false);

  const [error, setError] = useState<string | null>(null);

  // Add images
  const handleAddImages = async (files: File[]) => {
    setError(null);
    const valid = files.filter((f) => f.type.startsWith('image/'));
    if (valid.length === 0) {
      setError('Please select valid image files (JPG, PNG, or WebP).');
      return;
    }

    const added: QueuedImage[] = [];
    for (const file of valid) {
      const url = URL.createObjectURL(file);
      try {
        const img = await loadImageElement(url);
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          url,
          name: file.name,
          size: file.size,
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      } catch {
        URL.revokeObjectURL(url);
      }
    }
    setImages((prev) => [...prev, ...added]);
  };

  const moveImage = (idx: number, dir: -1 | 1) => {
    setImages((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const removeImage = (id: string) => {
    setImages((prev) => {
      const found = prev.find((item) => item.id === id);
      if (found) URL.revokeObjectURL(found.url);
      return prev.filter((item) => item.id !== id);
    });
  };

  // Convert image file into PNG or JPEG bytes via canvas for universal pdf-lib compatibility (including WebP)
  const imageToPdfEmbedBytes = async (
    item: QueuedImage
  ): Promise<{ bytes: Uint8Array; kind: 'png' | 'jpg' }> => {
    if (item.file.type === 'image/jpeg') {
      return { bytes: new Uint8Array(await item.file.arrayBuffer()), kind: 'jpg' };
    }
    if (item.file.type === 'image/png') {
      return { bytes: new Uint8Array(await item.file.arrayBuffer()), kind: 'png' };
    }

    const img = await loadImageElement(item.url);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable.');
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image conversion failed.'))), 'image/png')
    );
    return { bytes: new Uint8Array(await blob.arrayBuffer()), kind: 'png' };
  };

  const handleExportImagesPdf = async () => {
    if (images.length === 0) return;
    setError(null);
    setIsBuildingImgPdf(true);

    try {
      const pdfDoc = await PDFDocument.create();

      for (const item of images) {
        const { bytes, kind } = await imageToPdfEmbedBytes(item);
        const embedded = kind === 'jpg' ? await pdfDoc.embedJpg(bytes) : await pdfDoc.embedPng(bytes);

        let pageW: number;
        let pageH: number;

        if (pageFormat === 'fit') {
          pageW = embedded.width + margin * 2;
          pageH = embedded.height + margin * 2;
        } else {
          const [baseW, baseH] = pageFormat === 'a4' ? PageSizes.A4 : PageSizes.Letter;
          const isLandscape =
            orientation === 'landscape' ||
            (orientation === 'auto' && embedded.width > embedded.height);
          pageW = isLandscape ? baseH : baseW;
          pageH = isLandscape ? baseW : baseH;
        }

        const page = pdfDoc.addPage([pageW, pageH]);
        const availW = Math.max(20, pageW - margin * 2);
        const availH = Math.max(20, pageH - margin * 2);
        const scale = Math.min(availW / embedded.width, availH / embedded.height);
        const drawW = embedded.width * scale;
        const drawH = embedded.height * scale;

        page.drawImage(embedded, {
          x: (pageW - drawW) / 2,
          y: (pageH - drawH) / 2,
          width: drawW,
          height: drawH,
        });
      }

      const outBytes = await pdfDoc.save();
      downloadUint8Array(outBytes, `images-bundle-${images.length}p.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to build PDF from images.');
    } finally {
      setIsBuildingImgPdf(false);
    }
  };

  // Add PDFs for merging
  const handleAddPdfs = async (files: File[]) => {
    setError(null);
    const valid = files.filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (valid.length === 0) {
      setError('Please select valid PDF files.');
      return;
    }

    const added: QueuedPdf[] = [];
    for (const file of valid) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
        if (doc.isEncrypted) {
          setError(`"${file.name}" is encrypted and was skipped.`);
          continue;
        }
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          name: file.name,
          size: file.size,
          pageCount: doc.getPageCount(),
          bytes,
        });
      } catch {
        setError(`Could not read "${file.name}". It may be damaged or protected.`);
      }
    }
    setPdfs((prev) => [...prev, ...added]);
  };

  const movePdf = (idx: number, dir: -1 | 1) => {
    setPdfs((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const removePdf = (id: string) => {
    setPdfs((prev) => prev.filter((item) => item.id !== id));
  };

  const handleMergePdfs = async () => {
    if (pdfs.length < 2) {
      setError('Upload at least two PDF files to merge.');
      return;
    }

    setError(null);
    setIsMerging(true);
    try {
      const merged = await PDFDocument.create();
      for (const item of pdfs) {
        const srcDoc = await PDFDocument.load(item.bytes);
        const copiedPages = await merged.copyPages(srcDoc, srcDoc.getPageIndices());
        copiedPages.forEach((p) => merged.addPage(p));
      }
      const outBytes = await merged.save();
      downloadUint8Array(outBytes, `merged-${pdfs.length}-files.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to merge PDFs.');
    } finally {
      setIsMerging(false);
    }
  };

  const totalMergePages = pdfs.reduce((acc, p) => acc + p.pageCount, 0);

  return (
    <div className="space-y-6">
      {/* Sub-tab switcher */}
      <div className="inline-flex p-1 bg-slate-200/70 rounded-lg">
        <button
          type="button"
          onClick={() => {
            setError(null);
            setSubTab('images-to-pdf');
          }}
          className={cn(
            'inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap',
            subTab === 'images-to-pdf'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          )}
        >
          <ImagePlus className="w-4 h-4" />
          <span>Images to PDF</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setSubTab('pdf-merge');
          }}
          className={cn(
            'inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap',
            subTab === 'pdf-merge'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          )}
        >
          <Files className="w-4 h-4" />
          <span>PDF Merge</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm"
        >
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {subTab === 'images-to-pdf' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            <FileDropZone
              accept="image/jpeg,image/png,image/webp"
              multiple
              onFiles={handleAddImages}
              title="Add images to combine into a PDF"
              subtitle="Supports JPG, PNG, and WebP. Upload multiple files and reorder them below."
              className="py-7"
            />

            {images.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 pb-1">
                  <span className="font-medium text-slate-700">
                    {images.length} {images.length === 1 ? 'image' : 'images'} queued
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      images.forEach((img) => URL.revokeObjectURL(img.url));
                      setImages([]);
                    }}
                    className="text-red-600 hover:text-red-700 font-medium cursor-pointer"
                  >
                    Clear all
                  </button>
                </div>

                <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  {images.map((item, idx) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 p-2.5 bg-white hover:bg-slate-50/60"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-6 text-center text-xs font-mono text-slate-400 tabular-nums shrink-0">
                          {idx + 1}
                        </span>
                        <img
                          src={item.url}
                          alt={item.name}
                          className="w-11 h-11 rounded object-cover border border-slate-200 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {item.width} × {item.height} px · {formatBytes(item.size)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveImage(idx, -1)}
                          aria-label="Move up"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === images.length - 1}
                          onClick={() => moveImage(idx, 1)}
                          aria-label="Move down"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeImage(item.id)}
                          aria-label="Remove image"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">PDF Page Layout</h2>
              <p className="text-xs text-slate-500 mt-1">
                Configure paper size, orientation, and page margins before exporting.
              </p>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-700">Page Size</span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { label: 'A4', value: 'a4' },
                    { label: 'Letter', value: 'letter' },
                    { label: 'Fit Image', value: 'fit' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPageFormat(opt.value)}
                    className={cn(
                      'min-h-[38px] px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer',
                      pageFormat === opt.value
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {pageFormat !== 'fit' && (
              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-700">Orientation</span>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { label: 'Auto', value: 'auto' },
                      { label: 'Portrait', value: 'portrait' },
                      { label: 'Landscape', value: 'landscape' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setOrientation(opt.value)}
                      className={cn(
                        'min-h-[38px] px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer',
                        orientation === opt.value
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-700">Page Margins</span>
              <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { label: 'None', value: 0 },
                    { label: 'Small', value: 20 },
                    { label: 'Medium', value: 40 },
                    { label: 'Large', value: 64 },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setMargin(opt.value)}
                    className={cn(
                      'min-h-[38px] px-2 text-xs font-medium rounded-md transition-colors cursor-pointer',
                      margin === opt.value
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={images.length === 0 || isBuildingImgPdf}
              onClick={handleExportImagesPdf}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Download className="w-4 h-4" />
              <span>
                {isBuildingImgPdf
                  ? 'Building PDF...'
                  : `Export ${images.length || ''} ${images.length === 1 ? 'Image' : 'Images'} as PDF`}
              </span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            <FileDropZone
              accept="application/pdf,.pdf"
              multiple
              onFiles={handleAddPdfs}
              title="Add two or more PDF files to merge"
              subtitle="Reorder documents below to set the exact page sequence."
              className="py-7"
            />

            {pdfs.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 pb-1">
                  <span className="font-medium text-slate-700 tabular-nums">
                    {pdfs.length} {pdfs.length === 1 ? 'file' : 'files'} · {totalMergePages} total pages
                  </span>
                  <button
                    type="button"
                    onClick={() => setPdfs([])}
                    className="text-red-600 hover:text-red-700 font-medium cursor-pointer"
                  >
                    Clear all
                  </button>
                </div>

                <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  {pdfs.map((item, idx) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 p-3 bg-white hover:bg-slate-50/60"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-6 text-center text-xs font-mono text-slate-400 tabular-nums shrink-0">
                          {idx + 1}
                        </span>
                        <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 shrink-0">
                          <FilePlus2 className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {item.pageCount} {item.pageCount === 1 ? 'page' : 'pages'} · {formatBytes(item.size)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePdf(idx, -1)}
                          aria-label="Move up"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === pdfs.length - 1}
                          onClick={() => movePdf(idx, 1)}
                          aria-label="Move down"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removePdf(item.id)}
                          aria-label="Remove PDF"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Merge Summary</h2>
              <p className="text-xs text-slate-500 mt-1">
                All pages are combined in order using client-side pdf-lib processing.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                <p className="text-[11px] text-slate-500">Queued Documents</p>
                <p className="text-lg font-semibold text-slate-900 tabular-nums mt-0.5">{pdfs.length}</p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                <p className="text-[11px] text-slate-500">Total Output Pages</p>
                <p className="text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
                  {totalMergePages}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={pdfs.length < 2 || isMerging}
              onClick={handleMergePdfs}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Download className="w-4 h-4" />
              <span>{isMerging ? 'Merging PDFs...' : 'Merge & Download PDF'}</span>
            </button>

            {pdfs.length === 1 && (
              <p className="text-xs text-slate-500 text-center">
                Add at least one more PDF file to enable merging.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
