import assert from "node:assert/strict";
import { waitFor } from "./common.mjs";

export async function requestGitHubAPI({ method, endpoint, token, data }, fetcher = fetch) {
  const request = async () => {
    const response = await fetcher("https://api.github.com" + endpoint, {
      method,
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      body: data === undefined ? undefined : JSON.stringify(data),
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });

    if (method === "GET" && [500, 502, 503, 504].includes(response.status)) {
      await response.body?.cancel();
      throw Error(`GitHub GET ${endpoint}: transient HTTP ${response.status}`);
    }

    return response;
  };

  // Status polling is idempotent. Creating a JIT runner must never be repeated
  // when the server may have committed it before the response was lost.
  const response =
    method === "GET"
      ? await waitFor(request, `GitHub GET ${endpoint} is unavailable`, 3, 1000)
      : await request();
  assert.ok(response.ok, `GitHub ${method} ${endpoint}: HTTP ${response.status}`);

  return response.status === 204 ? null : response.json();
}
