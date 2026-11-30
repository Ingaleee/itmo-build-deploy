# Операционное руководство MESH

Команды выполняются из корня `itmo-build-deploy` в PowerShell 7.
Архитектура, область применения и результаты: [интерактивное руководство](../engineering/index.html).
Значения паролей, токены и приватные ключи берутся только из защищённого runtime-кэша.

## Предпосылки и выбор окружения

Используйте Docker Desktop, Node.js 22, PowerShell 7 и инструменты из `.cache/tools`.
Локальные `.env.course`, kubeconfig, ключи SSH и диски ВМ не входят в исходники.
`prepare.mjs` создаёт конфигурацию и случайные секреты своего Compose-проекта;
он не является механизмом получения production-секретов.

На рабочей станции с 16 ГБ RAM запускайте крупные окружения последовательно:
Compose, k3d с приложением или две полные Ubuntu ВМ. Свободная память проверяется
до старта; автоматическая остановка чужих проектов не допускается.
Перед полной CI-сборкой проверяются 20 GiB свободного места; для запуска уже
подготовленных QEMU-дисков достаточно резерва 4 GiB
на томе checkout: расширение WSL VHDX расходует именно этот Windows-том.
При его заполнении WSL может потерять доступ к файловой системе. Удаление
кэша внутри Linux само по себе не гарантирует уменьшения VHDX в Windows.
Не удалять qcow2/VHDX ради освобождения места. После обрыва проверить среду
и повторить прерванный этап; прежние успешные jobs остаются отдельным результатом.
QEMU TCG использует программную эмуляцию и загружается медленнее аппаратной ВМ.
WHPX на этой машине дал kernel panic, поэтому для воспроизводимого профиля выбран TCG.
Не открывайте один qcow2 одновременно из native QEMU и Docker launcher.

| Контур | Kubeconfig / project | Доступ |
|---|---|---|
| Compose | itmo-build-deploy-course | localhost:3400 / API:3401 |
| MESH / k3d | .cache/course/kubeconfig.local; k3d-itmo-build-deploy-course | HTTPS:3443; API:3444 |
| Две Ubuntu / K3s | .cache/course/kubernetes-two-vm/kubeconfig.local; itmo-build-deploy-two-vm | HTTPS:3443; API:3464; SSH:3421/3422 |
| Dashboard | itmo-build-deploy-dashboard | HTTPS loopback:3473 при активном forward |
| Руководство | node scripts/course/serve-docs.mjs | http://127.0.0.1:3475/docs/engineering/ |

До действия сверяйте context и namespace. Следующий раздел описывает воспроизведение,
а не утверждает, что все перечисленные среды сейчас запущены.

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

## Резервная копия и проверка восстановления

```powershell
# Сначала штатно остановить только собственные процессы записи:
docker compose --env-file .env.course -f infra/course/compose.yaml stop api worker dispatcher gateway
node scripts/course/backup-restore.mjs
```

Процедура отказывается работать с чужим project/service и с активными процессами
записи. При необходимости запускается только собственный PostgreSQL. Полный
custom-format dump `mesh_development` сохраняется в `.cache/course/backups`
вместе с SHA-256 и не публикуется. Он содержит данные приложения, поэтому
подлежит той же защите доступа, что исходная БД.

Копия восстанавливается через `pg_restore --exit-on-error` в новую БД с уникальным
именем `itmo_restore_*`. Сверяются migrations, набор public tables, число
marketplace_projects и уникальная проба. Исходная БД не заменяется. В finally
удаляются только созданная копия и собственная проба; проверяется их отсутствие.
Если PostgreSQL был остановлен до процедуры, он возвращается в это состояние.

`database-restore.json` содержит контрольную сумму и измеренное время, без самого
архива и пользовательских записей. Это проверка основной логической БД.
Согласованное восстановление очереди и private-file volume, off-host retention,
шифрование резервных копий и системные RTO/RPO требуют отдельного проектирования.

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

## Поставка приложения на две машины

Целевой контур использует две полные Ubuntu ВМ. Сначала выполнить подготовку,
Terraform-запуск и проверку кластера из раздела «Двухмашинный Kubernetes».
Далее Ansible устанавливает NFS-клиент на обе машины и ограниченный export на VM1:

```powershell
node scripts/course/ansible-storage.mjs
```

Оба прохода должны завершиться без ошибок, второй - с `changed=0` на обеих ВМ.
Export `/srv/itmo-build-deploy/files` доступен только IP двух гостей, использует
`root_squash` и UID/GID 10001. Файлы API разделяются через ReadWriteMany PV;
PostgreSQL остаётся на local-path. Один сервер NFS, одна БД и один control-plane
являются точками отказа. Это распределённое учебное окружение без заявления HA.

