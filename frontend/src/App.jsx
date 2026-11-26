import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import './App.css';

const posterStyles = [
  'poster--violet',
  'poster--gold',
  'poster--blue',
  'poster--rose',
  'poster--green',
  'poster--red',
];

function getInitials(title = '') {
  return title
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join('');
}

function formatRating(rating) {
  return rating == null ? 'NEW' : Number(rating).toFixed(1);
}

function ErrorMessage({ children }) {
  return children ? (
    <p className="form-error" role="alert">
      {children}
    </p>
  ) : null;
}

function AuthDialog({ onClose, onLogin, onRegister }) {
  const [mode, setMode] = useState('login');
  const [values, setValues] = useState({
    username: '',
    email: '',
    login: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState('');

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      if (mode === 'register') {
        await onRegister({
          username: values.username,
          email: values.email,
          password: values.password,
        });
        setMode('login');
        setValues((current) => ({
          ...current,
          login: values.username,
          password: '',
        }));
        setSuccess('Account created. Sign in with your new credentials.');
      } else {
        await onLogin({ login: values.login, password: values.password });
        onClose();
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="dialog-backdrop form-dialog-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        className="form-dialog auth-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-title"
      >
        <button
          className="dialog-close"
          onClick={onClose}
          type="button"
          aria-label="Close"
        >
          ×
        </button>
        <p className="eyebrow">
          {mode === 'login' ? 'WELCOME BACK' : 'JOIN FILMLOG'}
        </p>
        <h2 id="auth-title">
          {mode === 'login'
            ? 'Pick up where you left off.'
            : 'Make room for more stories.'}
        </h2>
        <p className="dialog-byline">
          {mode === 'login'
            ? 'Sign in to write reviews and manage your lists.'
            : 'Create an account to rate films and curate lists.'}
        </p>
        <form className="stack-form" onSubmit={submit}>
          {mode === 'register' && (
            <>
              <label>
                Username
                <input
                  autoComplete="username"
                  minLength="3"
                  maxLength="30"
                  required
                  value={values.username}
                  onChange={(event) => update('username', event.target.value)}
                />
              </label>
              <label>
                Email
                <input
                  autoComplete="email"
                  type="email"
                  required
                  value={values.email}
                  onChange={(event) => update('email', event.target.value)}
                />
              </label>
            </>
          )}
          {mode === 'login' && (
            <label>
              Username or email
              <input
                autoComplete="username"
                required
                value={values.login}
                onChange={(event) => update('login', event.target.value)}
              />
            </label>
          )}
          <label>
            Password
            <input
              autoComplete={
                mode === 'login' ? 'current-password' : 'new-password'
              }
              type="password"
              minLength={mode === 'register' ? 8 : undefined}
              maxLength="72"
              required
              value={values.password}
              onChange={(event) => update('password', event.target.value)}
            />
          </label>
          <ErrorMessage>{error}</ErrorMessage>
          {success && (
            <p className="form-success" role="status">
              {success}
            </p>
          )}
          <button className="primary-button" disabled={busy} type="submit">
            {busy
              ? 'Please wait…'
              : mode === 'login'
                ? 'Sign in'
                : 'Create account'}
          </button>
        </form>
        <p className="auth-switch">
          {mode === 'login' ? 'New to FilmLog?' : 'Already have an account?'}
          <button
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login');
              setError('');
              setSuccess('');
            }}
            type="button"
          >
            {mode === 'login' ? 'Create account' : 'Sign in'}
          </button>
        </p>
      </section>
    </div>
  );
}

