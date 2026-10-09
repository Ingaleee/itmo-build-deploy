terraform {
  required_version = ">= 1.6, < 2.0"
  required_providers {
    yandex = { source = "yandex-cloud/yandex", version = "= 0.238.0" }
  }
}
# YC_TOKEN or YC_SERVICE_ACCOUNT_KEY_FILE is supplied outside Git.
provider "yandex" { zone = var.zone }
variable "enabled" {
  type    = bool
  default = false
}
variable "folder_id" {
  type    = string
  default = ""
}
variable "zone" { default = "ru-central1-d" }
variable "ssh_public_key" {
  type    = string
  default = ""
}
variable "ssh_cidr" {
  type    = string
  default = "127.0.0.1/32"
  validation {
    condition     = can(cidrhost(var.ssh_cidr, 0)) && var.ssh_cidr != "0.0.0.0/0"
    error_message = "Set a specific public client CIDR for SSH, not 0.0.0.0/0."
  }
}
data "yandex_compute_image" "ubuntu" {
  count  = var.enabled ? 1 : 0
  family = "ubuntu-2404-lts"
}
resource "yandex_vpc_network" "course" {
  count     = var.enabled ? 1 : 0
  folder_id = var.folder_id
  name      = "itmo-build-deploy-network"
}
resource "yandex_vpc_subnet" "course" {
  count          = var.enabled ? 1 : 0
  folder_id      = var.folder_id
  name           = "itmo-build-deploy-subnet"
  zone           = var.zone
  network_id     = yandex_vpc_network.course[0].id
  v4_cidr_blocks = ["10.46.0.0/24"]
}
resource "yandex_vpc_security_group" "ssh" {
  count      = var.enabled ? 1 : 0
  folder_id  = var.folder_id
  name       = "itmo-build-deploy-ssh"
  network_id = yandex_vpc_network.course[0].id
  ingress {
    protocol       = "TCP"
    port           = 22
    v4_cidr_blocks = [var.ssh_cidr]
  }
  egress {
    protocol       = "ANY"
    v4_cidr_blocks = ["0.0.0.0/0"]
  }
}
resource "yandex_compute_instance" "course" {
  count       = var.enabled ? 1 : 0
  folder_id   = var.folder_id
  name        = "itmo-build-deploy-cloud-vm"
  hostname    = "itmo-build-deploy-cloud-vm"
  zone        = var.zone
  platform_id = "standard-v3"
  resources {
    cores  = 2
    memory = 4
  }
  boot_disk {
    initialize_params {
      image_id = data.yandex_compute_image.ubuntu[0].id
      size     = 24
      type     = "network-hdd"
    }
  }
  network_interface {
    subnet_id          = yandex_vpc_subnet.course[0].id
    nat                = true
    security_group_ids = [yandex_vpc_security_group.ssh[0].id]
  }
  metadata = {
    user-data = "#cloud-config\n${yamlencode({
      users          = [{ name = "student", shell = "/bin/bash", groups = "sudo", sudo = "ALL=(ALL) NOPASSWD:ALL", ssh_authorized_keys = [var.ssh_public_key], lock_passwd = true }]
      ssh_pwauth     = false
      disable_root   = true
      package_update = true
      packages       = ["git", "curl", "vim-tiny", "python3"]
    })}"
  }
  lifecycle {
    precondition {
      condition     = length(var.folder_id) > 0 && startswith(var.ssh_public_key, "ssh-ed25519 ") && var.ssh_cidr != "127.0.0.1/32"
      error_message = "Enable cloud resources only after reviewing costs and specifying folder, public SSH key and client CIDR."
    }
  }
}
output "ssh_address" {
  value = var.enabled ? yandex_compute_instance.course[0].network_interface[0].nat_ip_address : null
}
