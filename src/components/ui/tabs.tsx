'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

/*
 * Follows the WAI-ARIA tabs pattern: a roving tabindex so Tab enters the strip
 * once, arrow keys move between tabs, Home and End jump to the ends, and each
 * panel is associated with its tab through aria-controls and aria-labelledby.
 */

interface TabsContextValue {
  value: string;
  onValueChange: (value: string) => void;
  baseId: string;
  register: (value: string) => void;
  order: string[];
}

const TabsContext = React.createContext<TabsContextValue | undefined>(undefined);

function useTabsContext(component: string): TabsContextValue {
  const context = React.useContext(TabsContext);
  if (!context) throw new Error(`${component} must be used within Tabs`);
  return context;
}

const tabId = (baseId: string, value: string) => `${baseId}-tab-${value}`;
const panelId = (baseId: string, value: string) => `${baseId}-panel-${value}`;

interface TabsProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'> {
  defaultValue: string;
  value?: string;
  onValueChange?: (value: string) => void;
}

const Tabs = React.forwardRef<HTMLDivElement, TabsProps>(
  ({ className, defaultValue, value, onValueChange, ...props }, ref) => {
    const [internalValue, setInternalValue] = React.useState(defaultValue);
    const reactId = React.useId();
    const orderRef = React.useRef<string[]>([]);

    const currentValue = value ?? internalValue;

    const handleValueChange = React.useCallback(
      (next: string) => {
        if (value === undefined) setInternalValue(next);
        onValueChange?.(next);
      },
      [value, onValueChange]
    );

    // Triggers register on mount so arrow-key order matches DOM order without
    // the caller having to declare it.
    const register = React.useCallback((tabValue: string) => {
      if (!orderRef.current.includes(tabValue)) orderRef.current.push(tabValue);
    }, []);

    const context = React.useMemo<TabsContextValue>(
      () => ({
        value: currentValue,
        onValueChange: handleValueChange,
        baseId: reactId,
        register,
        order: orderRef.current,
      }),
      [currentValue, handleValueChange, reactId, register]
    );

    return (
      <TabsContext.Provider value={context}>
        <div ref={ref} className={className} {...props} />
      </TabsContext.Provider>
    );
  }
);
Tabs.displayName = 'Tabs';

const TabsList = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      role="tablist"
      className={cn(
        'inline-flex items-center justify-center rounded-xl bg-muted p-1 text-muted-foreground',
        className
      )}
      {...props}
    />
  )
);
TabsList.displayName = 'TabsList';

interface TabsTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  value: string;
}

const TabsTrigger = React.forwardRef<HTMLButtonElement, TabsTriggerProps>(
  ({ className, value, onKeyDown, ...props }, ref) => {
    const { value: active, onValueChange, baseId, register, order } = useTabsContext('TabsTrigger');
    const isActive = active === value;

    React.useEffect(() => register(value), [register, value]);

    const move = (event: React.KeyboardEvent<HTMLButtonElement>) => {
      const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
      if (!keys.includes(event.key)) return;
      event.preventDefault();

      const index = order.indexOf(value);
      let nextIndex = index;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % order.length;
      if (event.key === 'ArrowLeft') nextIndex = (index - 1 + order.length) % order.length;
      if (event.key === 'Home') nextIndex = 0;
      if (event.key === 'End') nextIndex = order.length - 1;

      const nextValue = order[nextIndex];
      if (!nextValue) return;
      onValueChange(nextValue);
      // Focus follows selection, which is the expected behaviour for automatic tabs.
      document.getElementById(tabId(baseId, nextValue))?.focus();
    };

    return (
      <button
        ref={ref}
        type="button"
        role="tab"
        id={tabId(baseId, value)}
        aria-selected={isActive}
        aria-controls={panelId(baseId, value)}
        tabIndex={isActive ? 0 : -1}
        onClick={() => onValueChange(value)}
        onKeyDown={(event) => {
          move(event);
          onKeyDown?.(event);
        }}
        className={cn(
          'inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-all',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          'disabled:pointer-events-none disabled:opacity-50',
          isActive
            ? 'bg-card text-foreground shadow-sm'
            : 'hover:bg-card/60 hover:text-foreground',
          className
        )}
        {...props}
      />
    );
  }
);
TabsTrigger.displayName = 'TabsTrigger';

interface TabsContentProps extends React.HTMLAttributes<HTMLDivElement> {
  value: string;
}

const TabsContent = React.forwardRef<HTMLDivElement, TabsContentProps>(
  ({ className, value, ...props }, ref) => {
    const { value: active, baseId } = useTabsContext('TabsContent');
    if (active !== value) return null;

    return (
      <div
        ref={ref}
        role="tabpanel"
        id={panelId(baseId, value)}
        aria-labelledby={tabId(baseId, value)}
        tabIndex={0}
        className={cn(
          'mt-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          className
        )}
        {...props}
      />
    );
  }
);
TabsContent.displayName = 'TabsContent';

export { Tabs, TabsList, TabsTrigger, TabsContent };
