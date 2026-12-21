const { recommendMovies } = require('../_lib/tmdb');
const { applyCors } = require('../_lib/cors');

module.exports = async function handler(req, res) {
  if (applyCors(req, res, 'GET, OPTIONS')) return;
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const data = await recommendMovies(5);
    if (data.error) {
      return res.status(500).json({ error: data.error });
    }
    return res.status(200).json({ movies: data.movies });
  } catch (error) {
    console.error('[API /movies/recommend] Error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};
