# Запуск и проверка учебного проекта

Работать из корня `itmo-build-deploy`. Команды ниже подготовлены для продолжения
после восстановления Docker; они не означают, что все прогоны уже выполнены.
Текущие результаты — в [REPORT.md](REPORT.md).

## Ресурсы и порядок

На компьютере 16 ГБ RAM. Учебное приложение, две QEMU ВМ и Kubernetes следует
проверять последовательно. Перед запуском ВМ или кластера нужно минимум 4,5 ГБ
свободной физической памяти. QEMU использует программную эмуляцию TCG и может
загружаться несколько минут. Он запускает отдельное ядро Ubuntu внутри каждого
гостя; Docker-контейнер здесь является оболочкой гипервизора.

8 октября Docker Desktop/WSL перестал отвечать. Пользователь не разрешил
перезапуск. Не выполнять дальнейшие Docker-команды, пока он не восстановлен
пользователем или не получено новое разрешение. Исходный MESH не останавливать.
Останавливать только учебные окружения с точным именем, сохраняя их данные.

## Приложение и Docker

Проверки файлов доступны и при выключенном Docker:

```powershell
npm ci --ignore-scripts
npm run course:verify
node scripts/course/verify.mjs --infrastructure
```

Последний вариант дополнительно требует установленных Helm, actionlint и
Terraform с уже инициализированным provider локального QEMU-модуля. `verify`
никогда не вызывает Docker, WSL, SSH, Terraform apply или kubectl. Он проверяет
YAML/JSON, синтаксис скриптов, контракт, TypeScript, unit tests и при наличии
инструментов Helm render/lint, actionlint и Terraform validate. Синтетические
digest refs Helm служат только проверке схемы.

```powershell
npm ci --ignore-scripts
npm run typecheck
npm run contract:check
npm run test:architecture
node --test scripts/release-state.test.mjs scripts/release-lock.test.mjs
pwsh -NoProfile -File scripts/course/run.ps1
```

Открыть http://localhost:3400. Backend: http://localhost:3401.
Учебные аккаунты из seed: `client@mesh.local`, `creator@mesh.local`,
`ops@mesh.local`; демонстрационный пароль `MeshDemo2026!`.
Проверить вход и прикладной сценарий, затем выполнить `npm run course:check`.
JSON с реальными HTTP-ответами появится в `docs/course/evidence/compose.json`.

```powershell
docker build --target verification -f infra/Dockerfile.api -t itmo-build-deploy-api:tests .
$env:API_IMAGE = 'itmo-build-deploy-api:tests'
docker compose --env-file .env.course -f infra/course/compose.yaml run --rm -e RAILS_ENV=test -e MESH_INTERVIEW_DEMO=false api bundle exec rails db:prepare
docker compose --env-file .env.course -f infra/course/compose.yaml run --rm -e RAILS_ENV=test api bundle exec rspec
docker compose --env-file .env.course -f infra/course/compose.yaml run --rm -e BUNDLE_WITHOUT= api bundle exec rubocop
Remove-Item Env:API_IMAGE
```

Для volume-проверки создать только учебную таблицу, добавить строку, пересоздать
контейнер `db`, прочитать ту же строку. Остальные сервисы предварительно
остановить, чтобы проверка не создавала ошибок запросов:

Этот сценарий теперь автоматизирован:

```powershell
npm run course:accept:compose
```

Команда проверяет работающие сервисы и HTTP, записывает случайный SQL marker,
пересоздаёт только course `db`, сравнивает container IDs и читает ту же запись.
В `finally` удаляет свою запись и возвращает учебные сервисы. Именованные volumes
сохраняются. JSON результата: `docs/course/evidence/compose-volume.json`, включая
ID, размер и RepoDigest реально использованных образов. `--start` предварительно
поднимает стенд и выполняет seed. На текущем компьютере этот новый сценарий
ещё не запускался. Ниже оставлены отдельные команды для объяснения на защите.

```powershell
docker compose --env-file .env.course -f infra/course/compose.yaml stop api worker dispatcher gateway web edge
docker compose --env-file .env.course -f infra/course/compose.yaml exec -T db psql -U mesh -d mesh_development -c "CREATE TABLE IF NOT EXISTS course_volume_probe (id integer PRIMARY KEY, value text); INSERT INTO course_volume_probe VALUES (1, 'persisted') ON CONFLICT (id) DO NOTHING;"
docker compose --env-file .env.course -f infra/course/compose.yaml up -d --force-recreate --wait db
docker compose --env-file .env.course -f infra/course/compose.yaml exec -T db psql -U mesh -d mesh_development -c "SELECT * FROM course_volume_probe;"
pwsh -NoProfile -File scripts/course/run.ps1 -SkipBuild
```

