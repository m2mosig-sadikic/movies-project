const API_BASE = '/api/v1';

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest(path, { method = 'GET', body } = {}) {
  const headers = {};
  const token = sessionStorage.getItem('filmlog-token');

  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(path === '/health' ? path : `${API_BASE}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(
      'Could not reach FilmLog. Check that the backend is running and try again.',
      0,
      'NETWORK_ERROR'
    );
  }

  if (response.status === 204) return null;

  const payload = await response.json().catch(() => null);
  if (
    response.status === 401 &&
    token &&
    !path.startsWith('/auth/') &&
    payload?.error?.code === 'UNAUTHORIZED'
  ) {
    sessionStorage.removeItem('filmlog-token');
    window.dispatchEvent(new Event('filmlog:session-expired'));
  }

  if (!response.ok) {
    throw new ApiError(
      payload?.error?.message ?? `Request failed with HTTP ${response.status}.`,
      response.status,
      payload?.error?.code
    );
  }

  return payload;
}

export const api = {
  health: () => apiRequest('/health'),
  register: (body) => apiRequest('/auth/register', { method: 'POST', body }),
  login: (body) => apiRequest('/auth/login', { method: 'POST', body }),
  me: () => apiRequest('/users/me'),
  updateMe: (body) => apiRequest('/users/me', { method: 'PATCH', body }),
  deleteMe: (password) =>
    apiRequest('/users/me', { method: 'DELETE', body: { password } }),
  user: (id) => apiRequest(`/users/${id}`),
  userReviews: (id) => apiRequest(`/users/${id}/reviews?limit=100`),
  userLists: (id) => apiRequest(`/users/${id}/lists?limit=100`),
  movies: () => apiRequest('/movies?limit=100&sort=title&order=asc'),
  movie: (id) => apiRequest(`/movies/${id}`),
  createMovie: (body) => apiRequest('/movies', { method: 'POST', body }),
  updateMovie: (id, body) =>
    apiRequest(`/movies/${id}`, { method: 'PUT', body }),
  deleteMovie: (id) => apiRequest(`/movies/${id}`, { method: 'DELETE' }),
  movieReviews: (id) => apiRequest(`/movies/${id}/reviews?limit=100`),
  createReview: (movieId, body) =>
    apiRequest(`/movies/${movieId}/reviews`, { method: 'POST', body }),
  review: (id) => apiRequest(`/reviews/${id}`),
  updateReview: (id, body) =>
    apiRequest(`/reviews/${id}`, { method: 'PATCH', body }),
  deleteReview: (id) => apiRequest(`/reviews/${id}`, { method: 'DELETE' }),
  lists: () => apiRequest('/lists?limit=100'),
  list: (id) => apiRequest(`/lists/${id}`),
  createList: (body) => apiRequest('/lists', { method: 'POST', body }),
  updateList: (id, body) =>
    apiRequest(`/lists/${id}`, { method: 'PATCH', body }),
  deleteList: (id) => apiRequest(`/lists/${id}`, { method: 'DELETE' }),
  addMovieToList: (listId, movieId) =>
    apiRequest(`/lists/${listId}/movies/${movieId}`, { method: 'PUT' }),
  removeMovieFromList: (listId, movieId) =>
    apiRequest(`/lists/${listId}/movies/${movieId}`, { method: 'DELETE' }),
};
