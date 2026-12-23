import { t } from 'elysia';

export const salesChartQuerySchema = t.Object({
  period: t.Optional(
    t.Union([t.Literal('month'), t.Literal('week')], {
      description: 'Chart time bucket period (default: month)',
      examples: ['month'],
    }),
  ),
});
