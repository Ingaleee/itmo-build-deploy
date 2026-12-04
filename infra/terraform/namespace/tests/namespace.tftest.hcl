mock_provider "kubernetes" {}
run "isolated_namespace" {
  command = plan
  variables {
    kube_context = "kind-itmo-build-deploy"
  }
  assert {
    condition     = kubernetes_namespace_v1.mesh.metadata[0].name == "itmo-build-deploy"
    error_message = "The namespace must remain isolated."
  }
  assert {
    condition     = kubernetes_resource_quota_v1.mesh.spec[0].hard["services.loadbalancers"] == "0"
    error_message = "This local scope must not create paid public load balancers."
  }
  assert {
    # Twelve steady-state containers plus a migration, four Helm surges and a
    # gateway surge must fit without stopping monitoring to admit an upgrade.
    condition = (
      tonumber(kubernetes_resource_quota_v1.mesh.spec[0].hard["limits.cpu"]) >= 12 + 1 + 4 + 1 &&
      tonumber(kubernetes_resource_quota_v1.mesh.spec[0].hard["pods"]) >= 12 + 1 + 4 + 1
    )
    error_message = "The quota must admit migration and rolling surges alongside the running application and monitoring."
  }
}