Обычная поставка выполняется job `kubernetes` GitHub Actions. Windows JIT runner
исполняет только одну job для приватной доверенной ветки main, используя отдельный
kubeconfig и существующий стенд. `COURSE_DEPLOY_ROOT` указывает на локальный checkout
с защищённым runtime-кэшем. `start-deploy-runner.ps1` требует заранее созданной
одноразовой регистрации в `.cache/course/runner-windows`, не принимает токен в аргументах
и проверяет профиль. GitLab не изменяет это окружение.

Для адресной диагностики той же последовательности оператор может использовать
следующие команды с **тремя digest из одного успешного этапа сборки**. Не подставлять
сюда исторические digest v0.1.0 и не менять version endpoint через runtime-переменную:

```powershell
$env:COURSE_CLUSTER_PROFILE='two-vm'
# COURSE_API_IMAGE, COURSE_WEB_IMAGE, COURSE_POSTGRES_IMAGE:
# gitverse.ru/ingale/itmo-build-deploy-<component>@sha256:<digest>
node scripts/course/kubernetes.mjs
node scripts/course/accept-kubernetes.mjs
node scripts/course/kubernetes-observability.mjs
node scripts/course/accept-observability.mjs --kubernetes --test-alert
```

Перед изменениями проверяются context, имена и идентичности обоих Ready узлов.
HTTPS edge использует NodePort 30443 и loopback 3443. Приёмка сверяет CA/hostname,
`/release.json` с полным SHA сборки, CSRF, регистрацию, создание и повтор запроса
с idempotency key. Требуются две API-реплики на разных узлах и один общий файл,
доступный обеим репликам до и после замены pod. Проверяется сохранность проекта
и сессии. Новые результаты имеют префикс `kubernetes-two-vm-`, отдельно от k3d.
Повтор migration создаёт новую Job, не удаляет PVC. Ручной rollback - Helm rollback
на ранее принятую ревизию; откат схемы БД этим не обеспечивается.

Мониторинг должен возвращать конечные CPU/RAM/root filesystem samples **каждой** ВМ
и состояние узлов/deployments. Отсутствие второго узла, NaN или node label считается
ошибкой. Алерт проверяется с обязательным восстановлением исходных replicas.
Для port-forward и LogQL используются команды следующего раздела с kubeconfig
`.cache/course/kubernetes-two-vm/kubeconfig.local` и context `itmo-build-deploy-two-vm`.

### Ранее проверенный профиль k3d

Для отдельного компактного воспроизведения установить
`$env:COURSE_CLUSTER_PROFILE='k3d'`. Этот профиль не подтверждает размещение на двух машинах.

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
`itmo-build-deploy-ci`. Перед запуском обязательна проверка независимости Docker daemon; Windows
automount и interop выключены через его `/etc/wsl.conf`. Собственные CI порты
3450/3451/3452 не пересекаются с портами локальной учебной Compose среды.
Установка: rootfs из `infra/course/runner/Dockerfile.wsl`, WSL import в
`.cache/course/wsl`, затем `setup-wsl-runner.sh` и `setup-rootless-ci.sh` внутри
этой Ubuntu. Rootless setup выполняется от отдельного пользователя student.
Не заменять default WSL distro и не выполнять глобальный `wsl --shutdown`.
Секрет регистрации через защищённый local cache передаёт `start-wsl-runner.mjs`.
Windows WSL client остаётся в активной terminal session до окончания одной job.
Одновременно используется один такой runner; CI работает с rootless Docker:
socket `/run/user/$(id -u)/docker.sock`, data-root внутри `/home/student`.
UID определяется во время запуска, а не предполагается равным 1000.
Client config отделён от Docker Desktop; Registry credentials живут только в job.
Проверка `ci-engine.mjs` требует rootless SecurityOptions и правильный data-root.
Фоновая systemd-служба сама по себе не удерживает WSL: foreground-клиент должен
оставаться активным до завершения job. После обрыва среды прерванная job не
продолжается: сохранить завершённые evidence и повторить именно failed job.
Нельзя монтировать Windows Docker socket или SSH private key в CI container.

`.github/workflows/course.yml` содержит verify → backend/Ansible → images →
main Kubernetes на двух ВМ и observability. Последний этап выполняется выделенным
Windows runner, остальные - Linux rootless runner. Полные SHA-tags публикуются
в GHCR и GitVerse; deploy использует GitVerse digest. Для временного Compose
после job удаляются только containers и volumes текущего CI run. Постоянный
двухузловой кластер, его PVC и local demo volumes не удаляются.
GitLab mirror: https://gitlab.com/Ingaleee/itmo-build-deploy (private).
`.gitlab-ci.yml` содержит verify → backend/Ansible → Registry images и Compose
приёмку. GitHub остаётся единственным владельцем deploy на постоянный стенд.
Это исключает одновременные Helm/миграции от двух CI. Project runner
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

