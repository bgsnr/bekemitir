/** OpenAPI paths — Tile raster PMTiles */
export const rasterTilePaths = {
  '/api/v1/raster-tiles/{layerSlug}/{z}/{x}/{y}.{ext}': {
    get: {
      tags: ['Tiles'],
      summary: 'Sajikan tile raster HTTPS XYZ (.webp/.png) dari arsip tunggal .pmtiles (Opsi B)',
      parameters: [
        { name: 'layerSlug', in: 'path', required: true, schema: { type: 'string' } },
        { name: 'z', in: 'path', required: true, schema: { type: 'integer' } },
        { name: 'x', in: 'path', required: true, schema: { type: 'integer' } },
        { name: 'y', in: 'path', required: true, schema: { type: 'integer' } },
        { name: 'ext', in: 'path', required: true, schema: { type: 'string', enum: ['webp', 'png', 'jpg'] } },
      ],
      responses: {
        '200': { description: 'Binary raster tile (image/webp atau image/png)' },
        '204': { description: 'Tile kosong / di luar cakupan arsip' },
        '304': { description: 'Not Modified (ETag cocok)' },
        '404': { description: 'Layer atau arsip PMTiles tidak ditemukan' },
      },
    },
  },
}
