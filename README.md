<p align="center">
  <img src="docs/engineering/assets/platform-overview.svg" alt="Build & Deploy Engineering — инфраструктура, автоматическая поставка и эксплуатация" width="1200">
</p>

<p align="center">
  <a href="#инфраструктура">Инфраструктура</a> ·
  <a href="#контейнеризация-и-registry">Контейнеры и Registry</a> ·
  <a href="#cicd">CI/CD</a> ·
  <a href="#kubernetes-и-данные">Kubernetes</a> ·
  <a href="#наблюдаемость">Наблюдаемость</a> ·
  <a href="docs/engineering/index.html">Инженерное руководство</a>
</p>

# Build & Deploy Engineering

**Воспроизводимая инфраструктура и полный цикл поставки контейнерного приложения на двухузловой Kubernetes**

Репозиторий объединяет инфраструктуру как код, конфигурацию Linux-серверов,
контейнерную сборку, публикацию артефактов, автоматическое развёртывание и
эксплуатационные проверки. Изменение проходит путь от git push до работающей
версии с проверкой данных, метрик, журналов и восстановления после отказа.

В качестве нагрузки используется приложение с frontend, API, PostgreSQL,
worker и dispatcher. Оно позволяет проверять реальные миграции, файловое
хранилище и обновления с сохранением состояния. MESH — имя этой нагрузки.

| Проверенный контур        | Автоматизация                                    | Идентичность артефактов                   | Контроль результата                                      |
| ------------------------- | ------------------------------------------------ | ----------------------------------------- | -------------------------------------------------------- |
| Две Ubuntu ВМ · KVM · K3s | Terraform · Ansible · GitHub Actions · GitLab CI | Полный commit SHA + OCI revision + digest | HTTPS · данные · метрики · логи · алерт · восстановление |

