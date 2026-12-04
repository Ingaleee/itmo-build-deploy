import assert from "node:assert/strict";

export function validateCompose(config) {
  assert.equal(config.name, "itmo-build-deploy-course");
  for (const name of ["api", "web", "db", "worker", "dispatcher", "gateway", "edge"]) {
    const service = config.services[name];
    assert.ok(service, `Missing course service ${name}`);
    for (const port of service.ports || []) {
      assert.match(port, /^127\.0\.0\.1:/, `${name}: publish only on the loopback interface`);
    }
    for (const mount of service.volumes || []) {
      assert.ok(!String(mount).includes("docker.sock"), `${name}: unexpected host Docker socket`);
    }
  }
  for (const component of ["api", "web", "postgres"]) {
    const name = component === "postgres" ? "db" : component;
    assert.ok(config.services[name].image.includes(`itmo-build-deploy-${component}:`));
  }
  assert.match(config.services.api.environment.DATABASE_URL, /@db:5432\//);
  assert.match(config.services.api.environment.SECRET_KEY_BASE, /^\$\{/);
  assert.ok(config.services.db.volumes.some((mount) => String(mount).startsWith("database:")));
  assert.ok(
    Object.hasOwn(config.volumes, "database") && Object.hasOwn(config.volumes, "private_files"),
  );
}

export function validateWorkflow(workflow) {
  assert.ok(workflow.on.pull_request !== undefined, "Course CI must run on pull requests");
  assert.ok(workflow.on.push.branches.includes("main"));
  assert.equal(workflow.permissions.contents, "read");
  assert.ok(workflow.jobs.backend.needs.includes("lint"));
  assert.ok(workflow.jobs.images.needs.includes("backend"));
  assert.ok(workflow.jobs.kubernetes.needs.includes("images"));
  assert.ok(workflow.jobs.kubernetes.needs.includes("ansible"));
  assert.ok(workflow.jobs.kubernetes.if.includes("refs/heads/main"));
  assert.ok(workflow.jobs.kubernetes["runs-on"].includes("itmo-build-deploy-deploy"));
  assert.ok(
    !workflow.jobs.kubernetes.steps.some((step) => step.run?.includes("k3d cluster delete")),
    "A persistent environment must survive CI completion",
  );
  const builds = workflow.jobs.images.steps.filter((step) =>
    step.uses?.startsWith("docker/build-push-action@"),
  );
  assert.equal(builds.length, 3);
  for (const build of builds) {
    assert.ok(
      build.with.tags.startsWith(
        "registry.gitlab.com/ingaleee/itmo-build-deploy/github/itmo-build-deploy-",
      ),
    );
    assert.ok(
      build.with.tags.includes("sha-${{ github.sha }}"),
      "Images require a full source SHA tag",
    );
    assert.equal(build.with["build-args"], "BUILD_REVISION=${{ github.sha }}");
    assert.ok(build.with.push.includes("!= 'pull_request'"));
    assert.equal(build.with.load, true, "CI acceptance must use the built runtime images");
    const deploymentImage = workflow.jobs.kubernetes.env[`COURSE_${build.id.toUpperCase()}_IMAGE`];
    const repository = deploymentImage.split("@")[0];
    assert.equal(
      repository,
      repository.toLowerCase(),
      "Registry repository names must be lowercase",
    );
    assert.ok(
      build.with.tags
        .split(/\r?\n/)
        .some((tag) => tag.trim() === `${repository}:sha-\${{ github.sha }}`),
      "Deployment must pull from a repository published by its build job",
    );
    assert.equal(deploymentImage, `${repository}@\${{ needs.images.outputs.${build.id} }}`);
  }
  assert.ok(workflow.jobs.images.steps.some((step) => step.run?.includes("accept-compose.mjs")));
}

export function validateRenderedChart(objects, { twoVM = false } = {}) {
  const byName = (kind, name) => objects.find((o) => o.kind === kind && o.metadata.name === name);
  for (const name of ["api", "web", "worker", "dispatcher"]) {
    const deployment = byName("Deployment", `mesh-${name}`);
    assert.ok(deployment, `Missing Helm deployment ${name}`);
    const pod = deployment.spec.template.spec;
    assert.equal(pod.automountServiceAccountToken, false);
    assert.equal(pod.securityContext.runAsNonRoot, true);
    assert.match(pod.containers[0].image, /@sha256:[a-f0-9]{64}$/);
    assert.equal(pod.containers[0].securityContext.readOnlyRootFilesystem, true);
    if (name !== "web") {
      assert.ok(pod.containers[0].envFrom.some((env) => env.secretRef?.name === "mesh-runtime"));
      assert.ok(pod.containers[0].envFrom.some((env) => env.configMapRef?.name === "mesh-runtime"));
    }
  }
  assert.ok(byName("Deployment", "mesh-api").spec.replicas >= 2);
  if (twoVM) {
    const deployment = byName("Deployment", "mesh-api");
    const pod = deployment.spec.template.spec;
    const placement = pod.topologySpreadConstraints?.find(
      (constraint) => constraint.topologyKey === "kubernetes.io/hostname",
    );
    assert.ok(placement, "API replicas require a hostname spread constraint");
    assert.equal(placement.whenUnsatisfiable, "DoNotSchedule");
    assert.equal(placement.maxSkew, 1);
    assert.deepEqual(
      placement.matchLabelKeys,
      ["pod-template-hash"],
      "API placement must use pod-template-hash to spread each rollout revision",
    );
    assert.deepEqual(placement.labelSelector.matchLabels, { app: "mesh", component: "api" });
    assert.deepEqual(deployment.spec.strategy.rollingUpdate, { maxSurge: 1, maxUnavailable: 0 });
    assert.equal(pod.securityContext.fsGroupChangePolicy, "OnRootMismatch");
    assert.ok(
      pod.containers[0].startupProbe.periodSeconds *
        pod.containers[0].startupProbe.failureThreshold >=
        1200,
    );
  }
  for (const name of ["api", "web"])
    assert.equal(byName("Service", `mesh-${name}`).spec.type, "ClusterIP");
  const ingress = byName("Ingress", "mesh");
  assert.equal(ingress.spec.ingressClassName, "traefik");
  assert.ok(ingress.spec.tls[0].secretName);
  const paths = ingress.spec.rules[0].http.paths;
  for (const route of ["/ready", "/api", "/"]) assert.ok(paths.some((p) => p.path === route));
  assert.ok(byName("Job", "mesh-migration-1"));
  assert.ok(byName("NetworkPolicy", "mesh"));
}
