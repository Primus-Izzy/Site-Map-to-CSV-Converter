'use client';

import * as React from 'react';
import { Download, FileSpreadsheet, FileJson, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { convertToCSV, downloadCSV, generateFilename } from '@/lib/csvConverter';
import {
  convertToJSON,
  downloadJSON,
  convertToExcel,
  downloadExcel,
  generateFilename as genFilename,
} from '@/lib/exportFormats';
import { generateSitemapXML, downloadXML, generateSitemapFilename } from '@/lib/sitemapGenerator';
import { cn } from '@/lib/utils';
import type { SitemapEntry } from '@/types/sitemap';

type ExportFormat = 'csv' | 'json' | 'excel' | 'xml';

interface ExportDropdownProps {
  entries: SitemapEntry[];
  disabled?: boolean;
}

const FORMATS: Array<{ id: ExportFormat; label: string; Icon: typeof FileText }> = [
  { id: 'csv', label: 'Export as CSV', Icon: FileSpreadsheet },
  { id: 'json', label: 'Export as JSON', Icon: FileJson },
  { id: 'excel', label: 'Export as Excel', Icon: FileSpreadsheet },
  { id: 'xml', label: 'Export as XML (Sitemap)', Icon: FileText },
];

export function ExportDropdown({ entries, disabled }: ExportDropdownProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [downloading, setDownloading] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const menuId = React.useId();

  const close = React.useCallback(
    (returnFocus = true) => {
      setIsOpen(false);
      if (returnFocus) triggerRef.current?.focus();
    },
    []
  );

  // Escape closes the menu wherever focus sits, which a click-outside overlay
  // alone never handles.
  React.useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, close]);

  // Move focus into the menu when it opens so a keyboard user is not stranded.
  React.useEffect(() => {
    if (!isOpen) return;
    const first = menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
    first?.focus();
  }, [isOpen]);

  const moveFocus = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();

    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []
    );
    if (items.length === 0) return;

    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    let next = index;
    if (event.key === 'ArrowDown') next = (index + 1) % items.length;
    if (event.key === 'ArrowUp') next = (index - 1 + items.length) % items.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = items.length - 1;
    items[next]?.focus();
  };

  const handleExport = async (format: ExportFormat) => {
    setDownloading(true);
    close();

    try {
      switch (format) {
        case 'csv':
          downloadCSV(convertToCSV(entries), generateFilename('sitemap'));
          break;
        case 'json':
          downloadJSON(convertToJSON(entries), genFilename('sitemap', 'json'));
          break;
        case 'excel':
          downloadExcel(convertToExcel(entries), genFilename('sitemap', 'xls'));
          break;
        case 'xml':
          downloadXML(generateSitemapXML(entries), generateSitemapFilename('sitemap'));
          break;
      }
    } catch (error) {
      // A failed export used to leave the button spinning with no explanation.
      toast({
        variant: 'destructive',
        title: 'Export failed',
        description: error instanceof Error ? error.message : 'Could not build the file.',
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="relative">
      <Button
        ref={triggerRef}
        onClick={() => setIsOpen((open) => !open)}
        disabled={disabled || entries.length === 0 || downloading}
        size="lg"
        className="w-full sm:w-auto"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
      >
        <Download className="w-4 h-4 mr-2" aria-hidden="true" />
        {downloading ? 'Exporting...' : 'Export Data'}
      </Button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => close(false)} aria-hidden="true" />
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label="Export format"
            onKeyDown={moveFocus}
            className="absolute right-0 z-20 mt-2 w-56 overflow-hidden rounded-xl border bg-card py-1 shadow-lg"
          >
            {FORMATS.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                role="menuitem"
                onClick={() => handleExport(id)}
                className={cn(
                  'flex w-full items-center gap-2 px-4 py-2 text-left text-sm',
                  'hover:bg-accent hover:text-accent-foreground',
                  'focus-visible:bg-accent focus-visible:text-accent-foreground focus-visible:outline-none'
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
