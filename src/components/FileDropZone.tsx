import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { cn } from '../lib/utils';

interface FileDropZoneProps {
  accept: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  title: string;
  subtitle: string;
  className?: string;
}

export function FileDropZone({
  accept,
  multiple = false,
  onFiles,
  title,
  subtitle,
  className,
}: FileDropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    onFiles(Array.from(fileList));
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
      onClick={() => inputRef.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      className={cn(
        'group relative flex flex-col items-center justify-center text-center px-6 py-10 rounded-xl border border-dashed transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600',
        isDragging
          ? 'border-blue-600 bg-blue-50/70'
          : 'border-slate-300 bg-slate-50/60 hover:bg-slate-100/70 hover:border-slate-400',
        className
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center mb-3 text-slate-600 group-hover:text-blue-600 transition-colors">
        <Upload className="w-5 h-5" />
      </div>
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      <p className="text-xs text-slate-500 mt-1 max-w-sm">{subtitle}</p>
    </div>
  );
}
