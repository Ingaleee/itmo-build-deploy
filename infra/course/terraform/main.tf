terraform {
  required_version = ">= 1.6, < 2.0"
  required_providers {
    docker = { source = "kreuzwerker/docker", version = "~> 3.6" }
  }
}
provider "docker" { host = var.docker_host }
variable "docker_host" { default = "npipe:////./pipe/docker_engine" }
variable "runtime_path" { type = string }
variable "launch_guests" { default = true }
resource "docker_network" "lab" { name = "itmo-build-deploy-vms" }
resource "docker_image" "qemu" {
  name         = "itmo-build-deploy-vm:0.1.0"
  keep_locally = true
}
# Each container launches a complete QEMU Ubuntu guest with its own kernel/disk.
# Terraform manages the hypervisor launchers, not a cloud account.
resource "docker_container" "vm" {
  for_each = {
    vm1 = { memory = 2048, ssh = 3421, registry = 35441, web = 3430 }
    vm2 = { memory = 1536, ssh = 3422, registry = 35443, web = 3432 }
  }
  name        = "itmo-build-deploy-${each.key}"
  hostname    = "itmo-build-deploy-${each.key}"
  image       = docker_image.qemu.image_id
  env         = ["VM_NAME=${each.key}", "VM_MEMORY=${each.value.memory}"]
  memory      = each.value.memory + 256
  memory_swap = 2 * (each.value.memory + 256)
  start       = var.launch_guests
  must_run    = var.launch_guests
  volumes {
    host_path      = var.runtime_path
    container_path = "/lab"
  }
  networks_advanced { name = docker_network.lab.name }
  ports {
    internal = 22
    external = each.value.ssh
    ip       = "127.0.0.1"
  }
  ports {
    internal = 5443
    external = each.value.registry
    ip       = "127.0.0.1"
  }
  ports {
    internal = 80
    external = each.value.web
    ip       = "127.0.0.1"
  }
  labels {
    label = "itmo.course"
    value = "build-deploy"
  }
  lifecycle { prevent_destroy = true }
}
output "ssh_ports" { value = { for k, v in docker_container.vm : k => v.ports[0].external } }
