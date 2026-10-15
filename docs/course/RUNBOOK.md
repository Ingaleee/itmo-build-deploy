# Запуск и демонстрация учебного проекта

Студент: Соловьев Егор Юрьевич, группа 4206. Команды выполняются из корня
`itmo-build-deploy`. Проверенные результаты и ограничения: [REPORT.md](REPORT.md).
Все окружения принадлежат учебной копии. Исходный MESH-showcase не изменять.

Новое задание от 15 октября требует две машины Kubernetes.
Для него отдельные [команды и статус](KUBERNETES-TWO-VM.md): файлы подготовлены,
по выбору владельца ВМ и K3s пока не запускались. Описанный ниже k3d с одним
узлом остаётся предыдущим проверенным стендом, новым заданием он не считается.

После финальной проверки 9 октября Compose работает на localhost:3400.
Локальный Kubernetes demo cluster и QEMU ВМ остановлены с сохранением данных;
CI Ubuntu выключена после успешных GitLab/GitHub прогонов. Для следующего
GitLab CI запуска снова открыть `start-gitlab-runner.mjs` в отдельном терминале
и держать его работающим. Конкурирующие тяжёлые учебные стенды заранее остановить.
Итоговая публикация отчёта отмечена `[skip ci]`: она меняет документацию и
evidence, без изменения проверенного приложения и инфраструктуры.

## Ресурсы

На данном ПК 16 ГБ RAM. Compose, две ВМ и Kubernetes запускать последовательно.
Registry VM2 можно выключить после демонстрации; данные сохраняются в её qcow2.
QEMU Docker/TCG и native/WHPX не должны одновременно открывать один диск.
WHPX на этом ПК показал kernel panic даже с одним vCPU. Для повторяемого
показа ВМ выбирать TCG (2 vCPU); он загружается несколько минут.
VM2 Registry достаточно запускать с 1–1,5 ГБ. CI работает в отдельной Ubuntu WSL.
Kubernetes требует не меньше 3 ГБ и проверяет доступную память Docker-host.

## Проверки исходников и backend

```powershell
npm ci --ignore-scripts --registry=https://registry.npmjs.org --no-audit --no-fund
npm run course:verify
node scripts/course/verify.mjs --infrastructure
node scripts/course/prepare.mjs
docker build -f infra/Dockerfile.postgres -t itmo-build-deploy-postgres:0.1.0 .
node scripts/course/backend-check.mjs
```

Полная static проверка требует Helm, actionlint и инициализированный Docker
Terraform provider. Windows tools находятся в игнорируемой `.cache/tools`;
Linux инструменты загружает `scripts/ci-tools.sh` с проверкой SHA256.
`verify` проверяет файлы и схемы, не выполняет apply/deploy.
Backend проверяет только mesh_test и mesh_queue_test в course Docker project.
RuboCop запускается с --no-parallel, чтобы уложиться в память небольших ВМ.

## Compose и volume

```powershell
pwsh -NoProfile -File scripts/course/run.ps1
node scripts/course/accept-compose.mjs
```

Приложение http://localhost:3400, API http://localhost:3401.
Учебные аккаунты: client@mesh.local, creator@mesh.local и ops@mesh.local,
демонстрационный пароль MeshDemo2026! Эти аккаунты создаёт seed только своей БД.
`accept-compose --start` сам поднимает окружение и выполняет seed.
Проверка записывает SQL marker, пересоздаёт контейнер БД, читает ту же строку,
удаляет только marker и восстанавливает сервисы. Volume сохраняется.

```powershell
$env:MESH_BASE_URL='http://localhost:3400'
$env:MESH_EVIDENCE_DIR='docs/course/evidence'
$env:PLAYWRIGHT_CHANNEL='msedge'
npx playwright test tests/e2e/projects.spec.ts
# После демонстрации сохраняем volumes:
docker compose --env-file .env.course -f infra/course/compose.yaml stop
```

Точные поддержанные Playwright переменные см. `playwright.config.ts`.

## Две Ubuntu ВМ

Первоначальная подготовка Docker/TCG:

```powershell
pwsh -NoProfile -File scripts/course/start-vms.ps1
```

