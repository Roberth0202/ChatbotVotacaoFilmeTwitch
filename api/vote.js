const { connectToDatabase } = require('./_lib/mongodb');
const { validateMovie } = require('./_lib/tmdb');
const { validateTwitchUsername } = require('./_lib/twitchUser');
const { sanitizeInput } = require('./_lib/sanitize');
const { applyCors } = require('./_lib/cors');
const { requireAdmin } = require('./_lib/auth');

function buildMovieDocument(movieTitle, validation) {
  return {
    title: movieTitle,
    posterPath: validation.posterPath || null,
    year: validation.year || null,
    overview: validation.overview || null,
    voteAverage: validation.voteAverage || null,
    certification: validation.certification || null,
    genreIds: validation.genreIds || [],
    runtime: validation.runtime || null,
    updatedAt: new Date().toISOString()
  };
}

async function handleBatchRecommendations(db, moviesInput, res) {
  if (moviesInput.length === 0) {
    return res.status(400).json({ error: 'Select at least one movie', code: 'EMPTY_SELECTION' });
  }

  const [session, existingTitles] = await Promise.all([
    db.collection('session').findOne({ _id: 'current' }),
    db.collection('votes').distinct('movie')
  ]);

  if (!session?.votingActive) {
    return res.status(400).json({ error: 'Voting is not active', code: 'VOTING_CLOSED' });
  }

  if (session?.mode === 'bracket') {
    return res.status(400).json({ error: 'Bracket tournament is active', code: 'BRACKET_ACTIVE' });
  }

  const existingSet = new Set(
    existingTitles
      .filter(Boolean)
      .map((name) => name.trim().toLowerCase())
  );

  const candidates = moviesInput.slice(0, 5);
  const added = [];
  const skipped = [];

  const validations = await Promise.all(
    candidates.map(async (item) => {
      const rawTitle = typeof item === 'string' ? item : (item?.title || item?.name || '');
      const cleanTitle = sanitizeInput(rawTitle);
      if (!cleanTitle || cleanTitle.length < 2) {
        return { item, cleanTitle: '', validation: { valid: false } };
      }

      if (existingSet.has(cleanTitle.toLowerCase())) {
        return { item, cleanTitle, alreadyInPoll: true };
      }

      const yearSuffix = item?.year ? ` (${item.year})` : '';
      const validation = await validateMovie(`${cleanTitle}${yearSuffix}`);
      return { item, cleanTitle, validation };
    })
  );

  const now = new Date().toISOString();

  for (const entry of validations) {
    if (!entry.cleanTitle) continue;

    if (entry.alreadyInPoll) {
      skipped.push(entry.cleanTitle);
      continue;
    }

    if (!entry.validation?.valid) continue;

    const movieTitle = entry.validation.title || entry.cleanTitle;
    const normalizedTitle = movieTitle.trim().toLowerCase();

    if (existingSet.has(normalizedTitle)) {
      skipped.push(movieTitle);
      continue;
    }

    existingSet.add(normalizedTitle);

    const safeKey = (entry.item?.id || normalizedTitle)
      .toString()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '_')
      .slice(0, 40);
    const syntheticUser = `uzflix_rec_${safeKey}`;

    await Promise.all([
      db.collection('votes').updateOne(
        { username: syntheticUser },
        {
          $set: {
            username: syntheticUser,
            movie: movieTitle,
            source: 'recommendation',
            votedAt: now
          }
        },
        { upsert: true }
      ),
      db.collection('movies').updateOne(
        { _id: normalizedTitle },
        { $set: buildMovieDocument(movieTitle, entry.validation) },
        { upsert: true }
      )
    ]);

    added.push(movieTitle);
  }

  return res.status(200).json({
    success: true,
    added,
    skipped
  });
}

module.exports = async function handler(req, res) {
  if (applyCors(req, res, 'POST, OPTIONS')) return;

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (Array.isArray(req.body?.movies)) {
    if (!requireAdmin(req, res)) return;
    try {
      const { db } = await connectToDatabase();
      return await handleBatchRecommendations(db, req.body.movies, res);
    } catch (error) {
      console.error('[API /vote batch] Error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  const { username, movieName } = req.body || {};

  if (!username || !movieName) {
    return res.status(400).json({ error: 'username and movieName are required' });
  }

  const sanitizedMovie = sanitizeInput(movieName);
  if (!sanitizedMovie || sanitizedMovie.length < 2) {
    return res.status(400).json({ error: 'Invalid movie name' });
  }

  try {
    const { db } = await connectToDatabase();

    const [session, validation, twitchCheck, previousVoteDoc] = await Promise.all([
      db.collection('session').findOne({ _id: 'current' }),
      validateMovie(sanitizedMovie),
      validateTwitchUsername(username),
      db.collection('votes').findOne({ username })
    ]);

    if (!session?.votingActive) {
      return res.status(400).json({ error: 'Voting is not active', code: 'VOTING_CLOSED' });
    }

    if (!twitchCheck.valid) {
      return res.status(403).json({
        error: `Username "${username}" is not a valid Twitch account`,
        code: 'INVALID_TWITCH_USER'
      });
    }

    if (!validation.valid) {
      return res.status(400).json({
        error: `"${sanitizedMovie}" is not a valid movie`,
        code: 'INVALID_MOVIE'
      });
    }

    const movieTitle = validation.title || sanitizedMovie;
    const previousVote = previousVoteDoc?.movie || null;

    // Save vote with only essential fields (no repeated movie metadata)
    const saveVote = db.collection('votes').updateOne(
      { username },
      {
        $set: {
          username,
          movie: movieTitle,
          votedAt: new Date().toISOString()
        }
      },
      { upsert: true }
    );

    // Upsert movie metadata once into the dedicated `movies` collection
    const saveMovie = db.collection('movies').updateOne(
      { _id: movieTitle.toLowerCase() },
      { $set: buildMovieDocument(movieTitle, validation) },
      { upsert: true }
    );

    await Promise.all([saveVote, saveMovie]);

    return res.status(200).json({
      success: true,
      username,
      movie: movieTitle,
      previousVote,
      year: validation.year
    });
  } catch (error) {
    console.error('[API /vote] Error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};
