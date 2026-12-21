import React, { useEffect } from 'react';
import { Film, Loader2, Shuffle, Sparkles, X } from 'lucide-react';
import { getCertificationStyle } from '../utils/certification';

const TMDB_IMAGE_URL = 'https://image.tmdb.org/t/p/w500';

export default function RecommendModal({
  isOpen,
  movies,
  isLoading,
  error,
  onReroll,
  onClose
}) {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-md animate-fadeIn"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="recommend-modal-title"
    >
      <div
        className="relative w-full max-w-4xl bg-[#131127] border border-violet-500/25 rounded-2xl shadow-2xl shadow-violet-950/60 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1 w-full bg-gradient-to-r from-violet-600 via-violet-400 to-violet-600" />

        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center text-violet-300 shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="recommend-modal-title" className="text-base sm:text-lg font-bold text-white truncate">
                5 filmes recomendados
              </h2>
              <p className="text-xs text-gray-400 truncate">
                Sorteados do TMDB com nota 7+ e pelo menos 1.000 avaliações
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-gray-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
            aria-label="Fechar modal"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1">
          {error && (
            <div className="mb-4 rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs sm:text-sm text-red-300">
              {error}
            </div>
          )}

          <div className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 transition-opacity duration-200 ${isLoading ? 'opacity-50' : 'opacity-100'}`}>
            {movies.map((movie) => {
              const certStyle = getCertificationStyle(movie.certification);
              return (
                <div
                  key={movie.id}
                  className="bg-white/[0.03] border border-white/10 hover:border-violet-500/30 rounded-xl overflow-hidden flex flex-col transition-colors"
                >
                  <div className="relative aspect-[2/3] bg-black/40 overflow-hidden">
                    <div
                      className={`absolute top-2 right-2 z-10 ${certStyle.bg} text-white text-[10px] font-bold px-2 py-1 rounded-md shadow-lg border border-white/10`}
                      title="Classificação indicativa"
                    >
                      {certStyle.text}
                    </div>
                    {movie.posterPath ? (
                      <img
                        src={`${TMDB_IMAGE_URL}${movie.posterPath}`}
                        alt={movie.title}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-gray-600 bg-gradient-to-br from-gray-900 to-[#0d0b1a]">
                        <Film className="w-8 h-8 mb-1 opacity-60" />
                        <span className="text-[10px]">Sem pôster</span>
                      </div>
                    )}
                  </div>

                  <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-1">
                    <h3 className="text-xs sm:text-sm font-semibold text-white leading-snug line-clamp-2">
                      {movie.title}
                    </h3>
                    <p className="text-[11px] text-violet-300/75 font-medium">
                      {movie.year || 'Ano indisponível'}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-4 bg-black/30 border-t border-white/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <p className="text-[11px] text-gray-500 leading-relaxed">
            Este produto utiliza a API do{' '}
            <a
              href="https://www.themoviedb.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-violet-400/80 hover:text-violet-300 underline underline-offset-2"
            >
              TMDB
            </a>
            , mas não é endossado ou certificado pelo TMDB.
          </p>

          <div className="flex items-center gap-2.5 sm:shrink-0">
            <button
              type="button"
              onClick={onReroll}
              disabled={isLoading}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium bg-violet-500/20 text-violet-200 border border-violet-500/40 hover:bg-violet-500/30 hover:border-violet-400/60 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Sorteando...
                </>
              ) : (
                <>
                  <Shuffle className="w-4 h-4" />
                  Sortear de novo
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-initial px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-gray-300 bg-white/5 border border-white/10 hover:bg-white/10 hover:text-white transition-all"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