Terraform описывает гипервизоры, сеть и loopback ports. Ubuntu cloud image
проверяется по официальному SHA256. State и диски находятся вне Git.
После первого boot дождаться cloud-init. Внутри каждой ВМ работает собственное
ядро и Docker; контейнер launcher не является заменой Ubuntu guest.

На этом ПК вариант с уже подготовленными дисками без нестабильного WHPX:

```powershell
pwsh -NoProfile -File scripts/course/native-vm.ps1 -VMName vm1 -Action Start -MemoryMiB 4096 -Accelerator tcg
pwsh -NoProfile -File scripts/course/native-vm.ps1 -VMName vm2 -Action Start -MemoryMiB 1024 -Accelerator tcg
```

Native QEMU находится в `.cache/tools/qemu`, installer не запускался.
Скрипт проверяет, что Docker launcher остановлен и диск не открыт им.
Для SSH из PowerShell путь known_hosts с пробелами передаётся в кавычках:

```powershell
$courseKnownHosts='UserKnownHostsFile="'+((Resolve-Path .cache/course/vms/known_hosts).Path.Replace('\','/'))+'"'
ssh -o $courseKnownHosts -i .cache/course/vms/id_ed25519 -p 3421 student@127.0.0.1
# VM2 использует порт 3422
```

Показать `hostname`, `uname -r`, `cat /etc/os-release`, `cloud-init status`.
Не показывать private SSH keys. Остановить native guests штатно:

```powershell
pwsh -NoProfile -File scripts/course/native-vm.ps1 -VMName vm2 -Action Stop
pwsh -NoProfile -File scripts/course/native-vm.ps1 -VMName vm1 -Action Stop
```

Для Docker/TCG сначала выключить гостя по SSH, затем остановить только его launcher.
`RecoverPanic` допускается лишь после подтверждённого kernel panic и сохраняет
диск/лог в backup; это не обычный способ остановки.

## Git и Ansible

VM1 уже содержит clone в `/home/student/itmo-build-deploy-git`, используя
repo-scoped read-only deploy key. Для повторной проверки:

```powershell
node scripts/course/connect-vm-git.mjs
node scripts/course/ansible-local.mjs
$env:COURSE_VM_NAME='vm2'
node scripts/course/ansible-local.mjs --docker-only
Remove-Item Env:COURSE_VM_NAME
```

Ansible выполняется внутри Ubuntu с local connection. Проверяются первый и
второй Docker/lessons apply, changed=0, vars precedence, when, loops, nested,
tags и ожидаемый отказ для неверного mode_code. Исходные inventory и playbooks
в `infra/course/ansible`; Docker role в `infra/ansible/roles/docker_host`.
Для ad-hoc внутри гостя: `ansible localhost -c local -m ping` и
`ansible localhost -c local -m setup -a 'filter=ansible_distribution*'`.

## TLS Registry и GitVerse

Registry установлен внутри VM2 в `/opt/itmo-build-deploy-registry`.
Внешний учебный адрес `registry.itmo.test:35443`, внутри guest порт 5443.
На обоих клиентах имя указывает на QEMU host 10.0.2.2; Docker доверяет course CA.
Auth password, CA private key и leaf private key находятся в игнорируемом cache
и защищённых guest paths. HTTP Registry или insecure-registry не используются.

```powershell
docker build -f infra/course/examples/Dockerfile.multistage -t itmo-build-deploy-probe:0.1.0 .
docker run --rm itmo-build-deploy-probe:0.1.0
docker save -o .cache/course/probe.tar itmo-build-deploy-probe:0.1.0
node scripts/course/trust-native-registry.mjs
node scripts/course/accept-registry.mjs
```

Acceptance требует работающих VM1/VM2, подготовленный Registry, password
и GitVerse token в `.cache/course/gitverse-token`. Токен не печатается;
после успешной публикации удаляется его копия на VM1 и выполняется logout.
Полученный на VM2 digest сравнивается с VM1, оба артефакта исполняются.
Для публикации больших API/web с Windows: `node scripts/course/gitverse.mjs --push`.
GitVerse packages публичные по разрешению владельца; GitHub repo остаётся private.

## Kubernetes приложение

