#!/bin/sh
set -eu
# Run in the isolated controller image, with the course checkout at /course.
cd /course
mkdir -p .cache/course/registry
cd .cache/course/registry
umask 077
if [ -f ca.crt ]; then
  echo 'Existing course Registry credentials preserved'
  exit 0
fi
openssl req -x509 -newkey rsa:3072 -nodes -sha256 -days 365 \
  -subj '/CN=ITMO build-deploy lab CA' -keyout ca.key -out ca.crt
openssl req -new -newkey rsa:3072 -nodes -sha256 \
  -subj '/CN=registry.itmo.test' -keyout registry.key -out registry.csr
printf 'subjectAltName=DNS:registry.itmo.test,DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n' > registry.ext
openssl x509 -req -in registry.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
  -out registry.crt -days 90 -sha256 -extfile registry.ext
python3 - <<'PY'
import crypt
import secrets
password = secrets.token_hex(24)
with open('password', 'w') as output:
    output.write(password)
with open('htpasswd', 'w') as output:
    output.write('student:' + crypt.crypt(password, crypt.mksalt(crypt.METHOD_BLOWFISH)) + '\n')
PY
openssl verify -CAfile ca.crt registry.crt
