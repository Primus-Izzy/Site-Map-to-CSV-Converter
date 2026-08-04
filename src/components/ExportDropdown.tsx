'use client';

import * as React from 'react';
import { Download, FileJson, FileSpreadsheet, FileText, File } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { SitemapEntry } from '@/types/sitemap';
import { convertToCSV, downloadCSV, generateFilename } from '@/lib/csvConverter';
import { convertToJSON, downloadJSON, convertToExcel, downloadExcel, generateFilename as genFilename } from '@/lib/exportFormats';
import { generateSitemapXML, downloadXML, generateSitemapFilename } from '@/lib/sitemapGenerator';

interface ExportDropdownProps {
  entries: SitemapEntry[];
  disabled?: boolean;
}

export function ExportDropdown({ entries, disabled }: ExportDropdownProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [downloading, setDownloading] = React.useState(false);

  const handleExport = async (format: 'csv' | 'json' | 'excel' | 'xml') => {
    setDownloading(true);
    setIsOpen(false);

    try {
      switch (format) {
        case 'csv': {
          const csvContent = convertToCSV(entries);
          const filename = generateFilename('sitemap');
          downloadCSV(csvContent, filename);
          break;
        }
        case 'json': {
          const jsonContent = convertToJSON(entries);
          const filename = genFilename('sitemap', 'json');
          downloadJSON(jsonContent, filename);
          break;
        }
        case 'excel': {
          const excelContent = convertToExcel(entries);
          const filename = genFilename('sitemap', 'xls');
          downloadExcel(excelContent, filename);
          break;
        }
        case 'xml': {
          const xmlContent = generateSitemapXML(entries);
          const filename = generateSitemapFilename('sitemap');
          downloadXML(xmlContent, filename);
          break;
        }
      }
    } catch (error) {
      console.error('Error exporting:', error);
      alert('Failed to export file');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="relative">
      <Button
        onClick={() => setIsOpen(!isOpen)}
        disabled={disabled || entries.length === 0 || downloading}
        size="lg"
        className="w-full sm:w-auto"
      >
        <Download className="w-4 h-4 mr-2" />
        {downloading ? 'Exporting...' : 'Export Data'}
      </Button>

      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-10"
            onClick={() => setIsOpen(false)}
          />
          <div className="absolute right-0 mt-2 w-56 rounded-md shadow-lg bg-card border z-20">
            <div className="py-1">
              <button
                onClick={() => handleExport('csv')}
                className="w-full text-left px-4 py-2 text-sm hover:bg-muted flex items-center gap-2"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Export as CSV
              </button>
              <button
                onClick={() => handleExport('json')}
                className="w-full text-left px-4 py-2 text-sm hover:bg-muted flex items-center gap-2"
              >
                <FileJson className="w-4 h-4" />
                Export as JSON
              </button>
              <button
                onClick={() => handleExport('excel')}
                className="w-full text-left px-4 py-2 text-sm hover:bg-muted flex items-center gap-2"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Export as Excel
              </button>
              <button
                onClick={() => handleExport('xml')}
                className="w-full text-left px-4 py-2 text-sm hover:bg-muted flex items-center gap-2"
              >
                <FileText className="w-4 h-4" />
                Export as XML (Sitemap)
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
