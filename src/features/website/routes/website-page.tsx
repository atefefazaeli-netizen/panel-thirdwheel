import { Link } from '@tanstack/react-router';
import { ExternalLinkIcon, PencilIcon, RotateCwIcon } from 'lucide-react';
import { Can, ErrorState, PageHeader } from '@/components/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime, plural } from '@/lib/format';
import { useWebsite } from '../api/queries';
import { DocumentState } from '../components/document-state';
import { useRefreshNow } from '../hooks/use-refresh-now';
import { DOCUMENT_HINTS } from '../lib/labels';

/** Panel › Website: what the public website shows, document by document. Owner only. */
export function WebsitePage() {
  const site = useWebsite();
  const refresh = useRefreshNow();
  return (
    <>
      <PageHeader
        title="Website"
        description="The text, links, contact details and search settings of the public website. Nothing here changes the mobile app. Edits stay a draft until you publish them."
        actions={
          site.data && (
            <>
              {site.data.refreshConfigured && (
                <Can perm="website.publish">
                  <Button variant="outline" disabled={refresh.pending} onClick={() => void refresh.run()}>
                    <RotateCwIcon /> Refresh the website
                  </Button>
                </Can>
              )}
              {site.data.siteUrl && (
                <Button variant="outline" asChild>
                  <a href={site.data.siteUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLinkIcon /> Open the website
                  </a>
                </Button>
              )}
            </>
          )
        }
      />
      {site.error ? (
        <ErrorState error={site.error} onRetry={() => void site.refetch()} />
      ) : !site.data ? (
        <Skeleton className="h-96" />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Pages and settings</CardTitle>
            <CardDescription>
              The design, the phone screens and the animations are part of the website itself and are not edited here.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table aria-label="Website documents">
              <TableHeader>
                <TableRow>
                  <TableHead>Document</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead>Published</TableHead>
                  <TableHead>To fill in</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {site.data.documents.map((doc) => (
                  <TableRow key={doc.key}>
                    <TableCell>
                      <div className="font-medium">{doc.label}</div>
                      <div className="max-w-md text-sm whitespace-normal text-muted-foreground">
                        {DOCUMENT_HINTS[doc.key]}
                      </div>
                    </TableCell>
                    <TableCell>
                      <DocumentState doc={doc} />
                    </TableCell>
                    <TableCell className="text-sm">
                      {doc.publishedVersion === 0 ? (
                        'Launch content'
                      ) : (
                        <>
                          v{doc.publishedVersion} · {formatDateTime(doc.publishedAt)}
                          {doc.publishedByName ? ` · ${doc.publishedByName}` : ''}
                        </>
                      )}
                    </TableCell>
                    <TableCell className="text-sm">
                      {doc.placeholders.length ? (
                        <span className="text-warning">{plural(doc.placeholders.length, 'placeholder')}</span>
                      ) : (
                        <span className="text-muted-foreground">Nothing</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="outline" size="sm" asChild>
                        <Link to="/website/$key" params={{ key: doc.key }} aria-label={`Edit ${doc.label}`}>
                          <PencilIcon /> Edit
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  );
}
