/** OpenAPI paths — Healthcheck & dokumentasi */
export const systemPaths = {
  '/api/v1/health': {
    get: {
      tags: ['System'],
      summary: 'Cek status kesehatan server & mode database aktif',
      responses: {
        '200': {
          description: 'Server berjalan normal',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  success: { type: 'boolean', const: true },
                  data: {
                    type: 'object',
                    properties: {
                      service: { type: 'string', example: 'bekemitir' },
                      status: { type: 'string', example: 'healthy' },
                      dbProvider: { type: 'string', enum: ['postgres'] },
                      timestamp: { type: 'string', format: 'date-time' },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
}
