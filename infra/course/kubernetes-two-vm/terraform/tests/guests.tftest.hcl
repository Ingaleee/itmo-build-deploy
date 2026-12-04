mock_provider "docker" {}

run "two_independent_guests" {
  command = plan
  variables { runtime_path = "C:/course/.cache/course/vms" }
  assert {
    condition     = length(docker_container.guest) == 2 && docker_container.guest["vm1"].hostname != docker_container.guest["vm2"].hostname
    error_message = "The environment requires two distinct guest identities."
  }
  assert {
    condition     = alltrue([for guest in docker_container.guest : guest.start == false && guest.must_run == false])
    error_message = "Terraform must not interrupt the controlled guest boot/shutdown sequence."
  }
  assert {
    condition     = alltrue([for guest in docker_container.guest : guest.memory == 2496 && contains(guest.env, "VM_MEMORY=2048")])
    error_message = "The compact budget is 2 GiB per guest plus 448 MiB QEMU overhead."
  }
  assert {
    condition     = alltrue(flatten([for guest in docker_container.guest : [for port in guest.ports : port.ip == "127.0.0.1"]]))
    error_message = "Only loopback publication is allowed."
  }
  assert {
    condition     = alltrue([for guest in docker_container.guest : length(guest.devices) == 0])
    error_message = "TCG guests must not receive host device access."
  }
}
run "hardware_accelerated_guests" {
  command = plan
  variables {
    runtime_path = "C:/course/.cache/course/vms"
    accelerator  = "kvm"
  }
  assert {
    condition = alltrue([
      for guest in docker_container.guest : (
        contains(guest.env, "VM_ACCELERATOR=kvm") &&
        length(guest.devices) == 1 &&
        one(guest.devices).host_path == "/dev/kvm" &&
        one(guest.devices).permissions == "rw"
      )
    ])
    error_message = "Hardware acceleration grants only read/write access to the KVM device."
  }
}
run "reject_unknown_accelerator" {
  command = plan
  variables {
    runtime_path = "C:/course/.cache/course/vms"
    accelerator  = "invalid"
  }
  expect_failures = [var.accelerator]
}
run "reject_low_memory" {
  command = plan
  variables {
    runtime_path     = "C:/course/.cache/course/vms"
    guest_memory_mib = 512
  }
  expect_failures = [var.guest_memory_mib]
}
run "reject_foreign_disks" {
  command = plan
  variables { runtime_path = "C:/another-project" }
  expect_failures = [var.runtime_path]
}
