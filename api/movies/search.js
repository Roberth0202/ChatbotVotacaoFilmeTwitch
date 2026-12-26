const { requireAdmin } = require('../_lib/auth');
const { searchMovies, recommendMovies } = require('../_lib/tmdb');
const { applyCors } = require('../_lib/cors');

module.exports = async function handler(req, res) {
  if (applyCors(req, res, 'GET, OPTIONS')) return;

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { query, mode, count, exclude } = req.query || {};

  if (mode === 'recommend') {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    try {
      const requestedCount = Math.max(1, Math.min(Number(count) || 5, 5));
      const excludeIds = new Set(
        String(exclude || '')
          .split(',')
          .map((id) => Number(id.trim()))
          .filter((id) => Number.isFinite(id) && id > 0)
      );
      const data = await recommendMovies(requestedCount, excludeIds);
      if (data.error) {
        return res.status(500).json({ error: data.error });
      }
      return res.status(200).json({ movies: data.movies });
    } catch (error) {
      console.error('[API /movies/search?mode=recommend] Error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  if (!requireAdmin(req, res)) return;

  if (!query || query.trim().length === 0) {
    return res.status(200).json({ results: [] });
  }

  try {
    const data = await searchMovies(query);
    if (data.error) {
      return res.status(500).json({ error: data.error });
    }
    return res.status(200).json(data);
  } catch (error) {
    console.error('[API /movies/search] Error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};