Если сохранённый локальный cluster был остановлен, сначала запустить его:

```powershell
.cache/tools/k3d/k3d.exe cluster start itmo-build-deploy-course --wait --timeout 180s
```

Эта команда относится к уже созданному demo cluster. При первом запуске
`kubernetes.mjs` создаёт его самостоятельно. Перед Kubernetes остановить
учебный Compose и ВМ, чтобы освободить память.

API/web image refs должны заканчиваться на настоящий immutable digest.
Для уже опубликованных образов:

```powershell
$env:COURSE_API_IMAGE='gitverse.ru/ingale/itmo-build-deploy-api@sha256:abf97bd31cfebd6a9bc4225775622441dc2f11ccf40d72be930c57cf947527dc'
$env:COURSE_WEB_IMAGE='gitverse.ru/ingale/itmo-build-deploy-web@sha256:3087a71e1b125b17e49099a17bdfb051e83af647bc2bc26fad4d32783541e626'
node scripts/course/kubernetes.mjs
node scripts/course/accept-kubernetes.mjs
```

Кластер `itmo-build-deploy-course`, context `k3d-itmo-build-deploy-course`,
namespace того же имени. API server loopback3444, Ingress3443HTTPS и3440HTTP.
Kubeconfig `.cache/course/kubeconfig.local` не меняет default context компьютера.
Migration Job использует owner; runtime роль не управляет схемой.
Acceptance проверяет CA и hostname, CSRF, регистрацию/создание проекта,
idempotence, замену API pod и чтение той же записи.

Для браузера использовать https://itmo-build-deploy.localhost:3443.
Собственный CA не установлен глобально. При демонстрации возможен запрос браузера
о доверии сертификату; acceptance отдельно проверяет этот сертификат корректно.
Не отключать проверку TLS для Registry login или push/pull.

## Мониторинг логи и алерт

```powershell
node scripts/course/kubernetes-observability.mjs
node scripts/course/accept-observability.mjs --kubernetes --test-alert
```

Проверка создаёт временные port-forward только на loopback34091–34094,
проверяет API/node metrics, 6 панелей Grafana и LogQL marker,
останавливает API в своём namespace, ждёт firing/active alert,
обязательно возвращает исходное число replicas и проверяет scrape UP.
Port-forward процессы затем завершаются.
Для ручной Grafana/LogQL демонстрации в отдельных терминалах:

```powershell
.cache/tools/kubectl/kubectl.exe --kubeconfig .cache/course/kubeconfig.local --context k3d-itmo-build-deploy-course -n itmo-build-deploy-course port-forward --address=127.0.0.1 svc/course-grafana 34092:3000
.cache/tools/kubectl/kubectl.exe --kubeconfig .cache/course/kubeconfig.local --context k3d-itmo-build-deploy-course -n itmo-build-deploy-course port-forward --address=127.0.0.1 svc/course-loki 34094:3100
node scripts/course/collect-logs.mjs --kubernetes
```

Grafana http://127.0.0.1:34092, login admin, пароль в course-grafana Secret
получать локально и не включать в отчёт. Сборщик без --once работает непрерывно.
LogQL: `{project="itmo-build-deploy-course",service="api"}`.
Node counters на Docker Desktop описывают Linux/WSL host, не Windows RAM.

## CI и итоговая версия

GitHub repo variable COURSE_RUNNER выбирает
`["self-hosted","linux","x64","itmo-build-deploy"]`.
JIT runner регистрируется отдельно и обслуживает одну job в WSL дистрибутиве
`itmo-build-deploy-ci`. Docker этого дистрибутива самостоятельный; Windows
automount и interop выключены через его `/etc/wsl.conf`. Собственные CI порты
3450/3451/3452 не пересекаются с портами локальной учебной Compose среды.
Установка: rootfs из `infra/course/runner/Dockerfile.wsl`, WSL import в
`.cache/course/wsl`, затем `setup-wsl-runner.sh` внутри этой Ubuntu от root.
Не заменять default WSL distro и не выполнять глобальный `wsl --shutdown`.
Секрет регистрации через защищённый local cache передаёт `start-wsl-runner.mjs`.
Windows WSL client остаётся в активной terminal session до окончания одной job.
Одновременно используется один такой runner; CI работает с собственным Docker.
Нельзя монтировать Windows Docker socket или SSH private key в CI container.

