'use client';

import * as React from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { SitemapEntry } from '@/types/sitemap';
import { convertToCSV, downloadCSV, generateFilename } from '@/lib/csvConverter';

interface DownloadButtonProps {
  entries: SitemapEntry[];
  disabled?: boolean;
}

export function DownloadButton({ entries, disabled }: DownloadButtonProps) {
  const [downloading, setDownloading] = React.useState(false);

  const handleDownload = () => {
    setDownloading(true);
    try {
      const csvContent = convertToCSV(entries);
      const filename = generateFilename('sitemap');
      downloadCSV(csvContent, filename);
    } catch (error) {
      console.error('Error generating CSV:', error);
      alert('Failed to generate CSV file');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Button
      onClick={handleDownload}
      disabled={disabled || entries.length === 0 || downloading}
      size="lg"
      className="w-full sm:w-auto"
    >
      <Download className="w-4 h-4 mr-2" />
      {downloading ? 'Generating...' : 'Download CSV'}
    </Button>
  );
}
