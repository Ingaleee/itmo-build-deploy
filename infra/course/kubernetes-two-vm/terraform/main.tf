terraform {
  required_version = ">= 1.6, < 2.0"
  required_providers {
    docker = { source = "kreuzwerker/docker", version = "= 4.7.0" }
  }
}

provider "docker" { host = var.docker_host }

variable "docker_host" { default = "npipe:////./pipe/docker_engine" }
variable "runtime_path" {
  type = string
  validation {
    condition     = can(regex("/\\.cache/course/vms$", var.runtime_path))
    error_message = "Use the dedicated .cache/course/vms directory."
  }
}
variable "guest_memory_mib" {
  type    = number
  default = 2048
  validation {
    condition     = var.guest_memory_mib >= 2048 && var.guest_memory_mib <= 6144 && floor(var.guest_memory_mib) == var.guest_memory_mib
    error_message = "Guest RAM must be an integer between 2048 and 6144 MiB."
  }
}
variable "accelerator" {
  type    = string
  default = "tcg"
  validation {
    condition     = contains(["tcg", "kvm"], var.accelerator)
    error_message = "Use tcg or hardware-verified kvm."
  }
}

data "docker_image" "launcher" { name = "itmo-build-deploy-k8s-launcher:0.1.0" }

resource "docker_network" "cluster" {
  name = "itmo-build-deploy-k8s-vms"
  labels {
    label = "itmo.course"
    value = "build-deploy"
  }
}

# QEMU disks are external persistent files. Replacing a stopped launcher does
# not delete a guest, reset its identity or recreate its database.
resource "docker_container" "guest" {
  for_each = {
    vm1 = { cpus = 8, ports = { ssh = [3421, 22], registry = [35441, 5443], api = [3464, 6443], probe = [3460, 30080], https = [3443, 30443] } }
    vm2 = { cpus = 4, ports = { ssh = [3422, 22], registry = [35443, 5443] } }
  }
  name        = "itmo-build-deploy-k8s-${each.key}"
  hostname    = "itmo-build-deploy-${each.key}"
  image       = data.docker_image.launcher.id
  start       = false
  must_run    = false
  memory      = var.guest_memory_mib + 448
  memory_swap = var.guest_memory_mib + 960
  env = [
    "VM_NAME=${each.key}", "VM_MEMORY=${var.guest_memory_mib}",
    "VM_CPUS=${each.value.cpus}", "VM_CLUSTER_NETWORK=true",
    "VM_ACCELERATOR=${var.accelerator}"
  ]
  dynamic "devices" {
    for_each = var.accelerator == "kvm" ? ["/dev/kvm"] : []
    content {
      host_path      = devices.value
      container_path = devices.value
      permissions    = "rw"
    }
  }
  volumes {
    host_path      = var.runtime_path
    container_path = "/lab"
  }
  networks_advanced {
    name    = docker_network.cluster.name
    aliases = [each.key]
  }
  dynamic "ports" {
    for_each = each.value.ports
    content {
      ip       = "127.0.0.1"
      external = ports.value[0]
      internal = ports.value[1]
    }
  }
  labels {
    label = "itmo.course"
    value = "build-deploy"
  }
  labels {
    label = "itmo.owner"
    value = "terraform-two-vm"
  }
}

output "guests" {
  value = {
    for name, guest in docker_container.guest : name => {
      id          = guest.id
      hostname    = guest.hostname
      memory_mib  = var.guest_memory_mib
      accelerator = var.accelerator
    }
  }
}
