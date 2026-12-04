import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import { requestGitHubAPI } from "./ci-host-api.mjs";

async function withServer(statuses, check) {
  const received = [];
  const server = createServer((request, response) => {
    received.push(request.method);
    const status = statuses[Math.min(received.length - 1, statuses.length - 1)];
    if (status === 0) {
      request.socket.destroy();
      return;
    }
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify({ status: "completed", conclusion: "success" }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const address = server.address();
    const fetcher = (_url, options) => {
      return fetch(`http://127.0.0.1:${address.port}/test`, options);
    };
    await check(fetcher, received);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

test("status polling survives temporary GitHub 502 and 503 responses", async () => {
  await withServer([502, 503, 200], async (fetcher, received) => {
    const result = await requestGitHubAPI(
      {
        method: "GET",
        endpoint: "/repos/Ingaleee/itmo-build-deploy/actions/runs",
        token: "fixture",
      },
      fetcher,
    );

    assert.deepEqual(result, { status: "completed", conclusion: "success" });
    assert.deepEqual(received, ["GET", "GET", "GET"]);
  });
});

test("permanent authorization failures are not retried", async () => {
  await withServer([403], async (fetcher, received) => {
    await assert.rejects(
      requestGitHubAPI(
        { method: "GET", endpoint: "/repos/Ingaleee/itmo-build-deploy", token: "fixture" },
        fetcher,
      ),
      /HTTP 403/,
    );
    assert.deepEqual(received, ["GET"]);
  });
});

test("a safe status read recovers a reset connection before one JIT creation", async () => {
  await withServer([0, 200], async (fetcher, received) => {
    await requestGitHubAPI(
      { method: "GET", endpoint: "/repos/Ingaleee/itmo-build-deploy/actions/runs/123", token: "fixture" },
      fetcher,
    );
    await requestGitHubAPI(
      {
        method: "POST",
        endpoint: "/repos/Ingaleee/itmo-build-deploy/actions/runners/generate-jitconfig",
        token: "fixture",
        data: { name: "itmo-build-deploy-fixture" },
      },
      fetcher,
    );

    assert.deepEqual(received, ["GET", "GET", "POST"]);
  });
});

test("a failed JIT creation response cannot create a duplicate runner", async () => {
  await withServer([502, 200], async (fetcher, received) => {
    await assert.rejects(
      requestGitHubAPI(
        {
          method: "POST",
          endpoint: "/repos/Ingaleee/itmo-build-deploy/actions/runners/generate-jitconfig",
          token: "fixture",
          data: { name: "itmo-build-deploy-fixture" },
        },
        fetcher,
      ),
      /HTTP 502/,
    );
    assert.deepEqual(received, ["POST"]);
  });
});

test("persistent status-service failure exhausts the finite retry budget", async () => {
  await withServer([503], async (fetcher, received) => {
    await assert.rejects(
      requestGitHubAPI(
        {
          method: "GET",
          endpoint: "/repos/Ingaleee/itmo-build-deploy/actions/runs",
          token: "fixture",
        },
        fetcher,
      ),
      /transient HTTP 503/,
    );
    assert.deepEqual(received, ["GET", "GET", "GET"]);
  });
});
