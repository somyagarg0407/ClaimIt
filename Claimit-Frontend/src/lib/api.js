const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api";

/*
  Central API helper for ClaimIt.

  Keeping API requests in one place makes it easier to switch
  between the local backend and the production backend later.
*/
async function apiRequest(endpoint, options = {}) {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  let data = null;

  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const error = new Error(
      data?.message || "Something went wrong. Please try again."
    );

    error.status = response.status;
    error.data = data;

    throw error;
  }

  return data;
}

export { API_BASE_URL, apiRequest };