Именованный volume не удалять. Для обычной остановки использовать `compose stop`.

Отдельное упражнение multi-stage:

```powershell
docker build -f infra/course/examples/Dockerfile.multistage -t itmo-build-deploy-probe:0.1.0 .
docker run --rm itmo-build-deploy-probe:0.1.0
docker save -o .cache/course/probe.tar itmo-build-deploy-probe:0.1.0
```

Builder компилирует C статически; runtime содержит только `/foot`, запускаемый
с uid 65534. Это небольшой самостоятельный артефакт для Registry упражнения.

## ВМ и Terraform

Terraform, k3d, kubectl и Helm для Windows находятся локально в `.cache/tools`.
На другом компьютере установить инструменты из официальных источников с проверкой
контрольных сумм; `.cache` не входит в Git.

```powershell
docker compose --env-file .env.course -f infra/course/compose.yaml stop
pwsh -NoProfile -File scripts/course/start-vms.ps1
ssh -i .cache/course/vms/id_ed25519 -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile=.cache/course/vms/known_hosts -p 3421 student@127.0.0.1
```

В госте: `hostname`, `uname -r`, `cat /etc/os-release`, `cloud-init status --wait`.
Вторая ВМ использует SSH port 3422. Сохранить результаты без ключей и паролей.
Образ Ubuntu получен с официального cloud-images.ubuntu.com, его SHA-256 проверен.
`infra/course/terraform` управляет локальными QEMU launchers, сетью и портами;
облачный аккаунт не используется. `prevent_destroy` защищает ресурсы от
случайного Terraform destroy. State и диски сохраняются вне Git.

После apply повторить:

```powershell
.cache/tools/terraform/terraform.exe -chdir=infra/course/terraform plan -detailed-exitcode -input=false
```

Ожидаемый exit code 0 означает отсутствие изменений, 2 — изменения в плане,
1 — ошибку. Не объявлять plan успешным без проверки кода и содержания.

Для безопасной остановки гипервизоров сначала завершить гостевые ОС через SSH
(`sudo shutdown -h now`), затем остановить только `itmo-build-deploy-vm1` и
`itmo-build-deploy-vm2`. Диски `.cache/course/vms` не удалять.

## Ansible

Скопировать `inventory.example.ini` в игнорируемый `inventory.local.ini`.
Запускать Linux controller в уже собранном учебном образе с сетевым доступом
к двум оболочкам QEMU:

```powershell
Copy-Item infra/course/ansible/inventory.example.ini infra/course/ansible/inventory.local.ini
$courseRoot = (Get-Location).Path
$courseKeys = Join-Path $courseRoot '.cache/course/vms'
docker run --rm --network itmo-build-deploy-vms --mount "type=bind,source=$courseRoot,target=/course" --mount "type=bind,source=$courseKeys,target=/keys" -w /course/infra/course/ansible --entrypoint ansible itmo-build-deploy-vm:0.1.0 all -m ping
docker run --rm --network itmo-build-deploy-vms --mount "type=bind,source=$courseRoot,target=/course" --mount "type=bind,source=$courseKeys,target=/keys" -w /course/infra/course/ansible --entrypoint ansible-playbook itmo-build-deploy-vm:0.1.0 docker.yml
```

Controller использует только учебный SSH-ключ; Docker socket в него не передаётся.
Дальнейшие команды ниже выполнять в аналогичном Linux controller из той же папки:

```bash
ansible all -m setup -a 'filter=ansible_distribution*'
ansible all -m file -a 'path=/home/student/itmo-build-deploy-ad-hoc state=directory mode=0755'
ansible all -m copy -a 'dest=/home/student/itmo-build-deploy-ad-hoc/info.txt content=hello mode=0644'
ansible all -m shell -a 'pwd'
ansible-playbook lessons.yml --syntax-check
ansible-playbook lessons.yml
ansible-playbook lessons.yml
ansible-playbook lessons.yml --tags loops
ansible-playbook lessons.yml --skip-tags loops
ansible-playbook lessons.yml --tags nonexistent
ansible-playbook lessons.yml --tags vars -e 'lesson_message=extra-vars-wins'
ansible-playbook lessons.yml -e 'mode_code=invalid'
```