function MovieEditor({ movie, onClose, onSave }) {
  const [values, setValues] = useState({
    title: movie?.title ?? '',
    year: movie?.year ?? '',
    genres: movie?.genres?.join(', ') ?? '',
    director: movie?.director ?? '',
    synopsis: movie?.synopsis ?? '',
    runtimeMinutes: movie?.runtimeMinutes ?? '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function change(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const body = {
      title: values.title.trim(),
      year: Number(values.year),
      genres: values.genres
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
      director: values.director.trim(),
      synopsis: values.synopsis.trim(),
      runtimeMinutes: values.runtimeMinutes
        ? Number(values.runtimeMinutes)
        : null,
    };
    try {
      await onSave(body);
      onClose();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="dialog-backdrop form-dialog-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        className="form-dialog wide-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="movie-form-title"
      >
        <button
          className="dialog-close"
          onClick={onClose}
          type="button"
          aria-label="Close"
        >
          ×
        </button>
        <p className="eyebrow">ADMIN · MOVIE CATALOG</p>
        <h2 id="movie-form-title">{movie ? 'Edit film' : 'Add a film'}</h2>
        <form className="stack-form" onSubmit={submit}>
          <div className="form-row">
            <label>
              Title
              <input
                required
                value={values.title}
                onChange={(event) => change('title', event.target.value)}
              />
            </label>
            <label>
              Year
              <input
                type="number"
                min="1888"
                required
                value={values.year}
                onChange={(event) => change('year', event.target.value)}
              />
            </label>
          </div>
          <div className="form-row">
            <label>
              Director
              <input
                required
                value={values.director}
                onChange={(event) => change('director', event.target.value)}
              />
            </label>
            <label>
              Runtime (minutes)
              <input
                type="number"
                min="1"
                value={values.runtimeMinutes}
                onChange={(event) =>
                  change('runtimeMinutes', event.target.value)
                }
              />
            </label>
          </div>
          <label>
            Genres{' '}
            <span className="field-hint">Separate genres with commas</span>
            <input
              placeholder="Drama, Romance"
              value={values.genres}
              onChange={(event) => change('genres', event.target.value)}
            />
          </label>
          <label>
            Synopsis
            <textarea
              required
              rows="4"
              value={values.synopsis}
              onChange={(event) => change('synopsis', event.target.value)}
            />
          </label>
          <ErrorMessage>{error}</ErrorMessage>
          <button className="primary-button" disabled={busy} type="submit">
            {busy ? 'Saving…' : movie ? 'Save changes' : 'Add film'}
          </button>
        </form>
      </section>
    </div>
  );
}

function ReviewEditor({ review, movieTitle, onClose, onSave }) {
  const [rating, setRating] = useState(review?.rating ?? 5);
  const [text, setText] = useState(review?.text ?? '');
  const [watchedOn, setWatchedOn] = useState(review?.watchedOn ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSave({
        rating: Number(rating),
        text: text || null,
        watchedOn: watchedOn || null,
      });
      onClose();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="dialog-backdrop form-dialog-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        className="form-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-form-title"
      >
        <button
          className="dialog-close"
          onClick={onClose}
          type="button"
          aria-label="Close"
        >
          ×
        </button>
        <p className="eyebrow">YOUR FILM JOURNAL</p>
        <h2 id="review-form-title">
          {review ? 'Edit your review' : `Review ${movieTitle}`}
        </h2>
        <form className="stack-form" onSubmit={submit}>
          <label>
            Rating
            <select
              required
              value={rating}
              onChange={(event) => setRating(event.target.value)}
            >
              {[5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1, 0.5].map((value) => (
                <option key={value} value={value}>
                  {value} / 5
                </option>
              ))}
            </select>
          </label>
          <label>
            Watched on <span className="field-hint">Optional</span>
            <input
              type="date"
              value={watchedOn}
              onChange={(event) => setWatchedOn(event.target.value)}
            />
          </label>
          <label>
            Your thoughts{' '}
            <span className="field-hint">
              Optional · up to 5,000 characters
            </span>
            <textarea
              maxLength="5000"
              rows="5"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </label>
          <ErrorMessage>{error}</ErrorMessage>
          <button className="primary-button" disabled={busy} type="submit">
            {busy ? 'Saving…' : review ? 'Save review' : 'Publish review'}
          </button>
        </form>
      </section>
    </div>
  );
}

function ListEditor({ list, onClose, onSave }) {
  const [name, setName] = useState(list?.name ?? '');
  const [description, setDescription] = useState(list?.description ?? '');
  const [isPublic, setIsPublic] = useState(list?.isPublic ?? false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await onSave({
        name: name.trim(),
        description: description || null,
        isPublic,
      });
      onClose();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="dialog-backdrop form-dialog-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        className="form-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="list-form-title"
      >
        <button
          className="dialog-close"
          onClick={onClose}
          type="button"
          aria-label="Close"
        >
          ×
        </button>
        <p className="eyebrow">CURATE YOUR COLLECTION</p>
        <h2 id="list-form-title">{list ? 'Edit list' : 'Create a list'}</h2>
        <form className="stack-form" onSubmit={submit}>
          <label>
            List name
            <input
              required
              maxLength="100"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            Description <span className="field-hint">Optional</span>
            <textarea
              rows="3"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(event) => setIsPublic(event.target.checked)}
            />{' '}
            Make this list public
          </label>
          <ErrorMessage>{error}</ErrorMessage>
          <button className="primary-button" disabled={busy} type="submit">
            {busy ? 'Saving…' : list ? 'Save changes' : 'Create list'}
          </button>
        </form>
      </section>
    </div>
  );
}