`.github/workflows/course.yml` содержит verify → backend/Ansible → images →
main Kubernetes и observability. Для CI после job удаляются только containers
и volumes с именем текущего CI run; local demo volumes сохраняются.
GitLab mirror: https://gitlab.com/Ingaleee/itmo-build-deploy (private).
`.gitlab-ci.yml` содержит verify → backend/Ansible → Registry images и Compose
приёмку → main Kubernetes и observability. Project runner
`itmo-build-deploy-course` привязан только к этому проекту, работает только
с protected refs и tag `itmo-build-deploy`; общие instance runners выключены.
Главная ветка должна быть protected. Не запускать GitHub и GitLab jobs одновременно
на одном учебном Docker, особенно Kubernetes и builds.

Установщик официального GitLab Runner 19.4.1 проверяет SHA-256:

```powershell
node scripts/course/install-gitlab-runner.mjs
node scripts/course/start-gitlab-runner.mjs
```

Установщик сохраняет резервную копию стандартного Ubuntu `.bash_logout` и
ограничивает `clear_console` интерактивным выходом. Иначе неинтерактивная login
shell GitLab может завершиться с ошибкой ещё на prepare environment.

Для регистрации создать project runner в GitLab и сохранить его authentication
token локально в `.cache/course/gitlab/runner-token`. Не включать значение токена
в команды истории, логи или Git. Скрипт передаёт конфигурацию через stdin,
сохраняет её с mode 0600 в отдельной Ubuntu и оставляет runner в foreground.
После демонстрации остановить именно этот runner. CI login Registry использует
временные `CI_REGISTRY_USER`/`CI_REGISTRY_PASSWORD`, logout выполняется после job.

GitHub Actions artifact quota аккаунта заполнена. Загрузка remote artifacts
дополнительная; проверенные JSON обязательно сохраняет `save-ci-evidence.mjs`
в `/home/student/itmo-build-deploy-ci-evidence/<provider>/<run-id>/<job>`.
Он экспортирует только файлы текущей source revision. Ошибки tests, builds,
Ansible, Compose, Kubernetes и observability продолжают блокировать pipeline.
Копии результатов для отчёта: `docs/course/evidence/ci`.

## Terraform

Namespace module применяется Kubernetes-скриптом. Повторный plan:

```powershell
$env:TF_CLI_CONFIG_FILE=(Resolve-Path .cache/course/providers.tfrc).Path
$courseKubeconfig=(Resolve-Path .cache/course/kubeconfig.local).Path
.cache/tools/terraform/terraform.exe -chdir=infra/terraform/namespace plan -detailed-exitcode -input=false -var=kube_context=k3d-itmo-build-deploy-course -var=namespace=itmo-build-deploy-course "-var=kubeconfig_path=$courseKubeconfig"
```

Exit0 — без изменений, exit2 — изменения, exit1 — ошибка.
Локальная подтверждённая lifecycle проверка создала и удалила отдельный пустой
namespace; application namespace защищён prevent_destroy.
Кэширующий provider mirror использует lock hashes; global Terraform config не меняется.

Cloud module `infra/course/terraform-cloud` выключен по умолчанию,
init/validate проверены. Реальные cloud plan/apply/SSH/destroy не выполнялись.
Аккаунт, folder, SSH CIDR и отдельное разрешение расходов нужны перед включением.
Подробности и официальные источники — в README этого модуля.

## Завершение демонстрации

Сначала остановить log collector и собственные port-forward. После показа
можно выключить только native VM через native-vm.ps1. Для k3d сохранение
локальной среды без удаления данных: `k3d cluster stop itmo-build-deploy-course`.
Удаление cluster теряет его локальные PVC и допускается только для специально
созданного ephemeral CI cluster либо явно согласованного пересоздания demo.

Уточнить у преподавателя дату/email, зачёт/экзамен, баллы и допустимость
локальной инфраструктуры вместо облачного прогона. Отправка преподавателю
не автоматизирована.
