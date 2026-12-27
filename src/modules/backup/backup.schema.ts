import { t } from 'elysia';

export const restoreBackupBodySchema = t.Object({
  app: t.Literal('ekran-pos'),
  version: t.Integer({ minimum: 1 }),
  exportedAt: t.Optional(t.String()),
  tables: t.Record(t.String(), t.Array(t.Record(t.String(), t.Any()))),
});