function MovieCard({ movie, index, isAdmin, onOpen, onEdit, onDelete }) {
  return (
    <article className="movie-card">
      <button
        className={`poster ${posterStyles[index % posterStyles.length]}`}
        onClick={onOpen}
        type="button"
        aria-label={`View ${movie.title}`}
      >
        <span className="poster-topline">
          <span>FILMLOG</span>
          <span>{String(movie.year).slice(2)}</span>
        </span>
        <span className="poster-art" aria-hidden="true">
          <span className="poster-orb" />
          <span className="poster-stripe" />
          <span className="poster-initials">{getInitials(movie.title)}</span>
        </span>
        <span className="poster-title">{movie.title}</span>
        <span className="poster-director">{movie.director}</span>
        <span className="poster-bottomline">
          <span>{movie.genres?.[0] ?? 'FEATURE'}</span>
          <span>NO. {String(index + 1).padStart(2, '0')}</span>
        </span>
      </button>
      <div className="movie-meta">
        <div className="movie-heading">
          <button className="movie-title" type="button" onClick={onOpen}>
            {movie.title}
          </button>
        </div>
        <div className="movie-subline">
          <span>{movie.year}</span>
          <span className="meta-dot">·</span>
          <span>{movie.genres?.[0] ?? 'Film'}</span>
          <span className="rating">
            <span>★</span> {formatRating(movie.averageRating)}
          </span>
        </div>
        {isAdmin && (
          <div className="admin-inline">
            <button type="button" onClick={onEdit}>
              Edit
            </button>
            <button type="button" onClick={onDelete}>
              Delete
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

function MovieDetails({
  movie,
  reviews,
  reviewLoading,
  user,
  isAdmin,
  onClose,
  onReview,
  onEditReview,
  onDeleteReview,
  onOpenUser,
  onOpenReview,
}) {
  const ownReview = reviews.find((review) => review.userId === user?.id);
  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        className="movie-dialog movie-detail-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
      >
        <button
          className="dialog-close"
          onClick={onClose}
          type="button"
          aria-label="Close details"
        >
          ×
        </button>
        <p className="eyebrow">IN THE COLLECTION · {movie.year}</p>
        <h2 id="dialog-title">{movie.title}</h2>
        <p className="dialog-byline">Directed by {movie.director}</p>
        <div className="dialog-genres">
          {(movie.genres ?? []).map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>
        <p className="dialog-synopsis">{movie.synopsis}</p>
        <div className="dialog-footer">
          <span>
            <strong>★ {formatRating(movie.averageRating)}</strong> ·{' '}
            {movie.reviewCount} reviews
          </span>
          {movie.runtimeMinutes && <span>{movie.runtimeMinutes} min</span>}
        </div>
        <section className="review-section">
          <div className="review-heading">
            <div>
              <p className="eyebrow">FROM THE COMMUNITY</p>
              <h3>Reviews</h3>
            </div>
            {user && (
              <button
                className="secondary-button"
                onClick={() => onReview(ownReview ?? null)}
                type="button"
              >
                {ownReview ? 'Edit your review' : 'Write a review'}
              </button>
            )}
          </div>
          {!user && (
            <p className="muted-copy">
              Sign in to rate this film and leave a review.
            </p>
          )}
          {reviewLoading ? (
            <p className="muted-copy">Loading reviews…</p>
          ) : reviews.length === 0 ? (
            <p className="muted-copy">
              No reviews yet. This film is waiting for its first note.
            </p>
          ) : (
            <div className="review-list">
              {reviews.map((review) => (
                <article className="review-item" key={review.id}>
                  <div className="review-item-top">
                    <button
                      className="review-author"
                      onClick={() => onOpenUser(review.userId)}
                      type="button"
                    >
                      Member #{review.userId}
                    </button>
                    <span className="review-rating">
                      ★ {formatRating(review.rating)}
                    </span>
                    {review.watchedOn && (
                      <span className="review-date">
                        Watched {review.watchedOn}
                      </span>
                    )}
                  </div>
                  {review.text && (
                    <button
                      className="review-text-button"
                      type="button"
                      onClick={() => onOpenReview(review.id)}
                    >
                      {review.text}
                    </button>
                  )}
                  <div className="review-actions">
                    <button
                      type="button"
                      onClick={() => onOpenReview(review.id)}
                    >
                      Review details
                    </button>
                    {user?.id === review.userId && (
                      <button
                        type="button"
                        onClick={() => onEditReview(review)}
                      >
                        Edit
                      </button>
                    )}
                    {(user?.id === review.userId || isAdmin) && (
                      <button
                        type="button"
                        onClick={() => onDeleteReview(review)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </section>
    </div>
  );
}

function App() {
  const [movies, setMovies] = useState([]);
  const [loadingMovies, setLoadingMovies] = useState(true);
  const [movieError, setMovieError] = useState('');
  const [search, setSearch] = useState('');
  const [genre, setGenre] = useState('All genres');
  const [view, setView] = useState('discover');
  const [token, setToken] = useState(() =>
    sessionStorage.getItem('filmlog-token')
  );
  const [user, setUser] = useState(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [selectedMovie, setSelectedMovie] = useState(null);
  const [detailReviews, setDetailReviews] = useState([]);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewEditor, setReviewEditor] = useState(undefined);
  const [movieEditor, setMovieEditor] = useState(undefined);
  const [listEditor, setListEditor] = useState(undefined);
  const [detailRefresh, setDetailRefresh] = useState(0);
  const [refreshMovies, setRefreshMovies] = useState(0);
  const [message, setMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [lists, setLists] = useState([]);
  const [listsLoading, setListsLoading] = useState(false);
  const [selectedList, setSelectedList] = useState(null);
  const [listMovieId, setListMovieId] = useState('');
  const [profile, setProfile] = useState(null);
  const [profileReviews, setProfileReviews] = useState([]);
  const [profileLists, setProfileLists] = useState([]);
  const [profileLoading, setProfileLoading] = useState(false);
  const [reviewDetail, setReviewDetail] = useState(null);
  const authenticatedUserId = user?.id;
  const selectedMovieId = selectedMovie?.id;

  const loadMovies = useCallback(async () => {
    try {
      const result = await api.movies();
      setMovies(result.data);
      setMovieError('');
    } catch (error) {
      setMovieError(error.message);
    } finally {
      setLoadingMovies(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) loadMovies();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadMovies, refreshMovies]);

  useEffect(() => {
    let active = true;
    if (!token)
      return () => {
        active = false;
      };
    api
      .me()
      .then((currentUser) => {
        if (active) setUser(currentUser);
      })
      .catch(() => {
        if (active) {
          sessionStorage.removeItem('filmlog-token');
          setToken(null);
          setUser(null);
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    function expireSession() {
      setToken(null);
      setUser(null);
      setMessage('');
      setActionError('Your session expired. Please sign in again.');
    }
    window.addEventListener('filmlog:session-expired', expireSession);
    return () =>
      window.removeEventListener('filmlog:session-expired', expireSession);
  }, []);

  useEffect(() => {
    if (!selectedMovieId) return undefined;
    let active = true;
    async function loadMovieDetails() {
      setReviewLoading(true);
      try {
        const [movie, result] = await Promise.all([
          api.movie(selectedMovieId),
          api.movieReviews(selectedMovieId),
        ]);
        if (active) {
          setSelectedMovie(movie);
          setDetailReviews(result.data);
        }
      } catch (error) {
        if (active) setActionError(error.message);
      } finally {
        if (active) setReviewLoading(false);
      }
    }
    loadMovieDetails();
    return () => {
      active = false;
    };
  }, [selectedMovieId, detailRefresh]);

  useEffect(() => {
    if (view !== 'lists') return undefined;
    let active = true;
    async function loadLists() {
      setListsLoading(true);
      const requests = [api.lists()];
      if (authenticatedUserId)
        requests.push(api.userLists(authenticatedUserId));
      try {
        const [publicResult, ownResult] = await Promise.all(requests);
        if (active) {
          const all = [...(ownResult?.data ?? []), ...publicResult.data];
          setLists([...new Map(all.map((list) => [list.id, list])).values()]);
        }
      } catch (error) {
        if (active) setActionError(error.message);
      } finally {
        if (active) setListsLoading(false);
      }
    }
    loadLists();
    return () => {
      active = false;
    };
  }, [view, authenticatedUserId, refreshMovies]);

  useEffect(() => {
    if (view !== 'profile' || !authenticatedUserId) return undefined;
    let active = true;
    async function loadProfile() {
      setProfileLoading(true);
      try {
        const [me, reviews, userLists] = await Promise.all([
          api.me(),
          api.userReviews(authenticatedUserId),
          api.userLists(authenticatedUserId),
        ]);
        if (active) {
          setUser(me);
          setProfileReviews(reviews.data);
          setProfileLists(userLists.data);
        }
      } catch (error) {
        if (active) setActionError(error.message);
      } finally {
        if (active) setProfileLoading(false);
      }
    }
    loadProfile();
    return () => {
      active = false;
    };
  }, [view, authenticatedUserId, refreshMovies]);

  const genres = useMemo(
    () => [...new Set(movies.flatMap((movie) => movie.genres ?? []))].sort(),
    [movies]
  );

  const visibleMovies = useMemo(() => {
    const query = search.trim().toLowerCase();
    let result = movies.filter((movie) => {
      const matchesSearch =
        !query ||
        [movie.title, movie.director, ...(movie.genres ?? [])]
          .join(' ')
          .toLowerCase()
          .includes(query);
      const matchesGenre =
        genre === 'All genres' || movie.genres?.includes(genre);
      return matchesSearch && matchesGenre;
    });
    if (view === 'top-rated')
      result = [...result].sort(
        (a, b) => (b.averageRating ?? -1) - (a.averageRating ?? -1)
      );
    return result;
  }, [genre, movies, search, view]);

  function notifySuccess(text) {
    setActionError('');
    setMessage(text);
    window.setTimeout(() => setMessage(''), 3500);
  }

  function logout() {
    sessionStorage.removeItem('filmlog-token');
    setToken(null);
    setUser(null);
    setView('discover');
    setSelectedList(null);
    notifySuccess('You have signed out.');
  }

  async function login(credentials) {
    const result = await api.login(credentials);
    sessionStorage.setItem('filmlog-token', result.token);
    setToken(result.token);
    const currentUser = await api.me();
    setUser(currentUser);
    notifySuccess(`Welcome back, ${currentUser.username}.`);
  }

  async function register(credentials) {
    await api.register(credentials);
  }

  async function openMovie(movie) {
    setActionError('');
    try {
      const fullMovie = await api.movie(movie.id);
      setSelectedMovie(fullMovie);
    } catch (error) {
      setActionError(error.message);
    }
  }

  async function openList(list) {
    setActionError('');
    try {
      const result = await api.list(list.id);
      setSelectedList(result);
    } catch (error) {
      setActionError(error.message);
    }
  }

  async function openPublicProfile(userId) {
    setActionError('');
    setSelectedMovie(null);
    setProfileLoading(true);
    try {
      const [publicUser, reviews, userLists] = await Promise.all([
        api.user(userId),
        api.userReviews(userId),
        api.userLists(userId),
      ]);
      setProfile(publicUser);
      setProfileReviews(reviews.data);
      setProfileLists(userLists.data);
      setView('public-profile');
    } catch (error) {
      setActionError(error.message);
    } finally {
      setProfileLoading(false);
    }
  }

  async function openReview(reviewId) {
    try {
      setReviewDetail(await api.review(reviewId));
    } catch (error) {
      setActionError(error.message);
    }
  }

  async function saveReview(body) {
    if (!selectedMovie) return;
    if (reviewEditor) await api.updateReview(reviewEditor.id, body);
    else await api.createReview(selectedMovie.id, body);
    setReviewEditor(undefined);
    setDetailRefresh((value) => value + 1);
    setRefreshMovies((value) => value + 1);
    notifySuccess(
      reviewEditor ? 'Your review was updated.' : 'Your review was published.'
    );
  }

  async function deleteReview(review) {
    if (!window.confirm('Delete this review? This cannot be undone.')) return;
    try {
      await api.deleteReview(review.id);
      setDetailRefresh((value) => value + 1);
      setRefreshMovies((value) => value + 1);
      notifySuccess('Review deleted.');
    } catch (error) {
      setActionError(error.message);
    }
  }

  async function saveMovie(body) {
    if (movieEditor) await api.updateMovie(movieEditor.id, body);
    else await api.createMovie(body);
    setLoadingMovies(true);
    setRefreshMovies((value) => value + 1);
    notifySuccess(
      movieEditor ? 'Movie updated.' : 'Movie added to the catalog.'
    );
  }

  async function deleteMovie(movie) {
    if (
      !window.confirm(
        `Delete "${movie.title}" and its reviews? This cannot be undone.`
      )
    )
      return;
    try {
      await api.deleteMovie(movie.id);
      setLoadingMovies(true);
      setRefreshMovies((value) => value + 1);
      if (selectedMovie?.id === movie.id) setSelectedMovie(null);
      notifySuccess('Movie deleted.');
    } catch (error) {
      setActionError(error.message);
    }
  }

  async function saveList(body) {
    if (listEditor) await api.updateList(listEditor.id, body);
    else await api.createList(body);
    setRefreshMovies((value) => value + 1);
    notifySuccess(listEditor ? 'List updated.' : 'List created.');
  }

  async function deleteList(list) {
    if (!window.confirm(`Delete the list "${list.name}"?`)) return;
    try {
      await api.deleteList(list.id);
      setSelectedList(null);
      setRefreshMovies((value) => value + 1);
      notifySuccess('List deleted.');
    } catch (error) {
      setActionError(error.message);
    }
  }

  async function addMovieToSelectedList(event) {
    event.preventDefault();
    if (!selectedList || !listMovieId) return;
    try {
      const updatedList = await api.addMovieToList(
        selectedList.id,
        Number(listMovieId)
      );
      setSelectedList(updatedList);
      setListMovieId('');
      setRefreshMovies((value) => value + 1);
      notifySuccess('Movie added to list.');
    } catch (error) {
      setActionError(error.message);
    }
  }

  async function removeMovieFromSelectedList(movie) {
    try {
      await api.removeMovieFromList(selectedList.id, movie.id);
      setSelectedList(await api.list(selectedList.id));
      notifySuccess('Movie removed from list.');
    } catch (error) {
      setActionError(error.message);
    }
  }

  async function updateProfile(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const body = {};
    for (const field of ['username', 'email']) {
      const value = form.get(field);
      if (value !== user[field]) body[field] = value;
    }
    const password = form.get('newPassword');
    if (password) {
      body.password = password;
      body.currentPassword = form.get('currentPassword');
    }
    if (Object.keys(body).length === 0) {
      setActionError('Change at least one profile field before saving.');
      return;
    }
    try {
      setUser(await api.updateMe(body));
      formElement.reset();
      notifySuccess('Your account details were updated.');
    } catch (error) {
      setActionError(error.message);
    }
  }

  async function deleteAccount(event) {
    event.preventDefault();
    if (
      !window.confirm(
        'Delete your account and its reviews and lists? This cannot be undone.'
      )
    )
      return;
    const password = new FormData(event.currentTarget).get('deletePassword');
    try {
      await api.deleteMe(password);
      logout();
      notifySuccess('Your account has been deleted.');
    } catch (error) {
      setActionError(error.message);
    }
  }

  const ownList = selectedList && user?.id === selectedList.ownerId;
  const canDeleteList =
    ownList || (user?.role === 'admin' && selectedList?.isPublic);
  const pageTitle =
    view === 'top-rated' ? 'Audience favorites' : 'Browse films';

  return (
    <div className="app-shell">
      <header className="site-header">
        <a
          className="wordmark"
          href="#top"
          onClick={() => {
            setView('discover');
            setSelectedList(null);
          }}
          aria-label="FilmLog home"
        >
          <span className="wordmark-icon" aria-hidden="true">
            F
          </span>
          Film<span>Log</span>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          {[
            ['discover', 'Discover'],
            ['top-rated', 'Top rated'],
            ['lists', 'Lists'],
          ].map(([key, label]) => (
            <button
              className={view === key ? 'nav-link is-active' : 'nav-link'}
              key={key}
              onClick={() => {
                setView(key);
                setSelectedList(null);
                setActionError('');
              }}
              type="button"
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="account-nav">
          {user ? (
            <>
              {user.role === 'admin' && (
                <button
                  className="nav-link"
                  onClick={() => setView('admin')}
                  type="button"
                >
                  Admin
                </button>
              )}
              <button
                className={
                  view === 'profile' ? 'account-chip is-active' : 'account-chip'
                }
                onClick={() => {
                  setView('profile');
                  setProfile(user);
                }}
                type="button"
              >
                <span>{user.username[0]?.toUpperCase()}</span>
                {user.username}
              </button>
              <button className="signout-button" onClick={logout} type="button">
                Sign out
              </button>
            </>
          ) : (
            <button
              className="account-button"
              onClick={() => setAuthOpen(true)}
              type="button"
            >
              Sign in <span>↗</span>
            </button>
          )}
        </div>
      </header>

      <main id="top">
        {view === 'discover' || view === 'top-rated' ? (
          <>
            {view === 'discover' && (
              <section className="intro">
                <div className="intro-copy">
                  <p className="eyebrow">
                    <span /> THE FILMLOG COLLECTION
                  </p>
                  <h1>
                    Stories worth
                    <br />
                    staying for.
                  </h1>
                  <p className="intro-text">
                    Find your next favorite film, revisit a classic, and keep
                    track of the stories that stay with you.
                  </p>
                  <a className="browse-link" href="#collection">
                    Explore the collection <span aria-hidden="true">↓</span>
                  </a>
                </div>
                <div className="intro-art" aria-hidden="true">
                  <div className="art-orbit orbit-one" />
                  <div className="art-orbit orbit-two" />
                  <div className="art-sun" />
                  <div className="art-film film-back">
                    <span>F</span>
                  </div>
                  <div className="art-film film-front">
                    <span>F</span>
                  </div>
                  <div className="art-caption">
                    A little more
                    <br />
                    cinema, every day.
                  </div>
                </div>
                <div className="intro-index">
                  <span>01</span> / 03
                </div>
              </section>
            )}
            <section className="collection" id="collection">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">A GOOD PLACE TO START</p>
                  <h2>{pageTitle}</h2>
                </div>
                <p className="collection-count">
                  {loadingMovies
                    ? 'Loading films…'
                    : `${visibleMovies.length} films`}
                </p>
              </div>
              <div className="toolbar">
                <label className="search-box">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="10.8" cy="10.8" r="6.8" />
                    <path d="m16 16 4.5 4.5" />
                  </svg>
                  <span className="visually-hidden">Search films</span>
                  <input
                    type="search"
                    placeholder="Search title, director, or genre"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                  <kbd>/</kbd>
                </label>
                <label className="genre-select">
                  <span className="visually-hidden">Filter by genre</span>
                  <select
                    value={genre}
                    onChange={(event) => setGenre(event.target.value)}
                  >
                    <option>All genres</option>
                    {genres.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                  <span className="select-chevron" aria-hidden="true">
                    ⌄
                  </span>
                </label>
                {user?.role === 'admin' && (
                  <button
                    className="primary-button add-movie-button"
                    onClick={() => setMovieEditor(null)}
                    type="button"
                  >
                    ＋ Add movie
                  </button>
                )}
              </div>
              <ErrorMessage>{movieError}</ErrorMessage>
              <ErrorMessage>{actionError}</ErrorMessage>
              {message && (
                <p className="form-success" role="status">
                  {message}
                </p>
              )}
              {loadingMovies ? (
                <div className="loading-state" role="status">
                  Finding a good film for you…
                </div>
              ) : movieError ? (
                <div className="notice notice--error">
                  <p>
                    <strong>Couldn’t load the collection.</strong> {movieError}
                  </p>
                  <p>Make sure the API and database are running.</p>
                  <button
                    className="text-button"
                    onClick={() => {
                      setLoadingMovies(true);
                      loadMovies();
                    }}
                    type="button"
                  >
                    Try again
                  </button>
                </div>
              ) : visibleMovies.length === 0 ? (
                <div className="empty-state">
                  <span className="empty-mark" aria-hidden="true">
                    ✳
                  </span>
                  <h3>No films found.</h3>
                  <p>Try another search or choose a different genre.</p>
                  {(search || genre !== 'All genres') && (
                    <button
                      className="text-button"
                      onClick={() => {
                        setSearch('');
                        setGenre('All genres');
                      }}
                      type="button"
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              ) : (
                <div className="movie-grid">
                  {visibleMovies.map((movie, index) => (
                    <MovieCard
                      key={movie.id}
                      movie={movie}
                      index={index}
                      isAdmin={user?.role === 'admin'}
                      onOpen={() => openMovie(movie)}
                      onEdit={() => setMovieEditor(movie)}
                      onDelete={() => deleteMovie(movie)}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        ) : view === 'lists' ? (
          <section className="page-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">CURATED BY FILM LOVERS</p>
                <h2>Film lists</h2>
              </div>
              {user && (
                <button
                  className="primary-button"
                  onClick={() => setListEditor(null)}
                  type="button"
                >
                  ＋ Create list
                </button>
              )}
            </div>
            <p className="page-intro">
              Collections for every mood, director, and late-night double
              feature.
            </p>
            <ErrorMessage>{actionError}</ErrorMessage>
            {message && (
              <p className="form-success" role="status">
                {message}
              </p>
            )}
            {listsLoading ? (
              <div className="loading-state">Finding the lists…</div>
            ) : lists.length ? (
              <div className="list-grid">
                {lists.map((list, index) => (
                  <button
                    className={`list-card list-card--${index % 4}`}
                    key={list.id}
                    onClick={() => openList(list)}
                    type="button"
                  >
                    <span className="list-card-index">
                      COLLECTION Nº {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="list-card-mark" aria-hidden="true">
                      ✳
                    </span>
                    <strong>{list.name}</strong>
                    <span>
                      {list.description || 'A personal collection of films.'}
                    </span>
                    <small>
                      {list.isPublic ? 'PUBLIC' : 'PRIVATE'} · LIST #{list.id}
                    </small>
                  </button>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <h3>No public lists yet.</h3>
                <p>Sign in to make the first collection.</p>
                {!user && (
                  <button
                    className="text-button"
                    onClick={() => setAuthOpen(true)}
                    type="button"
                  >
                    Sign in
                  </button>
                )}
              </div>
            )}
          </section>
        ) : view === 'profile' && user ? (
          <section className="page-section profile-page">
            <div className="section-heading">
              <div>
                <p className="eyebrow">YOUR FILMLOG ACCOUNT</p>
                <h2>Hello, {user.username}.</h2>
              </div>
              <span className="role-badge">{user.role}</span>
            </div>
            <ErrorMessage>{actionError}</ErrorMessage>
            {message && (
              <p className="form-success" role="status">
                {message}
              </p>
            )}
            {profileLoading ? (
              <div className="loading-state">Loading your journal…</div>
            ) : (
              <>
                <div className="profile-columns">
                  <section className="profile-panel">
                    <p className="eyebrow">ACCOUNT DETAILS</p>
                    <form className="stack-form" onSubmit={updateProfile}>
                      <label>
                        Username
                        <input
                          name="username"
                          minLength="3"
                          maxLength="30"
                          defaultValue={user.username}
                          required
                        />
                      </label>
                      <label>
                        Email
                        <input
                          name="email"
                          type="email"
                          defaultValue={user.email}
                          required
                        />
                      </label>
                      <label>
                        Current password{' '}
                        <span className="field-hint">
                          Required only to change password
                        </span>
                        <input
                          name="currentPassword"
                          type="password"
                          autoComplete="current-password"
                        />
                      </label>
                      <label>
                        New password{' '}
                        <span className="field-hint">
                          Leave blank to keep current password
                        </span>
                        <input
                          name="newPassword"
                          type="password"
                          minLength="8"
                          maxLength="72"
                          autoComplete="new-password"
                        />
                      </label>
                      <button className="primary-button" type="submit">
                        Save account
                      </button>
                    </form>
                  </section>
                  <section className="profile-panel profile-stats">
                    <p className="eyebrow">YOUR JOURNAL</p>
                    <div>
                      <strong>{profileReviews.length}</strong>
                      <span>reviews written</span>
                    </div>
                    <div>
                      <strong>{profileLists.length}</strong>
                      <span>lists curated</span>
                    </div>
                    <p>
                      Member since{' '}
                      {new Date(user.createdAt).toLocaleDateString()}
                    </p>
                  </section>
                </div>
                <div className="profile-columns profile-content-columns">
                  <section className="profile-panel">
                    <div className="review-heading">
                      <div>
                        <p className="eyebrow">YOUR NOTES</p>
                        <h3>Your reviews</h3>
                      </div>
                    </div>
                    {profileReviews.length ? (
                      <div className="compact-review-list">
                        {profileReviews.map((review) => {
                          const movie = movies.find(
                            (item) => item.id === review.movieId
                          );
                          return (
                            <article className="compact-review" key={review.id}>
                              <span className="review-rating">
                                ★ {formatRating(review.rating)}
                              </span>
                              <strong>
                                {movie?.title ?? `Movie #${review.movieId}`}
                              </strong>
                              <p>{review.text || 'No written note.'}</p>
                              <div className="review-actions">
                                <button
                                  onClick={() => openReview(review.id)}
                                  type="button"
                                >
                                  Review details
                                </button>
                                <button
                                  onClick={() => {
                                    api
                                      .review(review.id)
                                      .then((fullReview) => {
                                        setReviewEditor(fullReview);
                                        setSelectedMovie(
                                          movies.find(
                                            (item) =>
                                              item.id === fullReview.movieId
                                          ) ?? null
                                        );
                                      })
                                      .catch((error) =>
                                        setActionError(error.message)
                                      );
                                  }}
                                  type="button"
                                >
                                  Edit
                                </button>
                                <button
                                  onClick={() => deleteReview(review)}
                                  type="button"
                                >
                                  Delete
                                </button>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="muted-copy">
                        Your reviews will appear here.
                      </p>
                    )}
                  </section>
                  <section className="profile-panel">
                    <div className="review-heading">
                      <div>
                        <p className="eyebrow">YOUR COLLECTIONS</p>
                        <h3>Your lists</h3>
                      </div>
                      <button
                        className="secondary-button"
                        onClick={() => setListEditor(null)}
                        type="button"
                      >
                        ＋ New list
                      </button>
                    </div>
                    {profileLists.length ? (
                      <div className="compact-list">
                        {profileLists.map((list) => (
                          <button
                            key={list.id}
                            onClick={() => openList(list)}
                            type="button"
                          >
                            <span>{list.isPublic ? '◉' : '◌'}</span>
                            {list.name}
                            <small>#{list.id}</small>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="muted-copy">
                        You haven’t created any lists yet.
                      </p>
                    )}
                  </section>
                </div>
                <form className="delete-account-form" onSubmit={deleteAccount}>
                  <div>
                    <p className="eyebrow">LEAVING FILMLOG?</p>
                    <p>
                      Deleting your account also removes your reviews and lists.
                    </p>
                  </div>
                  <label className="delete-password">
                    Confirm password
                    <input
                      name="deletePassword"
                      type="password"
                      autoComplete="current-password"
                      required
                    />
                  </label>
                  <button className="danger-button" type="submit">
                    Delete account
                  </button>
                </form>
              </>
            )}
          </section>
        ) : view === 'public-profile' ? (
          <section className="page-section">
            <button
              className="back-link"
              onClick={() => setView('discover')}
              type="button"
            >
              ← Back to films
            </button>
            {profileLoading ? (
              <div className="loading-state">Loading profile…</div>
            ) : profile ? (
              <>
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">FILMLOG MEMBER</p>
                    <h2>{profile.username}</h2>
                  </div>
                </div>
                <p className="muted-copy">
                  Member since{' '}
                  {new Date(profile.createdAt).toLocaleDateString()}
                </p>
                <div className="profile-columns profile-content-columns">
                  <section className="profile-panel">
                    <p className="eyebrow">PUBLIC REVIEWS</p>
                    <h3>Film notes</h3>
                    {profileReviews.length ? (
                      profileReviews.map((review) => (
                        <article className="compact-review" key={review.id}>
                          <span className="review-rating">
                            ★ {formatRating(review.rating)}
                          </span>
                          <strong>
                            {movies.find((item) => item.id === review.movieId)
                              ?.title ?? `Movie #${review.movieId}`}
                          </strong>
                          <p>{review.text || 'No written note.'}</p>
                          <button
                            className="review-action-link"
                            onClick={() => openReview(review.id)}
                            type="button"
                          >
                            View review details
                          </button>
                        </article>
                      ))
                    ) : (
                      <p className="muted-copy">No public reviews yet.</p>
                    )}
                  </section>
                  <section className="profile-panel">
                    <p className="eyebrow">PUBLIC LISTS</p>
                    <h3>Collections</h3>
                    {profileLists
                      .filter((list) => list.isPublic)
                      .map((list) => (
                        <button
                          className="profile-list-link"
                          key={list.id}
                          onClick={() => openList(list)}
                          type="button"
                        >
                          {list.name} →
                        </button>
                      ))}
                  </section>
                </div>
              </>
            ) : (
              <ErrorMessage>{actionError}</ErrorMessage>
            )}
          </section>
        ) : view === 'admin' && user?.role === 'admin' ? (
          <section className="page-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">CATALOG MANAGEMENT</p>
                <h2>Admin studio</h2>
              </div>
              <button
                className="primary-button"
                onClick={() => setMovieEditor(null)}
                type="button"
              >
                ＋ Add movie
              </button>
            </div>
            <p className="page-intro">
              Add, update, and remove films in the shared catalog. Removing a
              movie also removes its reviews and list entries.
            </p>
            <ErrorMessage>{actionError}</ErrorMessage>
            <div className="admin-table">
              <div className="admin-table-head">
                <span>Film</span>
                <span>Year</span>
                <span>Rating</span>
                <span>Actions</span>
              </div>
              {movies.map((movie) => (
                <div className="admin-table-row" key={movie.id}>
                  <span>
                    <strong>{movie.title}</strong>
                    <small>{movie.director}</small>
                  </span>
                  <span>{movie.year}</span>
                  <span>★ {formatRating(movie.averageRating)}</span>
                  <span>
                    <button onClick={() => setMovieEditor(movie)} type="button">
                      Edit
                    </button>
                    <button
                      className="danger-text"
                      onClick={() => deleteMovie(movie)}
                      type="button"
                    >
                      Delete
                    </button>
                  </span>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <section className="page-section">
            <button
              className="back-link"
              onClick={() => {
                setView('discover');
                setSelectedList(null);
              }}
              type="button"
            >
              ← Back
            </button>
            <div className="loading-state">Sign in to view this page.</div>
          </section>
        )}

        <section className="closing-note">
          <span className="closing-star" aria-hidden="true">
            ✳
          </span>
          <p>Every film leaves a little something behind.</p>
          <span className="closing-caption">KEEP WATCHING</span>
        </section>
      </main>

      <footer className="site-footer">
        <a className="wordmark wordmark--small" href="#top">
          <span className="wordmark-icon" aria-hidden="true">
            F
          </span>
          Film<span>Log</span>
        </a>
        <span>A home for the films you love.</span>
        <a className="footer-top" href="#top">
          BACK TO TOP ↑
        </a>
      </footer>

      {authOpen && (
        <AuthDialog
          onClose={() => setAuthOpen(false)}
          onLogin={login}
          onRegister={register}
        />
      )}
      {movieEditor !== undefined && user?.role === 'admin' && (
        <MovieEditor
          movie={movieEditor}
          onClose={() => setMovieEditor(undefined)}
          onSave={saveMovie}
        />
      )}
      {reviewEditor !== undefined && selectedMovie && user && (
        <ReviewEditor
          review={reviewEditor}
          movieTitle={selectedMovie.title}
          onClose={() => setReviewEditor(undefined)}
          onSave={saveReview}
        />
      )}
      {listEditor !== undefined && user && (
        <ListEditor
          list={listEditor}
          onClose={() => setListEditor(undefined)}
          onSave={saveList}
        />
      )}
      {selectedMovie && (
        <MovieDetails
          movie={selectedMovie}
          reviews={detailReviews}
          reviewLoading={reviewLoading}
          user={user}
          isAdmin={user?.role === 'admin'}
          onClose={() => setSelectedMovie(null)}
          onReview={(review) => setReviewEditor(review)}
          onEditReview={(review) => setReviewEditor(review)}
          onDeleteReview={deleteReview}
          onOpenUser={openPublicProfile}
          onOpenReview={openReview}
        />
      )}

      {selectedList && (
        <div
          className="dialog-backdrop"
          onMouseDown={(event) =>
            event.target === event.currentTarget && setSelectedList(null)
          }
        >
          <section
            className="movie-dialog list-detail-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="list-detail-title"
          >
            <button
              className="dialog-close"
              onClick={() => setSelectedList(null)}
              type="button"
              aria-label="Close"
            >
              ×
            </button>
            <p className="eyebrow">
              {selectedList.isPublic
                ? 'PUBLIC COLLECTION'
                : 'PRIVATE COLLECTION'}{' '}
              · #{selectedList.id}
            </p>
            <h2 id="list-detail-title">{selectedList.name}</h2>
            <p className="dialog-byline">
              {selectedList.description || 'A personal collection of films.'}
            </p>
            {(ownList || canDeleteList) && (
              <div className="list-owner-actions">
                {ownList && (
                  <button
                    className="secondary-button"
                    onClick={() => setListEditor(selectedList)}
                    type="button"
                  >
                    Edit list
                  </button>
                )}
                {canDeleteList && (
                  <button
                    className="danger-button"
                    onClick={() => deleteList(selectedList)}
                    type="button"
                  >
                    Delete list
                  </button>
                )}
              </div>
            )}
            <h3 className="list-movies-heading">Films in this list</h3>
            {selectedList.movies?.length ? (
              <div className="list-movie-list">
                {selectedList.movies.map((movie) => (
                  <div className="list-movie-row" key={movie.id}>
                    <button
                      onClick={() => {
                        setSelectedList(null);
                        openMovie(movie);
                      }}
                      type="button"
                    >
                      <strong>{movie.title}</strong>
                      <span>
                        {movie.year} · {movie.director}
                      </span>
                    </button>
                    {ownList && (
                      <button
                        className="remove-list-movie"
                        onClick={() => removeMovieFromSelectedList(movie)}
                        type="button"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted-copy">
                This list is waiting for its first film.
              </p>
            )}
            {ownList && (
              <form
                className="add-list-movie"
                onSubmit={addMovieToSelectedList}
              >
                <label>
                  <span className="visually-hidden">Select a movie to add</span>
                  <select
                    value={listMovieId}
                    required
                    onChange={(event) => setListMovieId(event.target.value)}
                  >
                    <option value="">Choose a movie…</option>
                    {movies
                      .filter(
                        (movie) =>
                          !selectedList.movies?.some(
                            (item) => item.id === movie.id
                          )
                      )
                      .map((movie) => (
                        <option value={movie.id} key={movie.id}>
                          {movie.title}
                        </option>
                      ))}
                  </select>
                </label>
                <button
                  className="primary-button"
                  disabled={!listMovieId}
                  type="submit"
                >
                  Add film
                </button>
              </form>
            )}
          </section>
        </div>
      )}

      {reviewDetail && (
        <div
          className="dialog-backdrop"
          onMouseDown={(event) =>
            event.target === event.currentTarget && setReviewDetail(null)
          }
        >
          <section
            className="form-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="review-detail-title"
          >
            <button
              className="dialog-close"
              onClick={() => setReviewDetail(null)}
              type="button"
              aria-label="Close"
            >
              ×
            </button>
            <p className="eyebrow">REVIEW #{reviewDetail.id}</p>
            <h2 id="review-detail-title">
              A note on{' '}
              {movies.find((movie) => movie.id === reviewDetail.movieId)
                ?.title ?? 'a film'}
            </h2>
            <p className="review-rating">
              ★ {formatRating(reviewDetail.rating)} · Member #
              {reviewDetail.userId}
            </p>
            <p className="dialog-synopsis">
              {reviewDetail.text || 'No written note.'}
            </p>
            {reviewDetail.watchedOn && (
              <p className="muted-copy">Watched on {reviewDetail.watchedOn}</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default App;
