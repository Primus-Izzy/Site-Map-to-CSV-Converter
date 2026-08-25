'use client';

import { useToast } from '@/components/ui/use-toast';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';

export function Toaster() {
  const { toasts, dismiss } = useToast();

  return (
    <div
      // Toasts carry the only feedback for some actions, so they are announced.
      role="region"
      aria-label="Notifications"
      className="fixed top-0 right-0 z-[100] flex max-h-screen w-full flex-col-reverse p-4 sm:top-auto sm:right-4 sm:bottom-4 sm:flex-col md:max-w-[420px] gap-2"
    >
      {toasts
        // Rendering dismissed toasts made the close button look dead: it set
        // open to false and the toast stayed put until removal.
        .filter((t) => t.open !== false)
        .map(({ id, title, description, action, variant = 'default', open: _open, ...props }) => {
        const isDestructive = variant === 'destructive';
        return (
          <Alert
            key={id}
            variant={variant}
            role="status"
            aria-live={variant === 'destructive' ? 'assertive' : 'polite'}
            className="relative pr-10"
            {...props}
          >
            {isDestructive ? (
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            )}
            {title && <AlertTitle>{title}</AlertTitle>}
            {description && <AlertDescription>{description}</AlertDescription>}
            {/* The type accepted an action element but nothing ever rendered it. */}
            {action && <div className="mt-2">{action}</div>}
            <button
              type="button"
              onClick={() => dismiss(id)}
              className="absolute right-2 top-2 rounded-md p-1 opacity-70 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">Close notification</span>
            </button>
          </Alert>
        );
        })}
    </div>
  );
}
