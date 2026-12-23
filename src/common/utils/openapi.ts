export function jsonResponse(description: string, example: unknown) {
  return {
    description,
    content: {
      'application/json': {
        example,
      },
    },
  };
}

export const errorResponses = {
  400: {
    description: 'Bad Request',
    content: {
      'application/json': {
        schema: { $ref: '#/components/schemas/ErrorResponse' },
      },
    },
  },
  401: {
    description: 'Unauthorized — missing or invalid Bearer token',
    content: {
      'application/json': {
        schema: { $ref: '#/components/schemas/ErrorResponse' },
      },
    },
  },
  403: {
    description: 'Forbidden — missing required role or module permission',
    content: {
      'application/json': {
        schema: { $ref: '#/components/schemas/ErrorResponse' },
      },
    },
  },
  404: {
    description: 'Resource not found',
    content: {
      'application/json': {
        schema: { $ref: '#/components/schemas/ErrorResponse' },
      },
    },
  },
  409: {
    description: 'Conflict — duplicate unique field',
    content: {
      'application/json': {
        schema: { $ref: '#/components/schemas/ErrorResponse' },
      },
    },
  },
};
