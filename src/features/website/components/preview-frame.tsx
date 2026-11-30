import { MonitorIcon, RotateCwIcon, SmartphoneIcon } from 'lucide-react';
import * as React from 'react';
import { EmptyState } from '@/components/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import type { WebsiteContent, WebsiteKey } from '../api/types';

export interface PreviewFrameProps {
  /** Where the website is served ('' when the server has no address for it). */
  siteUrl: string;
  /** The page to show. */
  view: Exclude<WebsiteKey, 'settings'>;
  /** Every document as it should be shown (drafts, with the open form's values for the one being edited). */
  documents: Partial<Record<WebsiteKey, WebsiteContent>>;
  className?: string;
}

const READY_TIMEOUT_MS = 10_000;

/**
 * The real website's preview page in a frame. The draft never goes through a public address: this
 * panel read it with the Owner's session and hands it to the frame here, in the browser
 * (WEBSITE_API.md §7). The site accepts it only from a panel origin it was told about.
 */
export function PreviewFrame({ siteUrl, view, documents, className }: PreviewFrameProps) {
  const frame = React.useRef<HTMLIFrameElement>(null);
  const [device, setDevice] = React.useState<'desktop' | 'phone'>('desktop');
  // Each reload is a new load: "ready" and "late" belong to the load they happened in.
  const [nonce, setNonce] = React.useState(0);
  const [readyLoad, setReadyLoad] = React.useState(-1);
  const [lateLoad, setLateLoad] = React.useState(-1);
  const ready = readyLoad === nonce;
  const late = lateLoad === nonce;
  const origin = React.useMemo(() => {
    try {
      return new URL(siteUrl).origin;
    } catch {
      return '';
    }
  }, [siteUrl]);

  React.useEffect(() => {
    if (!origin) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow) return;
      if ((e.data as { type?: unknown } | null)?.type === 'thirdwheel:preview-ready') setReadyLoad(nonce);
    };
    window.addEventListener('message', onMessage);
    const timer = window.setTimeout(() => setLateLoad(nonce), READY_TIMEOUT_MS);
    return () => {
      window.removeEventListener('message', onMessage);
      window.clearTimeout(timer);
    };
  }, [origin, nonce]);

  // Send the content once the page is ready, and again shortly after each change.
  React.useEffect(() => {
    if (!ready || !origin) return;
    const timer = window.setTimeout(() => {
      frame.current?.contentWindow?.postMessage({ type: 'thirdwheel:preview', view, documents }, origin);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [ready, origin, view, documents]);

  if (!origin) {
    return (
      <EmptyState
        title="No preview yet"
        description="The website address is not set on the server (WEBSITE_URL), so the panel cannot show the page."
      />
    );
  }

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={device}
          onValueChange={(v) => v && setDevice(v as 'desktop' | 'phone')}
          aria-label="Preview size"
        >
          <ToggleGroupItem value="desktop">
            <MonitorIcon aria-hidden /> Desktop
          </ToggleGroupItem>
          <ToggleGroupItem value="phone">
            <SmartphoneIcon aria-hidden /> Phone
          </ToggleGroupItem>
        </ToggleGroup>
        <div className="flex items-center gap-3">
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {ready ? 'Showing your draft. Nobody else can see it.' : 'Loading the preview…'}
          </p>
          <Button variant="outline" size="sm" onClick={() => setNonce((n) => n + 1)}>
            <RotateCwIcon /> Reload
          </Button>
        </div>
      </div>
      {late && !ready && (
        <Alert variant="warning">
          <AlertTitle>The preview did not load</AlertTitle>
          <AlertDescription>
            The website has to be running and has to allow this panel’s address (its NEXT_PUBLIC_PANEL_ORIGINS setting).
            Your draft is safe; saving and publishing still work.
          </AlertDescription>
        </Alert>
      )}
      <div className="flex justify-center rounded-lg border bg-muted/40 p-2">
        <iframe
          key={nonce}
          ref={frame}
          title="Website preview"
          src={`${origin}/preview`}
          // Scripts run the page's motion; same-origin lets the site load its own files. No pop-ups, no top navigation.
          sandbox="allow-scripts allow-same-origin"
          referrerPolicy="origin"
          className={cn('h-[70vh] min-h-96 rounded-md border bg-white', device === 'phone' ? 'w-[390px]' : 'w-full')}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Links inside the preview open the live website, which shows published content. Use Reload to come back to the
        draft.
      </p>
    </div>
  );
}
