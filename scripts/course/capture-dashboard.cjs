// End-to-end test of ONLY the local coursework Dashboard in a fresh headless
// browser profile. No existing browser, user account or trust store is changed.
const { createRequire } = require("node:module");
const path = require("node:path");
const fs = require("node:fs");
const https = require("node:https");
const { X509Certificate } = require("node:crypto");
const { spawn, execFileSync } = require("node:child_process");
const root = path.resolve(__dirname, "../..");
const courseRequire = createRequire(path.join(root, "package.json"));
const { chromium } = courseRequire("@playwright/test");
const assert = require("node:assert/strict");
process.chdir(root);
const kube = ".cache/tools/kubectl/kubectl.exe";
const args = [
  "--kubeconfig",
  ".cache/course/kubernetes-two-vm/kubeconfig.local",
  "--context",
  "itmo-build-deploy-two-vm",
  "-n",
  "itmo-build-deploy-dashboard",
];
const base = "https://127.0.0.1:3473";
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let forward, browser;
(async () => {
  const certificates = JSON.parse(
    execFileSync(kube, [...args, "get", "secret", "kubernetes-dashboard-certs", "-o", "json"], {
      encoding: "utf8",
      timeout: 120000,
    }),
  );
  let certificateSource = "kubernetes-secret";
  let fingerprints = Object.values(certificates.data || {}).flatMap((value) => {
    const decoded = Buffer.from(value, "base64").toString();
    const blocks =
      decoded.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) || [];
    return blocks.map((pem) => new X509Certificate(pem).fingerprint256);
  });
  if (!fingerprints.length) {
    const pods = JSON.parse(
      execFileSync(
        kube,
        [...args, "get", "pods", "-l", "k8s-app=kubernetes-dashboard", "-o", "json"],
        { encoding: "utf8", timeout: 120000 },
      ),
    ).items;
    assert.equal(pods.length, 1);
    const pod = pods[0];
    assert.equal(pod.spec.nodeName, "itmo-build-deploy-vm1");
    assert.match(pod.status.podIP, /^10\.42\.[0-9]+\.[0-9]+$/);
    assert.ok(pod.status.containerStatuses.every((item) => item.ready));
    const { guest } = await import("./vm-access.mjs");
    const pem = guest(
      "vm1",
      `test "$(hostname)" = itmo-build-deploy-vm1\ntimeout 30 openssl s_client -connect ${pod.status.podIP}:8443 -servername kubernetes-dashboard -showcerts < /dev/null 2>/dev/null | openssl x509 -outform PEM\n`,
      { timeout: 120000 },
    ).stdout;
    fingerprints = [new X509Certificate(pem).fingerprint256];
    certificateSource = "dashboard-pod-via-authenticated-guest-ssh";
  }
  assert.ok(fingerprints.length, "Dashboard serving certificate was not established");
  forward = spawn(
    kube,
    [...args, "port-forward", "service/kubernetes-dashboard", "3473:443", "--address=127.0.0.1"],
    { stdio: "ignore", windowsHide: true },
  );
  let tlsFingerprint;
  for (let attempt = 0; attempt < 90; attempt++) {
    try {
      tlsFingerprint = await new Promise((resolve, reject) => {
        const request = https.get(
          base,
          { rejectUnauthorized: false, timeout: 5000 },
          (response) => {
            const peer = response.socket.getPeerCertificate();
            response.resume();
            if (response.statusCode !== 200)
              return reject(Error("Dashboard HTTP " + response.statusCode));
            resolve(peer.fingerprint256);
          },
        );
        request.on("error", reject);
        request.on("timeout", () => request.destroy(Error("Dashboard warming up")));
      });
      assert.ok(fingerprints.includes(tlsFingerprint), "Refusing unexpected local TLS peer");
      break;
    } catch (error) {
      if (attempt === 89) throw error;
      await delay(1000);
    }
  }
  browser = await chromium.launch({ channel: "msedge", headless: true });
  // The development self-signed cert has already been pinned to the certificate
  // obtained through the authenticated Kubernetes/SSH channels above.
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    locale: "en-US",
    viewport: { width: 1440, height: 960 },
  });
  const page = await context.newPage();
  await page.goto(base, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.locator("#token").waitFor({ state: "visible", timeout: 240000 });
  const token = fs.readFileSync(".cache/course/kubernetes-two-vm/dashboard-token", "utf8").trim();
  assert.match(token, /^eyJ/);
  await page.locator("#token").fill(token);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((url) => !url.hash.startsWith("#/login"), { timeout: 240000 });
  console.log("Dashboard token login completed");
  const links = await page
    .locator("a[href]")
    .evaluateAll((elements) =>
      elements.map((a) => ({ text: a.textContent.trim(), href: a.getAttribute("href") })),
    );
  const nodeLink = links.find((item) => /#\/node(?:\?|$)/.test(item.href));
  if (!nodeLink) {
    console.log(JSON.stringify({ visible_navigation: links }));
    throw Error("Nodes navigation not found");
  }
  await page.goto(new URL(nodeLink.href, base).href, { waitUntil: "domcontentloaded" });
  for (const name of ["itmo-build-deploy-vm1", "itmo-build-deploy-vm2"]) {
    try {
      await page.getByText(name, { exact: true }).first().waitFor({ timeout: 240000 });
    } catch (error) {
      console.log(
        JSON.stringify({
          page: page.url(),
          visible_text: (await page.locator("body").innerText())
            .replaceAll(token, "[REDACTED]")
            .slice(0, 5000),
        }),
      );
      await page.screenshot({ path: ".cache/course/dashboard-nodes-debug.png", fullPage: true });
      throw error;
    }
  }
  await page.screenshot({
    path: "docs/course/screenshots/dashboard-two-nodes.png",
    fullPage: true,
  });
  const rsLink = links.find((item) => /#\/replicaset(?:\?|$)/.test(item.href));
  if (!rsLink) {
    console.log(JSON.stringify({ visible_navigation: links }));
    throw Error("ReplicaSets navigation not found");
  }
  const rsURL = new URL(rsLink.href.split("?")[0] + "?namespace=itmo-build-deploy-replicaset", base)
    .href;
  await page.goto(rsURL, { waitUntil: "domcontentloaded" });
  await page.getByText("nginx-replicaset", { exact: true }).first().waitFor({ timeout: 240000 });
  await page.screenshot({
    path: "docs/course/screenshots/dashboard-replicaset-five.png",
    fullPage: true,
  });
  const visibleText = await page.locator("body").innerText();
  assert.ok(!visibleText.includes(token));
  const { evidence } = await import("./common.mjs");
  await evidence("kubernetes-dashboard-ui", {
    environment: "Fresh headless Microsoft Edge test profile, isolated two-VM coursework cluster",
    base_url: base,
    tls_peer_certificate_pinned: true,
    certificate_source: certificateSource,
    tls_fingerprint256: tlsFingerprint,
    authenticated: true,
    both_nodes_visible: true,
    nginx_replicaset_visible: true,
    screenshots: ["dashboard-two-nodes.png", "dashboard-replicaset-five.png"],
    scope:
      "Actual token login and browser display of both node names and the training ReplicaSet. No persistent browser TLS exception or Windows trust-store change. ReplicaSet replica counts and recovery are separately established by runtime acceptance JSON.",
  });
  console.log(
    "PASS actual Dashboard token login, both node names and nginx ReplicaSet visible; screenshots saved without credentials.",
  );
})()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (browser) await browser.close();
    if (forward) forward.kill();
  });