Последняя команда должна завершиться понятной ошибкой assert; это ожидаемый
отрицательный сценарий, не успешный playbook. Второй обычный запуск должен
иметь changed=0 и failed=0. `always` assertion выполняется даже при выборе
несуществующего тега. `prompt.yml` демонстрирует vars_prompt.

Для требования «применить роль локально на сервере» скопировать `infra/ansible`
и `infra/course/ansible` на VM1 с сохранением структуры каталогов. В
`infra/course/ansible` создать inventory с `localhost ansible_connection=local`,
затем выполнить `ansible-playbook -i inventory.local.ini -b docker.yml` два раза.
В исходном `infra/ansible/lab.yml` есть требование RAM >=5600 MiB, потому что он
предназначен для более крупного CI runner; курс использует свой playbook Docker.
Команду из controller нельзя выдавать за локальное выполнение на госте.

## Git с ВМ

В GitHub опубликованы main, develop и feature/course-labs. PR:
https://github.com/Ingaleee/itmo-build-deploy/pull/1.
Нужно настроить доступ гостя именно к этому private repo, затем выполнить
`git clone`, `git status`, `git log --oneline -5` и проверить remote.
Подходит отдельный read-only deploy key нового репозитория или обычный
интерактивный вход GitHub на ВМ. Полный токен аккаунта в cloud-init не записывать.
PR merge и тег `v0.1.0` делать после проверки актуальной ревизии.

## Собственный TLS Registry

В controller из `/course` выполнить:

```bash
sh scripts/course/registry-certificates.sh
```

Скрипт сохраняет отдельную CA, сертификат `registry.itmo.test`, ключ и bcrypt
htpasswd в `.cache/course/registry`. Для Ubuntu 24.04 используется Python 3.12
с crypt; при переходе на другую ОС/версию Python нужно выбрать поддерживаемый
генератор bcrypt, например `htpasswd -B`.

На Windows определить адрес оболочки VM2:

```powershell
$courseRegistryAddress = docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' itmo-build-deploy-vm2
```

Передать его в controller как `COURSE_REGISTRY_ADDRESS`, затем из
`infra/course/ansible` выполнить `ansible-playbook registry.yml`.
Ansible поднимает Registry внутри VM2, устанавливает CA Docker-клиентам обеих
ВМ и добавляет приватное имя в `/etc/hosts`. TLS validation не отключается.

Через SCP передать `probe.tar` на VM1 и локальный пароль Registry в защищённый
файл пользователя. В госте:

```bash
chmod 600 registry-password
sudo docker load -i probe.tar
sudo docker login registry.itmo.test:5443 -u student --password-stdin < registry-password
sudo docker tag itmo-build-deploy-probe:0.1.0 registry.itmo.test:5443/itmo-build-deploy-probe:0.1.0
sudo docker push registry.itmo.test:5443/itmo-build-deploy-probe:0.1.0
```

На VM2 выполнить login тем же способом, `docker pull` и `docker run --rm`
этого образа. Сохранить RepoDigest и вывод программы. Для доказательства
удалённого доступа нужны результаты двух гостевых Docker daemons.

## GitVerse

Аккаунт: `Ingale`. Секретный токен локально находится в
`.cache/course/gitverse-token`; срок — 6 января 2027 года. Рядом может появиться
игнорируемая Docker config. Пользователь разрешил публичные пакеты GitVerse.

В Windows после восстановления Docker вспомогательная публикация образов:

```powershell
node scripts/course/gitverse.mjs --push
```

Но обязательное задание требует подключения ВМ. Передать токен на VM1
через SCP в файл с mode 0600, не печатать содержимое. В госте:

```bash
chmod 600 gitverse-token
sudo docker login gitverse.ru -u Ingale --password-stdin < gitverse-token
sudo docker tag itmo-build-deploy-probe:0.1.0 gitverse.ru/ingale/itmo-build-deploy-probe:0.1.0
sudo docker push gitverse.ru/ingale/itmo-build-deploy-probe:0.1.0
```

На VM2 скачать и запустить тот же image по digest. Если TLS не принимается,
проверить время гостя, chain и системные CA. Не добавлять gitverse.ru в
insecure-registries. Токен пакетов даёт чтение и запись артефактов, без управления
пользователями/организациями/репозиториями.

## Kubernetes и CD

Для размещения используйте свежие course images по RepoDigest. В Actions job
images выдаёт digest, job kubernetes скачивает именно эти образы и разворачивает
их на новом Linux runner. Рабочий Docker Desktop для этого remote job не нужен,
но GitHub должен разрешить запуск runner.

