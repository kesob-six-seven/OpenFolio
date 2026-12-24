import React, { useRef, useState } from 'react';
import { UploadCloud } from 'lucide-react';

interface DropZoneProps {
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  title?: string;
  subtitle?: string;
  compact?: boolean;
  icon?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

export const DropZone: React.FC<DropZoneProps> = ({
  onFiles,
  accept,
  multiple = false,
  title = 'Drop your file here',
  subtitle = 'or click to browse from your computer',
  compact = false,
  icon,
  children,
  className = '',
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) onFiles(multiple ? files : [files[0]]);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setDragging(false);
        }
      }}
      onDrop={handleDrop}
      onClick={() => inputRef.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      className={`group cursor-pointer rounded-2xl border-2 border-dashed transition-all ${
        dragging
          ? 'border-accent bg-accent-soft scale-[1.005]'
          : 'border-line-strong bg-surface/60 hover:border-accent/60 hover:bg-surface'
      } ${compact ? 'px-5 py-6' : 'px-8 py-12'} ${className}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) onFiles(multiple ? files : [files[0]]);
          e.target.value = '';
        }}
      />
      <div className="flex flex-col items-center text-center">
        <div
          className={`flex items-center justify-center rounded-2xl border border-line bg-surface text-accent shadow-sm transition-transform group-hover:-translate-y-0.5 ${
            compact ? 'mb-3 h-10 w-10' : 'mb-4 h-12 w-12'
          }`}
        >
          {icon ?? <UploadCloud className={compact ? 'h-5 w-5' : 'h-6 w-6'} />}
        </div>
        <p className={`${compact ? 'text-sm' : 'text-base'} font-semibold text-ink`}>{title}</p>
        <p className="mt-1 text-xs text-ink-secondary sm:text-sm">{subtitle}</p>
        {children}
      </div>
    </div>
  );
};
