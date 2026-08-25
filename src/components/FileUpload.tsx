'use client';

import * as React from 'react';
import { Upload, File } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { toast } from '@/components/ui/use-toast';

interface FileUploadProps {
  onFileSelect: (content: string, filename: string) => void;
  disabled?: boolean;
}

export function FileUpload({ onFileSelect, disabled }: FileUploadProps) {
  const [isDragging, setIsDragging] = React.useState(false);
  const [selectedFile, setSelectedFile] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!disabled) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);

    if (disabled) return;

    const files = e.dataTransfer.files;
    if (files.length > 0) {
      handleFile(files[0]);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      handleFile(files[0]);
    }
  };

  const handleFile = (file: File) => {
    const maxSize = parseInt(process.env.NEXT_PUBLIC_MAX_FILE_SIZE || '10485760', 10);

    if (file.size > maxSize) {
      const sizeMB = Math.round(maxSize / 1024 / 1024);
      toast({
        variant: 'destructive',
        title: 'File too large',
        description: `File size exceeds ${sizeMB}MB limit`,
      });
      return;
    }

    if (!/\.(xml|txt)$/i.test(file.name)) {
      toast({
        variant: 'destructive',
        title: 'Unsupported file',
        description: 'Choose a .xml sitemap or a .txt URL list.',
      });
      return;
    }

    setSelectedFile(file.name);

    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      onFileSelect(content, file.name);
    };
    reader.onerror = () => {
      toast({
        variant: 'destructive',
        title: 'Error reading file',
        description: 'Failed to read the selected file. Please try again.',
      });
      setSelectedFile(null);
    };
    reader.readAsText(file);
  };

  const handleClick = () => {
    if (!disabled) {
      fileInputRef.current?.click();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInputRef.current?.click();
    }
  };

  return (
    <Card
      className={cn(
        'border-2 border-dashed transition-colors cursor-pointer',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        isDragging && 'border-primary bg-primary/5',
        disabled && 'opacity-50 cursor-not-allowed'
      )}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      aria-label="Upload a sitemap file. Press Enter to browse, or drop a file here."
    >
      <div className="p-8 flex flex-col items-center justify-center text-center space-y-4">
        {selectedFile ? (
          <>
            <File className="w-12 h-12 text-primary" />
            <div>
              <p className="font-medium">{selectedFile}</p>
              <p className="text-sm text-muted-foreground mt-1">
                Click to select a different file
              </p>
            </div>
          </>
        ) : (
          <>
            <Upload className="w-12 h-12 text-muted-foreground" />
            <div>
              <p className="font-medium">
                Drag and drop your sitemap.xml file here
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                or click to browse (max {Math.round(parseInt(process.env.NEXT_PUBLIC_MAX_FILE_SIZE || '10485760', 10) / 1024 / 1024)}MB)
              </p>
            </div>
          </>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept=".xml,.txt,application/xml,text/xml,text/plain"
          onChange={handleFileInput}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          disabled={disabled}
        />
      </div>
    </Card>
  );
}