Для локального запуска:

```powershell
$env:COURSE_API_IMAGE = 'ghcr.io/ingaleee/itmo-build-deploy-api@sha256:<ФАКТИЧЕСКИЙ_DIGEST>'
$env:COURSE_WEB_IMAGE = 'ghcr.io/ingaleee/itmo-build-deploy-web@sha256:<ФАКТИЧЕСКИЙ_DIGEST>'
$env:COURSE_POSTGRES_IMAGE = 'itmo-build-deploy-postgres:0.1.0'
node scripts/course/kubernetes.mjs
```

Заменить placeholders данными успешной публикации. Digest-подобные значения
Helm lint не являются опубликованными образами. Скрипт использует только
`k3d-itmo-build-deploy-course` и собственный kubeconfig, генерирует runtime
Secrets, применяет Terraform namespace, создаёт БД/PVC, выполняет migrations,
назначает ограниченной роли БД права, разворачивает Helm и HTTPS Ingress.
Сертификат доверяется точечно через `curl --cacert`; системные CA не меняются.

При старом частично созданном кластере 8 октября порт 3443 ещё не был настроен.
Нужно отдельно восстановить или пересоздать только этот учебный кластер после
осмотра его ресурсов. Команды не должны затрагивать другие k3d clusters.
В результате должен появиться `docs/course/evidence/kubernetes.json`.
Этот стенд из одного узла не доказывает production HA.

Private GHCR требует `course-ghcr` pull Secret: в CI он создаётся из короткоживущего
`GITHUB_TOKEN` с package-read. При ручном запуске передать подходящий read-packages
токен через локальную переменную `COURSE_GHCR_TOKEN` и логин `COURSE_GHCR_USER`,
без записи в Git или report, либо заранее подготовить Secret в своём namespace.
Не печатать содержимое Secret. Опубликованные digest refs скачивает сам узел;
в k3d импортируется только локальный PostgreSQL tag. Gateway имеет собственную
БД и роль; приложение использует ограниченную runtime-роль. Курс выключает
сканирование файлов (`scanFiles=false`); отдельный ClamAV здесь не развёрнут.

## Мониторинг и логи

Проверять Compose-вариант после остановки ВМ/кластера, оставив учебный Compose app.

```powershell
node scripts/course/prepare-observability.mjs
docker compose --env-file .env.course -f infra/course/compose.yaml -f infra/course/observability/compose.yaml up -d --build prometheus grafana alertmanager loki
node scripts/course/collect-logs.mjs
```

Prometheus: http://localhost:34091; Grafana: http://localhost:34092;
Alertmanager: http://localhost:34093; Loki: http://localhost:34094.
Grafana admin password — независимое локальное значение из `.env.course`.
В Grafana provisioning содержит Prometheus и Loki datasources и dashboard
`ITMO MESH course` в папке ITMO. Он показывает `up{job="course-api"}`,
`mesh_outbox_pending`, `mesh_outbox_oldest_seconds` и логи API.

Сборщик забирает логи только из перечисленных сервисов своего course project;
исходные контейнеры не читаются. Он работает, пока открыт процесс Node.
`--once` передаёт только недавние строки и завершает работу. Loki хранит данные
в отдельном volume, retention 7 дней.
В Grafana Explore выполнить `{project="itmo-build-deploy-course",service="api"}`.
Не включать реальные ключи, cookies и пользовательские данные в screenshot отчёта.

Проверить Prometheus Targets UP, показатели, поиск строки API в Loki.
Затем остановить только course API, дождаться firing
`CourseBackendUnavailable` и вернуть API командой `compose up -d --wait api`.
Alertmanager показывает алерт локально, уведомления внешним людям не отправляет.
РПД также требует мониторинг внутри Kubernetes. После успешного deploy app
подготовлен следующий вариант, запускаемый из корня проекта:

```powershell
node scripts/course/kubernetes-observability.mjs
.cache/tools/kubectl/kubectl.exe --kubeconfig .cache/course/kubeconfig.local --context k3d-itmo-build-deploy-course -n itmo-build-deploy-course port-forward service/course-prometheus 34091:9090
```

