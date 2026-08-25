'use client';

import * as React from 'react';
import { Globe } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { isValidUrl } from '@/lib/utils';

interface URLInputProps {
  onFetch: (url: string) => void;
  disabled?: boolean;
  loading?: boolean;
}

export function URLInput({ onFetch, disabled, loading }: URLInputProps) {
  const [url, setUrl] = React.useState('');
  const [error, setError] = React.useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!url.trim()) {
      setError('Please enter a URL');
      return;
    }

    if (!isValidUrl(url)) {
      setError('Please enter a valid HTTP or HTTPS URL');
      return;
    }

    onFetch(url);
  };

  return (
    <Card>
      <CardContent className="pt-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Globe className="w-5 h-5 text-muted-foreground" />
              <label htmlFor="url-input" className="text-sm font-medium">
                Enter Sitemap URL
              </label>
            </div>
            <div className="flex gap-2">
              <Input
                id="url-input"
                type="url"
                placeholder="https://example.com/sitemap.xml"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                disabled={disabled || loading}
                className={error ? 'border-destructive' : ''}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'url-input-error' : undefined}
              />
              <Button type="submit" disabled={disabled || loading}>
                {loading ? 'Fetching...' : 'Fetch'}
              </Button>
            </div>
            {error && (
              // Tied to the input so a screen reader announces it on focus,
              // rather than the red border being the only signal.
              <p id="url-input-error" role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
