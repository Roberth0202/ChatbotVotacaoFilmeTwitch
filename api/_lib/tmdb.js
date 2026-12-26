const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const { connectToDatabase } = require('./mongodb');

function getTmdbToken() {
  return process.env.TMDB_TOKEN || process.env.TMDB_API_KEY || '';
}

function getTmdbHeaders(tokenOverride) {
  const token = tokenOverride || getTmdbToken();
  const headers = { 'Content-Type': 'application/json' };
  if (token && token.includes('.')) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

function appendTmdbAuth(url, tokenOverride) {
  const token = tokenOverride || getTmdbToken();
  if (token && !token.includes('.')) {
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}api_key=${encodeURIComponent(token)}`;
  }
  return url;
}

function shuffleArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

async function fetchCertification(movieId, tokenOverride) {
  const token = tokenOverride || getTmdbToken();
  try {
    const certUrl = appendTmdbAuth(`${TMDB_BASE_URL}/movie/${movieId}/release_dates`, token);
    const certResponse = await fetch(certUrl, { headers: getTmdbHeaders(token) });
    if (!certResponse.ok) return null;

    const certData = await certResponse.json();

    const brRelease = certData.results?.find(r => r.iso_3166_1 === 'BR');
    if (brRelease && brRelease.release_dates?.length > 0) {
      const validBr = brRelease.release_dates.find(d => d.certification && d.certification.trim());
      if (validBr) return validBr.certification.trim();
    }

    const usRelease = certData.results?.find(r => r.iso_3166_1 === 'US');
    if (usRelease && usRelease.release_dates?.length > 0) {
      const validUs = usRelease.release_dates.find(d => d.certification && d.certification.trim());
      if (validUs) return validUs.certification.trim();
    }

    return null;
  } catch (e) {
    console.error('[TMDB] Error fetching certification:', e.message);
    return null;
  }
}

async function fetchRuntime(movieId, tokenOverride) {
  const token = tokenOverride || getTmdbToken();
  try {
    const detailUrl = appendTmdbAuth(`${TMDB_BASE_URL}/movie/${movieId}?language=pt-BR`, token);
    const response = await fetch(detailUrl, { headers: getTmdbHeaders(token) });
    if (!response.ok) return null;
    const data = await response.json();
    return data.runtime || null;
  } catch (e) {
    console.error('[TMDB] Error fetching runtime:', e.message);
    return null;
  }
}

async function validateMovie(movieName) {
  const TMDB_TOKEN = getTmdbToken();
  if (!TMDB_TOKEN) {
    return { valid: false, error: 'TMDB_TOKEN not configured' };
  }

  const normalizedQuery = movieName.trim().toLowerCase();

  try {
    const { db } = await connectToDatabase();
    
    const cachedMovie = await db.collection('movie_cache').findOne({ query: normalizedQuery });
    if (cachedMovie && (!cachedMovie.result.valid || cachedMovie.result.genreIds !== undefined)) {
      console.log(`[TMDB CACHE HIT] "${movieName}"`);
      return cachedMovie.result;
    }

    console.log(`[TMDB API FETCH] "${movieName}"`);
    let cleanName = movieName.trim();
    let yearParam = '';
    const yearMatch = cleanName.match(/^(.*?)\s*\(\s*(\d{4})\s*\)\s*$/);
    
    if (yearMatch && yearMatch[1].trim() !== '') {
      cleanName = yearMatch[1].trim();
      yearParam = `&primary_release_year=${yearMatch[2]}`;
    }

    const searchUrl = appendTmdbAuth(
      `${TMDB_BASE_URL}/search/movie?query=${encodeURIComponent(cleanName)}&language=pt-BR${yearParam}`,
      TMDB_TOKEN
    );
    const response = await fetch(searchUrl, { headers: getTmdbHeaders(TMDB_TOKEN) });

    if (!response.ok) {
      return { valid: false };
    }

    const data = await response.json();

    if (data.results && data.results.length > 0) {
      let selectedMovie = null;

      // If a year was explicitly requested, we trust TMDB's top result (which filtered by year)
      if (yearParam) {
        selectedMovie = data.results[0];
      } else {
        // If no year was requested, we want the *most recent* exact match
        const exactMatches = data.results.filter(m => 
          (m.title && m.title.toLowerCase() === cleanName.toLowerCase()) || 
          (m.original_title && m.original_title.toLowerCase() === cleanName.toLowerCase())
        );

        if (exactMatches.length > 0) {
          // Sort exact matches by release date descending (newest first)
          exactMatches.sort((a, b) => {
            const dateA = a.release_date ? new Date(a.release_date).getTime() : 0;
            const dateB = b.release_date ? new Date(b.release_date).getTime() : 0;
            return dateB - dateA;
          });
          selectedMovie = exactMatches[0];
        } else {
          // Fallback to the most popular result if there's no exact match
          selectedMovie = data.results[0];
        }
      }

      const [certification, runtime] = await Promise.all([
        fetchCertification(selectedMovie.id),
        fetchRuntime(selectedMovie.id)
      ]);

      const resultObj = {
        valid: true,
        title: selectedMovie.title,
        originalTitle: selectedMovie.original_title,
        posterPath: selectedMovie.poster_path,
        year: selectedMovie.release_date ? selectedMovie.release_date.split('-')[0] : null,
        overview: selectedMovie.overview || null,
        voteAverage: selectedMovie.vote_average || null,
        genreIds: selectedMovie.genre_ids || [],
        runtime,
        certification
      };

      await db.collection('movie_cache').insertOne({
        query: normalizedQuery,
        result: resultObj,
        createdAt: new Date()
      });

      return resultObj;
    }

    const notFoundResult = { valid: false };
    await db.collection('movie_cache').insertOne({
      query: normalizedQuery,
      result: notFoundResult,
      createdAt: new Date()
    });

    return notFoundResult;
  } catch (error) {
    console.error('[TMDB] Request error:', error.message);
    return { valid: false };
  }
}

async function searchMovies(query) {
  const TMDB_TOKEN = getTmdbToken();
  if (!TMDB_TOKEN) {
    return { results: [], error: 'TMDB_TOKEN not configured' };
  }

  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return { results: [] };

  try {
    let cleanName = query.trim();
    let yearParam = '';
    const yearMatch = cleanName.match(/^(.*?)\s*\(\s*(\d{4})\s*\)\s*$/);
    
    if (yearMatch && yearMatch[1].trim() !== '') {
      cleanName = yearMatch[1].trim();
      yearParam = `&primary_release_year=${yearMatch[2]}`;
    }

    const searchUrl = appendTmdbAuth(
      `${TMDB_BASE_URL}/search/movie?query=${encodeURIComponent(cleanName)}&language=pt-BR&page=1${yearParam}`,
      TMDB_TOKEN
    );
    const response = await fetch(searchUrl, { headers: getTmdbHeaders(TMDB_TOKEN) });

    if (!response.ok) {
      return { results: [] };
    }

    const data = await response.json();
    if (data.results && data.results.length > 0) {
      const results = await Promise.all(
        data.results.slice(0, 5).map(async (movie) => {
          const [certification, runtime] = await Promise.all([
            fetchCertification(movie.id),
            fetchRuntime(movie.id)
          ]);
          return {
            id: movie.id,
            title: movie.title,
            originalTitle: movie.original_title,
            posterPath: movie.poster_path,
            year: movie.release_date ? movie.release_date.split('-')[0] : null,
            overview: movie.overview || null,
            voteAverage: movie.vote_average || null,
            runtime,
            certification
          };
        })
      );
      return { results };
    }
    return { results: [] };
  } catch (error) {
    console.error('[TMDB] Search request error:', error.message);
    return { results: [] };
  }
}

async function recommendMovies(count = 5, excludeIds = new Set()) {
  const token = getTmdbToken();
  if (!token) {
    return { movies: [], error: 'TMDB_TOKEN not configured' };
  }

  const safeCount = Math.max(1, Math.min(Number(count) || 5, 5));

  const baseParams = new URLSearchParams({
    language: 'pt-BR',
    include_adult: 'false',
    include_video: 'false',
    sort_by: 'popularity.desc',
    'primary_release_date.gte': '1990-01-01',
    'vote_average.gte': '7',
    'vote_count.gte': '1000'
  });

  try {
    const fetchPage = async (page) => {
      const url = appendTmdbAuth(
        `${TMDB_BASE_URL}/discover/movie?${baseParams.toString()}&page=${page}`,
        token
      );
      const response = await fetch(url, { headers: getTmdbHeaders(token) });
      if (!response.ok) {
        throw new Error(`TMDB responded with status ${response.status}`);
      }
      return response.json();
    };

    const filterCandidates = (results) => {
      const nonExcluded = (results || []).filter(
        (movie) => movie.title && !excludeIds.has(movie.id)
      );
      const withPosters = nonExcluded.filter((movie) => movie.poster_path);
      return withPosters.length >= safeCount ? withPosters : nonExcluded;
    };

    const firstPageData = await fetchPage(1);
    const totalPages = Math.max(1, Math.min(firstPageData.total_pages || 1, 500));
    const randomPage = Math.floor(Math.random() * totalPages) + 1;

    let pool = filterCandidates(firstPageData.results);
    if (randomPage > 1) {
      const randomPageData = await fetchPage(randomPage);
      const randomPool = filterCandidates(randomPageData.results);
      if (randomPool.length >= safeCount || pool.length < safeCount) {
        pool = randomPool;
      }
    }

    if (pool.length < safeCount && totalPages > 1) {
      const fallbackPage = randomPage === 1 ? 2 : 1;
      const fallbackData = await fetchPage(fallbackPage);
      const seenPoolIds = new Set(pool.map((m) => m.id));
      for (const candidate of filterCandidates(fallbackData.results)) {
        if (!seenPoolIds.has(candidate.id)) {
          pool.push(candidate);
          seenPoolIds.add(candidate.id);
        }
      }
    }

    const selectedPool = shuffleArray(pool).slice(0, safeCount);
    const movies = await Promise.all(
      selectedPool.map(async (movie) => {
        const certification = await fetchCertification(movie.id, token);
        return {
          id: movie.id,
          title: movie.title,
          year: movie.release_date ? movie.release_date.split('-')[0] : null,
          posterPath: movie.poster_path || null,
          certification
        };
      })
    );

    return { movies };
  } catch (error) {
    console.error('[TMDB] Recommend request error:', error.message);
    return { movies: [], error: 'Failed to fetch recommendations from TMDB' };
  }
}

module.exports = {
  validateMovie,
  searchMovies,
  recommendMovies,
  getTmdbHeaders,
  TMDB_BASE_URL
};