[Отчёт о поставке и эксплуатации 0.2.3](docs/course/FINAL_REPORT.md) ·
[Принятый выпуск 0.2.3](https://github.com/Ingaleee/itmo-build-deploy/releases/tag/v0.2.3) ·
[GitHub CI](https://github.com/Ingaleee/itmo-build-deploy/actions/runs/47430602301) ·
[GitLab CI](https://gitlab.com/Ingaleee/itmo-build-deploy/-/pipelines/3155601002) ·
[24 протокола проверок](docs/engineering/release-evidence.json)

## Инженерный контур

```mermaid
flowchart LR
    Git[Git / исходники и конфигурация] --> Verify[Проверки и тесты]
    Verify --> Build[Контейнерная сборка]
    Build --> Registry[Private Registry / SHA + digest]
    Registry --> Deploy[Миграции / Helm rollout]
    Deploy --> Accept[Приёмка HTTPS и данных]
    Accept --> Observe[Метрики / логи / alert / recovery]
    Terraform[Terraform / сеть и launchers] --> Cluster[K3s / две Ubuntu ВМ]
    Ansible[Ansible / Docker и NFS] --> Cluster
    Cluster --> Deploy
```

| Область                  | Реализация                                                             | Проверяемое свойство                                              |
| ------------------------ | ---------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Git и Linux              | Приватные репозитории, SSH с проверкой host key, read-only deploy key  | Изолированная рабочая копия и доступ с ВМ                         |
| Infrastructure as Code   | Terraform, Docker provider, отдельные qcow2-диски                      | Настоящий apply и повторный plan без изменений                    |
| Configuration Management | Ansible role Docker, inventory, NFS playbook                           | Применение и повтор с changed=0                                   |
| Контейнеризация          | Multi-stage Dockerfiles, отдельные runtime-образы, Compose             | Совместный запуск, health checks и persistent volumes             |
| Registry                 | Private GitLab Registry, отдельный TLS Registry, GitVerse              | Push/pull между машинами, проверка digest и OCI revision          |
| CI/CD                    | GitHub Actions и GitLab CI на выделенном rootless Docker               | Рабочий push-run от проверки до публикации; один владелец deploy  |
| Kubernetes               | K3s server/agent, Helm, migration Job, probes, Secrets и NetworkPolicy | Обновление приложения и восстановление подов на двух узлах        |
| Observability            | Prometheus, Grafana, Loki, Alertmanager, exporters                     | CPU/RAM/диск каждого узла, поиск журналов, алерт и восстановление |

## Инфраструктура

Кластер работает в двух полноценных Ubuntu 24.04.5 ВМ с независимыми ядрами,
machine ID, boot ID и дисками. Docker-контейнеры служат launcher для QEMU,
а Kubernetes nodes находятся внутри Ubuntu-гостей. Аппаратный KVM проверяется
до открытия дисков отдельной бездисковой пробой.

```mermaid
flowchart TB
    Host[Windows / Docker Desktop Linux backend]
    TF[Terraform / сеть и два QEMU launcher] --> Host
    Host --> VM1
    Host --> VM2
    subgraph VM1[Ubuntu VM1 / K3s control-plane]
      CP[API server / scheduler / controller]
      API1[API replica 1]
      DB[(PostgreSQL / persistent disk)]
      NFS[(NFS server / RWX)]
    end
    subgraph VM2[Ubuntu VM2 / K3s worker]
      Agent[kubelet / containerd]
      API2[API replica 2]
    end
    API1 --> DB
    API2 --> DB
    API1 --> NFS
    API2 --> NFS
    VM1 <-->|course0 / Flannel / Service DNS| VM2
```

**Terraform** управляет сетью и двумя остановленными launchers. Сценарий запуска
проверяет владение ресурсами, память, диск и доступность Ethernet peer, затем
последовательно запускает гостей. qcow2-диски отделены от жизненного цикла
контейнера. Повторный plan после реального apply завершился с exit 0.

**Ansible** устанавливает Docker Engine и Compose plugin, конфигурирует daemon
и общее NFS-хранилище. Export ограничен двумя адресами гостевой сети, использует
root_squash и UID/GID приложения. Повторная настройка NFS завершилась с changed=0
на обоих гостях; отдельно проверены чтение, запись и отказ записи от root.

| Параметр        | VM1                       | VM2           |
| --------------- | ------------------------- | ------------- |
| Роль Kubernetes | Control-plane + workloads | Worker        |
| Гостевая сеть   | 172.29.240.11             | 172.29.240.12 |
| RAM             | 2048 MiB                  | 2048 MiB      |
| vCPU            | 8                         | 4             |
| SSH с хоста     | Loopback 3421             | Loopback 3422 |

Сборочная Ubuntu CI и двухмашинный стенд запускаются последовательно.
Проверки ресурсов учитывают общий бюджет WSL; чужие проекты автоматически
не останавливаются. [Подробности и команды](docs/course/RUNBOOK.md).

## Контейнеризация и Registry

Dockerfiles разделяют зависимости, verification и runtime. Lockfiles копируются
до исходников для повторного использования слоёв. Runtime-процессы запускаются
без root; данные вынесены в volumes. В Kubernetes применяются read-only root
filesystem, отдельные writable mounts и отказ от дополнительных capabilities.

Compose объединяет семь постоянных сервисов: edge, web, API, PostgreSQL,
worker, dispatcher и gateway. Он задаёт bridge-сеть, DNS сервисов, health checks,
зависимости и отдельные volumes. Приёмка пересоздаёт контейнер БД и проверяет
сохранность контрольной записи.

В основном pipeline публикуются **три образа: API, web и PostgreSQL**.
Каждый получает тег sha с полным commit SHA. Деплой использует возвращённый
сборкой digest; независимое read-only чтение проверяет OCI revision,
конфигурацию и платформу linux/amd64. GitHub и GitLab используют разные
Registry prefixes и не перезаписывают артефакты друг друга.

Отдельно реализованы собственный Registry с TLS и публикация в GitVerse:
образ отправляется с одной ВМ, скачивается и исполняется на второй с проверкой
идентичности. Registry credentials и CA относятся к конфигурации окружения,
а не включаются в образы.

## CI/CD

**GitHub Actions — единственный владелец автоматического deploy.**
GitLab CI независимо проверяет тот же исходный код, публикует образы и выполняет
Compose-приёмку. Это позволяет сравнить два CI-пути без конкурирующих миграций
и обновлений одного Helm release.

```mermaid
sequenceDiagram
    participant Git as git push
    participant CI as GitHub Actions
    participant Reg as Private Registry
    participant K8s as K3s / Helm
    participant Mon as Observability
    Git->>CI: Коммит main
    CI->>CI: Контракты, тесты, Ansible и проверки IaC
    CI->>Reg: API / web / PostgreSQL + sha-FULL_SHA
    Reg-->>CI: Immutable image digests
    CI->>CI: Compose acceptance / остановка сборочной WSL
    CI->>K8s: Проверка двух ВМ / migration Job / rollout
    CI->>K8s: HTTPS / новая версия / прежние данные / замена pod
    CI->>Mon: Метрики и Loki marker / контролируемый отказ API
    Mon-->>CI: Firing + active / восстановленный API
```

Linux jobs исполняются в отдельной Ubuntu с собственным rootless Docker,
socket и data-root. Перед выполнением проверяется идентичность engine.
Одноразовый Windows runner принимает только доверенный этап поставки с явным
kubeconfig/context. CI-host последовательно переключает среды внутри
доступного бюджета памяти.

Инструменты и Terraform provider закреплены версиями и контрольными суммами.
Проверенный кеш архивов хранится вне очищаемого job checkout. Проверки
отвергают повреждённый кеш и несоответствие инфраструктурного профиля.

## Kubernetes и данные

Helm управляет deployments, services, конфигурацией, probes и сетевыми политиками.
Изменение схемы выполняется отдельным migration Job с отдельной ролью БД.
Runtime-процессы используют ограниченные полномочия. Registry pull credential
передаётся через Kubernetes Secret.

Две API-реплики распределяются по hostname с учётом pod-template-hash.
Так старые и новые ReplicaSet не искажают распределение при rolling update
с maxSurge=1 и maxUnavailable=0. Общие файлы доступны через NFS ReadWriteMany;
PostgreSQL хранит состояние на отдельном persistent volume.

Приёмка проверяет ожидаемую версию через HTTPS, данные предыдущего принятого
выпуска, доступ к общему файлу с обеих реплик и сохранность после удаления
одного API-пода. Распределение по двум ВМ проверяется повторно после восстановления.

Дополнительные проверки Kubernetes охватывают ReplicaSet: удаление пода,
появление нового UID, масштабирование с трёх до пяти реплик и HTTP каждой
реплики. Dashboard настроен с read-only RBAC; его доступ и ограничение
полномочий проверяются отдельно от готовности workload.

## Наблюдаемость

| Сигнал                  | Сбор                                             | Проверка                                          |
| ----------------------- | ------------------------------------------------ | ------------------------------------------------- |
| CPU, RAM, корневой диск | node-exporter → Prometheus, отдельный node label | Свежие конечные значения обоих Ubuntu-гостей      |
| Состояние Kubernetes    | kube-state-metrics                               | Ready обоих узлов, доступные replicas deployments |
| Метрики нагрузки        | API scrape                                       | Доступность target и прикладные gauges            |
| Журналы                 | Loki                                             | Уникальный marker найден запросом LogQL           |
| Визуализация            | Grafana                                          | Provisioned dashboard и 9 панелей                 |
| Отказ и восстановление  | Prometheus → Alertmanager                        | Firing, active и возврат API target в UP          |

![Grafana: сохранённый обзор метрик и логов](docs/course/screenshots/grafana-dashboard.png)

Снимок Grafana относится к ранее проверенному контуру. Приёмка двухмашинного
выпуска 0.2.3 сохранена отдельно с точной ревизией и результатами всех сигналов.

<details>
<summary><strong>CPU, память и корневые диски двух Ubuntu ВМ</strong></summary>

![CPU двух ВМ](docs/course/screenshots/two-vm-cpu-2026-12-04.jpg)
![Память двух ВМ](docs/course/screenshots/two-vm-memory-2026-12-04.jpg)
![Корневые диски двух ВМ](docs/course/screenshots/two-vm-root-disk-2026-12-04.jpg)

Сохранённые наблюдения работающего стенда. Это метрики гостей VM1 и VM2,
отдельно от физической Windows и файловых систем контейнеров.

</details>

## Проверенный результат

| Сценарий        | Результат                                                          |
| --------------- | ------------------------------------------------------------------ |
| Provisioning    | Terraform apply; повторный plan exit 0; два независимых KVM-гостя  |
| Сеть кластера   | Два Ready узла, pod HTTP между узлами, Service DNS и host NodePort |
| Полный pipeline | GitHub: 5 jobs; GitLab: 4 jobs — все успешно на d1a9d613           |
| Артефакты       | Три image digest каждого CI независимо проверены read-only токеном |
| Обновление      | Выпуск 0.2.3; прежние сессия, запись БД и файл из 0.2.1 доступны   |
| Замена pod      | Новый UID, данные сохранены, API остаются на разных ВМ             |
| Наблюдаемость   | Метрики двух узлов, Loki marker, Grafana, алерт и восстановление   |

Протоколы относятся к конкретной ревизии и окружению. Один control-plane,
единственные PostgreSQL и NFS server остаются точками отказа. Логическое
восстановление основной БД проверено отдельно; независимые backup, общий
offsite restore и численные SLO требуют отдельного эксплуатационного контура.

## Работа с окружением

Проверка исходников и конфигурации:

```powershell
npm ci --ignore-scripts --registry=https://registry.npmjs.org --no-audit --no-fund
node scripts/course/verify.mjs --infrastructure
```

Запуск двух существующих Ubuntu-гостей с аппаратным ускорением:

```powershell
$env:COURSE_VM_ACCELERATOR='kvm'
node scripts/course/two-vm-launcher.mjs start
node scripts/course/two-vm-kubernetes.mjs verify
```

Нужны подготовленные диски, инструменты, KVM и достаточный бюджет памяти.
Первичная установка, безопасное обновление и остановка:
[операционное руководство](docs/course/RUNBOOK.md).

Документация открывается без запуска ВМ или приложения:

```powershell
node scripts/course/build-docs.mjs
node scripts/course/serve-docs.mjs
```

Открыть http://127.0.0.1:3475/docs/engineering/. Поиск, схемы, команды,
протоколы и галерея работают также при открытии локального index.html.

## Карта автоматизации

| Путь                                     | Ответственность                                       |
| ---------------------------------------- | ----------------------------------------------------- |
| infra/course/kubernetes-two-vm/terraform | Сеть и два QEMU launcher, provider lock и проверки    |
| infra/ansible/roles/docker_host          | Docker Engine, Compose plugin и daemon configuration  |
| infra/course/ansible                     | Inventory, playbooks, NFS и Registry configuration    |
| infra/Dockerfile.\*                      | Multi-stage сборка и runtime-образы                   |
| infra/course/compose.yaml                | Локальная интеграция сервисов, сеть и volumes         |
| infra/helm/mesh                          | Kubernetes workloads, probes, конфигурация и policies |
| .github/workflows/course.yml             | Проверка, публикация, deploy и приёмка                |
| .gitlab-ci.yml                           | Независимая проверка, публикация и Compose acceptance |
| scripts/course                           | Provisioning, CI-host, проверки среды и результатов   |
| docs/engineering                         | DevOps-руководство, схемы и протоколы выпуска         |

[Документация](docs/README.md) · [Технический паспорт](SHOWCASE.md) ·
[Архитектура поставки](docs/engineering/SYSTEM.md) ·
[Runbook](docs/course/RUNBOOK.md)
