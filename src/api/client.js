let csrfToken = "";

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiRequest(path, { method = "GET", body, headers = {} } = {}) {
  const requestHeaders = new Headers(headers);
  const normalizedMethod = method.toUpperCase();
  if (body !== undefined && !(body instanceof Blob)) {
    requestHeaders.set("Content-Type", "application/json");
  }

  if (normalizedMethod !== "GET" && normalizedMethod !== "HEAD") {
    await loadBootstrap();
    if (!csrfToken) {
      throw new ApiError("Your session expired. Refresh the page and try again.", 403);
    }
    requestHeaders.set("X-CSRF-Token", csrfToken);
  }

  const response = await fetch(path, {
    method: normalizedMethod,
    credentials: "same-origin",
    headers: requestHeaders,
    body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
  });
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await response.json() : null;

  if (data?.csrfToken) csrfToken = data.csrfToken;
  if (!response.ok) {
    throw new ApiError(data?.error || `The request failed (${response.status}).`, response.status);
  }
  if (!data && response.status !== 204) {
    throw new ApiError("The server returned an unexpected response.", response.status);
  }
  return data;
}

export async function loadBootstrap() {
  return apiRequest("/api/bootstrap");
}

export async function login(credentials) {
  return apiRequest("/api/auth/login", { method: "POST", body: credentials });
}

export async function signup(account) {
  return apiRequest("/api/auth/signup", { method: "POST", body: account });
}

export async function logout() {
  return apiRequest("/api/auth/logout", { method: "POST", body: {} });
}
