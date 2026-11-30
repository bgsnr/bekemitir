/** OpenAPI paths — Vector Tile MVT */
export const tilePaths = {
  '/api/v1/tiles/{layerSlug}/{z}/{x}/{y}.mvt': {
    get: {
      tags: ['Tiles'],
      summary: 'Ambil Mapbox Vector Tile (.mvt) untuk layer tertentu atau "laporan"',
      description:
        'Menghasilkan binary Protobuf MVT (`application/vnd.mapbox-vector-tile`). Mendukung header `If-None-Match` untuk respons `304 Not Modified` dalam waktu O(1). Gunakan `layerSlug = "laporan"` untuk titik laporan warga terverifikasi (lokasi dikaburkan; atribut: report_id, jenis_kondisi, severity, status, observed_at).',
      parameters: [
        {
          name: 'layerSlug',
          in: 'path',
          required: true,
          schema: { type: 'string', example: 'batas-dusun-kemitir' },
        },
        { name: 'z', in: 'path', required: true, schema: { type: 'integer', example: 14 } },
        { name: 'x', in: 'path', required: true, schema: { type: 'integer', example: 13211 } },
        { name: 'y', in: 'path', required: true, schema: { type: 'integer', example: 8521 } },
        {
          name: 'If-None-Match',
          in: 'header',
          required: false,
          schema: { type: 'string' },
        },
      ],
      responses: {
        '200': {
          description: 'Binary Mapbox Vector Tile (.mvt)',
          headers: {
            ETag: { schema: { type: 'string' } },
            'X-Tile-Cache': { schema: { type: 'string', enum: ['HIT', 'MISS'] } },
          },
          content: {
            'application/vnd.mapbox-vector-tile': {
              schema: { type: 'string', format: 'binary' },
            },
          },
        },
        '304': { description: 'Tile belum berubah (ETag cocok)' },
        '400': { description: 'Koordinat tile z/x/y tidak valid' },
        '404': { description: 'Layer tidak ditemukan' },
      },
    },
  },
}
