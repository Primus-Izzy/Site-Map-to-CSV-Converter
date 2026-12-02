'use client';

import * as React from 'react';
import { Upload, ArrowRight, FileText } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { toast } from '@/components/ui/use-toast';
import { parseCSVToSitemapEntries, generateSitemapXML, downloadXML, generateSitemapFilename } from '@/lib/sitemapGenerator';

export function CSVToSitemap() {
  const [csvFile, setCsvFile] = React.useState<string | null>(null);
  const [fileName, setFileName] = React.useState<string>('');
  const [errors, setErrors] = React.useState<string[]>([]);
  const [errorTotal, setErrorTotal] = React.useState(0);
  const [urlCount, setUrlCount] = React.useState<number>(0);
  const [processing, setProcessing] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const file = files[0];
      // Clear it so choosing the same file again (after editing it) still loads.
      e.target.value = '';

      if (!/\.csv$/i.test(file.name)) {
        setErrors(['Please upload a CSV file']);
        setErrorTotal(1);
        return;
      }

      setFileName(file.name);
      const reader = new FileReader();

      reader.onload = (event) => {
        const content = event.target?.result as string;
        setCsvFile(content);

        // Preview the CSV
        const result = parseCSVToSitemapEntries(content);
        setUrlCount(result.entries.length);
        setErrors(result.errors.slice(0, 5));
        setErrorTotal(result.errors.length);
      };

      reader.onerror = () => {
        setErrors(['Error reading file']);
        setErrorTotal(1);
      };

      reader.readAsText(file);
    }
  };

  const handleConvert = () => {
    if (!csvFile) return;

    setProcessing(true);
    try {
      const result = parseCSVToSitemapEntries(csvFile);

      if (result.entries.length === 0) {
        setErrors(['No valid URLs found in CSV']);
        setErrorTotal(1);
        setProcessing(false);
        return;
      }

      const xmlContent = generateSitemapXML(result.entries);
      const filename = generateSitemapFilename('converted_sitemap');
      downloadXML(xmlContent, filename);

      // A toast rather than alert(), which blocks the page and cannot be
      // styled or announced politely.
      toast({
        title: `Converted ${result.entries.length.toLocaleString()} URL${result.entries.length === 1 ? '' : 's'}`,
        description: `Saved as ${filename}.`,
      });
    } catch (error) {
      setErrors([`Conversion error: ${error instanceof Error ? error.message : 'Unknown error'}`]);
      setErrorTotal(1);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileText className="w-5 h-5" />
          CSV to Sitemap Converter
        </CardTitle>
        <CardDescription>
          Convert a CSV file back to XML sitemap format
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="border-2 border-dashed rounded-lg p-6 text-center space-y-4">
          {csvFile ? (
            <>
              <FileText className="w-12 h-12 mx-auto text-primary" />
              <div>
                <p className="font-medium">{fileName}</p>
                <p className="text-sm text-muted-foreground mt-1">
                  {urlCount.toLocaleString()} URL{urlCount === 1 ? '' : 's'} found
                </p>
              </div>
              <Button
                onClick={() => fileInputRef.current?.click()}
                variant="outline"
                size="sm"
              >
                Choose Different File
              </Button>
            </>
          ) : (
            <>
              <Upload className="w-12 h-12 mx-auto text-muted-foreground" />
              <div>
                <p className="font-medium">Upload CSV file</p>
                <p className="text-sm text-muted-foreground mt-1">
                  CSV should have columns: URL, Last Modified, Change Frequency, Priority
                </p>
              </div>
              <Button onClick={() => fileInputRef.current?.click()}>
                Browse Files
              </Button>
            </>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            onChange={handleFileSelect}
            className="hidden"
          />
        </div>

        {errors.length > 0 && (
          <Alert variant="destructive">
            <AlertDescription>
              <ul className="list-disc list-inside space-y-1">
                {errors.map((error, index) => (
                  <li key={index}>{error}</li>
                ))}
                {errorTotal > errors.length && (
                  <li className="text-xs">
                    and {(errorTotal - errors.length).toLocaleString()} more
                  </li>
                )}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        {csvFile && urlCount > 0 && (
          <div className="flex items-center justify-center gap-4 pt-2">
            <div className="text-center">
              <div className="text-sm text-muted-foreground">CSV File</div>
              <div className="font-medium">{urlCount.toLocaleString()} URL{urlCount === 1 ? '' : 's'}</div>
            </div>
            <ArrowRight className="w-5 h-5 text-muted-foreground" />
            <div className="text-center">
              <div className="text-sm text-muted-foreground">XML Sitemap</div>
              <div className="font-medium">sitemap.xml</div>
            </div>
          </div>
        )}

        <Button
          onClick={handleConvert}
          disabled={!csvFile || urlCount === 0 || processing}
          className="w-full"
          size="lg"
        >
          {processing ? 'Converting...' : 'Convert to Sitemap'}
        </Button>
      </CardContent>
    </Card>
  );
}
