import { t } from 'elysia';

export const reportRangeSchema = t.Union(
  [t.Literal('today'), t.Literal('week'), t.Literal('month'), t.Literal('year')],
  { description: 'Preset report date range (default: week)', examples: ['week'] },
);

export const reportQuerySchema = t.Object({
  range: t.Optional(reportRangeSchema),
  from: t.Optional(t.String({ description: 'Optional custom start ISO date (overrides range start)' })),
  to: t.Optional(t.String({ description: 'Optional custom end ISO date (defaults to now)' })),
});

export const reportSalesQuerySchema = t.Object({
  range: t.Optional(reportRangeSchema),
  from: t.Optional(t.String({ description: 'Optional custom start ISO date' })),
  to: t.Optional(t.String({ description: 'Optional custom end ISO date' })),
  page: t.Optional(t.Numeric({ minimum: 1, description: 'Page number (default: 1)', examples: [1] })),
  limit: t.Optional(
    t.Numeric({ minimum: 1, maximum: 100, description: 'Rows per page (default: 20)', examples: [20] }),
  ),
});