Модуль `infra/course/kubernetes-two-vm/terraform` описывает отдельную сеть и два
QEMU launcher с закреплённым Docker provider 4.7.0 и собственным dependency lock.
Lock другого модуля не копируется. `init -lockfile=readonly` проверяет выбранную
версию и контрольные суммы. `two-vm-launcher.mjs start` выполняет
init/validate/plan/apply и проверяет повторный plan с exit 0. Launchers создаются
остановленными, затем гости запускаются последовательно. Внешние qcow2-диски
сохраняются; Terraform не управляет их удалением. State, provider cache и
секреты остаются в `.cache/course`. Контрольные пробы модуля используют mock provider
и отдельно проверяют порты loopback, два разных гостя, недостаточную память и чужие пути.
Проверка схемы/моков не заменяет фактический apply и последующий SSH.
Выключенные launchers входят в обычный жизненный цикл. Provider 3.9.0 терял
их ports в state и предлагал пересоздание при повторном plan. В этом модуле
используется официальное исправление provider 4.x; результат принят только после
реального apply и повторного plan с exit 0. Версия старого отдельного VM-модуля
при этом не изменяется. Исходное исправление: [provider PR 842](https://github.com/kreuzwerker/terraform-provider-docker/pull/842).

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

## Двухмашинный Kubernetes

Узлами служат две полные Ubuntu 24.04.5 ВМ с отдельными ядрами и дисками.
Docker-контейнеры запускают QEMU, но не заменяют эти ВМ. VM1 — K3s server
172.29.240.11, VM2 — agent 172.29.240.12. Выделенная NIC `course0` соединяется
через QEMU Ethernet socket в отдельной bridge-сети launchers. API, SSH и NodePort
на Windows доступны только через loopback. Один control-plane не обеспечивает HA.

Конфигурация находится в `infra/course/kubernetes-two-vm`. Профиль TCG: VM1
8 vCPU / 2048 MiB guest, VM2 4 vCPU / 2048 MiB guest, translation cache 256 MiB.
Увеличение CPU не является увеличением физической памяти; фактические параметры
проверяются по аргументам процессов QEMU. Перед запуском требуется не менее
4992 MiB Linux MemAvailable: 4096 MiB гостей и 896 MiB накладных расходов QEMU.
Дополнительно проверяются 512 MiB свободного запаса Windows. Гостевая RAM
учитывается в общем WSL backend. Полный запуск приложения и мониторинга
в компактном бюджете ещё требует измерения; прежние результаты и requests/limits
контейнеров не являются таким замером. Чистая остановка сохраняет диски и состояние.

`values-compact.yaml` сохраняет две API replica. Solid Queue использует отдельный
`config/queue.course.yml` и штатный `SOLID_QUEUE_SUPERVISOR_MODE=async`: dispatcher,
worker и scheduler работают в одном процессе, все четыре очереди остаются доступны.
Параллелизм worker снижен до двух потоков; это профиль небольшой демонстрационной
нагрузки. `node scripts/course/accept-compact-queue.mjs` проверяет с настоящей
PostgreSQL отложенные задания всех четырёх очередей и результат каждого потребителя.
Прогон с лимитом worker 384 MiB прошёл без OOM, замер потребления — 129,3 MiB.
Полная память приложения и мониторинга проверяется отдельно на двух узлах.
Миграции, Registry, Secrets, NFS и проверка данных остаются обязательными.

```powershell
# Проверенные загрузки и SHA-256; без запуска ВМ:
pwsh -NoProfile -File scripts/course/two-vm-kubernetes.ps1 -Action Prepare
# Полные Ubuntu гости:
pwsh -NoProfile -File scripts/course/two-vm-kubernetes.ps1 -Action Start -Launcher Docker
# Первый install или безопасное продолжение совпадающей конфигурации:
pwsh -NoProfile -File scripts/course/two-vm-kubernetes.ps1 -Action Install -Launcher Docker
# Последующая сетевая приёмка без переустановки:
pwsh -NoProfile -File scripts/course/two-vm-kubernetes.ps1 -Action Verify -Launcher Docker
```

Приёмка сопоставляет boot ID, machine ID и DMI UUID по SSH и Kubernetes NodeInfo,
проверяет два Ready узла, HTTP между pod в обе стороны, Service DNS и NodePort
с Windows. Результат сохраняется только после всех проверок. Это не доказательство
переноса MESH из k3d в двухмашинный контур.

Для TCG SSH использует Curve25519/AES-GCM с проверкой host key. K3s systemd drop-in
задаёт `GODEBUG=tlsmlkem=0`: классический обмен ключами TLS без гибридного ML-KEM.
Шифрование и проверка CA сохраняются. Этот профиль не заявляет постквантовую защиту.
Firewall и swap автоматически не выключаются; их несовместимая конфигурация
останавливает установщик до изменений.

### Dashboard, метрики и восстановление реплик

```powershell
node scripts/course/kubernetes-oct22.mjs all
# Можно повторить только соответствующую часть:
node scripts/course/kubernetes-oct22.mjs dashboard
node scripts/course/kubernetes-oct22.mjs replicaset
# Проверка реального входа и снимки через временный headless Edge:
node scripts/course/capture-dashboard.cjs
```

Сценарий сначала ждёт /readyz управляющего API. Если agent ещё не активен,
он один раз перезапускается после готовности сервера; активная служба не меняется.
Новая попытка bootstrap выполняется после готовности control-plane;
повторный отказ приводит к ошибке проверки, а не к бесконечным перезапускам.
Далее проверяются текущий boot ID и активность K3s/containerd обеих ВМ,
полноту и распаковку фиксированных image digest. Образы подготавливаются через
`ctr images pull --local` вне короткого CRI timeout; повторный запуск пропускает
готовые digest. Наличие слоёв без имени образа не считается готовностью.

Metrics Server использует интервал 60 секунд и kubelet timeout 30 секунд.
Пробы имеют timeout 10 секунд и отдельное окно первоначальной загрузки.
Перед продолжением требуются свежие CPU/RAM samples обоих гостей.
Эти параметры учитывают эмуляцию; они не задают production SLO.

Dashboard v2.7.0 и metrics-scraper имеют отдельный namespace. Версия закреплена
для воспроизведения совместимого профиля; выбор версии для общей среды требует
проверки текущей поддержки и модели доступа. По умолчанию создаётся read-only dashboard-viewer; проверяются разрешённые
list nodes/replicasets и запрещённые get Secrets/create deployments. Старая
привязка admin-user к cluster-admin отзывается. Административный пример вынесен
в dashboard-admin-sample.yaml и не применяется автоматически. TokenRequest выдаёт токен на час,
значение сохраняется лишь в игнорируемом `.cache/course/kubernetes-two-vm/dashboard-token`.

```powershell
pwsh -NoProfile -File scripts/course/dashboard-port-forward.ps1
```

Открыть `https://127.0.0.1:3473`, оставить forward-терминал работающим.
Токен вводится локально, не переносится в документы и снимки. Автоматическая
браузерная проверка сверяет публичный сертификат через доверенный Kubernetes/SSH
канал и использует временный браузерный профиль без изменения Windows trust store.

ReplicaSet в `itmo-build-deploy-replicaset` начинает с трёх Ready pod.
После удаления одного контроллер должен создать новый UID; затем проверяются
пять Ready pod на двух узлах и HTTP каждой реплики. В конце остаются пять реплик.
При повторе scale-down может оставить все три pod на одной машине: сценарий
сначала проверяет готовность, при необходимости заменяет один собственный pod
для восстановления распределения и только затем начинает контрольный цикл удаления.
Тайм-аут HTTP readiness — 10 секунд, период — 15 секунд.

```powershell
$courseKube='.cache/course/kubernetes-two-vm/kubeconfig.local'
.cache/tools/kubectl/kubectl.exe --kubeconfig $courseKube --context itmo-build-deploy-two-vm get nodes -o wide
.cache/tools/kubectl/kubectl.exe --kubeconfig $courseKube --context itmo-build-deploy-two-vm -n itmo-build-deploy-replicaset get rs,pods -o wide
pwsh -NoProfile -File scripts/course/two-vm-kubernetes.ps1 -Action Stop -Launcher Docker
```

### Диагностика перед повторным запуском

Если узел выглядит Ready сразу после reboot, сравните NodeInfo boot ID с
`/proc/sys/kernel/random/boot_id` гостя: API может ещё хранить старую запись.
Если pod не Ready, сначала смотрите события, фактический HTTP-ответ и нагрузку;
не заменяйте проверку готовности одним статусом Running. Убедитесь в наличии
конкретного digest через `ctr images check --quiet`, а не только слоя в content store.

## Сборка документации

```powershell
node scripts/course/build-docs.mjs
node scripts/course/serve-docs.mjs
# В другом терминале:
node scripts/course/check-docs.cjs
python docs/course/tools/report-pdf.py
```

`docs/engineering/handbook.json` — единый источник пояснений. Build формирует
самодостаточный набор данных для браузера и REPORT.md. PDF строится из того же
содержания и реальных снимков. Даты и ревизии берутся из evidence, без подмены
исторического CI новым статусом. После изменения PDF нужно отрендерить все страницы
через Poppler и проверить вёрстку. Для браузера достаточно статических файлов;
внешние CDN, аккаунты и интернет не требуются.
