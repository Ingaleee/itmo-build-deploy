window.MESH_DOCS = {
  "handbook": {
    "title": "Build & Deploy · DevOps Engineering",
    "subtitle": "Инфраструктура как код, конфигурация Linux, контейнерная сборка, CI/CD, Kubernetes и проверяемая эксплуатация.",
    "version": "0.2.3",
    "sections": [
      {
        "id": "overview",
        "label": "Обзор",
        "title": "Инфраструктура. Поставка. Эксплуатация.",
        "lead": "Единый DevOps-контур: от управляемых исходников и конфигурации серверов до публикации образов, обновления Kubernetes и проверки работающей среды.",
        "blocks": [
          {
            "title": "Результат инженерной работы",
            "text": "Созданы две независимые Ubuntu ВМ с KVM и K3s, инфраструктурный модуль Terraform, конфигурация Ansible и контейнерная сборка. GitHub Actions выполняет полный цикл после push; GitLab CI независимо проверяет и публикует ту же ревизию. Поставка завершается проверкой данных, метрик, журналов, алерта и восстановления."
          },
          {
            "title": "Что развёртывается",
            "text": "Нагрузка состоит из frontend, HTTP API, PostgreSQL, worker, dispatcher и gateway-симулятора. Это разные процессы с общей схемой данных и разными жизненными циклами. Их используют для проверки миграций, сетевых связей, persistent volumes и обновлений; продуктовая модель приложения не определяет устройство платформы поставки."
          },
          {
            "title": "Владельцы ответственности",
            "text": "Terraform управляет сетью и launchers. Ansible конфигурирует Linux. Dockerfiles формируют артефакты, Registry хранит их. Установщик K3s подготавливает server/agent, Helm задаёт workloads. CI координирует последовательность и проверяет конечное состояние. Только GitHub управляет постоянным deploy."
          },
          {
            "title": "Идентичность принятого выпуска",
            "text": "Выпуск 0.2.3 принят на d1a9d613. Оба CI завершились успешно; три образа каждого пути независимо проверены по digest, OCI revision и linux/amd64. Архив содержит 24 протокола. Редакция документации и ревизия принятой нагрузки различаются и не подменяют друг друга."
          }
        ],
        "table": {
          "columns": [
            "Этап",
            "Код конфигурации",
            "Критерий завершения"
          ],
          "rows": [
            [
              "Provision",
              "Terraform / QEMU",
              "Два независимых гостя, repeat plan без изменений"
            ],
            [
              "Configure",
              "Ansible / inventory / roles",
              "Рабочие сервисы, повторное применение без лишних изменений"
            ],
            [
              "Build",
              "Dockerfiles / CI",
              "Тесты, три образа и опубликованные immutable digests"
            ],
            [
              "Deploy",
              "Migration Job / Helm",
              "Готовые workloads, новая версия и сохранённые данные"
            ],
            [
              "Operate",
              "Prometheus / Loki / Grafana / Alertmanager",
              "Сигналы обоих узлов, найденные журналы, алерт и восстановление"
            ]
          ]
        },
        "eyebrow": "01 / Обзор"
      },
      {
        "id": "infrastructure",
        "label": "Инфраструктура",
        "title": "Два Linux-гостя и управляемая топология",
        "lead": "Узлы Kubernetes — полноценные Ubuntu ВМ с независимыми ядрами и дисками. Контейнер launcher управляет QEMU, а не подменяет гостевую операционную систему.",
        "blocks": [
          {
            "title": "Топология и виртуализация",
            "text": "VM1 — K3s control-plane и workloads, VM2 — worker. Оба гостя используют Ubuntu 24.04.5, по 2048 MiB RAM, 8 и 4 vCPU. KVM проверяется бездисковой QMP-пробой до открытия qcow2. Boot ID, machine ID и DMI UUID сверяются по SSH и Kubernetes NodeInfo: старый Ready после reboot не принимается за актуальную загрузку."
          },
          {
            "title": "Terraform и жизненный цикл",
            "text": "Модуль infra/course/kubernetes-two-vm/terraform создаёт сеть и два launchers с отдельными портами, label владельца и закреплённым Docker provider 4.7.0. Launchers создаются остановленными, затем запускаются последовательно. State и qcow2-диски находятся вне Git; смена launcher не удаляет гостевые данные. Реальный apply и повторный plan с exit 0 выполнены."
          },
          {
            "title": "Сеть и управление",
            "text": "Вторая NIC course0 соединяет 172.29.240.11 и 172.29.240.12 через QEMU Ethernet socket. Внутри K3s используется Flannel и Service DNS. Проверяются HTTP между pod на разных узлах, DNS Service и host NodePort. SSH 3421/3422, API 3464 и HTTPS 3443 публикуются на loopback Windows."
          },
          {
            "title": "Конфигурация Ansible",
            "text": "Роль docker_host устанавливает Docker Engine и Compose plugin, настраивает daemon и logging. Inventory и playbooks проверяют точные hostname и тип виртуализации. Отдельный playbook устанавливает NFS-клиенты и сервер VM1; повторный converge завершился с changed=0. Локальное применение, удалённый SSH и CI syntax check — разные подтверждения, они отмечены отдельно."
          },
          {
            "title": "Ресурсный бюджет",
            "text": "Для загрузки двух гостей требуется 4992 MiB Linux MemAvailable с накладными расходами QEMU; сборка проверяет 20 GiB диска. Сборочная Ubuntu и кластер исполняются последовательно. Явный COURSE_VM_ACCELERATOR=kvm запрещает тихий переход к медленному TCG. Чистая остановка сохраняет диски и состояние; чужие контейнеры и ВМ не являются ресурсами этого контура."
          }
        ],
        "table": {
          "columns": [
            "Ресурс",
            "Владелец",
            "Что сохраняется"
          ],
          "rows": [
            [
              "Сеть и launcher-контейнеры",
              "Terraform",
              "Согласованная конфигурация и state"
            ],
            [
              "qcow2-диски",
              "Окружение гостей",
              "ОС, кластер, PostgreSQL и файлы"
            ],
            [
              "Docker / NFS configuration",
              "Ansible",
              "Пакеты, сервисы, exports и права"
            ],
            [
              "Deployments / Services / policies",
              "Helm и Kubernetes",
              "Декларативное состояние нагрузки"
            ]
          ]
        },
        "eyebrow": "02 / Инфраструктура"
      },
      {
        "id": "containers",
        "label": "Сборка и Registry",
        "title": "Проверенный образ становится единицей поставки",
        "lead": "Сборка отделена от исполнения; происхождение исходников и содержимое образа сохраняются как разные идентификаторы.",
        "blocks": [
          {
            "title": "Multi-stage и слои",
            "text": "Dockerfile API отделяет зависимости, verification и runtime. Lockfiles копируются до исходного кода: неизменившиеся зависимости используют кеш. В runtime не переносится compiler toolchain. Установочные пакеты и внешние repositories могут измениться, поэтому commit SHA не заменяет фактический digest полученного образа."
          },
          {
            "title": "Runtime-профиль",
            "text": "Сервисы исполняются без root. Kubernetes-профиль использует read-only root filesystem, отдельные writable tmp/storage mounts, seccomp RuntimeDefault, drop ALL capabilities и запрет privilege escalation. Startup/readiness/liveness решают разные задачи. TCP readiness PostgreSQL проверяет основную службу, а не временный Unix socket инициализации."
          },
          {
            "title": "Compose и хранение",
            "text": "Compose задаёт семь постоянных сервисов, bridge DNS, health checks, зависимости и volumes. API и фоновые процессы отделены от БД. Приёмка запускает реальные собранные образы, пересоздаёт контейнер PostgreSQL и читает прежнюю SQL-запись. Удаление volume не входит в обычный повторный запуск."
          },
          {
            "title": "Private Registry и уникальный SHA",
            "text": "Основные CI публикуют API, web и PostgreSQL в private GitLab Registry. GitHub и GitLab используют разные prefixes. Тег sha-FULL_COMMIT_SHA удобен для поиска; деплой получает image@sha256:digest непосредственно из build job. Независимый read-only токен проверяет manifest, config hash, OCI revision и linux/amd64."
          },
          {
            "title": "TLS Registry и GitVerse",
            "text": "Отдельный сценарий поднимает Registry с TLS, аутентификацией и собственным CA. В GitVerse выполнены публикация с VM1 и pull/run с VM2; идентичность полученного образа проверена. Этот сценарий подтверждает межмашинный обмен артефактами и не подменяет Registry основного CI."
          }
        ],
        "table": {
          "columns": [
            "Идентификатор",
            "Назначение",
            "Использование"
          ],
          "rows": [
            [
              "SemVer 0.2.3",
              "Совместимость и навигация по выпуску",
              "Release и /release.json"
            ],
            [
              "Полный commit SHA",
              "Исходная ревизия",
              "Тег образа и OCI revision"
            ],
            [
              "SHA-256 digest",
              "Конкретные байты артефакта",
              "Immutable reference в deploy"
            ]
          ]
        },
        "eyebrow": "03 / Сборка и Registry"
      },
      {
        "id": "delivery",
        "label": "CI/CD",
        "title": "От git push до принятого состояния кластера",
        "lead": "GitHub Actions управляет полным deploy. GitLab CI независимо проверяет и публикует тот же код. Только один контроллер меняет постоянное окружение.",
        "blocks": [
          {
            "title": "Gates перед публикацией",
            "text": "Lint проверяет синтаксис, контракты, TypeScript, границы, regression tests, Helm и Terraform. Backend выполняет тесты и Ruby lint. Ansible проверяется в отдельной Ubuntu. Только успешные предшественники открывают сборку трёх runtime-образов. Ошибка обязательной проверки останавливает цепочку."
          },
          {
            "title": "Изоляция runner",
            "text": "Linux jobs работают в выделенной Ubuntu WSL с собственным rootless Docker, socket, data-root и CLI config. Перед job проверяется engine identity. Runner не получает Docker Desktop socket. Одноразовый Windows runner выполняет только trusted deploy с явными kubeconfig, context и каталогом runtime."
          },
          {
            "title": "Последовательное переключение среды",
            "text": "CI-host выполняет Linux jobs по одному. После публикации и Compose-приёмки он останавливает только свою сборочную WSL, запускает две ВМ, проверяет current-boot identities и сеть и выдаёт однократный deploy runner. Последний полный прогон прошёл это переключение без ручного создания runner."
          },
          {
            "title": "Миграция и rolling update",
            "text": "Опубликованные digests передаются без пересборки. Отдельный migration Job получает owner role, затем runtime-права применяются к рабочим процессам. Helm ожидает rollout. Квота учитывает не только steady workloads, но также migration и surge pods; проверки отвергают прежний недостаточный бюджет CPU."
          },
          {
            "title": "Размещение при обновлении",
            "text": "Topology spread использует pod-template-hash. Счётчик реплик новой версии не зависит от старого ReplicaSet: две API остаются на разных hostname при maxSurge=1/maxUnavailable=0. Регрессия исходного selector была обнаружена в реальном CI, исправление проверено обновлением и заменой пода."
          },
          {
            "title": "Что завершает pipeline",
            "text": "Приёмка проверяет HTTPS chain/hostname, /release.json, запись и чтение данных, идемпотентный повтор, общий файл и замену API-пода. Прежние сессия, запись БД и файл из 0.2.1 прочитаны в 0.2.3. Затем проверяются сигналы наблюдаемости и контролируемый отказ с восстановлением."
          }
        ],
        "commands": [
          {
            "title": "Проверить исходники и инфраструктурные файлы",
            "code": "node scripts/course/verify.mjs --infrastructure",
            "effect": "Не запускает ВМ, не выполняет apply и deploy. Требует установленных инфраструктурных validators."
          }
        ],
        "eyebrow": "04 / CI/CD"
      },
      {
        "id": "operations",
        "label": "Эксплуатация",
        "title": "Управляемые данные и воспроизводимые процедуры",
        "lead": "Каждая операция имеет предусловия, область воздействия и наблюдаемый результат. Запуск, обновление и остановка сохраняют постоянные данные.",
        "blocks": [
          {
            "title": "Общий файловый том",
            "text": "Ansible настраивает NFS RWX на VM1 с export только двум guest IP и root_squash. UID/GID 10001 одинаков у процессов приложения. Проверены запись и чтение с обоих гостей, отказ root и удаление временной пробы. Kubernetes PVC связывает один каталог с обеими API-репликами; доступность файла повторно проверяется после замены пода."
          },
          {
            "title": "Очереди как runtime-зависимость",
            "text": "Worker и dispatcher требуют рабочей БД очереди и исполнения заданий. Compact profile использует штатный async supervisor Solid Queue и два worker-потока. Отдельная проверка поставила отложенные задания в critical/events/default/files, дождалась настоящих потребителей и прочитала файлы-результаты. Один Running worker без результата задания не считается достаточным подтверждением."
          },
          {
            "title": "Диагностика неуспешного выпуска",
            "text": "Зафиксировать source SHA, image digests, migration Job, rollout status, pod events и сообщения конкретного сбоя. Ready сравнивается с актуальным boot ID и HTTP. Проблемы диска, сети и engine отделяются от ошибок нагрузки. Завершённые CI-этапы сохраняют свою ревизию; конфигурация не меняется вручную ради зелёного результата."
          },
          {
            "title": "Восстановление и rollback",
            "text": "Замена API-пода проверена с сохранением данных. Полный dump основной БД восстановлен в отдельную временную БД с проверкой схемы и записей; исходная БД не заменялась. Helm rollback допустим при совместимой схеме. Образ не откатывает данные автоматически, а локальный restore не проверяет offsite-хранение или совместную копию БД/очереди/файлов."
          },
          {
            "title": "Штатная остановка",
            "text": "Завершить собственные port-forward, остановить гостей по SSH и дождаться выхода обоих QEMU. Диски, Terraform state и PVC не удаляются. Нельзя одновременно открыть qcow2 через разные launchers. При работе на ограниченном host сборка и две ВМ разделяются по времени; обязательное восстановление временно остановленных разрешённых ресурсов проверяется отдельно."
          }
        ],
        "commands": [
          {
            "title": "Запустить две Ubuntu ВМ",
            "code": "$env:COURSE_VM_ACCELERATOR='kvm'\nnode scripts/course/two-vm-launcher.mjs start",
            "effect": "Требует подготовленных дисков, KVM и достаточных ресурсов. Проверяет владение launchers и не открывает чужие диски."
          },
          {
            "title": "Проверить кластер и межузловую сеть",
            "code": "node scripts/course/two-vm-kubernetes.mjs verify",
            "effect": "Проверяет identities текущей загрузки, два Ready узла, HTTP между узлами, Service DNS и NodePort."
          },
          {
            "title": "Применить конфигурацию общего тома",
            "code": "node scripts/course/ansible-storage.mjs",
            "effect": "Применяет NFS-конфигурацию, повторяет converge и проверяет доступ под UID/GID приложения."
          },
          {
            "title": "Проверить отказ и восстановление наблюдаемости",
            "code": "$env:COURSE_CLUSTER_PROFILE='two-vm'\nnode scripts/course/accept-observability.mjs --kubernetes --test-alert",
            "effect": "Только в выделенном окружении: временно меняет число API replicas, проверяет алерт и восстанавливает исходное состояние."
          },
          {
            "title": "Штатно выключить гостей",
            "code": "node scripts/course/two-vm-launcher.mjs stop",
            "effect": "Ожидает чистого завершения обоих гостей, сохраняет qcow2 и состояние кластера."
          }
        ],
        "eyebrow": "05 / Эксплуатация"
      },
      {
        "id": "reliability",
        "label": "Наблюдаемость",
        "title": "Метрики, журналы и проверенное восстановление",
        "lead": "Контур наблюдаемости принимается по данным обеих машин и реальному отказу. Наличие dashboard или YAML-правила само по себе не подтверждает доставку сигнала.",
        "blocks": [
          {
            "title": "Метрики узлов и Kubernetes",
            "text": "Prometheus обнаруживает node-exporter по pod metadata и сохраняет node label. Проверяются CPU, доступная RAM и корневая ext4-файловая система VM1 и VM2. kube-state-metrics добавляет Ready узлов и доступные replicas deployments. Значения должны быть свежими и конечными, второй узел не должен исчезать в усреднении."
          },
          {
            "title": "Журналы и визуализация",
            "text": "Grafana provisioned dashboard содержит 9 панелей. Loki собирает журналы выделенного namespace. Проверка записывает уникальный marker и находит его LogQL-запросом. Это подтверждает путь от источника журнала до поиска, отдельно от наличия pod коллектора."
          },
          {
            "title": "Алерт и обязательное восстановление",
            "text": "Проверка временно отключает API, ожидает CourseBackendUnavailable в состоянии firing у Prometheus и active у Alertmanager. В finally восстанавливаются replicas, затем проверяется API scrape UP. Протокол 0.2.3 фиксирует все три состояния. Внешняя доставка уведомлений не входит в этот локальный сценарий."
          },
          {
            "title": "Границы отказоустойчивости",
            "text": "Два API-процесса на разных ВМ улучшают размещение нагрузки, но control-plane, PostgreSQL и NFS server остаются единичными. Отказ диска и полная потеря VM1 требуют иного контура резервирования. Численные SLO, RTO и RPO не выводятся из единичной приёмки и нуждаются в согласованной нагрузке и замерах."
          }
        ],
        "table": {
          "columns": [
            "Сигнал",
            "Источник",
            "Проверка"
          ],
          "rows": [
            [
              "CPU / RAM / root disk",
              "node-exporter",
              "Оба node labels, конечные значения, корневая ФС"
            ],
            [
              "Ready / replicas",
              "kube-state-metrics",
              "Состояние узлов и deployments"
            ],
            [
              "Журналы",
              "Loki",
              "Уникальный marker найден LogQL"
            ],
            [
              "Визуализация",
              "Grafana",
              "Dashboard UID и 9 панелей"
            ],
            [
              "API unavailable",
              "Prometheus / Alertmanager",
              "Firing → active → API restored"
            ]
          ]
        },
        "eyebrow": "06 / Наблюдаемость"
      },
      {
        "id": "security",
        "label": "Безопасность",
        "title": "Доступы и границы исполнения",
        "lead": "Полномочия разделяются между сборкой, миграцией, runtime и операторами. Секреты передаются конфигурацией окружения, без включения в код или документацию.",
        "blocks": [
          {
            "title": "Секреты и Registry credentials",
            "text": "Токены Registry разделены на публикацию и read-only pull. В CI используются защищённые переменные и временный CLI config; кластер получает отдельный pull Secret. DB runtime и migration роли хранятся в разных Secrets. SSH private keys, state, токены и continuity cookies остаются вне Git и протоколов."
          },
          {
            "title": "TLS, SSH и вход",
            "text": "SSH проверяет известный host key. HTTPS acceptance закрепляет CA и hostname; Host policy отклоняет посторонний Host и переопределяет недоверенный X-Forwarded-Host. Административные порты публикуются только на loopback. Частный CA не устанавливается глобально ради обхода предупреждения браузера."
          },
          {
            "title": "Kubernetes least privilege",
            "text": "Workload не получает service account token автоматически. Runtime работает без root, лишних capabilities и записи в root filesystem. NetworkPolicy ограничивает связи компонентов. Dashboard viewer имеет read-only RBAC без чтения Secrets и мутаций; отдельные разрешения проверяются API, а не предполагаются по названию роли."
          },
          {
            "title": "Доверенная CI-среда",
            "text": "Engine identity и namespace ресурсов проверяются до исполнения. Изоляция rootless Docker защищает от случайного использования Desktop engine; она не объявляется sandbox для произвольного враждебного кода. Постоянный deploy разрешён только доверенному private main; входы pull request не получают право менять стенд."
          }
        ],
        "eyebrow": "07 / Безопасность"
      },
      {
        "id": "decisions",
        "label": "Решения",
        "title": "Архитектурный выбор и его последствия",
        "lead": "Решения связывают задачу эксплуатации, выбранный механизм и цену сопровождения. Они описывают действующую реализацию, а не перечень желаемых технологий.",
        "decisions": [
          {
            "id": "ADR-001",
            "title": "K3s в двух независимых гостях",
            "decision": "Использовать полноценные Ubuntu server/agent с аппаратным KVM и отдельными дисками.",
            "reason": "Нужны настоящие kubelet/containerd, current-boot identities и межузловые связи в ограниченном бюджете памяти.",
            "tradeoff": "Один control-plane и локальные диски ограничивают HA; сам факт двух узлов не резервирует данные."
          },
          {
            "id": "ADR-002",
            "title": "Immutable image refs",
            "decision": "Передавать digest из build job в deploy, сохраняя полный source SHA в теге и OCI metadata.",
            "reason": "Проверка и поставка должны относиться к известному артефакту без пересборки на узле.",
            "tradeoff": "Нужны доступ к Registry и сохранение прежних digests для rollback; совместимость схемы рассматривается отдельно."
          },
          {
            "id": "ADR-003",
            "title": "Отдельная миграция",
            "decision": "Менять схему отдельным Job с owner role до rollout runtime-процессов.",
            "reason": "Несколько API-реплик не должны конкурировать за миграцию или постоянно обладать правами владельца схемы.",
            "tradeoff": "Поставка требует совместимой миграции; откат контейнера не возвращает прежние данные автоматически."
          },
          {
            "id": "ADR-004",
            "title": "Выделенный rootless build engine",
            "decision": "Выполнять Linux CI в отдельной Ubuntu и принимать только проверенный Docker engine.",
            "reason": "Docker socket даёт широкий контроль над движком, имена контейнеров не изолируют чужие проекты.",
            "tradeoff": "Нужно обслуживать runner, кеши и отдельный engine; job блокируется при несовпадении идентичности."
          },
          {
            "id": "ADR-005",
            "title": "Наблюдаемость через отказ",
            "decision": "Проверять Loki уникальным marker, alert — отключением API с обязательным восстановлением.",
            "reason": "Готовые exporter и dashboard не гарантируют, что нужный сигнал дошёл до потребителя.",
            "tradeoff": "Проверка временно нарушает доступность только выделенной среды и не подтверждает внешние уведомления."
          },
          {
            "id": "ADR-006",
            "title": "Общие файлы через NFS RWX",
            "decision": "Использовать NFS в закрытой гостевой сети, одинаковый UID/GID и root_squash.",
            "reason": "Две API-реплики на разных машинах должны читать один файл до и после замены пода.",
            "tradeoff": "VM1 остаётся единственным NFS server; общий доступ не обеспечивает независимую резервную копию."
          },
          {
            "id": "ADR-007",
            "title": "Один владелец deploy",
            "decision": "GitHub обновляет постоянный стенд; GitLab независимо проверяет и публикует в отдельный Registry prefix.",
            "reason": "Два CI не должны одновременно выполнять миграции, Helm upgrade или менять один Terraform state.",
            "tradeoff": "Успех GitLab build не означает deploy; переключение владельца поставки требует отдельного решения."
          },
          {
            "id": "ADR-008",
            "title": "Распределение внутри ревизии",
            "decision": "Topology spread группирует поды по pod-template-hash; размещение проверяется после rollout и replacement.",
            "reason": "Selector, смешивающий старые и новые ReplicaSet, оставлял две API-реплики на одном узле. Отказ воспроизведён при настоящем выпуске.",
            "tradeoff": "Для штатной двухрепличной поставки требуются два подходящих узла; это не HA control-plane или БД."
          }
        ],
        "eyebrow": "08 / Решения"
      }
    ],
    "references": [
      {
        "title": "Kubernetes: Service и маршрутизация",
        "url": "https://kubernetes.io/docs/concepts/services-networking/service/"
      },
      {
        "title": "Kubernetes: ReplicaSet",
        "url": "https://kubernetes.io/docs/concepts/workloads/controllers/replicaset/"
      },
      {
        "title": "K3s: требования среды и сетевые порты",
        "url": "https://docs.k3s.io/installation/requirements"
      },
      {
        "title": "Dashboard v2.7.0: исходный манифест",
        "url": "https://github.com/kubernetes/dashboard/blob/v2.7.0/aio/deploy/recommended.yaml"
      },
      {
        "title": "containerd: импорт и идентичность образов",
        "url": "https://github.com/containerd/containerd/blob/v2.2.3/cmd/ctr/commands/images/import.go"
      },
      {
        "title": "Go: настройки совместимости GODEBUG",
        "url": "https://go.dev/doc/godebug#go-124"
      },
      {
        "title": "Metrics Server: параметры v0.8.1",
        "url": "https://github.com/kubernetes-sigs/metrics-server/blob/v0.8.1/docs/command-line-flags.txt"
      },
      {
        "title": "Semantic Versioning 2.0.0",
        "url": "https://semver.org/lang/ru/"
      },
      {
        "title": "Kubernetes: persistent volumes и режимы доступа",
        "url": "https://kubernetes.io/docs/concepts/storage/persistent-volumes/"
      },
      {
        "title": "Ubuntu: NFS",
        "url": "https://ubuntu.com/server/docs/how-to/networking/install-nfs/"
      },
      {
        "title": "Docker: rootless mode",
        "url": "https://docs.docker.com/engine/security/rootless/"
      },
      {
        "title": "Docker: кеш сборки",
        "url": "https://docs.docker.com/build/cache/optimize/"
      },
      {
        "title": "rsync: справочник",
        "url": "https://rsync.samba.org/ftp/rsync/rsync.1"
      },
      {
        "title": "Terraform Docker provider: порты остановленных контейнеров",
        "url": "https://github.com/kreuzwerker/terraform-provider-docker/pull/842"
      },
      {
        "title": "Docker: общий бюджет WSL backend",
        "url": "https://docs.docker.com/desktop/features/vmm/"
      },
      {
        "title": "Solid Queue 1.7.0: штатный async supervisor и config_file",
        "url": "https://github.com/rails/solid_queue/tree/v1.7.0"
      },
      {
        "title": "Kubernetes: topology spread по ревизии ReplicaSet",
        "url": "https://kubernetes.io/docs/concepts/scheduling-eviction/topology-spread-constraints/"
      }
    ]
  },
  "evidence": [
    {
      "id": "kubernetes-two-vm",
      "title": "Две независимые Ubuntu ВМ",
      "group": "cluster",
      "summary": "KVM, отдельные machine/boot ID, два Ready узла, межузловой HTTP, Service DNS и NodePort",
      "data": {
        "checked_at": "2026-12-04T22:05:21.495Z",
        "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "assignment_date": "2026-10-15",
        "version": "v1.35.5+k3s1",
        "environment": "Two full Ubuntu QEMU guests with distinct kernels",
        "namespace": "itmo-build-deploy-two-vm",
        "nodes": [
          {
            "name": "itmo-build-deploy-vm1",
            "internal_ip": "172.29.240.11",
            "ready": true,
            "role": "control-plane",
            "hostname": "itmo-build-deploy-vm1",
            "kernel": "6.8.0-147-generic",
            "os": "Ubuntu 24.04.5 LTS",
            "virtualization": "kvm",
            "service": "active",
            "boot_id": "1f3379ae-b085-4017-9549-eacf30d5839c",
            "machine_id": "e12874be08df46fd905112d293db3b28",
            "dmi_uuid": "b46b2540-82fd-4c4d-954b-000000000011",
            "kubelet_version": "v1.35.5+k3s1",
            "container_runtime": "containerd://2.2.3-k3s1"
          },
          {
            "name": "itmo-build-deploy-vm2",
            "internal_ip": "172.29.240.12",
            "ready": true,
            "role": "worker",
            "hostname": "itmo-build-deploy-vm2",
            "kernel": "6.8.0-147-generic",
            "os": "Ubuntu 24.04.5 LTS",
            "virtualization": "kvm",
            "service": "active",
            "boot_id": "f4ad9a94-e1d2-4583-9ce8-fc3df3a531c3",
            "machine_id": "f9ec5cc9997649729ff4abf57021946b",
            "dmi_uuid": "b46b2540-82fd-4c4d-954b-000000000012",
            "kubelet_version": "v1.35.5+k3s1",
            "container_runtime": "containerd://2.2.3-k3s1"
          }
        ],
        "checks": [
          {
            "source_node": "itmo-build-deploy-vm1",
            "target_node": "itmo-build-deploy-vm2",
            "source_pod": "network-probe-j44fc",
            "target_pod": "network-probe-mssxg",
            "target_pod_ip": "10.42.2.138",
            "cross_node_http": true,
            "service_dns_http": true
          },
          {
            "source_node": "itmo-build-deploy-vm2",
            "target_node": "itmo-build-deploy-vm1",
            "source_pod": "network-probe-mssxg",
            "target_pod": "network-probe-j44fc",
            "target_pod_ip": "10.42.0.136",
            "cross_node_http": true,
            "service_dns_http": true
          }
        ],
        "host_nodeport_http": 200,
        "runtime_verified": true,
        "sources": [
          "https://github.com/k3s-io/k3s/releases/tag/v1.35.5%2Bk3s1",
          "https://docs.k3s.io/quick-start",
          "https://docs.k3s.io/installation/requirements"
        ],
        "scope": "Installation, two Ready nodes, distinct guest/boot identities, cross-node pod HTTP, Kubernetes Service DNS and host NodePort. Full MESH deployment on this two-VM cluster is not established by these checks."
      },
      "original": "docs/course/evidence/kubernetes-two-vm.json",
      "path": "release-evidence.json",
      "historical": false
    },
    {
      "id": "terraform-two-vm",
      "title": "Terraform: apply и повторный plan",
      "group": "cluster",
      "summary": "Сеть и QEMU launchers применены; повторный plan без изменений, диски сохраняются отдельно",
      "data": {
        "checked_at": "2026-12-04T22:03:47.445Z",
        "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "Terraform network and two stopped QEMU launchers; guest boot checked separately",
        "guests": {
          "vm1": {
            "accelerator": "kvm",
            "hostname": "itmo-build-deploy-vm1",
            "id": "7c0a4b4c8c7d06ee9b25319eb66570fc3da5065b0f1df9f0e72ad4c3fe44640d",
            "memory_mib": 2048
          },
          "vm2": {
            "accelerator": "kvm",
            "hostname": "itmo-build-deploy-vm2",
            "id": "b06bbc96c6291e61369367c59cfc70352788c788806066e6a4784f57d7d4cb65",
            "memory_mib": 2048
          }
        },
        "migrated_stopped_launchers": [],
        "second_plan_exitcode": 0,
        "scope": "Terraform creates the network and both launchers; persistent guest disks are external and preserved. Guest boot, Kubernetes and application acceptance are separate checks. No cloud resources or charges."
      },
      "original": "docs/course/evidence/terraform-two-vm.json",
      "path": "release-evidence.json",
      "historical": false
    },
    {
      "id": "kubernetes-two-vm-deployment",
      "title": "Поставка образов по digest",
      "group": "cluster",
      "summary": "Миграции и Helm-поставка API, frontend и фоновых процессов",
      "data": {
        "checked_at": "2026-12-04T22:11:57.692Z",
        "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
        "worktree_dirty": false,
        "platform": "win32",
        "node": "v22.23.5",
        "environment": "Two independent Ubuntu QEMU guests / K3s",
        "context": "itmo-build-deploy-two-vm",
        "nodes": [
          {
            "name": "itmo-build-deploy-vm1",
            "machine_id": "e12874be08df46fd905112d293db3b28"
          },
          {
            "name": "itmo-build-deploy-vm2",
            "machine_id": "f9ec5cc9997649729ff4abf57021946b"
          }
        ],
        "namespace": "itmo-build-deploy-course",
        "images": {
          "api": "registry.gitlab.com/ingaleee/itmo-build-deploy/github/itmo-build-deploy-api@sha256:cf5762ee442e6774cd57cba28f8f9a5ffcc08d918525749aec974cdf7677dec4",
          "web": "registry.gitlab.com/ingaleee/itmo-build-deploy/github/itmo-build-deploy-web@sha256:2e476e16f5ddd5c8afa277be647ef567009d83421f68ea677794c849cca9e904",
          "postgres": "registry.gitlab.com/ingaleee/itmo-build-deploy/github/itmo-build-deploy-postgres@sha256:c7bdb85580fc683bf4d304a1993c642d672aedf44b12a80d4afa077455cbdf36"
        },
        "pods": [
          {
            "name": "course-alertmanager-76658d4f69-mcb82",
            "phase": "Running"
          },
          {
            "name": "course-edge-66654d45fc-sbgh5",
            "phase": "Running"
          },
          {
            "name": "course-grafana-6fb8ffbf48-2t49z",
            "phase": "Running"
          },
          {
            "name": "course-loki-68ffd688cb-5m4lc",
            "phase": "Running"
          },
          {
            "name": "course-prometheus-7fc4b9fc88-f79ks",
            "phase": "Running"
          },
          {
            "name": "db-6d786b95cd-xkz2f",
            "phase": "Running"
          },
          {
            "name": "mesh-api-7c988d85cc-xw564",
            "phase": "Running"
          },
          {
            "name": "mesh-api-7f8d94c597-g4bcm",
            "phase": "Running"
          },
          {
            "name": "mesh-api-7f8d94c597-x7pvx",
            "phase": "Running"
          },
          {
            "name": "mesh-dispatcher-5f66d758cd-jnmss",
            "phase": "Running"
          },
          {
            "name": "mesh-gateway-6d8b7fb884-mgh6h",
            "phase": "Running"
          },
          {
            "name": "mesh-migration-64ee7268-1796419645018-8rjwk",
            "phase": "Succeeded"
          },
          {
            "name": "mesh-migration-d1a9d613-1796422172591-96kfm",
            "phase": "Succeeded"
          },
          {
            "name": "mesh-web-787784864f-7ckwz",
            "phase": "Running"
          },
          {
            "name": "mesh-worker-5fcfbcd466-xmsrr",
            "phase": "Running"
          }
        ],
        "checks": [
          "Helm rollout",
          "ConfigMap/Secret refs",
          "migration job",
          "least-privilege SQL grants",
          "HTTPS routing 200 with pinned course certificate"
        ],
        "scope": "Local Kubernetes acceptance; not high availability or an external production service."
      },
      "original": "docs/course/evidence/ci/github/47430602301/deploy/kubernetes-two-vm-deployment.json",
      "path": "release-evidence.json",
      "historical": false
    },
    {
      "id": "kubernetes-two-vm-application",
      "title": "Обновление и сохранность данных",
      "group": "cluster",
      "summary": "HTTPS, CSRF, проект и файл из 0.2.1; две API-реплики после замены пода",
      "data": {
        "checked_at": "2026-12-04T22:12:26.151Z",
        "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.23.5",
        "environment": "Two independent Ubuntu QEMU guests / K3s",
        "context": "itmo-build-deploy-two-vm",
        "served_release": {
          "application": "MESH",
          "version": "0.2.3",
          "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468"
        },
        "shared_file_survived_replacement": true,
        "api_nodes": [
          "itmo-build-deploy-vm1",
          "itmo-build-deploy-vm2"
        ],
        "project_id": "8c0da429-67f0-426e-8956-173ffe6d79e1",
        "continuity": {
          "previous_release_checked": true,
          "previous_release": {
            "version": "0.2.1",
            "revision": "57a9f9eba87abf5bc6878f2bffa61358dff716d5"
          },
          "revision_changed": true,
          "version_changed": true,
          "project_id": "c08e4dfb-4f79-4510-a8b4-50dcfb19c1e4",
          "previous_session_preserved": true,
          "previous_project_preserved": true,
          "previous_file_preserved": true
        },
        "checks": [
          "Verified HTTPS chain and hostname",
          "CSRF-protected registration",
          "Authenticated project creation",
          "Idempotent POST",
          "Replacement of one API pod",
          "Existing session and project remain readable"
        ],
        "api_pods_before": [
          "10df56f7-0cd4-411a-af90-3e107e9efd35",
          "d1ac23c2-3340-4de8-b084-39b3159e675f"
        ],
        "api_pods_after": [
          "af570d97-9b40-443e-a53b-5ded52193481",
          "d1ac23c2-3340-4de8-b084-39b3159e675f"
        ],
        "scope": "Synthetic accounts, projects and small file markers are retained for release continuity checks. Session cookies remain only in the ignored private runtime directory."
      },
      "original": "docs/course/evidence/ci/github/47430602301/deploy/kubernetes-two-vm-application.json",
      "path": "release-evidence.json",
      "historical": false
    },
    {
      "id": "kubernetes-two-vm-observability",
      "title": "Состав наблюдаемости",
      "group": "cluster",
      "summary": "Prometheus, Grafana, Loki, Alertmanager, node-exporter и kube-state-metrics",
      "data": {
        "checked_at": "2026-12-04T22:12:38.083Z",
        "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.23.5",
        "namespace": "itmo-build-deploy-course",
        "services": [
          {
            "name": "course-prometheus",
            "image": "prom/prometheus:v3.15.0",
            "port": 9090
          },
          {
            "name": "course-loki",
            "image": "grafana/loki:3.7.8",
            "port": 3100
          },
          {
            "name": "course-alertmanager",
            "image": "prom/alertmanager:v0.34.1",
            "port": 9093
          },
          {
            "name": "course-grafana",
            "image": "grafana/grafana:13.2.3",
            "port": 3000
          }
        ],
        "scope": "Deployments became ready; verify live scrape, log delivery, queries and alerts separately."
      },
      "original": "docs/course/evidence/ci/github/47430602301/deploy/kubernetes-two-vm-observability.json",
      "path": "release-evidence.json",
      "historical": false
    },
    {
      "id": "kubernetes-two-vm-observability-acceptance",
      "title": "Метрики, алерт и восстановление",
      "group": "cluster",
      "summary": "CPU, RAM и диск обеих ВМ; 9 панелей, Loki marker, firing/active и восстановленный API",
      "data": {
        "checked_at": "2026-12-04T22:13:56.772Z",
        "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.23.5",
        "environment": "Two independent Ubuntu QEMU guests / K3s",
        "targets": [
          {
            "job": "course-api",
            "health": "up"
          }
        ],
        "metrics": [
          {
            "expression": "up{job=\"course-api\"}",
            "samples": 1,
            "nodes": []
          },
          {
            "expression": "mesh_outbox_pending",
            "samples": 1,
            "nodes": []
          },
          {
            "expression": "mesh_outbox_oldest_seconds",
            "samples": 1,
            "nodes": []
          },
          {
            "expression": "up{job=\"course-node\"}",
            "samples": 2,
            "nodes": [
              "itmo-build-deploy-vm2",
              "itmo-build-deploy-vm1"
            ]
          },
          {
            "expression": "node_memory_MemAvailable_bytes",
            "samples": 2,
            "nodes": [
              "itmo-build-deploy-vm2",
              "itmo-build-deploy-vm1"
            ]
          },
          {
            "expression": "node_cpu_seconds_total",
            "samples": 96,
            "nodes": [
              "itmo-build-deploy-vm2",
              "itmo-build-deploy-vm1"
            ]
          },
          {
            "expression": "node_filesystem_avail_bytes{mountpoint=\"/\",fstype!~\"tmpfs|overlay\"}",
            "samples": 2,
            "nodes": [
              "itmo-build-deploy-vm2",
              "itmo-build-deploy-vm1"
            ]
          },
          {
            "expression": "kube_node_status_condition{condition=\"Ready\",status=\"true\"}",
            "samples": 2,
            "nodes": [
              "itmo-build-deploy-vm1",
              "itmo-build-deploy-vm2"
            ]
          },
          {
            "expression": "kube_deployment_status_replicas_available",
            "samples": 11,
            "nodes": []
          }
        ],
        "dashboard": {
          "uid": "itmo-build-deploy",
          "panels": 9
        },
        "log_probe": {
          "marker": "90316dab-5a9b-480b-afe5-3dc5ba6fa71c",
          "matching_records": 5
        },
        "alert": {
          "tested": true,
          "name": "CourseBackendUnavailable",
          "prometheus": "firing",
          "alertmanager": "active",
          "api_restored": true
        },
        "scope": "Live scrape, finite metric samples, provisioned dashboard and LogQL probe. Alert completion is recorded only when tested."
      },
      "original": "docs/course/evidence/ci/github/47430602301/deploy/kubernetes-two-vm-observability-acceptance.json",
      "path": "release-evidence.json",
      "historical": false
    },
    {
      "id": "backend",
      "title": "Backend: RSpec и RuboCop",
      "group": "application",
      "summary": "129 примеров без ошибок; 237 Ruby-файлов без замечаний",
      "data": {
        "checked_at": "2026-12-04T21:44:57.599Z",
        "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
        "worktree_dirty": false,
        "platform": "linux",
        "node": "v22.23.3",
        "environment": "Dedicated coursework PostgreSQL test DBs and verification image",
        "checks": [
          {
            "name": "database",
            "status": "passed",
            "summary": "test databases prepared"
          },
          {
            "name": "rspec",
            "status": "passed",
            "summary": "129 examples, 0 failures"
          },
          {
            "name": "rubocop",
            "status": "passed",
            "summary": "237 files inspected, no offenses detected"
          }
        ],
        "scope": "RSpec and RuboCop executed inside a Linux verification container against only mesh_test and mesh_queue_test."
      },
      "original": "docs/course/evidence/ci/gitlab/3155601002/backend/backend.json",
      "path": "release-evidence.json",
      "historical": false
    },
    {
      "id": "compose-volume",
      "title": "Данные после пересоздания PostgreSQL",
      "group": "application",
      "summary": "Пересоздание контейнера БД и чтение той же контрольной записи",
      "data": {
        "checked_at": "2026-12-04T22:02:26.031Z",
        "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
        "worktree_dirty": true,
        "platform": "linux",
        "node": "v22.23.3",
        "environment": "Isolated coursework Docker Compose",
        "project": "itmo-build-deploy-ci-47430602301",
        "db_container_before": "f1900cb25c6ca944b3b948b7eb9e094e6d435d9a43f081de16ae1a6926157d22",
        "db_container_after": "d973d43ad731bf6f1b62df098e5721fd6986fddbf47923f1091a794c5c1365e4",
        "data_preserved": true,
        "images": [
          {
            "service": "api",
            "reference": "registry.gitlab.com/ingaleee/itmo-build-deploy/github/itmo-build-deploy-api:sha-d1a9d613a74000a779c66f52f3ed77912ca0b468",
            "id": "sha256:cf5762ee442e6774cd57cba28f8f9a5ffcc08d918525749aec974cdf7677dec4",
            "size_bytes": 296980298,
            "repo_digests": [
              "registry.gitlab.com/ingaleee/itmo-build-deploy/github/itmo-build-deploy-api@sha256:cf5762ee442e6774cd57cba28f8f9a5ffcc08d918525749aec974cdf7677dec4"
            ]
          },
          {
            "service": "web",
            "reference": "registry.gitlab.com/ingaleee/itmo-build-deploy/github/itmo-build-deploy-web:sha-d1a9d613a74000a779c66f52f3ed77912ca0b468",
            "id": "sha256:2e476e16f5ddd5c8afa277be647ef567009d83421f68ea677794c849cca9e904",
            "size_bytes": 415491280,
            "repo_digests": [
              "registry.gitlab.com/ingaleee/itmo-build-deploy/github/itmo-build-deploy-web@sha256:2e476e16f5ddd5c8afa277be647ef567009d83421f68ea677794c849cca9e904"
            ]
          },
          {
            "service": "db",
            "reference": "registry.gitlab.com/ingaleee/itmo-build-deploy/github/itmo-build-deploy-postgres:sha-d1a9d613a74000a779c66f52f3ed77912ca0b468",
            "id": "sha256:c7bdb85580fc683bf4d304a1993c642d672aedf44b12a80d4afa077455cbdf36",
            "size_bytes": 454504084,
            "repo_digests": [
              "registry.gitlab.com/ingaleee/itmo-build-deploy/github/itmo-build-deploy-postgres@sha256:c7bdb85580fc683bf4d304a1993c642d672aedf44b12a80d4afa077455cbdf36"
            ]
          }
        ],
        "scope": "A unique SQL probe survived actual DB container recreation with the named volume retained."
      },
      "original": "docs/course/evidence/ci/github/47430602301/images/compose-volume.json",
      "path": "release-evidence.json",
      "historical": false
    },
    {
      "id": "compose",
      "title": "Интеграционный запуск Compose",
      "group": "application",
      "summary": "Runtime-образы, главная страница, readiness и session endpoint",
      "data": {
        "checked_at": "2026-12-04T22:02:34.764Z",
        "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
        "worktree_dirty": true,
        "environment": "linux, isolated coursework Compose",
        "project": "itmo-build-deploy-ci-47430602301",
        "http_checks": [
          {
            "route": "/",
            "status": 200
          },
          {
            "route": "/ready",
            "status": 200
          },
          {
            "route": "/api/v1/session",
            "status": 200
          }
        ],
        "services": [
          {
            "service": "api",
            "state": "running",
            "health": "healthy"
          },
          {
            "service": "db",
            "state": "running",
            "health": "healthy"
          },
          {
            "service": "dispatcher",
            "state": "running",
            "health": ""
          },
          {
            "service": "edge",
            "state": "running",
            "health": ""
          },
          {
            "service": "gateway",
            "state": "running",
            "health": ""
          },
          {
            "service": "web",
            "state": "running",
            "health": "healthy"
          },
          {
            "service": "worker",
            "state": "running",
            "health": ""
          }
        ],
        "scope": "Application HTTP and service readiness; this does not establish a separate Ubuntu VM or remote deployment."
      },
      "original": "docs/course/evidence/ci/github/47430602301/images/compose.json",
      "path": "release-evidence.json",
      "historical": false
    },
    {
      "id": "ui-assets",
      "title": "HTTPS и файлы интерфейса",
      "group": "application",
      "summary": "MESH 0.2.3 и все 14 JS/CSS/font-файлов: HTTP 200, непустые байты и SHA-256",
      "data": {
        "checked_at": "2026-12-04T22:16:01.412Z",
        "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "Two independent Ubuntu QEMU guests / K3s",
        "served_release": {
          "application": "MESH",
          "version": "0.2.3",
          "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468"
        },
        "homepage": {
          "status": 200,
          "title": "MESH — идеи находят своих людей",
          "bytes": 51378
        },
        "tls_hostname_and_certificate_verified": true,
        "assets": [
          {
            "path": "/_next/static/css/88f66e81c3b23f2d.css",
            "status": 200,
            "bytes": 46594,
            "sha256": "cbe237ec1a3b2a36579c97436849557913ff7ebb43a707de56f2fc926e215f30"
          },
          {
            "path": "/_next/static/chunks/webpack-5775ed4a28b1054b.js",
            "status": 200,
            "bytes": 3366,
            "sha256": "52aafe8047684ffbca41eae69a156aaeda29ff91abfe64de511f84ec82f7e74f"
          },
          {
            "path": "/_next/static/chunks/87c73c54-94dfd33dd614faf8.js",
            "status": 200,
            "bytes": 203721,
            "sha256": "28f17af7718cd844f1bd08b11f1f9da022564b92a8e1a5146df5c5eb7da73b52"
          },
          {
            "path": "/_next/static/chunks/968-48fc94ed9c0a5195.js",
            "status": 200,
            "bytes": 242392,
            "sha256": "af08a5327df25b96fc12a20b34983e9a60a2f1da02785bda3cf666e12f1b2e92"
          },
          {
            "path": "/_next/static/chunks/main-app-ab63204e852751f5.js",
            "status": 200,
            "bytes": 509,
            "sha256": "0a3542e36f1f7ae2601a37aa451999aa0a022c3c2104731599905c801fd5202e"
          },
          {
            "path": "/_next/static/chunks/25c8a87d-adb27371f706fa7b.js",
            "status": 200,
            "bytes": 51567,
            "sha256": "09d3227dd5eb6fe2f7e2fd05521c8a54e35f2c4a3725164ccd83d861ee88ed96"
          },
          {
            "path": "/_next/static/chunks/902-1249b5f21e323808.js",
            "status": 200,
            "bytes": 11647,
            "sha256": "01f7b4f128d56b197492369327219678e605dc86c40247953fbd1f6aadafa06a"
          },
          {
            "path": "/_next/static/chunks/54-7246a12b36afa7e4.js",
            "status": 200,
            "bytes": 137823,
            "sha256": "d6012601710811424a8420cd09dea907e50d56a7d4954cd24a7e662f419508ea"
          },
          {
            "path": "/_next/static/chunks/385-4318ed246d4e80c5.js",
            "status": 200,
            "bytes": 22032,
            "sha256": "b1d6a7eb5b9855ae49a02c97476f7fda83c577a0df0f53689447c9ef152a9320"
          },
          {
            "path": "/_next/static/chunks/331-f2e7db6fcb761968.js",
            "status": 200,
            "bytes": 13124,
            "sha256": "5e483878d649c7e46056eba806b96910a2c581664283e6d52364fb4f4c32fe54"
          },
          {
            "path": "/_next/static/chunks/app/page-5f723dd41d25e90d.js",
            "status": 200,
            "bytes": 24212,
            "sha256": "a3e78a11ff8f103b7067ac165de1c2dfd6c6551b2b9a8381997e9783a51b49a4"
          },
          {
            "path": "/_next/static/chunks/101-3eb03f2496d2d32b.js",
            "status": 200,
            "bytes": 11784,
            "sha256": "9dd5e1714be86740b3841e6603d13539fe41cf75e4f393a4b0936e9b287866f6"
          },
          {
            "path": "/_next/static/chunks/app/layout-d4264df246aa607e.js",
            "status": 200,
            "bytes": 6908,
            "sha256": "3e67b0c28df7bdd0c5954708ea361f33f7be2751312bf16fd96b00254808ea8d"
          },
          {
            "path": "/_next/static/chunks/polyfills-42372ed130431b0a.js",
            "status": 200,
            "bytes": 112594,
            "sha256": "0973c1d64c88adc8e3c950410cb58b288f72118d5965b78049438deb8f2f9683"
          }
        ],
        "scope": "Anonymous homepage and referenced frontend assets over the verified HTTPS edge. No browser interaction, session cookies or HTML bodies are stored."
      },
      "original": "docs/course/evidence/kubernetes-two-vm-ui-assets.json",
      "path": "release-evidence.json",
      "historical": false
    },
    {
      "id": "edge-headers",
      "title": "Маршрутизация и Host policy",
      "group": "application",
      "summary": "Канонический Host: 200; X-Forwarded-Host переопределён; посторонний Host: 403",
      "data": {
        "environment": "HTTPS edge and Rails on two Ubuntu K3s guests",
        "scope": "Public API routing and Host authorization only; session payloads and cookies are discarded",
        "tls_hostname_and_certificate_verified": true,
        "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
        "checks": [
          {
            "name": "canonical-host",
            "status": 200
          },
          {
            "name": "untrusted-forwarded-host-overridden",
            "status": 200
          },
          {
            "name": "unexpected-host-rejected",
            "status": 403
          }
        ],
        "checked_at": "2026-12-04T22:16:25.0142173Z",
        "worktree_dirty": true
      },
      "original": "docs/course/evidence/kubernetes-edge-headers.json",
      "path": "release-evidence.json",
      "historical": false
    },
    {
      "id": "github-images",
      "title": "GitHub: происхождение образов",
      "group": "delivery",
      "summary": "Независимое read-only чтение манифестов, config SHA, OCI revision и linux/amd64",
      "data": {
        "checked_at": "2026-12-04T22:02:26.847966+00:00",
        "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
        "environment": "Remote private GitLab Registry, independent persistent read-only token",
        "images": [
          {
            "component": "api",
            "tag": "registry.gitlab.com/ingaleee/itmo-build-deploy/github/itmo-build-deploy-api:sha-d1a9d613a74000a779c66f52f3ed77912ca0b468",
            "immutable_reference": "registry.gitlab.com/ingaleee/itmo-build-deploy/github/itmo-build-deploy-api@sha256:cf5762ee442e6774cd57cba28f8f9a5ffcc08d918525749aec974cdf7677dec4",
            "config_sha256_verified": true,
            "source_revision_verified": true,
            "runtime_platform": "linux/amd64",
            "platform_manifest": null,
            "compressed_layers_bytes": 82650320
          },
          {
            "component": "web",
            "tag": "registry.gitlab.com/ingaleee/itmo-build-deploy/github/itmo-build-deploy-web:sha-d1a9d613a74000a779c66f52f3ed77912ca0b468",
            "immutable_reference": "registry.gitlab.com/ingaleee/itmo-build-deploy/github/itmo-build-deploy-web@sha256:2e476e16f5ddd5c8afa277be647ef567009d83421f68ea677794c849cca9e904",
            "config_sha256_verified": true,
            "source_revision_verified": true,
            "runtime_platform": "linux/amd64",
            "platform_manifest": null,
            "compressed_layers_bytes": 119769462
          },
          {
            "component": "postgres",
            "tag": "registry.gitlab.com/ingaleee/itmo-build-deploy/github/itmo-build-deploy-postgres:sha-d1a9d613a74000a779c66f52f3ed77912ca0b468",
            "immutable_reference": "registry.gitlab.com/ingaleee/itmo-build-deploy/github/itmo-build-deploy-postgres@sha256:c7bdb85580fc683bf4d304a1993c642d672aedf44b12a80d4afa077455cbdf36",
            "config_sha256_verified": true,
            "source_revision_verified": true,
            "runtime_platform": "linux/amd64",
            "platform_manifest": null,
            "compressed_layers_bytes": 126550113
          }
        ],
        "scope": "All three exact-SHA runtime images exist remotely and configs name the expected source; application startup and deployment are checked separately"
      },
      "original": "docs/course/evidence/published-github-images-d1a9d613.json",
      "path": "release-evidence.json",
      "historical": false
    },
    {
      "id": "gitlab-images",
      "title": "GitLab: происхождение образов",
      "group": "delivery",
      "summary": "Отдельный Registry prefix того же исходного кода, сверка digest и revision",
      "data": {
        "checked_at": "2026-12-04T21:50:13.423777+00:00",
        "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
        "environment": "Remote private GitLab Registry, independent persistent read-only token",
        "images": [
          {
            "component": "api",
            "tag": "registry.gitlab.com/ingaleee/itmo-build-deploy/itmo-build-deploy-api:sha-d1a9d613a74000a779c66f52f3ed77912ca0b468",
            "immutable_reference": "registry.gitlab.com/ingaleee/itmo-build-deploy/itmo-build-deploy-api@sha256:541706edcae18aee40e18a431d87484211c54d2e240314d76302ae634708c3b0",
            "config_sha256_verified": true,
            "source_revision_verified": true,
            "runtime_platform": "linux/amd64",
            "platform_manifest": "sha256:95cade273be4043b30d85021135eacbc0f2aa0585bc28eada026de18286bbf6a",
            "compressed_layers_bytes": 82650497
          },
          {
            "component": "web",
            "tag": "registry.gitlab.com/ingaleee/itmo-build-deploy/itmo-build-deploy-web:sha-d1a9d613a74000a779c66f52f3ed77912ca0b468",
            "immutable_reference": "registry.gitlab.com/ingaleee/itmo-build-deploy/itmo-build-deploy-web@sha256:8d7a5f88d4d523ca340fea3fc80717eedb55f0eb2a3bf5e4cd46109bcacdf9be",
            "config_sha256_verified": true,
            "source_revision_verified": true,
            "runtime_platform": "linux/amd64",
            "platform_manifest": "sha256:f2dbd5d38d1eb4198e3aaa89d64d7ceffcf133785141dcd68f9752ad9371832f",
            "compressed_layers_bytes": 119769057
          },
          {
            "component": "postgres",
            "tag": "registry.gitlab.com/ingaleee/itmo-build-deploy/itmo-build-deploy-postgres:sha-d1a9d613a74000a779c66f52f3ed77912ca0b468",
            "immutable_reference": "registry.gitlab.com/ingaleee/itmo-build-deploy/itmo-build-deploy-postgres@sha256:cd0c37ce0b365ff7686b8a2f9e69e044fb5bffd4dfc6056150acd57d3f25986a",
            "config_sha256_verified": true,
            "source_revision_verified": true,
            "runtime_platform": "linux/amd64",
            "platform_manifest": "sha256:2ae35f53110dce74bcde0cdb18c9947fea9d74b1557cc717655652c71161b40a",
            "compressed_layers_bytes": 126550186
          }
        ],
        "scope": "All three exact-SHA runtime images exist remotely and configs name the expected source; application startup and deployment are checked separately"
      },
      "original": "docs/course/evidence/published-gitlab-images-d1a9d613.json",
      "path": "release-evidence.json",
      "historical": false
    },
    {
      "id": "ansible-syntax",
      "title": "Ansible в текущем CI",
      "group": "delivery",
      "summary": "Проверки Ansible в отдельной Ubuntu CI",
      "data": {
        "checked_at": "2026-12-04T21:45:18.492Z",
        "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
        "worktree_dirty": false,
        "platform": "linux",
        "node": "v22.23.3",
        "environment": "CI syntax check; infrastructure is applied separately",
        "checks": [
          {
            "playbook": "docker.yml",
            "status": "passed"
          },
          {
            "playbook": "lessons.yml",
            "status": "passed"
          },
          {
            "playbook": "kubernetes-storage.yml",
            "status": "passed"
          }
        ],
        "scope": "Playbook syntax only. Does not establish Docker installation, remote application or idempotence."
      },
      "original": "docs/course/evidence/ci/gitlab/3155601002/ansible/ansible-syntax.json",
      "path": "release-evidence.json",
      "historical": false
    },
    {
      "id": "kubernetes-logs",
      "title": "Доставка журналов",
      "group": "reliability",
      "summary": "Журналы постоянного namespace и результаты доставки в Loki",
      "data": {
        "checked_at": "2026-12-04T22:12:46.879Z",
        "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.23.5",
        "environment": "Isolated coursework namespace",
        "accepted_records": 179,
        "skipped_records": 0,
        "services": [
          "api",
          "web",
          "worker",
          "dispatcher",
          "gateway",
          "db"
        ],
        "scope": "Timestamped stdout/stderr records accepted by Loki. LogQL and alert verification are separate checks."
      },
      "original": "docs/course/evidence/ci/github/47430602301/deploy/kubernetes-logs.json",
      "path": "release-evidence.json",
      "historical": false
    },
    {
      "id": "github",
      "title": "GitHub Actions: полный цикл",
      "group": "delivery",
      "summary": "Push-run: проверки, сборка, две ВМ, поставка приложения и наблюдаемость",
      "data": {
        "url": "https://github.com/Ingaleee/itmo-build-deploy/actions/runs/47430602301",
        "status": "success",
        "event": "push",
        "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
        "checked_at": "2026-12-04T22:22:43.801069+00:00"
      },
      "path": "release-evidence.json",
      "historical": false
    },
    {
      "id": "gitlab",
      "title": "GitLab CI: проверка и публикация",
      "group": "delivery",
      "summary": "Проверка того же коммита, backend, Ansible, Registry и Compose",
      "data": {
        "url": "https://gitlab.com/Ingaleee/itmo-build-deploy/-/pipelines/3155601002",
        "status": "success",
        "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
        "checked_at": "2026-12-04T22:22:43.801069+00:00"
      },
      "path": "release-evidence.json",
      "historical": false
    },
    {
      "id": "compact-queue-acceptance",
      "title": "Обработка четырёх очередей",
      "group": "delivery",
      "summary": "Отложенные задания прошли dispatcher и настоящий async worker; результат каждого потребителя проверен по файлу",
      "data": {
        "checked_at": "2026-11-30T22:04:22.583Z",
        "revision": "36d678a8b3e2af451ca619127fb36e506bc15dab",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "Disposable PostgreSQL on an internal Docker network and actual Rails/Solid Queue runtime",
        "image": "itmo-build-deploy-api:0.1.0",
        "worker_limit_mib": 384,
        "postgres_limit_mib": 192,
        "worker_memory_sample": "129.3MiB / 384MiB",
        "queues_processed": [
          "critical",
          "events",
          "default",
          "files"
        ],
        "delayed_jobs": true,
        "consumer_file_marker_match": true,
        "supervisor_mode": "async",
        "worker_oom_killed": false,
        "scope": "Scheduled-to-ready dispatch and real consumer results for all four queues under the compact profile. Recurring scheduler remains enabled. This is not the full application or two-node cluster memory acceptance.",
        "image_id": "sha256:61fee18e270b5b4468a87dbda73c355117980631d8fddac0ddf34056318f8db4",
        "image_revision": null,
        "image_identity_captured_at": "2026-11-30T22:18:46.994Z"
      },
      "path": "../course/evidence/compact-queue-acceptance.json",
      "historical": true
    },
    {
      "id": "shared-storage-acceptance",
      "title": "NFS: доступ и UID/GID",
      "group": "cluster",
      "summary": "Чтение и запись с двух машин под UID/GID приложения; root не получает право записи",
      "data": {
        "checked_at": "2026-11-30T22:41:34.138Z",
        "revision": "36d678a8b3e2af451ca619127fb36e506bc15dab",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "Actual NFSv4.2 mounts from both dedicated Ubuntu guests",
        "export": "172.29.240.11:/srv/itmo-build-deploy/files",
        "application_uid": 10001,
        "application_gid": 10001,
        "writer_uid_gid": "10001:10001",
        "vm1_write_vm2_read": true,
        "vm2_write_vm1_read": true,
        "root_write_denied_with_eacces": true,
        "temporary_files_and_mounts_cleaned": true,
        "scope": "Independent client mounts, two-way file visibility under the application identity and root-squash rejection. Does not establish Kubernetes PVC mounting or application pod replacement persistence."
      },
      "path": "../course/evidence/shared-storage-acceptance.json",
      "historical": true
    },
    {
      "id": "registry",
      "title": "Registry и GitVerse",
      "group": "delivery",
      "summary": "Отдельный сценарий: push с VM1 и pull/run того же digest на VM2",
      "data": {
        "checked_at": "2026-10-09T08:36:15.182Z",
        "revision": "d35fb796e6aeb1784b8f9c71d4fc26aee510f02a",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "Two separate Ubuntu QEMU guests with independent Docker daemons",
        "checks": [
          {
            "registry": "registry.itmo.test:35443",
            "image": "registry.itmo.test:35443/itmo-build-deploy-probe:0.1.0",
            "digest": "registry.itmo.test:35443/itmo-build-deploy-probe@sha256:568941c58b5d7ae70614480df9fb95aca5d2819729708e7a109216d615e65ae0",
            "source_vm": "vm1",
            "destination_vm": "vm2",
            "executed": true
          },
          {
            "registry": "gitverse.ru",
            "image": "gitverse.ru/ingale/itmo-build-deploy-probe:0.1.0",
            "digest": "gitverse.ru/ingale/itmo-build-deploy-probe@sha256:568941c58b5d7ae70614480df9fb95aca5d2819729708e7a109216d615e65ae0",
            "source_vm": "vm1",
            "destination_vm": "vm2",
            "executed": true
          }
        ],
        "scope": "Own Registry uses verified TLS and authentication; GitVerse publication originates on VM1; VM2 pulls and executes both artifacts."
      },
      "path": "../course/evidence/registry.json",
      "historical": true
    },
    {
      "id": "database-restore",
      "title": "Логическое восстановление БД",
      "group": "reliability",
      "summary": "Dump восстановлен в отдельную временную БД; схема, данные и очистка сверены",
      "data": {
        "checked_at": "2026-10-28T08:56:39.030Z",
        "revision": "1e48ae623f32b1a18f2a4e57b83e3b4a09e69941",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "Own Docker Compose PostgreSQL; application writers stopped",
        "project": "itmo-build-deploy-course",
        "source_database": "mesh_development",
        "restored_to_separate_database": true,
        "archive_sha256": "e3c028c978fa45b5c067db9d77ed1b4b398710b8b49ecda68b18007d9d3b5c60",
        "archive_bytes": 164409,
        "dump_seconds": 1.274,
        "restore_seconds": 4.288,
        "schema_migrations_match": true,
        "public_tables_match": true,
        "project_row_count_match": true,
        "unique_probe_restored": true,
        "backup_file_ignored": true,
        "scope": "A full logical copy of the application database was restored into a new isolated database; migrations, table set, project count and a unique marker matched. The source database was not replaced. Queue, private-file volume, off-host retention, disk disaster recovery and a system-wide RTO/RPO are not established.",
        "temporary_database_removed": true,
        "source_probe_removed": true
      },
      "path": "../course/evidence/database-restore.json",
      "historical": true
    }
  ],
  "screenshots": [
    {
      "path": "../course/screenshots/grafana-dashboard.png",
      "title": "Grafana: метрики и логи",
      "caption": "Ранее сохранённое наблюдение приложения; результаты двухмашинного контура приведены отдельно."
    },
    {
      "path": "../course/screenshots/gitlab-success.png",
      "title": "GitLab pipeline",
      "caption": "Исторический pipeline. Текущие GitHub и GitLab прогоны 0.2.3 доступны по ссылкам принятого выпуска."
    },
    {
      "path": "../course/screenshots/docker-kvm-two-vm-running-2026-12-04.jpg",
      "title": "Два KVM launcher",
      "caption": "Docker Desktop с двумя запущенными Ubuntu-гостями. Идентичности проверены по SSH и Kubernetes API."
    },
    {
      "path": "../course/screenshots/docker-wsl-isolation-2026-12-03.png",
      "title": "Изоляция сборочной Ubuntu",
      "caption": "Отдельный WSL-профиль CI. Rootless Docker проверяется по engine ID и data-root."
    },
    {
      "path": "../course/screenshots/gitlab-registry-access-2026-12-03.jpg",
      "title": "Доступ к приватному Registry",
      "caption": "Сохранённая настройка доступа. Значения токенов не входят в документацию."
    },
    {
      "path": "../course/screenshots/two-vm-cpu-2026-12-04.jpg",
      "title": "CPU обоих узлов",
      "caption": "Серии CPU с node labels VM1 и VM2. Сохранённое наблюдение двухмашинного стенда."
    },
    {
      "path": "../course/screenshots/two-vm-memory-2026-12-04.jpg",
      "title": "Память обоих узлов",
      "caption": "Память каждого Ubuntu-гостя, отдельно от физической памяти Windows."
    },
    {
      "path": "../course/screenshots/two-vm-root-disk-2026-12-04.jpg",
      "title": "Корневые диски Ubuntu",
      "caption": "Корневые файловые системы обеих ВМ; tmpfs и overlay исключены. Сохранённый снимок стенда."
    }
  ],
  "release": {
    "version": "0.2.3",
    "revision": "d1a9d613a74000a779c66f52f3ed77912ca0b468",
    "captured_at": "2026-12-04T22:22:43.801069+00:00",
    "github": "https://github.com/Ingaleee/itmo-build-deploy/actions/runs/47430602301",
    "gitlab": "https://gitlab.com/Ingaleee/itmo-build-deploy/-/pipelines/3155601002",
    "url": "https://github.com/Ingaleee/itmo-build-deploy/releases/tag/v0.2.3",
    "protocols": 24,
    "sha256": "04edbe791134f8173de9bc6b9dc3f3f6f0dab66b36f628e434e00e17fb92c62d"
  },
  "generated_at": "2026-12-05T07:22:11.350Z"
};