В отдельных терминалах аналогично направить `course-grafana` 34092:3000,
`course-alertmanager` 34093:9093 и `course-loki` 34094:3100. Сервисы запущены
внутри namespace, localhost ports предоставляются временным port-forward.
Для логов выполнить `node scripts/course/collect-logs.mjs --kubernetes`.
Повторить scrape, dashboard, LogQL и alert-проверки. Для контролируемого алерта
scale только `deployment/mesh-api` в своём namespace до 0, затем вернуть 2.
Этот вариант тоже ещё не запускался. `kubernetes-observability.json`
фиксирует readiness deployments, а scrape и лог-запросы нужно записать отдельно.

Живые проверки теперь выполняются одной командой после развёртывания мониторинга:

```powershell
node scripts/course/accept-observability.mjs --test-alert
# Либо для Kubernetes:
node scripts/course/accept-observability.mjs --kubernetes --test-alert
```

Проверяются Targets UP, числовые метрики, авторизованный доступ к dashboard,
datasources и поиск уникального HTTP request marker в Loki. С `--test-alert`
отключается только учебный API до firing `CourseBackendUnavailable`, проверяется
доставка в локальный Alertmanager, затем API восстанавливается в `finally` и
проверяется новый успешный scrape. Без флага проверка алерта не засчитывается.
Для Kubernetes скрипт сам открывает временные localhost port-forward и закрывает
их при выходе. Если 34091–34094 заняты ранее открытыми port-forward, завершить
именно эти учебные процессы перед запуском. Эти acceptance checks ещё не выполнены.

В Kubernetes подготовлен node exporter 1.12.1 из [официального релиза](https://github.com/prometheus/node_exporter/releases/tag/v1.12.1).
Его DaemonSet находится в отдельном `itmo-build-deploy-metrics`: read-only host
mounts и hostPID требуют исключения из restricted Pod Security, поэтому namespace
приложения сохраняет restricted, а exporter namespace допускает такие mounts.
Сам контейнер работает без root, с read-only filesystem и без capabilities.
DaemonSet применяется только к явно выбранному учебному k3d context. Такой exporter
видит Linux-узел и общее ядро среды k3d; эти значения нельзя выдавать за показатели
Windows или доказательство лимита RAM отдельного pod. Prometheus получает CPU/RAM
узла, Kubernetes dashboard дополняется двумя панелями. Основание mounts:
[официальный node_exporter README](https://github.com/prometheus/node_exporter#docker).

Сборщик Kubernetes использует label selector и получает логи всех реплик API,
а также web/worker/dispatcher/gateway/db. Это исправляет выбор только одного pod.
Источник и namespace остаются фиксированными. Неуспешное чтение или HTTP отказ Loki
завершает проверку ошибкой; пустой прогон не создаёт успешное evidence.

## CI и доступный runner

По умолчанию `course.yml` использует Ubuntu 24.04 GitHub-hosted runner. GitHub
сейчас отклоняет запуск до первой команды из-за billing/лимита; оплаченные ресурсы
не подключались. Альтернатива, подготовленная в workflow, — отдельный собственный
Ubuntu 24.04 x64 runner с label `itmo-build-deploy`. Repository variable
`COURSE_RUNNER` должна содержать JSON:

```json
["self-hosted", "linux", "x64", "itmo-build-deploy"]
```

Регистрация runner и изменение variable ещё не выполнялись. Нужна отдельная
чистая учебная машина: Docker-role job меняет её apt sources и настройки Docker.
Запускать этот runner в исходном MESH-окружении нельзя. Требуются git, Node 22,
Python venv, Docker, curl, unzip и kubectl; подробности регистрации даёт GitHub
в Settings → Actions → Runners. Checkout и .cache этого runner считаются временными;
важные VM disks туда не переносить.

Workflow запускает проверки и backend tests перед образами, затем проверяет
Compose и сохранность БД. На main после успешных images и Ansible выполняет
Kubernetes, мониторинг, LogQL и alert recovery и сохраняет JSON artifacts.
PR не публикует образы и не запускает main deploy. Успешный pipeline и screenshots
нужно получить на реальном runner; смена labels сама по себе лабораторную не закрывает.

Для выбора runner использована [официальная документация GitHub](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/add-runners).

## Сдача

Обновить report/evidence только по реальным результатам. Заполнить ФИО и группу.
Преподавателю нужно уточнить календарную дату, зачёт/экзамен, баллы и допустимость
GitHub и локальных Terraform ВМ. После зелёного CI завершить PR merge,
main/develop и выпуск `v0.1.0`. До отдельного указания пользователя GitHub private.
Пошаговый перечень оставшихся доказательств: [CHECKLIST.md](CHECKLIST.md).
