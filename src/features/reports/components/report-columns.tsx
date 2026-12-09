import { AlertTriangleIcon, BotIcon } from 'lucide-react';
import { columnHelper, StatusBadge } from '@/components/shared';
import { Badge } from '@/components/ui/badge';
import { formatDateTime, formatRelative } from '@/lib/format';
import type { ReportListItem } from '../api/types';
import { OUTCOME_LABEL, REASON_LABEL, TARGET_LABEL, UNVERIFIED_AI } from '../lib/labels';

const h = columnHelper<ReportListItem>();

/** The queue. No reported text or reporter note here, ever: open the report for those. */
export const reportColumns = h.columns([
  h.accessor('createdAt', {
    header: 'Filed',
    meta: { label: 'Filed' },
    cell: (c) => (
      <time dateTime={c.getValue()} title={formatDateTime(c.getValue())} className="text-sm text-muted-foreground">
        {formatRelative(c.getValue())}
      </time>
    ),
  }),
  h.accessor('reason', {
    header: 'Reason',
    enableHiding: false,
    meta: { label: 'Reason' },
    cell: (c) =>
      c.getValue() === 'self_harm' ? (
        <Badge variant="destructive" className="gap-1">
          <AlertTriangleIcon className="size-3" />
          {REASON_LABEL.self_harm}
        </Badge>
      ) : (
        <span className="font-medium">{REASON_LABEL[c.getValue()]}</span>
      ),
  }),
  h.accessor('target', { header: 'What', meta: { label: 'What' }, cell: (c) => TARGET_LABEL[c.getValue()] }),
  h.accessor('ai', {
    header: 'From',
    meta: { label: 'AI or partner' },
    cell: (c) =>
      c.getValue() ? (
        <span className="inline-flex items-center gap-1">
          <BotIcon className="size-3.5" />
          AI
        </span>
      ) : (
        'Partner'
      ),
  }),
  h.accessor('verified', {
    header: 'Verified',
    meta: { label: 'Verified' },
    cell: (c) =>
      !c.row.original.ai ? (
        <span className="text-muted-foreground">Not needed</span>
      ) : c.getValue() ? (
        'Matched'
      ) : (
        <span className="text-warning">{UNVERIFIED_AI}</span>
      ),
  }),
  h.accessor('status', {
    header: 'Status',
    meta: { label: 'Status' },
    cell: (c) => <StatusBadge status={c.getValue()} />,
  }),
  h.accessor('outcome', {
    header: 'Outcome',
    meta: { label: 'Outcome' },
    cell: (c) => {
      const o = c.getValue();
      return o ? OUTCOME_LABEL[o] : <span className="text-muted-foreground">None</span>;
    },
  }),
]);
