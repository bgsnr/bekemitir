/** OpenAPI paths — Ringkasan statistik */
export const summaryPaths = {
  '/api/v1/summaries/drought': {
    get: {
      tags: ['Summaries'],
      summary: 'Ringkasan statistik tingkat kekeringan Desa Kemitir (O(R) dari Materialized View)',
      responses: {
        '200': {
          description:
            'Ringkasan jumlah laporan warga TERVERIFIKASI per tingkat keparahan & jumlah layer publik',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  success: { type: 'boolean', const: true },
                  data: {
                    type: 'object',
                    properties: {
                      totalReports: { type: 'integer', example: 3 },
                      bySeverity: {
                        type: 'object',
                        properties: {
                          normal: { type: 'integer', example: 1 },
                          waspada: { type: 'integer', example: 1 },
                          siaga: { type: 'integer', example: 1 },
                          awas: { type: 'integer', example: 1 },
                        },
                      },
                      latestObservedAt: { type: ['string', 'null'], format: 'date-time' },
                      totalPublicLayers: { type: 'integer', example: 1 },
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
