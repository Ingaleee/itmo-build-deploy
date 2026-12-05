# DevOps Engineering · Инфраструктура, поставка и эксплуатация

Инфраструктура как код, конфигурация Linux, контейнерная сборка, CI/CD, Kubernetes и проверяемая эксплуатация.

Подтверждённый выпуск: **0.2.3**, ревизия d1a9d613a74000a779c66f52f3ed77912ca0b468.

[Интерактивное руководство](index.html) · [Runbook](../course/RUNBOOK.md) · [Протоколы](release-evidence.json) · [Релиз](https://github.com/Ingaleee/itmo-build-deploy/releases/tag/v0.2.3)

![Build & Deploy Engineering](assets/platform-overview.svg)

## Обзор: Инфраструктура. Поставка. Эксплуатация.

Единый DevOps-контур: от управляемых исходников и конфигурации серверов до публикации образов, обновления Kubernetes и проверки работающей среды.

### Результат инженерной работы

Созданы две независимые Ubuntu ВМ с KVM и K3s, инфраструктурный модуль Terraform, конфигурация Ansible и контейнерная сборка. GitHub Actions выполняет полный цикл после push; GitLab CI независимо проверяет и публикует ту же ревизию. Поставка завершается проверкой данных, метрик, журналов, алерта и восстановления.

### Что развёртывается

Нагрузка состоит из frontend, HTTP API, PostgreSQL, worker, dispatcher и gateway-симулятора. Это разные процессы с общей схемой данных и разными жизненными циклами. Их используют для проверки миграций, сетевых связей, persistent volumes и обновлений; продуктовая модель приложения не определяет устройство платформы поставки.

### Владельцы ответственности

Terraform управляет сетью и launchers. Ansible конфигурирует Linux. Dockerfiles формируют артефакты, Registry хранит их. Установщик K3s подготавливает server/agent, Helm задаёт workloads. CI координирует последовательность и проверяет конечное состояние. Только GitHub управляет постоянным deploy.

### Идентичность принятого выпуска

Выпуск 0.2.3 принят на d1a9d613. Оба CI завершились успешно; три образа каждого пути независимо проверены по digest, OCI revision и linux/amd64. Архив содержит 24 протокола. Редакция документации и ревизия принятой нагрузки различаются и не подменяют друг друга.

| Этап | Код конфигурации | Критерий завершения |
| --- | --- | --- |
| Provision | Terraform / QEMU | Два независимых гостя, repeat plan без изменений |
| Configure | Ansible / inventory / roles | Рабочие сервисы, повторное применение без лишних изменений |
| Build | Dockerfiles / CI | Тесты, три образа и опубликованные immutable digests |
| Deploy | Migration Job / Helm | Готовые workloads, новая версия и сохранённые данные |
| Operate | Prometheus / Loki / Grafana / Alertmanager | Сигналы обоих узлов, найденные журналы, алерт и восстановление |

## Инфраструктура: Два Linux-гостя и управляемая топология

Узлы Kubernetes — полноценные Ubuntu ВМ с независимыми ядрами и дисками. Контейнер launcher управляет QEMU, а не подменяет гостевую операционную систему.

### Топология и виртуализация

VM1 — K3s control-plane и workloads, VM2 — worker. Оба гостя используют Ubuntu 24.04.5, по 2048 MiB RAM, 8 и 4 vCPU. KVM проверяется бездисковой QMP-пробой до открытия qcow2. Boot ID, machine ID и DMI UUID сверяются по SSH и Kubernetes NodeInfo: старый Ready после reboot не принимается за актуальную загрузку.

### Terraform и жизненный цикл

Модуль infra/course/kubernetes-two-vm/terraform создаёт сеть и два launchers с отдельными портами, label владельца и закреплённым Docker provider 4.7.0. Launchers создаются остановленными, затем запускаются последовательно. State и qcow2-диски находятся вне Git; смена launcher не удаляет гостевые данные. Реальный apply и повторный plan с exit 0 выполнены.

### Сеть и управление

Вторая NIC course0 соединяет 172.29.240.11 и 172.29.240.12 через QEMU Ethernet socket. Внутри K3s используется Flannel и Service DNS. Проверяются HTTP между pod на разных узлах, DNS Service и host NodePort. SSH 3421/3422, API 3464 и HTTPS 3443 публикуются на loopback Windows.

### Конфигурация Ansible

Роль docker_host устанавливает Docker Engine и Compose plugin, настраивает daemon и logging. Inventory и playbooks проверяют точные hostname и тип виртуализации. Отдельный playbook устанавливает NFS-клиенты и сервер VM1; повторный converge завершился с changed=0. Локальное применение, удалённый SSH и CI syntax check — разные подтверждения, они отмечены отдельно.

### Ресурсный бюджет

Для загрузки двух гостей требуется 4992 MiB Linux MemAvailable с накладными расходами QEMU; сборка проверяет 20 GiB диска. Сборочная Ubuntu и кластер исполняются последовательно. Явный COURSE_VM_ACCELERATOR=kvm запрещает тихий переход к медленному TCG. Чистая остановка сохраняет диски и состояние; чужие контейнеры и ВМ не являются ресурсами этого контура.

| Ресурс | Владелец | Что сохраняется |
| --- | --- | --- |
| Сеть и launcher-контейнеры | Terraform | Согласованная конфигурация и state |
| qcow2-диски | Окружение гостей | ОС, кластер, PostgreSQL и файлы |
| Docker / NFS configuration | Ansible | Пакеты, сервисы, exports и права |
| Deployments / Services / policies | Helm и Kubernetes | Декларативное состояние нагрузки |

## Сборка и Registry: Проверенный образ становится единицей поставки

Сборка отделена от исполнения; происхождение исходников и содержимое образа сохраняются как разные идентификаторы.

### Multi-stage и слои

Dockerfile API отделяет зависимости, verification и runtime. Lockfiles копируются до исходного кода: неизменившиеся зависимости используют кеш. В runtime не переносится compiler toolchain. Установочные пакеты и внешние repositories могут измениться, поэтому commit SHA не заменяет фактический digest полученного образа.

### Runtime-профиль

Сервисы исполняются без root. Kubernetes-профиль использует read-only root filesystem, отдельные writable tmp/storage mounts, seccomp RuntimeDefault, drop ALL capabilities и запрет privilege escalation. Startup/readiness/liveness решают разные задачи. TCP readiness PostgreSQL проверяет основную службу, а не временный Unix socket инициализации.

### Compose и хранение

Compose задаёт семь постоянных сервисов, bridge DNS, health checks, зависимости и volumes. API и фоновые процессы отделены от БД. Приёмка запускает реальные собранные образы, пересоздаёт контейнер PostgreSQL и читает прежнюю SQL-запись. Удаление volume не входит в обычный повторный запуск.

### Private Registry и уникальный SHA

Основные CI публикуют API, web и PostgreSQL в private GitLab Registry. GitHub и GitLab используют разные prefixes. Тег sha-FULL_COMMIT_SHA удобен для поиска; деплой получает image@sha256:digest непосредственно из build job. Независимый read-only токен проверяет manifest, config hash, OCI revision и linux/amd64.

### TLS Registry и GitVerse

Отдельный сценарий поднимает Registry с TLS, аутентификацией и собственным CA. В GitVerse выполнены публикация с VM1 и pull/run с VM2; идентичность полученного образа проверена. Этот сценарий подтверждает межмашинный обмен артефактами и не подменяет Registry основного CI.

| Идентификатор | Назначение | Использование |
| --- | --- | --- |
| SemVer 0.2.3 | Совместимость и навигация по выпуску | Release и /release.json |
| Полный commit SHA | Исходная ревизия | Тег образа и OCI revision |
| SHA-256 digest | Конкретные байты артефакта | Immutable reference в deploy |

## CI/CD: От git push до принятого состояния кластера

GitHub Actions управляет полным deploy. GitLab CI независимо проверяет и публикует тот же код. Только один контроллер меняет постоянное окружение.

### Gates перед публикацией

Lint проверяет синтаксис, контракты, TypeScript, границы, regression tests, Helm и Terraform. Backend выполняет тесты и Ruby lint. Ansible проверяется в отдельной Ubuntu. Только успешные предшественники открывают сборку трёх runtime-образов. Ошибка обязательной проверки останавливает цепочку.

### Изоляция runner

Linux jobs работают в выделенной Ubuntu WSL с собственным rootless Docker, socket, data-root и CLI config. Перед job проверяется engine identity. Runner не получает Docker Desktop socket. Одноразовый Windows runner выполняет только trusted deploy с явными kubeconfig, context и каталогом runtime.

### Последовательное переключение среды

CI-host выполняет Linux jobs по одному. После публикации и Compose-приёмки он останавливает только свою сборочную WSL, запускает две ВМ, проверяет current-boot identities и сеть и выдаёт однократный deploy runner. Последний полный прогон прошёл это переключение без ручного создания runner.

### Миграция и rolling update

Опубликованные digests передаются без пересборки. Отдельный migration Job получает owner role, затем runtime-права применяются к рабочим процессам. Helm ожидает rollout. Квота учитывает не только steady workloads, но также migration и surge pods; проверки отвергают прежний недостаточный бюджет CPU.

### Размещение при обновлении

Topology spread использует pod-template-hash. Счётчик реплик новой версии не зависит от старого ReplicaSet: две API остаются на разных hostname при maxSurge=1/maxUnavailable=0. Регрессия исходного selector была обнаружена в реальном CI, исправление проверено обновлением и заменой пода.

### Что завершает pipeline

Приёмка проверяет HTTPS chain/hostname, /release.json, запись и чтение данных, идемпотентный повтор, общий файл и замену API-пода. Прежние сессия, запись БД и файл из 0.2.1 прочитаны в 0.2.3. Затем проверяются сигналы наблюдаемости и контролируемый отказ с восстановлением.

### Проверить исходники и инфраструктурные файлы

```powershell
node scripts/course/verify.mjs --infrastructure
```

Не запускает ВМ, не выполняет apply и deploy. Требует установленных инфраструктурных validators.

## Эксплуатация: Управляемые данные и воспроизводимые процедуры

Каждая операция имеет предусловия, область воздействия и наблюдаемый результат. Запуск, обновление и остановка сохраняют постоянные данные.

### Общий файловый том

Ansible настраивает NFS RWX на VM1 с export только двум guest IP и root_squash. UID/GID 10001 одинаков у процессов приложения. Проверены запись и чтение с обоих гостей, отказ root и удаление временной пробы. Kubernetes PVC связывает один каталог с обеими API-репликами; доступность файла повторно проверяется после замены пода.

### Очереди как runtime-зависимость

Worker и dispatcher требуют рабочей БД очереди и исполнения заданий. Compact profile использует штатный async supervisor Solid Queue и два worker-потока. Отдельная проверка поставила отложенные задания в critical/events/default/files, дождалась настоящих потребителей и прочитала файлы-результаты. Один Running worker без результата задания не считается достаточным подтверждением.

### Диагностика неуспешного выпуска

Зафиксировать source SHA, image digests, migration Job, rollout status, pod events и сообщения конкретного сбоя. Ready сравнивается с актуальным boot ID и HTTP. Проблемы диска, сети и engine отделяются от ошибок нагрузки. Завершённые CI-этапы сохраняют свою ревизию; конфигурация не меняется вручную ради зелёного результата.

### Восстановление и rollback

Замена API-пода проверена с сохранением данных. Полный dump основной БД восстановлен в отдельную временную БД с проверкой схемы и записей; исходная БД не заменялась. Helm rollback допустим при совместимой схеме. Образ не откатывает данные автоматически, а локальный restore не проверяет offsite-хранение или совместную копию БД/очереди/файлов.

### Штатная остановка

Завершить собственные port-forward, остановить гостей по SSH и дождаться выхода обоих QEMU. Диски, Terraform state и PVC не удаляются. Нельзя одновременно открыть qcow2 через разные launchers. При работе на ограниченном host сборка и две ВМ разделяются по времени; обязательное восстановление временно остановленных разрешённых ресурсов проверяется отдельно.

### Запустить две Ubuntu ВМ

```powershell
$env:COURSE_VM_ACCELERATOR='kvm'
node scripts/course/two-vm-launcher.mjs start
```

Требует подготовленных дисков, KVM и достаточных ресурсов. Проверяет владение launchers и не открывает чужие диски.

### Проверить кластер и межузловую сеть

```powershell
node scripts/course/two-vm-kubernetes.mjs verify
```

Проверяет identities текущей загрузки, два Ready узла, HTTP между узлами, Service DNS и NodePort.

### Применить конфигурацию общего тома

```powershell
node scripts/course/ansible-storage.mjs
```

Применяет NFS-конфигурацию, повторяет converge и проверяет доступ под UID/GID приложения.

### Проверить отказ и восстановление наблюдаемости

```powershell
$env:COURSE_CLUSTER_PROFILE='two-vm'
node scripts/course/accept-observability.mjs --kubernetes --test-alert
```

Только в выделенном окружении: временно меняет число API replicas, проверяет алерт и восстанавливает исходное состояние.

### Штатно выключить гостей

```powershell
node scripts/course/two-vm-launcher.mjs stop
```

Ожидает чистого завершения обоих гостей, сохраняет qcow2 и состояние кластера.

## Наблюдаемость: Метрики, журналы и проверенное восстановление

Контур наблюдаемости принимается по данным обеих машин и реальному отказу. Наличие dashboard или YAML-правила само по себе не подтверждает доставку сигнала.

### Метрики узлов и Kubernetes

Prometheus обнаруживает node-exporter по pod metadata и сохраняет node label. Проверяются CPU, доступная RAM и корневая ext4-файловая система VM1 и VM2. kube-state-metrics добавляет Ready узлов и доступные replicas deployments. Значения должны быть свежими и конечными, второй узел не должен исчезать в усреднении.

### Журналы и визуализация

Grafana provisioned dashboard содержит 9 панелей. Loki собирает журналы выделенного namespace. Проверка записывает уникальный marker и находит его LogQL-запросом. Это подтверждает путь от источника журнала до поиска, отдельно от наличия pod коллектора.

### Алерт и обязательное восстановление

Проверка временно отключает API, ожидает CourseBackendUnavailable в состоянии firing у Prometheus и active у Alertmanager. В finally восстанавливаются replicas, затем проверяется API scrape UP. Протокол 0.2.3 фиксирует все три состояния. Внешняя доставка уведомлений не входит в этот локальный сценарий.

### Границы отказоустойчивости

Два API-процесса на разных ВМ улучшают размещение нагрузки, но control-plane, PostgreSQL и NFS server остаются единичными. Отказ диска и полная потеря VM1 требуют иного контура резервирования. Численные SLO, RTO и RPO не выводятся из единичной приёмки и нуждаются в согласованной нагрузке и замерах.

| Сигнал | Источник | Проверка |
| --- | --- | --- |
| CPU / RAM / root disk | node-exporter | Оба node labels, конечные значения, корневая ФС |
| Ready / replicas | kube-state-metrics | Состояние узлов и deployments |
| Журналы | Loki | Уникальный marker найден LogQL |
| Визуализация | Grafana | Dashboard UID и 9 панелей |
| API unavailable | Prometheus / Alertmanager | Firing → active → API restored |

## Безопасность: Доступы и границы исполнения

Полномочия разделяются между сборкой, миграцией, runtime и операторами. Секреты передаются конфигурацией окружения, без включения в код или документацию.

### Секреты и Registry credentials

Токены Registry разделены на публикацию и read-only pull. В CI используются защищённые переменные и временный CLI config; кластер получает отдельный pull Secret. DB runtime и migration роли хранятся в разных Secrets. SSH private keys, state, токены и continuity cookies остаются вне Git и протоколов.

### TLS, SSH и вход

SSH проверяет известный host key. HTTPS acceptance закрепляет CA и hostname; Host policy отклоняет посторонний Host и переопределяет недоверенный X-Forwarded-Host. Административные порты публикуются только на loopback. Частный CA не устанавливается глобально ради обхода предупреждения браузера.

### Kubernetes least privilege

Workload не получает service account token автоматически. Runtime работает без root, лишних capabilities и записи в root filesystem. NetworkPolicy ограничивает связи компонентов. Dashboard viewer имеет read-only RBAC без чтения Secrets и мутаций; отдельные разрешения проверяются API, а не предполагаются по названию роли.

### Доверенная CI-среда

Engine identity и namespace ресурсов проверяются до исполнения. Изоляция rootless Docker защищает от случайного использования Desktop engine; она не объявляется sandbox для произвольного враждебного кода. Постоянный deploy разрешён только доверенному private main; входы pull request не получают право менять стенд.

## Решения: Архитектурный выбор и его последствия

Решения связывают задачу эксплуатации, выбранный механизм и цену сопровождения. Они описывают действующую реализацию, а не перечень желаемых технологий.

### ADR-001: K3s в двух независимых гостях

Использовать полноценные Ubuntu server/agent с аппаратным KVM и отдельными дисками.

**Основание.** Нужны настоящие kubelet/containerd, current-boot identities и межузловые связи в ограниченном бюджете памяти.

**Последствия.** Один control-plane и локальные диски ограничивают HA; сам факт двух узлов не резервирует данные.

### ADR-002: Immutable image refs

Передавать digest из build job в deploy, сохраняя полный source SHA в теге и OCI metadata.

**Основание.** Проверка и поставка должны относиться к известному артефакту без пересборки на узле.

**Последствия.** Нужны доступ к Registry и сохранение прежних digests для rollback; совместимость схемы рассматривается отдельно.

### ADR-003: Отдельная миграция

Менять схему отдельным Job с owner role до rollout runtime-процессов.

**Основание.** Несколько API-реплик не должны конкурировать за миграцию или постоянно обладать правами владельца схемы.

**Последствия.** Поставка требует совместимой миграции; откат контейнера не возвращает прежние данные автоматически.

### ADR-004: Выделенный rootless build engine

Выполнять Linux CI в отдельной Ubuntu и принимать только проверенный Docker engine.

**Основание.** Docker socket даёт широкий контроль над движком, имена контейнеров не изолируют чужие проекты.

**Последствия.** Нужно обслуживать runner, кеши и отдельный engine; job блокируется при несовпадении идентичности.

### ADR-005: Наблюдаемость через отказ

Проверять Loki уникальным marker, alert — отключением API с обязательным восстановлением.

**Основание.** Готовые exporter и dashboard не гарантируют, что нужный сигнал дошёл до потребителя.

**Последствия.** Проверка временно нарушает доступность только выделенной среды и не подтверждает внешние уведомления.

### ADR-006: Общие файлы через NFS RWX

Использовать NFS в закрытой гостевой сети, одинаковый UID/GID и root_squash.

**Основание.** Две API-реплики на разных машинах должны читать один файл до и после замены пода.

**Последствия.** VM1 остаётся единственным NFS server; общий доступ не обеспечивает независимую резервную копию.

### ADR-007: Один владелец deploy

GitHub обновляет постоянный стенд; GitLab независимо проверяет и публикует в отдельный Registry prefix.

**Основание.** Два CI не должны одновременно выполнять миграции, Helm upgrade или менять один Terraform state.

**Последствия.** Успех GitLab build не означает deploy; переключение владельца поставки требует отдельного решения.

### ADR-008: Распределение внутри ревизии

Topology spread группирует поды по pod-template-hash; размещение проверяется после rollout и replacement.

**Основание.** Selector, смешивающий старые и новые ReplicaSet, оставлял две API-реплики на одном узле. Отказ воспроизведён при настоящем выпуске.

**Последствия.** Для штатной двухрепличной поставки требуются два подходящих узла; это не HA control-plane или БД.

## Протоколы приёмки

| Проверка | Ревизия | Источник |
|---|---|---|
| Две независимые Ubuntu ВМ | d1a9d613a740 | [Результат](release-evidence.json) |
| Terraform: apply и повторный plan | d1a9d613a740 | [Результат](release-evidence.json) |
| Поставка образов по digest | d1a9d613a740 | [Результат](release-evidence.json) |
| Обновление и сохранность данных | d1a9d613a740 | [Результат](release-evidence.json) |
| Состав наблюдаемости | d1a9d613a740 | [Результат](release-evidence.json) |
| Метрики, алерт и восстановление | d1a9d613a740 | [Результат](release-evidence.json) |
| Backend: RSpec и RuboCop | d1a9d613a740 | [Результат](release-evidence.json) |
| Данные после пересоздания PostgreSQL | d1a9d613a740 | [Результат](release-evidence.json) |
| Интеграционный запуск Compose | d1a9d613a740 | [Результат](release-evidence.json) |
| HTTPS и файлы интерфейса | d1a9d613a740 | [Результат](release-evidence.json) |
| Маршрутизация и Host policy | d1a9d613a740 | [Результат](release-evidence.json) |
| GitHub: происхождение образов | d1a9d613a740 | [Результат](release-evidence.json) |
| GitLab: происхождение образов | d1a9d613a740 | [Результат](release-evidence.json) |
| Ansible в текущем CI | d1a9d613a740 | [Результат](release-evidence.json) |
| Доставка журналов | d1a9d613a740 | [Результат](release-evidence.json) |
| GitHub Actions: полный цикл | d1a9d613a740 | [Результат](release-evidence.json) |
| GitLab CI: проверка и публикация | d1a9d613a740 | [Результат](release-evidence.json) |
| Обработка четырёх очередей · отдельный прогон | 36d678a8b3e2 | [Результат](../course/evidence/compact-queue-acceptance.json) |
| NFS: доступ и UID/GID · отдельный прогон | 36d678a8b3e2 | [Результат](../course/evidence/shared-storage-acceptance.json) |
| Registry и GitVerse · отдельный прогон | d35fb796e6ae | [Результат](../course/evidence/registry.json) |
| Логическое восстановление БД · отдельный прогон | 1e48ae623f32 | [Результат](../course/evidence/database-restore.json) |

Протоколы фиксируют конкретный прогон и не означают, что ресурсы запущены постоянно. Один control-plane, один PostgreSQL и один NFS server остаются точками отказа.

## Галерея

### Grafana: метрики и логи

![Grafana: метрики и логи](../course/screenshots/grafana-dashboard.png)

Ранее сохранённое наблюдение приложения; результаты двухмашинного контура приведены отдельно.

### GitLab pipeline

![GitLab pipeline](../course/screenshots/gitlab-success.png)

Исторический pipeline. Текущие GitHub и GitLab прогоны 0.2.3 доступны по ссылкам принятого выпуска.

### Два KVM launcher

![Два KVM launcher](../course/screenshots/docker-kvm-two-vm-running-2026-12-04.jpg)

Docker Desktop с двумя запущенными Ubuntu-гостями. Идентичности проверены по SSH и Kubernetes API.

### Изоляция сборочной Ubuntu

![Изоляция сборочной Ubuntu](../course/screenshots/docker-wsl-isolation-2026-12-03.png)

Отдельный WSL-профиль CI. Rootless Docker проверяется по engine ID и data-root.

### Доступ к приватному Registry

![Доступ к приватному Registry](../course/screenshots/gitlab-registry-access-2026-12-03.jpg)

Сохранённая настройка доступа. Значения токенов не входят в документацию.

### CPU обоих узлов

![CPU обоих узлов](../course/screenshots/two-vm-cpu-2026-12-04.jpg)

Серии CPU с node labels VM1 и VM2. Сохранённое наблюдение двухмашинного стенда.

### Память обоих узлов

![Память обоих узлов](../course/screenshots/two-vm-memory-2026-12-04.jpg)

Память каждого Ubuntu-гостя, отдельно от физической памяти Windows.

### Корневые диски Ubuntu

![Корневые диски Ubuntu](../course/screenshots/two-vm-root-disk-2026-12-04.jpg)

Корневые файловые системы обеих ВМ; tmpfs и overlay исключены. Сохранённый снимок стенда.

## Спецификации

- [Kubernetes: Service и маршрутизация](https://kubernetes.io/docs/concepts/services-networking/service/)
- [Kubernetes: ReplicaSet](https://kubernetes.io/docs/concepts/workloads/controllers/replicaset/)
- [K3s: требования среды и сетевые порты](https://docs.k3s.io/installation/requirements)
- [Dashboard v2.7.0: исходный манифест](https://github.com/kubernetes/dashboard/blob/v2.7.0/aio/deploy/recommended.yaml)
- [containerd: импорт и идентичность образов](https://github.com/containerd/containerd/blob/v2.2.3/cmd/ctr/commands/images/import.go)
- [Go: настройки совместимости GODEBUG](https://go.dev/doc/godebug#go-124)
- [Metrics Server: параметры v0.8.1](https://github.com/kubernetes-sigs/metrics-server/blob/v0.8.1/docs/command-line-flags.txt)
- [Semantic Versioning 2.0.0](https://semver.org/lang/ru/)
- [Kubernetes: persistent volumes и режимы доступа](https://kubernetes.io/docs/concepts/storage/persistent-volumes/)
- [Ubuntu: NFS](https://ubuntu.com/server/docs/how-to/networking/install-nfs/)
- [Docker: rootless mode](https://docs.docker.com/engine/security/rootless/)
- [Docker: кеш сборки](https://docs.docker.com/build/cache/optimize/)
- [rsync: справочник](https://rsync.samba.org/ftp/rsync/rsync.1)
- [Terraform Docker provider: порты остановленных контейнеров](https://github.com/kreuzwerker/terraform-provider-docker/pull/842)
- [Docker: общий бюджет WSL backend](https://docs.docker.com/desktop/features/vmm/)
- [Solid Queue 1.7.0: штатный async supervisor и config_file](https://github.com/rails/solid_queue/tree/v1.7.0)
- [Kubernetes: topology spread по ревизии ReplicaSet](https://kubernetes.io/docs/concepts/scheduling-eviction/topology-spread-constraints/)
