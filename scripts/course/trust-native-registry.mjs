import { guest, toGuest } from "./vm-access.mjs";
toGuest("vm1", ".cache/course/registry/ca.crt", "/home/student/itmo-build-deploy-registry-ca.crt");
console.log(
  guest(
    "vm1",
    `sudo mkdir -p /etc/docker/certs.d/registry.itmo.test:35443
sudo install -m 0644 /home/student/itmo-build-deploy-registry-ca.crt /etc/docker/certs.d/registry.itmo.test:35443/ca.crt
if ! grep -q 'registry.itmo.test' /etc/hosts; then printf '10.0.2.2 registry.itmo.test\\n' | sudo tee -a /etc/hosts >/dev/null; fi
curl --cacert /home/student/itmo-build-deploy-registry-ca.crt -s -o /dev/null -w '%{http_code}\\n' https://registry.itmo.test:35443/v2/
`,
  ).stdout,
);
