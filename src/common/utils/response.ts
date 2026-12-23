export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function ok<T>(data: T, message?: string) {
  return {
    success: true as const,
    ...(message ? { message } : {}),
    data,
  };
}

export function paginated<T>(data: T[], meta: PaginationMeta) {
  return {
    success: true as const,
    data,
    meta,
  };
}

export function parsePagination(page = 1, limit = 20) {
  const safePage = Math.max(1, Math.floor(page));
  const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
  return {
    page: safePage,
    limit: safeLimit,
    offset: (safePage - 1) * safeLimit,
  };
}
