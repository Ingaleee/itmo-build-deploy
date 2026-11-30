window.MESH_DOCS = {
  "handbook": {
    "title": "MESH · архитектура и поставка",
    "subtitle": "Инженерное руководство по системе: границы, решения, развёртывание и проверяемые эксплуатационные свойства.",
    "version": "0.2.0",
    "sections": [
      {
        "id": "overview",
        "label": "Обзор",
        "eyebrow": "01 / Контекст",
        "title": "От исходников до работающей системы",
        "lead": "MESH связывает заказчика и автора: от брифа и предложения до проекта с материалами. Платформа поставки делает сборку, публикацию и развёртывание этой системы воспроизводимыми и проверяемыми.",
        "blocks": [
          {
            "title": "Состояние поставки",
            "text": "Целевая версия 0.2.0 связывает Terraform, две Ubuntu ВМ, общий том файлов, поставку по digest и мониторинг каждого узла. Исходники опубликованы; новые lint, backend и Ansible прошли CI. Сборка образов прервана после заполнения диска рабочей станции. Полная двухмашинная приёмка остаётся открытой: её статус, предусловия и исторические результаты приведены раздельно в разделе «Проверки»."
          },
          {
            "title": "Критический пользовательский путь",
            "text": "Заказчик создаёт и редактирует бриф; автор открывает его и отправляет предложение с материалом. API проверяет сессию, права доступа и контракт запроса, сохраняет состояние в PostgreSQL и выдаёт данные интерфейсу Next.js. Эти действия проверяются браузерными сценариями, а сохранность проекта — повторным чтением после замены API pod."
          },
          {
            "title": "Критерий готовности изменения",
            "text": "Изменение должно пройти проверки контракта и границ модулей, тесты backend, сборку runtime-образов, публикацию по digest и приёмку развёрнутого приложения. Успех теста исходников не означает успех deploy; статус сборки не заменяет проверку пользовательского пути. Результат всегда связан с ревизией и конкретным окружением."
          },
          {
            "title": "Границы интеграций",
            "text": "В демонстрационном профиле платёжный шлюз является симулятором. Реальные выплаты, публикация материалов сторонним партнёрам и ClamAV отключены. Эти переключатели относятся к профилю приложения и не должны незаметно переноситься в среду с реальными данными."
          }
        ],
        "table": {
          "columns": [
            "Окружение",
            "Назначение",
            "Граница результата"
          ],
          "rows": [
            [
              "Docker Compose",
              "Разработка, интеграционные проверки, демонстрация интерфейса",
              "Семь сервисов и отдельные volumes; публикация портов на loopback"
            ],
            [
              "K3s / k3d",
              "Helm-поставка MESH, миграции, HTTPS, наблюдаемость",
              "Один узел; замена pod проверена, отказ узла не покрывается"
            ],
            [
              "K3s / две Ubuntu ВМ",
              "Основной контур поставки MESH: control-plane и worker",
              "Два независимых ядра; один control-plane. Конфигурация 0.2.0 подготовлена; её полный runtime-результат фиксируется отдельно"
            ],
            [
              "Выделенная Ubuntu CI",
              "Сборка и проверка исходников; независимый rootless Docker",
              "Собственный user/data namespace и Registry credentials на время job; Windows runner выполняет только deploy доверенного private main"
            ]
          ]
        }
      },
      {
        "id": "architecture",
        "label": "Архитектура",
        "eyebrow": "02 / Система",
        "title": "Явные границы и владельцы данных",
        "lead": "Интерфейс, синхронный API и фоновые процессы развёртываются отдельно. Общие данные требуют согласованной схемы и совместимого порядка выпуска компонентов.",
        "blocks": [
          {
            "title": "Запрос и доверие",
            "text": "Пользователь обращается к edge или Ingress. Next.js отвечает за интерфейс; Rails API владеет авторизацией, CSRF, проверкой входных данных и бизнес-операциями. PostgreSQL является источником истины. Удачный HTTP-ответ шлюза не считается подтверждением всей бизнес-операции без сохранения её состояния."
          },
          {
            "title": "Данные и фоновые задачи",
            "text": "Worker и dispatcher используют базу очереди и outbox. Dispatcher передаёт события симулятору gateway. У процессов разные жизненные циклы, но общая схема и контракт данных; миграции выполняются отдельным Job до приёмки приложения. Runtime-роль БД не получает полномочия владельца схемы."
          },
          {
            "title": "Файлы и состояние",
            "text": "PostgreSQL использует отдельный локальный persistent volume. Материалы проекта в двухмашинном профиле доступны обеим API replica через NFS ReadWriteMany: Ansible настраивает отдельный каталог VM1, доступ только двух адресов гостевой сети и root_squash. Replica приложения распределяются по hostname узла. Диски qcow2 существуют отдельно от Terraform launchers и сохраняются при их замене. Единственный PostgreSQL, NFS server и control-plane остаются точками отказа; это интеграционный стенд, а не HA-хранилище. Для отказа диска нужны независимая копия и restore."
          },
          {
            "title": "Контракт и связность",
            "text": "OpenAPI проверяется вместе с TypeScript-типами клиента. Отдельная проверка границ модулей блокирует нежелательные зависимости. Изменение схемы данных требует совместимости миграции с работающей версией API и фоновыми процессами; rollback контейнера не откатывает данные автоматически."
          },
          {
            "title": "Владение инфраструктурой",
            "text": "Terraform управляет сетью и QEMU launchers. Ansible устанавливает системные зависимости и общий NFS-каталог; фиксированный установщик K3s конфигурирует server/agent. Helm управляет API, интерфейсом и фоновыми процессами. Registry хранит артефакты. GitHub Actions является единственным контроллером автоматической поставки постоянного стенда; GitLab CI отдельно проверяет и публикует исходники без конкурирующего deploy."
          }
        ]
      },
      {
        "id": "delivery",
        "label": "Поставка",
        "eyebrow": "03 / Изменения",
        "title": "Один артефакт проходит все этапы",
        "lead": "Между проверкой и развёртыванием передаётся идентичность собранного образа. Тег удобен для навигации; решение о deploy принимает проверенный SHA-256 digest.",
        "blocks": [
          {
            "title": "Контроль качества",
            "text": "Verify проверяет YAML/JSON, синтаксис, OpenAPI, зависимости модулей, TypeScript, regression tests и отрисовку Helm. Отдельный профиль Helm требует распределения API по узлам и достаточного окна startup под TCG. Backend выполняет RSpec и RuboCop. CI проверяет синтаксис Ansible; реальное применение Docker role и идемпотентность системной конфигурации являются отдельными инфраструктурными проверками. Обязательные проверки должны завершиться до публикации и deploy."
          },
          {
            "title": "Образ как единица поставки",
            "text": "Multi-stage Dockerfile отделяет сборку и тестовые зависимости от runtime. Lockfiles копируются и зависимости устанавливаются раньше исходников для повторного использования кеша. Приложение работает без root. Тег sha-\u003cполный commit SHA> связывает артефакт с исходниками; Registry digest фиксирует конкретное содержимое. Frontend содержит /release.json с версией и SHA сборки, а OCI label сохраняет revision. Один commit не обещает побитово одинаковый результат при изменении внешних package repositories; фактическая поставка всегда привязана к полученному digest."
          },
          {
            "title": "Версии и совместимость",
            "text": "SemVer различает несовместимое изменение API (MAJOR), совместимое расширение (MINOR) и исправление (PATCH). Для версии 0.x стабильность интерфейса ещё не гарантируется номером. Исходный выпуск 0.1.0 сохраняется; версия исходников 0.2.0 добавляет проверяемую идентичность работающего frontend. Успех обновления требует ответа /release.json с ожидаемым SHA, успешного rollout и сохранности данных. Номер версии, commit и digest имеют разные назначения."
          },
          {
            "title": "Развёртывание и миграции",
            "text": "Helm получает опубликованные immutable image refs и существующие Secrets. Job миграции использует отдельную роль владельца схемы; имя каждой попытки уникально. После успешной миграции применяются runtime-полномочия. Две API replica распределяются по двум hostname, используют общий том и readiness. HTTPS edge в namespace доступен через loopback NodePort. Приёмка проверяет версию сборки, HTTPS, сессию, CSRF, создание проекта, идемпотентность и чтение данных и общего файла после замены pod. Постоянный кластер и его PVC не удаляются в конце CI."
          },
          {
            "title": "Неудачный выпуск",
            "text": "Сначала фиксируются ревизия, digest, состояние rollout, события и ошибка миграции. Публикация нового тега не исправляет ранее развёрнутый digest. Возврат предыдущего Helm release допустим только при совместимой схеме данных. Автоматический откат состояния БД не реализован; решение о data migration принимается отдельно."
          },
          {
            "title": "Доверие к CI",
            "text": "Linux runner допускается только к именованному rootless engine с data-root выделенного пользователя; обычный Desktop socket не используется. Registry credentials ограничены временем job. Windows deploy runner запускается однократно для private main, выбирает явный kubeconfig/context и не получает host Docker socket для выполнения deploy. Это доверенный локальный CI проекта; изоляция от произвольного враждебного кода не заявляется. Исторический pipeline подтверждает только свою ревизию."
          },
          {
            "title": "Компактная конфигурация очередей",
            "text": "Для локальной демонстрации Solid Queue 1.7.0 получает отдельный config/queue.course.yml и штатный async supervisor. Один worker с двумя потоками обслуживает critical, events, default и files; dispatcher и расписания сохраняются. Приёмка с настоящим PostgreSQL поставила четыре отложенных задания и проверила результат каждого потребителя по файлу. Worker работал с лимитом 384 MiB; замер Docker показал 129,3 MiB без OOM. Это проверка очередей, полный бюджет приложения и мониторинга измеряется отдельно."
          }
        ],
        "commands": [
          {
            "title": "Проверить исходники и инфраструктурные файлы",
            "code": "node scripts/course/verify.mjs --infrastructure",
            "effect": "Не запускает окружения. Сохраняет отдельный результат статической проверки."
          },
          {
            "title": "Проверить компактный worker",
            "code": "node scripts/course/accept-compact-queue.mjs",
            "effect": "Использует локальный API image и временную PostgreSQL. Проверяет отложенные задания всех четырёх очередей и удаляет собственные временные контейнеры; приложение и его данные не подключаются."
          },
          {
            "title": "Проверить выбранный профиль приложения",
            "code": "$env:COURSE_CLUSTER_PROFILE='two-vm'\nnode scripts/course/accept-kubernetes.mjs",
            "effect": "Требует уже развёрнутой сборки текущей ревизии и двух Ready узлов. Создаёт отдельные тестовые данные и проверяет сохранность после замены API pod. Не является командой создания окружения."
          }
        ]
      },
      {
        "id": "operations",
        "label": "Эксплуатация",
        "eyebrow": "04 / Практика",
        "title": "Процедура имеет проверяемый результат",
        "lead": "Перед действием выбираются окружение, kubeconfig и namespace. После действия проверяется поведение системы. Полные предпосылки и команды находятся в операционном руководстве.",
        "blocks": [
          {
            "title": "Профиль ресурсов",
            "text": "Две ВМ получают по 2048 MiB: server 8 vCPU, worker 4 vCPU, TCG cache 256 MiB на процесс. Предстартовый бюджет общего WSL backend — 4992 MiB: 4096 MiB гостей и 896 MiB накладных расходов QEMU. Отдельный запас Windows — 512 MiB. Сборка и демонстрация выполняются последовательно. Запуск существующих дисков требует 4 GiB свободного места, сборка проверяет собственный запас. Бюджет памяти задаёт условие запуска; работоспособность подтверждается API, пользовательскими сценариями и наблюдаемыми ресурсами обеих машин."
          },
          {
            "title": "Подготовка кластера",
            "text": "Terraform создаёт сеть и два выключенных launcher-контейнера, а управляющий сценарий запускает их в порядке готовности QEMU Ethernet socket. При миграции снимаются только прежние собственные stopped launchers; диски не удаляются. Проверяются SHA-256 K3s, airgap-архива и установщика. У каждого гостя отдельные machine ID, boot ID и DMI UUID. Приёмка сопоставляет их с Kubernetes, проверяет межузловой HTTP, Service DNS и NodePort. Повторный Terraform plan должен не содержать изменений. Модуль использует отдельный lock Docker provider 4.7.0: в нём исправлено чтение портов выключенных контейнеров. Реальный apply сети и двух остановленных launchers завершён; повторный plan не меняет их. Загрузка гостевых систем является следующим отдельным этапом."
          },
          {
            "title": "Проверка общего хранилища",
            "text": "На обоих гостях установлен NFS-клиент, на VM1 — export для двух адресов гостевой сети с root_squash. Ansible явно создаёт /etc/exports.d; повторное применение завершилось с changed=0 на обеих ВМ. Независимые NFSv4.2 mount подтвердили запись под UID/GID 10001, чтение и изменение файла вторым гостем, затем обратное чтение первым. Запись root через NFS получила Permission denied. Временные файлы и mount удалены. PVC и замену pod проверяет приёмка приложения."
          },
          {
            "title": "Dashboard и контроллер реплик",
            "text": "Dashboard открывается через loopback port-forward с краткоживущим токеном. ReplicaSet поддерживает желаемое число pod: после удаления одной из трёх реплик контроллер создаёт pod с новым UID; затем число реплик увеличивается до пяти. Проверка требует готовности, распределения между узлами и HTTP-ответа от каждой реплики."
          },
          {
            "title": "Остановка",
            "text": "Сначала завершаются собственные port-forward и сборщики логов. ВМ выключаются штатно через SSH; диски сохраняются. Повторный Start не пересоздаёт работающих гостей. Принудительное завершение QEMU и удаление volumes не являются обычной процедурой остановки."
          }
        ],
        "commands": [
          {
            "title": "Запустить интерфейс и API в Compose",
            "code": "pwsh -NoProfile -File scripts/course/run.ps1\nnode scripts/course/accept-compose.mjs",
            "effect": "Адрес интерфейса http://localhost:3400. Требуются Docker Desktop и подготовленная .env.course."
          },
          {
            "title": "Применить общее хранилище",
            "code": "node scripts/course/ansible-storage.mjs",
            "effect": "Применяет Ansible на двух гостях дважды и требует changed=0 при повторе. Затем проверяет NFS-запись и чтение в обе стороны под UID/GID приложения и отказ root в записи; временные файлы и mount удаляются."
          },
          {
            "title": "Запустить две Ubuntu ВМ",
            "code": "pwsh -NoProfile -File scripts/course/two-vm-kubernetes.ps1 -Action Start -Launcher Docker",
            "effect": "Проверяет память и владельца дисков. Существующий кластер сохраняется."
          },
          {
            "title": "Проверить установку и сеть",
            "code": "pwsh -NoProfile -File scripts/course/two-vm-kubernetes.ps1 -Action Verify -Launcher Docker",
            "effect": "Проверяет две независимые ВМ, Ready узлы, HTTP между узлами, DNS и NodePort."
          },
          {
            "title": "Воспроизвести операции Kubernetes",
            "code": "node scripts/course/kubernetes-oct22.mjs all",
            "effect": "Проверяет текущую загрузку гостей и образы; применяет профиль метрик, Dashboard и полный цикл ReplicaSet."
          },
          {
            "title": "Проверить Dashboard в браузере",
            "code": "node scripts/course/capture-dashboard.cjs",
            "effect": "Создаёт отдельный временный Edge-профиль, проверяет TLS и вход, сохраняет снимки без токена."
          },
          {
            "title": "Штатно выключить ВМ",
            "code": "pwsh -NoProfile -File scripts/course/two-vm-kubernetes.ps1 -Action Stop -Launcher Docker",
            "effect": "Сохраняет оба qcow2 и состояние кластера. Другие проекты не затрагивает."
          }
        ]
      },
      {
        "id": "reliability",
        "label": "Надёжность",
        "eyebrow": "05 / Отказы",
        "title": "Гарантии следуют из сценариев отказа",
        "lead": "Две реплики приложения на одном узле и два узла с одним control-plane решают разные задачи. Ни одна из этих схем сама по себе не обеспечивает отказоустойчивость всей системы.",
        "blocks": [
          {
            "title": "Сигнал и диагностика",
            "text": "Prometheus обнаруживает node-exporter по Kubernetes pod metadata и сохраняет метку node. Проверяются CPU, доступная RAM и корневая файловая система каждого гостя; kube-state-metrics добавляет Ready-состояния узлов и доступность deployment. Grafana объединяет метрики и Loki-логи. Один UP или усреднённая CPU без метки узла не доказывают мониторинг двух машин. Алерт принимается после firing в Prometheus, active в Alertmanager и восстановления UP."
          },
          {
            "title": "Логическое восстановление БД",
            "text": "Полный pg_dump основной базы приложения восстановлен в отдельную временную БД. Сверены миграции, набор таблиц, количество проектов и уникальная контрольная запись. Исходная БД не заменяется; временная копия и проба удаляются с проверкой очистки. Длительность и SHA-256 архива зафиксированы в database-restore.json. Копия остаётся в защищённом runtime-кэше: файл dump не включается в Git или документацию. Тест не покрывает очередь, материалы проекта, независимое хранение копий и отказ диска всей машины."
          },
          {
            "title": "SLO и восстановление",
            "text": "Численные SLO, RTO и RPO для реальной нагрузки пока не установлены. Для них нужны профиль трафика, допустимый бюджет ошибок, независимое хранение backup и замер восстановления. Значения не выводятся из зелёного health check или единичной демонстрации."
          },
          {
            "title": "Следующий уровень среды",
            "text": "Для эксплуатации с реальными данными нужны аппаратная виртуализация или выделенные узлы, резервирование control-plane, внешнее устойчивое хранилище, проверенная процедура backup/restore, внешний канал оповещений и управление секретами. Этот список является границей внедрения, а не утверждением о реализованной production-среде."
          }
        ],
        "table": {
          "columns": [
            "Сбой",
            "Механизм",
            "Подтверждение / ограничение"
          ],
          "rows": [
            [
              "Удалён API pod",
              "Deployment создаёт замену; состояние хранится вне процесса",
              "Созданный проект читается после замены pod"
            ],
            [
              "Пересоздан контейнер PostgreSQL",
              "Именованный volume сохраняет данные",
              "SQL marker остаётся; отказ самого диска не покрыт"
            ],
            [
              "Удалён nginx pod",
              "ReplicaSet восстанавливает желаемое число",
              "Новый UID, три Ready; затем пять Ready и HTTP каждого"
            ],
            [
              "Остановлен API",
              "Prometheus → Alertmanager → восстановление",
              "Firing/active и возвращение UP проверены; внешняя доставка не настроена"
            ],
            [
              "Не отвечает один из узлов",
              "Readiness и пересоздание не заменяют резервирование данных",
              "Два узла и один control-plane не дают HA"
            ],
            [
              "Повреждён диск БД",
              "Нужны независимая резервная копия и restore",
              "Логический restore основной БД проверен; независимое хранение, очередь и private files требуют отдельного контура"
            ]
          ]
        },
        "commands": [
          {
            "title": "Проверить backup/restore основной БД",
            "code": "node scripts/course/backup-restore.mjs",
            "effect": "Требует остановленных собственных API, worker, dispatcher и gateway. Восстанавливает копию в новую временную БД, не заменяя исходную; проверяет данные и уборку."
          }
        ]
      },
      {
        "id": "security",
        "label": "Безопасность",
        "eyebrow": "06 / Доверие",
        "title": "Минимальные полномочия и явные исключения",
        "lead": "Секреты не являются частью исходников, отчёта или пакета поставки. Наличие Secret в Kubernetes не заменяет контроль доступа к API, state и узлам.",
        "blocks": [
          {
            "title": "Секреты и ротация",
            "text": "Runtime и migration credentials разделены; значения не попадают в Git, отчёт или изображения. GitVerse token хранится в зашифрованном Secret приватного CI и передаётся Docker login только внутри job. Для публичных GitVerse images кластеру не требуется постоянный pull token. SSH deploy key ограничен чтением репозитория. Dashboard использует краткоживущий viewer token. Ротация требует новой учётной записи, проверки потребителей и отзыва старой."
          },
          {
            "title": "TLS и SSH",
            "text": "Registry проверяет собственный CA и использует аутентификацию. SSH проверяет известный host key. В эмулируемом профиле GODEBUG=tlsmlkem=0 переключает обмен ключами на классический TLS; шифрование и проверка CA остаются. Постквантовые свойства этого профиля не заявляются."
          },
          {
            "title": "Доступ Dashboard",
            "text": "По умолчанию Dashboard использует read-only viewer: просмотр workloads, узлов и метрик разрешён, чтение Secrets и изменение ресурсов запрещены отдельными проверками RBAC. Ранее созданный admin sample отзывается при обычной установке. Его манифест сохранён отдельно для явного административного сценария и не применяется по умолчанию. Вход выполняется краткоживущим токеном через loopback. Браузерная проверка использует временный профиль и сверяет публичный сертификат через доверенный Kubernetes/SSH-канал без изменения системного хранилища сертификатов."
          },
          {
            "title": "Область воздействия",
            "text": "Имена ресурсов начинаются с itmo-build-deploy. Скрипты проверяют владельца launcher, идентичность гостя, kubeconfig, context и адреса узлов. Исходный MESH и другие проекты не меняются. Учебный rootless Docker имеет отдельные socket, data-root, CLI config и сеть данных. У первоначального пустого course daemon предотвращён повторный rootful запуск; настройка Desktop не изменялась. Cloud-модуль выключен; validate не считается созданием ресурсов."
          }
        ],
        "table": {
          "columns": [
            "Объект",
            "Где используется",
            "Контроль"
          ],
          "rows": [
            [
              "DB runtime role",
              "API, worker, dispatcher",
              "Операции с данными без владения схемой"
            ],
            [
              "DB migration role",
              "Однократный Job",
              "Полномочия на миграции, отдельный Secret"
            ],
            [
              "Git deploy key",
              "Клонирование на VM1",
              "Read-only, один репозиторий"
            ],
            [
              "Registry token",
              "Публикация и получение образов",
              "Отдельный scope, локальное хранение вне Git"
            ],
            [
              "Dashboard token",
              "Локальная демонстрация",
              "Один час, loopback; read-only viewer без доступа к Secrets и мутациям"
            ]
          ]
        }
      },
      {
        "id": "decisions",
        "label": "Решения",
        "eyebrow": "07 / Обоснование",
        "title": "Решение включает цену и предел применимости",
        "lead": "Технический выбор оценивается по требованиям, ресурсам и проверяемому поведению, а не по количеству инструментов в схеме.",
        "decisions": [
          {
            "id": "ADR-001",
            "title": "K3s для интеграционного стенда",
            "decision": "Устанавливать server и agent как systemd-службы в двух полных Ubuntu ВМ.",
            "reason": "Нужны независимые машины, реальные kubelet/containerd и межузловая сеть при ограниченной памяти рабочей станции.",
            "tradeoff": "Один control-plane, локальные диски и TCG ограничивают отказоустойчивость и производительность. Перед переносом в рабочую среду требуется иной профиль ресурсов и резервирование."
          },
          {
            "id": "ADR-002",
            "title": "Immutable образы между CI и deploy",
            "decision": "Передавать image digest как результат сборки; не пересобирать приложение на этапе deploy.",
            "reason": "Тесты и развёртывание должны относиться к одному артефакту; изменение mutable tag не должно незаметно менять работающую систему.",
            "tradeoff": "Нужно хранить происхождение digest и доступ к Registry. Rollback зависит от наличия старого образа и совместимости схемы данных."
          },
          {
            "id": "ADR-003",
            "title": "Отдельная роль миграций",
            "decision": "Выполнять изменения схемы через одноразовый Job с отдельным Secret.",
            "reason": "Runtime-компрометация не должна автоматически давать права владельца схемы; запуск нескольких API replica не должен конкурировать за миграцию.",
            "tradeoff": "Усложняется порядок выпуска. Необходимо проектировать совместимые миграции; обратимость контейнера не обеспечивает обратимость данных."
          },
          {
            "id": "ADR-004",
            "title": "Изоляция исполнения CI",
            "decision": "Допускать runner только на выделенный Docker daemon с проверенной идентичностью.",
            "reason": "Socket Docker фактически даёт управление всем движком. Разделения имён контейнеров недостаточно для защиты других проектов.",
            "tradeoff": "Runner требует самостоятельной среды и обслуживания. При нарушении изоляции pipeline должен останавливаться до исполнения job."
          },
          {
            "id": "ADR-005",
            "title": "Наблюдаемость проверяется отказом",
            "decision": "Проверять доставку логов по уникальному marker, алерт — через контролируемое отключение API и последующее восстановление.",
            "reason": "Наличие dashboard или YAML-правила не доказывает работу контура наблюдаемости.",
            "tradeoff": "Проверка временно нарушает доступность собственного стенда и требует гарантированного восстановления. Она не проверяет внешнюю доставку уведомлений."
          },
          {
            "id": "ADR-006",
            "title": "Общий том для файлов двух узлов",
            "decision": "Использовать NFS ReadWriteMany в закрытой гостевой сети, с фиксированными UID/GID приложения и root_squash.",
            "reason": "Локальный ReadWriteOnce не позволяет распределить использующие один том API replica между двумя машинами. Конфигурация хранения должна соответствовать топологии приложения.",
            "tradeoff": "VM1 остаётся единственным NFS server. Это обеспечивает общий доступ, но не отказоустойчивость диска или всей машины. Нужны отдельные backup/restore и устойчивое хранилище при переносе в рабочую среду."
          },
          {
            "id": "ADR-007",
            "title": "Один контроллер постоянной поставки",
            "decision": "GitHub Actions управляет deploy; GitLab CI проверяет и публикует тот же проект как самостоятельный вариант сборки.",
            "reason": "Два независимых CI не должны одновременно выполнять миграции и менять один Helm release или Terraform state. Проверки и публикация допускают несколько реализаций; постоянному окружению нужен один владелец поставки.",
            "tradeoff": "Успех GitLab build не объявляется успехом deploy. Отказ выбранного контроллера поставки требует явного переключения владельца, а не параллельного запуска двух систем."
          }
        ]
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
      }
    ]
  },
  "evidence": [
    {
      "id": "shared-storage-acceptance",
      "title": "Общий файл между машинами",
      "group": "cluster",
      "summary": "Два NFS-клиента проверяют запись и чтение в обе стороны под UID/GID приложения и отказ root в записи",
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
      "path": "../course/evidence/shared-storage-acceptance.json"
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
      "path": "../course/evidence/compact-queue-acceptance.json"
    },
    {
      "id": "compact-profile",
      "title": "Компактный бюджет памяти",
      "group": "delivery",
      "summary": "Две ВМ по 2 GiB; штатный async supervisor очереди, отдельная проверка библиотеки и ожидающая runtime-приёмка",
      "data": {
        "checked_at": "2026-11-30T22:27:58.234Z",
        "revision": "36d678a8b3e2af451ca619127fb36e506bc15dab",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "status": "prepared",
        "guest_memory_mib": [
          2048,
          2048
        ],
        "guest_vcpus": [
          8,
          4
        ],
        "tcg_cache_mib_each": 256,
        "linux_backend_budget_mib": 4992,
        "windows_headroom_mib": 512,
        "queue_configuration_probe": {
          "image": "itmo-build-deploy-api:0.1.0",
          "solid_queue_version": "1.7.0",
          "container_memory_limit_mib": 256,
          "rails_production_boot": true,
          "config_valid": true,
          "supervisor_mode": "async",
          "workers": 1,
          "queues": [
            "critical",
            "events",
            "default",
            "files"
          ],
          "dispatcher_retained": true,
          "not_checked": [
            "Recurring schedule database validation",
            "Actual job processing",
            "Full cluster resident memory"
          ],
          "checked_at": "2026-11-30T19:50:34.214Z"
        },
        "scope": "Compact guest RAM remains 2 GiB each; reduced translation caches did not establish a stable cluster. Restore the historically verified 256 MiB translation cache without increasing guest RAM. Full application and monitoring acceptance remain open.",
        "first_boot": {
          "profile": {
            "guest_memory_mib": [
              2048,
              2048
            ],
            "guest_vcpus": [
              4,
              2
            ],
            "tcg_cache_mib_each": 64
          },
          "observed_at": "2026-11-30T22:02:21.798Z",
          "host_container_rss_gib": [
            1.853,
            1.589
          ],
          "guest_memory_probe": [
            {
              "hostname": "itmo-build-deploy-vm1",
              "memory_kib": {
                "MemTotal": 2013128,
                "MemAvailable": 1100856,
                "SwapTotal": 0,
                "SwapFree": 0
              },
              "pressure": "some avg10=0.00 avg60=0.00 avg300=0.00 total=24078\nfull avg10=0.00 avg60=0.00 avg300=0.00 total=3413",
              "top": [
                "COMMAND           RSS",
                "k3s-server      566036",
                "containerd      169700",
                "dockerd         101476",
                "coredns         56400",
                "containerd      49812",
                "fwupd           46972",
                "local-path-prov 44252",
                "metrics-sidecar 28972"
              ]
            },
            {
              "hostname": "itmo-build-deploy-vm2",
              "memory_kib": {
                "MemTotal": 2013832,
                "MemAvailable": 1488248,
                "SwapTotal": 0,
                "SwapFree": 0
              },
              "pressure": "some avg10=0.00 avg60=0.00 avg300=0.00 total=185082\nfull avg10=0.00 avg60=0.00 avg300=0.00 total=5283",
              "top": [
                "COMMAND           RSS",
                "k3s-agent       213268",
                "containerd      166792",
                "dockerd         97500",
                "metrics-server  55748",
                "containerd      49076",
                "registry        47712",
                "fwupd           46848",
                "multipathd      27168"
              ]
            }
          ],
          "result": "Ubuntu SSH reachable, API TLS/SQL timeouts; not accepted as a working compact Kubernetes cluster"
        },
        "next_profile": {
          "guest_memory_mib": [
            2048,
            2048
          ],
          "guest_vcpus": [
            8,
            4
          ],
          "tcg_cache_mib_each": 256,
          "linux_backend_budget_mib": 4992,
          "windows_headroom_mib": 512,
          "status": "prepared; clean shutdown and boot pending"
        },
        "queue_acceptance_evidence": "compact-queue-acceptance.json",
        "second_boot": {
          "profile": {
            "guest_memory_mib": [
              2048,
              2048
            ],
            "guest_vcpus": [
              8,
              4
            ],
            "tcg_cache_mib_each": 128
          },
          "observed_at": "2026-11-30T22:25:39.535Z",
          "both_nodes_reported_ready": true,
          "api_readiness_later_failed": true,
          "host_container_rss_gib": [
            1.904,
            1.396
          ],
          "guest_memory_pressure_avg10": 0,
          "network_acceptance_passed": false,
          "result": "Transient Ready is insufficient: API became unavailable during pod recovery. No full cluster acceptance."
        }
      },
      "path": "../course/evidence/compact-profile.json"
    },
    {
      "id": "runtime-preflight",
      "title": "Ресурсы текущего стенда",
      "group": "delivery",
      "summary": "Свободный диск и память перед сборкой и запуском двух машин; блокировка не является дефектом приложения",
      "data": {
        "checked_at": "2026-11-30T22:51:03.810Z",
        "revision": "36d678a8b3e2af451ca619127fb36e506bc15dab",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "status": "prepared",
        "workspace_free_bytes": 33340268544,
        "windows_free_memory_bytes": 1041821696,
        "linux_backend_available_mib": 5085,
        "measurement_state": "Both guest VMs cleanly stopped; dedicated rootless engine recovered and tested",
        "boot_requirements": {
          "existing_disks_free_gib": 4,
          "linux_backend_mib": 4992,
          "windows_headroom_mib": 512,
          "translation_cache_mib_each": 256,
          "status": "Terraform provisioned; guest boot follows the CI build stage"
        },
        "ci_build": {
          "required_workspace_free_gib": 20,
          "status": "available"
        },
        "scope": "Capacity snapshot and sequential stage plan. Guest RAM is not reserved twice against Windows and WSL. Full application and monitoring acceptance remain open."
      },
      "path": "../course/evidence/runtime-preflight.json"
    },
    {
      "id": "application-source-provenance",
      "title": "Связь приложения с проверенной ревизией",
      "group": "delivery",
      "summary": "Сопоставление текущих исходников с исторической проверкой; новая версия требует собственной приёмки",
      "data": {
        "checked_at": "2026-11-30T19:31:51.791925+00:00",
        "revision": "86f0fc44d688759862877b3f167d1fb1e9b76cb0",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "tested_revision": "b4060f2c059f47894aeaf1c8abf659b51daac1ae",
        "compared_paths": [
          "apps",
          "contracts",
          "infra/helm",
          "infra/Dockerfile.api",
          "infra/Dockerfile.web",
          "infra/Dockerfile.postgres"
        ],
        "working_source_matches_tested_revision": false,
        "status": "changed",
        "scope": "Application/Helm/build sources have changed since the historical successful CI. A new pipeline and application acceptance are required.",
        "current_source_note": "Current source 0.2.0 remains different from the historical tested application. Three new GitHub jobs passed; published images and final two-node application acceptance remain pending."
      },
      "path": "../course/evidence/application-source-provenance.json"
    },
    {
      "id": "ci-isolation",
      "title": "Изоляция текущего runner",
      "group": "delivery",
      "summary": "Проверка фактического endpoint; запуск блокируется, если он ведёт в движок рабочей станции",
      "data": {
        "checked_at": "2026-11-30T22:51:03.712Z",
        "revision": "36d678a8b3e2af451ca619127fb36e506bc15dab",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "Dedicated WSL Ubuntu rootless engine while the independent Desktop engine remains available",
        "engine_id": "a36050aa-cd36-45d2-9d85-9e953f552b6f",
        "docker_root_dir": "/home/student/.local/share/docker",
        "docker_socket": "unix:///run/user/1001/docker.sock",
        "user_uid": 1001,
        "rootless": true,
        "windows_drive_mount_absent": true,
        "container_cgroup_memory_max_bytes": 33554432,
        "container_gitverse_dns": true,
        "desktop_engine_id": "6ff731da-b035-452d-88eb-97a5d7106bdf",
        "engines_are_distinct": true,
        "foreground_wsl_keepalive": true,
        "scope": "Restored endpoint identity, rootless security, actual 32 MiB cgroup enforcement and DNS from a disposable container. Both engine endpoints coexist; Desktop was not restarted. No CI job, application deployment or hostile-code isolation is established."
      },
      "path": "../course/evidence/ci-isolation.json"
    },
    {
      "id": "database-restore",
      "title": "Логическое восстановление БД",
      "group": "reliability",
      "summary": "Полный dump приложения восстановлен в отдельную БД; схема, проекты, marker и очистка сверены",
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
      "path": "../course/evidence/database-restore.json"
    },
    {
      "id": "documentation-ui",
      "title": "Интерактивное руководство",
      "group": "delivery",
      "summary": "Поиск, схемы, точное копирование команд, фильтры результатов, галерея, мобильная версия и WCAG A/AA",
      "data": {
        "checked_at": "2026-11-30T22:51:11.510Z",
        "revision": "36d678a8b3e2af451ca619127fb36e506bc15dab",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "Fresh headless Edge; loopback static documentation server",
        "checks": [
          "Nine sections navigate and expose a single active heading",
          "Full handbook search opens results and resets correctly",
          "Three architecture maps support pointer and keyboard component details",
          "Commands copy their exact source to clipboard",
          "Evidence filters hide other groups and expose the original recorded JSON",
          "Architecture decisions disclose reasoning and consequences",
          "Gallery opens full-resolution images",
          "WCAG A/AA automated accessibility checks pass on overview, architecture and evidence",
          "390px mobile navigation closes on selection without page overflow",
          "Documentation server refuses runtime credentials and traversal paths"
        ],
        "not_checked": [],
        "network_dependencies": "None: styles, scripts, handbook and images are local",
        "screenshots": [
          "docs/engineering/overview-preview.png",
          "docs/engineering/architecture-preview.png",
          "docs/engineering/mobile-preview.png"
        ],
        "scope": "Documentation navigation, search, diagram interaction, exact command copy, evidence filtering, gallery, accessibility and mobile layout. Does not establish live application or cluster readiness."
      },
      "path": "../course/evidence/documentation-ui.json"
    },
    {
      "id": "backend",
      "title": "Backend и стиль кода",
      "group": "application",
      "summary": "RSpec и RuboCop в собранном verification-образе",
      "data": {
        "checked_at": "2026-10-09T07:38:37.512Z",
        "revision": "fda6d6434a60188e5e69c3b8319996385b367086",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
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
      "path": "../course/evidence/backend.json"
    },
    {
      "id": "playwright",
      "title": "Пользовательские сценарии",
      "group": "application",
      "summary": "Бриф, предложение, материалы и сохранение проекта",
      "data": {
        "config": {
          "argv": [
            "C:\\Program Files\\nodejs\\node.exe",
            "C:\\Users\\egor_\\OneDrive\\Desktop\\ИТМО\\Технологии сборки и развертывания ПО\\itmo-build-deploy\\node_modules\\@playwright\\test\\cli.js",
            "test",
            "tests/e2e/projects.spec.ts"
          ],
          "configFile": "C:\\Users\\egor_\\OneDrive\\Desktop\\ИТМО\\Технологии сборки и развертывания ПО\\itmo-build-deploy\\playwright.config.ts",
          "rootDir": "C:/Users/egor_/OneDrive/Desktop/ИТМО/Технологии сборки и развертывания ПО/itmo-build-deploy/tests/e2e",
          "failOnFlakyTests": false,
          "forbidOnly": false,
          "fullyParallel": false,
          "globalSetup": null,
          "globalTeardown": null,
          "globalTimeout": 0,
          "grep": {},
          "grepInvert": null,
          "maxFailures": 0,
          "metadata": {
            "actualWorkers": 1
          },
          "preserveOutput": "always",
          "projects": [
            {
              "outputDir": "C:/Users/egor_/OneDrive/Desktop/ИТМО/Технологии сборки и развертывания ПО/itmo-build-deploy/test-results",
              "repeatEach": 1,
              "retries": 0,
              "metadata": {
                "actualWorkers": 1
              },
              "id": "",
              "name": "",
              "testDir": "C:/Users/egor_/OneDrive/Desktop/ИТМО/Технологии сборки и развертывания ПО/itmo-build-deploy/tests/e2e",
              "testIgnore": [],
              "testMatch": [
                "**/*.@(spec|test).?(c|m)[jt]s?(x)"
              ],
              "timeout": 120000
            }
          ],
          "quiet": false,
          "reporter": [
            [
              "list",
              null
            ],
            [
              "json",
              {
                "outputFile": "docs/course/evidence/playwright.json"
              }
            ]
          ],
          "reportSlowTests": {
            "max": 5,
            "threshold": 300000
          },
          "shard": null,
          "tags": [],
          "updateSnapshots": "missing",
          "updateSourceMethod": "patch",
          "version": "1.63.0",
          "workers": 1,
          "webServer": null
        },
        "suites": [
          {
            "title": "projects.spec.ts",
            "file": "projects.spec.ts",
            "column": 0,
            "line": 0,
            "specs": [
              {
                "title": "public brief has working materials navigation, persistent bookmarks and accessible layouts",
                "ok": true,
                "tags": [],
                "tests": [
                  {
                    "timeout": 120000,
                    "annotations": [],
                    "expectedStatus": "passed",
                    "projectId": "",
                    "projectName": "",
                    "results": [
                      {
                        "workerIndex": 0,
                        "parallelIndex": 0,
                        "status": "passed",
                        "duration": 5952,
                        "errors": [],
                        "stdout": [],
                        "stderr": [],
                        "retry": 0,
                        "startTime": "2026-10-09T07:34:38.174Z",
                        "annotations": [],
                        "attachments": []
                      }
                    ],
                    "status": "expected"
                  }
                ],
                "id": "3a2958b1096c5d9a8472-e3a4f3f4633217256bd8",
                "file": "projects.spec.ts",
                "line": 16,
                "column": 5
              },
              {
                "title": "author keeps the draft when the client changes the brief and submits against the reviewed version",
                "ok": true,
                "tags": [],
                "tests": [
                  {
                    "timeout": 120000,
                    "annotations": [],
                    "expectedStatus": "passed",
                    "projectId": "",
                    "projectName": "",
                    "results": [
                      {
                        "workerIndex": 0,
                        "parallelIndex": 0,
                        "status": "passed",
                        "duration": 12523,
                        "errors": [],
                        "stdout": [],
                        "stderr": [],
                        "retry": 0,
                        "startTime": "2026-10-09T07:34:45.082Z",
                        "annotations": [],
                        "attachments": []
                      }
                    ],
                    "status": "expected"
                  }
                ],
                "id": "3a2958b1096c5d9a8472-fd9a611535ad5232683f",
                "file": "projects.spec.ts",
                "line": 67,
                "column": 5
              }
            ]
          }
        ],
        "errors": [],
        "stats": {
          "startTime": "2026-10-09T07:34:35.613Z",
          "duration": 24650.931,
          "expected": 2,
          "skipped": 0,
          "unexpected": 0,
          "flaky": 0
        }
      },
      "path": "../course/evidence/playwright.json"
    },
    {
      "id": "compose-volume",
      "title": "Сохранность данных Compose",
      "group": "application",
      "summary": "Пересоздание контейнера PostgreSQL и повторное чтение SQL marker",
      "data": {
        "checked_at": "2026-10-09T07:32:47.028Z",
        "revision": "fda6d6434a60188e5e69c3b8319996385b367086",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "Isolated coursework Docker Compose",
        "project": "itmo-build-deploy-course",
        "db_container_before": "d5a183a11f43f3bc2d6905aa9bc6813e3788e539f6555f77df75627b6ece2853",
        "db_container_after": "77f38adfc716eb2e755d4da9d086b95f8121fbd952472f29295466d41413ff12",
        "data_preserved": true,
        "images": [
          {
            "service": "api",
            "reference": "itmo-build-deploy-api:0.1.0",
            "id": "sha256:abf97bd31cfebd6a9bc4225775622441dc2f11ccf40d72be930c57cf947527dc",
            "size_bytes": 98668221,
            "repo_digests": [
              "itmo-build-deploy-api@sha256:abf97bd31cfebd6a9bc4225775622441dc2f11ccf40d72be930c57cf947527dc"
            ]
          },
          {
            "service": "web",
            "reference": "itmo-build-deploy-web:0.1.0",
            "id": "sha256:3087a71e1b125b17e49099a17bdfb051e83af647bc2bc26fad4d32783541e626",
            "size_bytes": 118520695,
            "repo_digests": [
              "itmo-build-deploy-web@sha256:3087a71e1b125b17e49099a17bdfb051e83af647bc2bc26fad4d32783541e626"
            ]
          },
          {
            "service": "db",
            "reference": "itmo-build-deploy-postgres:0.1.0",
            "id": "sha256:91966bf2fd24361fc4be420fa9de81fc7161b1ea266f8342a946d4baa1f77eef",
            "size_bytes": 123077182,
            "repo_digests": [
              "itmo-build-deploy-postgres@sha256:91966bf2fd24361fc4be420fa9de81fc7161b1ea266f8342a946d4baa1f77eef"
            ]
          }
        ],
        "scope": "A unique SQL probe survived actual DB container recreation with the named volume retained."
      },
      "path": "../course/evidence/compose-volume.json"
    },
    {
      "id": "kubernetes-application",
      "title": "Приёмка MESH в Kubernetes",
      "group": "application",
      "summary": "HTTPS, сессия и проект после замены pod API; одноузловой k3d",
      "data": {
        "checked_at": "2026-10-09T08:56:04.504Z",
        "revision": "9808e7cbd594cd55228a4517b2d64e7d14e3ffd6",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "Isolated single-node k3d coursework namespace",
        "project_id": "1c53a7b2-fe55-4761-b62c-320f0c4c8a20",
        "checks": [
          "Verified HTTPS chain and hostname",
          "CSRF-protected registration",
          "Authenticated project creation",
          "Idempotent POST",
          "Replacement of one API pod",
          "Existing session and project remain readable"
        ],
        "api_pods_before": [
          "0d03ad7f-b26b-408a-b8d0-d9c297deb859",
          "e1abb109-0da3-4ab9-a5e2-78a2f7af9203"
        ],
        "api_pods_after": [
          "aba6de72-ca20-4ce1-8296-b78fd817459c",
          "e1abb109-0da3-4ab9-a5e2-78a2f7af9203"
        ],
        "scope": "An independent synthetic account and project are retained in the course database for demonstration. Credentials and cookies are omitted."
      },
      "path": "../course/evidence/kubernetes-application.json"
    },
    {
      "id": "registry",
      "title": "TLS Registry и GitVerse",
      "group": "delivery",
      "summary": "VM1 публикует, независимая VM2 получает и исполняет тот же digest",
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
      "path": "../course/evidence/registry.json"
    },
    {
      "id": "ansible-local",
      "title": "Идемпотентность конфигурации",
      "group": "delivery",
      "summary": "Применение роли внутри Ubuntu, повторный changed=0 и отрицательные проверки",
      "data": {
        "checked_at": "2026-10-09T08:15:19.634Z",
        "revision": "9f896632f01031fece450120805d4a2a01843814",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "QEMU Ubuntu VM1; Ansible executed inside the guest with ansible_connection=local",
        "checks": [
          {
            "name": "docker-first",
            "status": "passed",
            "local_connection": true
          },
          {
            "name": "docker-second",
            "status": "passed",
            "local_connection": true
          },
          {
            "name": "lessons-first",
            "status": "passed",
            "local_connection": true
          },
          {
            "name": "lessons-second",
            "status": "passed",
            "local_connection": true
          },
          {
            "name": "tags-loops",
            "status": "passed",
            "local_connection": true
          },
          {
            "name": "skip-loops",
            "status": "passed",
            "local_connection": true
          },
          {
            "name": "tags-none",
            "status": "passed",
            "local_connection": true
          },
          {
            "name": "extra-vars",
            "status": "passed",
            "local_connection": true
          },
          {
            "name": "mode-permissions",
            "status": "passed",
            "local_connection": true
          },
          {
            "name": "invalid-parameter",
            "status": "passed",
            "local_connection": true
          }
        ],
        "scope": "Docker role, idempotence, variables, conditions, loops, tags and expected invalid-input rejection."
      },
      "path": "../course/evidence/ansible-local.json"
    },
    {
      "id": "github",
      "title": "GitHub Actions",
      "group": "delivery",
      "summary": "Статусы отдельных jobs и полного workflow с точной ревизией; неполный прогон не считается поставкой",
      "data": {
        "checked_at": "2026-11-30T14:28:08.604959+00:00",
        "repository": {
          "url": "https://github.com/Ingaleee/itmo-build-deploy",
          "private": true,
          "default_branch": "main"
        },
        "revision": "86f0fc44d688759862877b3f167d1fb1e9b76cb0",
        "pull_requests": [
          {
            "url": "https://github.com/Ingaleee/itmo-build-deploy/pull/1",
            "state": "closed",
            "merged": true,
            "merged_at": "2026-10-09T07:19:19Z",
            "base": "develop",
            "head": "feature/course-labs",
            "revision": "2bddd8774ef85eb5f67673cbe765ccf250689185"
          },
          {
            "url": "https://github.com/Ingaleee/itmo-build-deploy/pull/2",
            "state": "closed",
            "merged": true,
            "merged_at": "2026-10-09T09:44:18Z",
            "base": "main",
            "head": "develop",
            "revision": "34c7d1e9cdcd081362e96acbfc5e58078fe1a9bd"
          }
        ],
        "runs": [
          {
            "id": 46434656456,
            "name": "ITMO laboratory verification",
            "status": "completed",
            "conclusion": "cancelled",
            "revision": "86f0fc44d688759862877b3f167d1fb1e9b76cb0",
            "url": "https://github.com/Ingaleee/itmo-build-deploy/actions/runs/46434656456"
          },
          {
            "id": 37924486679,
            "name": "ITMO laboratory verification",
            "status": "completed",
            "conclusion": "success",
            "revision": "b4060f2c059f47894aeaf1c8abf659b51daac1ae",
            "url": "https://github.com/Ingaleee/itmo-build-deploy/actions/runs/37924486679"
          },
          {
            "id": 37920702328,
            "name": "ITMO laboratory verification",
            "status": "completed",
            "conclusion": "success",
            "revision": "ccbf3f1e984f778537fa29e2d0cc5fdd14e30dc8",
            "url": "https://github.com/Ingaleee/itmo-build-deploy/actions/runs/37920702328"
          },
          {
            "id": 37917026423,
            "name": "ITMO laboratory verification",
            "status": "completed",
            "conclusion": "failure",
            "revision": "b517ac3418eb1c05ea30510e49d19ef3cb01178f",
            "url": "https://github.com/Ingaleee/itmo-build-deploy/actions/runs/37917026423"
          },
          {
            "id": 37915248638,
            "name": "ITMO laboratory verification",
            "status": "completed",
            "conclusion": "cancelled",
            "revision": "81871cda8ca816193d99fecb39c057f965efbe19",
            "url": "https://github.com/Ingaleee/itmo-build-deploy/actions/runs/37915248638"
          },
          {
            "id": 37913196182,
            "name": "ITMO laboratory verification",
            "status": "completed",
            "conclusion": "cancelled",
            "revision": "34994f10b9cbe3b81f20e4e1842f915150c8cf0e",
            "url": "https://github.com/Ingaleee/itmo-build-deploy/actions/runs/37913196182"
          },
          {
            "id": 37908421916,
            "name": "ITMO laboratory verification",
            "status": "completed",
            "conclusion": "cancelled",
            "revision": "5ee259e792cbd160368f82051d1566a45dc32726",
            "url": "https://github.com/Ingaleee/itmo-build-deploy/actions/runs/37908421916"
          },
          {
            "id": 37907636506,
            "name": "ITMO laboratory verification",
            "status": "completed",
            "conclusion": "cancelled",
            "revision": "9808e7cbd594cd55228a4517b2d64e7d14e3ffd6",
            "url": "https://github.com/Ingaleee/itmo-build-deploy/actions/runs/37907636506"
          },
          {
            "id": 37905964281,
            "name": "ITMO laboratory verification",
            "status": "completed",
            "conclusion": "cancelled",
            "revision": "d35fb796e6aeb1784b8f9c71d4fc26aee510f02a",
            "url": "https://github.com/Ingaleee/itmo-build-deploy/actions/runs/37905964281"
          },
          {
            "id": 37901861296,
            "name": "ITMO laboratory verification",
            "status": "completed",
            "conclusion": "cancelled",
            "revision": "9f896632f01031fece450120805d4a2a01843814",
            "url": "https://github.com/Ingaleee/itmo-build-deploy/actions/runs/37901861296"
          }
        ],
        "check_annotations": [
          {
            "name": "backend",
            "conclusion": "success",
            "messages": []
          },
          {
            "name": "ansible",
            "conclusion": "success",
            "messages": []
          },
          {
            "name": "lint",
            "conclusion": "success",
            "messages": []
          },
          {
            "name": "images",
            "conclusion": "cancelled",
            "messages": [
              "The run was canceled forcefully by @Ingaleee."
            ]
          }
        ],
        "jobs": [
          {
            "name": "images",
            "status": "completed",
            "conclusion": "cancelled",
            "html_url": "https://github.com/Ingaleee/itmo-build-deploy/actions/runs/46434656456/job/141915361648",
            "runner_name": "itmo-build-deploy-jit-1796048503"
          },
          {
            "name": "lint",
            "status": "completed",
            "conclusion": "success",
            "html_url": "https://github.com/Ingaleee/itmo-build-deploy/actions/runs/46434656456/job/141915361983",
            "runner_name": "itmo-build-deploy-jit-1796047424"
          },
          {
            "name": "ansible",
            "status": "completed",
            "conclusion": "success",
            "html_url": "https://github.com/Ingaleee/itmo-build-deploy/actions/runs/46434656456/job/141915364011",
            "runner_name": "itmo-build-deploy-jit-1796047874"
          },
          {
            "name": "backend",
            "status": "completed",
            "conclusion": "success",
            "html_url": "https://github.com/Ingaleee/itmo-build-deploy/actions/runs/46434656456/job/141915465984",
            "runner_name": "itmo-build-deploy-jit-1796047519"
          }
        ],
        "scope": "Actual GitHub repository visibility, merged PRs, revisions, latest jobs and run conclusions. Only success establishes a completed CI stage; cancelled or pending runs do not.",
        "status": "blocked",
        "blocked_reason": "На 86f0fc4 завершились lint, backend и Ansible syntax. Images прерван вместе с WSL после заполнения Windows-диска; workflow отменён. Новые образы и deploy этим прогоном не подтверждены."
      },
      "path": "../course/evidence/github.json"
    },
    {
      "id": "gitlab",
      "title": "GitLab CI и Registry",
      "group": "delivery",
      "summary": "Проверки и Registry в отдельном private проекте; исторический k3d deploy имеет свою ревизию",
      "data": {
        "checked_at": "2026-11-30T19:05:05.186379+00:00",
        "project_url": "https://gitlab.com/Ingaleee/itmo-build-deploy",
        "visibility": "private",
        "default_branch": "main",
        "pipelines": [
          {
            "id": 3132870956,
            "sha": "86f0fc44d688759862877b3f167d1fb1e9b76cb0",
            "ref": "main",
            "status": "failed",
            "web_url": "https://gitlab.com/Ingaleee/itmo-build-deploy/-/pipelines/3132870956"
          },
          {
            "id": 2950280373,
            "sha": "1e48ae623f32b1a18f2a4e57b83e3b4a09e69941",
            "ref": "main",
            "status": "skipped",
            "web_url": "https://gitlab.com/Ingaleee/itmo-build-deploy/-/pipelines/2950280373"
          },
          {
            "id": 2930466357,
            "sha": "646469d434f18922f079a59ed3b21bd703f769b0",
            "ref": "main",
            "status": "skipped",
            "web_url": "https://gitlab.com/Ingaleee/itmo-build-deploy/-/pipelines/2930466357"
          },
          {
            "id": 2930300325,
            "sha": "b4060f2c059f47894aeaf1c8abf659b51daac1ae",
            "ref": "main",
            "status": "success",
            "web_url": "https://gitlab.com/Ingaleee/itmo-build-deploy/-/pipelines/2930300325"
          },
          {
            "id": 2930185105,
            "sha": "ccbf3f1e984f778537fa29e2d0cc5fdd14e30dc8",
            "ref": "main",
            "status": "success",
            "web_url": "https://gitlab.com/Ingaleee/itmo-build-deploy/-/pipelines/2930185105"
          },
          {
            "id": 2930174006,
            "sha": "ccbf3f1e984f778537fa29e2d0cc5fdd14e30dc8",
            "ref": "main",
            "status": "failed",
            "web_url": "https://gitlab.com/Ingaleee/itmo-build-deploy/-/pipelines/2930174006"
          }
        ],
        "jobs": [
          {
            "id": 18490912018,
            "name": "images",
            "status": "skipped",
            "stage": "build",
            "web_url": "https://gitlab.com/Ingaleee/itmo-build-deploy/-/jobs/18490912018"
          },
          {
            "id": 18490912017,
            "name": "ansible",
            "status": "skipped",
            "stage": "test",
            "web_url": "https://gitlab.com/Ingaleee/itmo-build-deploy/-/jobs/18490912017"
          },
          {
            "id": 18490912016,
            "name": "backend",
            "status": "skipped",
            "stage": "test",
            "web_url": "https://gitlab.com/Ingaleee/itmo-build-deploy/-/jobs/18490912016"
          },
          {
            "id": 18490912015,
            "name": "verify",
            "status": "failed",
            "stage": "verify",
            "web_url": "https://gitlab.com/Ingaleee/itmo-build-deploy/-/jobs/18490912015"
          }
        ],
        "scope": "Actual private GitLab project, pipeline and jobs. Success only establishes completed stages.",
        "status": "blocked",
        "blocked_reason": "Последняя job verify не запускалась: GitLab сообщил stuck_pending_no_matching_runners, started_at отсутствует. Проектный runner приостановлен до восстановления локальных ресурсов. Исторические успешные pipeline относятся к своим ревизиям.",
        "latest_failure": {
          "job_id": 18490912015,
          "failure_reason": "stuck_pending_no_matching_runners",
          "started_at": null,
          "finished_at": "2026-11-30T16:03:34.383Z",
          "runner_id": null,
          "course_runner_paused": true
        }
      },
      "path": "../course/evidence/gitlab.json"
    },
    {
      "id": "kubernetes-two-vm",
      "title": "Независимые машины и сеть",
      "group": "cluster",
      "summary": "Два Ready узла, разные guest identities, межузловой HTTP, Service DNS и NodePort",
      "data": {
        "checked_at": "2026-10-28T09:42:11.091Z",
        "revision": "1e48ae623f32b1a18f2a4e57b83e3b4a09e69941",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "assignment_date": "2026-10-15",
        "version": "v1.35.5+k3s1",
        "environment": "Two full Ubuntu QEMU/TCG guests with distinct kernels",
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
            "virtualization": "qemu",
            "service": "active",
            "boot_id": "4fcf1fc1-9975-47e6-9ba4-734b41ed6e96",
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
            "virtualization": "qemu",
            "service": "active",
            "boot_id": "83492f51-ecb1-44f1-b59e-7d38f94567bb",
            "machine_id": "f9ec5cc9997649729ff4abf57021946b",
            "dmi_uuid": "b46b2540-82fd-4c4d-954b-000000000012",
            "kubelet_version": "v1.35.5+k3s1",
            "container_runtime": "containerd://2.2.3-k3s1"
          }
        ],
        "checks": [
          {
            "source_node": "itmo-build-deploy-vm2",
            "target_node": "itmo-build-deploy-vm1",
            "source_pod": "network-probe-46hl7",
            "target_pod": "network-probe-xpfkr",
            "target_pod_ip": "10.42.0.19",
            "cross_node_http": true,
            "service_dns_http": true
          },
          {
            "source_node": "itmo-build-deploy-vm1",
            "target_node": "itmo-build-deploy-vm2",
            "source_pod": "network-probe-xpfkr",
            "target_pod": "network-probe-46hl7",
            "target_pod_ip": "10.42.2.15",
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
      "path": "../course/evidence/kubernetes-two-vm.json"
    },
    {
      "id": "kubernetes-practice-images",
      "title": "Происхождение образов",
      "group": "cluster",
      "summary": "Полнота слоёв и unpacked snapshots для закреплённых digest",
      "data": {
        "checked_at": "2026-10-28T09:27:31.039Z",
        "revision": "1e48ae623f32b1a18f2a4e57b83e3b4a09e69941",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "guests": [
          {
            "vm": "vm1",
            "images": [
              {
                "key": "dashboard",
                "ref": "docker.io/kubernetesui/dashboard@sha256:ca93706ef4e400542202d620b8094a7e4e568ca9b1869c71b053cdf8b5dc3029",
                "content_complete": true,
                "unpacked": true
              },
              {
                "key": "scraper",
                "ref": "docker.io/kubernetesui/metrics-scraper@sha256:43227e8286fd379ee0415a5e2156a9439c4056807e3caa38e1dd413b0644807a",
                "content_complete": true,
                "unpacked": true
              },
              {
                "key": "nginx",
                "ref": "docker.io/library/nginx@sha256:09ab424a8c788f8d0fe3a64429f6d19dfa526885c8609b748d0943a75dcb9f8c",
                "content_complete": true,
                "unpacked": true
              }
            ]
          },
          {
            "vm": "vm2",
            "images": [
              {
                "key": "nginx",
                "ref": "docker.io/library/nginx@sha256:09ab424a8c788f8d0fe3a64429f6d19dfa526885c8609b748d0943a75dcb9f8c",
                "content_complete": true,
                "unpacked": true
              }
            ]
          }
        ],
        "scope": "Pinned public image content, canonical references and unpacked snapshots verified with ctr images check --quiet. This does not establish workload readiness or browser login."
      },
      "path": "../course/evidence/kubernetes-practice-images.json"
    },
    {
      "id": "kubernetes-node-metrics",
      "title": "Метрики обеих Ubuntu ВМ",
      "group": "cluster",
      "summary": "Свежие CPU/RAM samples; гостевые метрики, а не физическая Windows",
      "data": {
        "checked_at": "2026-10-28T09:27:33.894Z",
        "revision": "1e48ae623f32b1a18f2a4e57b83e3b4a09e69941",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "Two Ubuntu QEMU/TCG guests",
        "resolution_seconds": 60,
        "kubelet_timeout_seconds": 30,
        "probe_timeout_seconds": 10,
        "startup_window_seconds": 600,
        "tls_key_agreement": "Classical TLS via GODEBUG=tlsmlkem=0; CA validation retained",
        "nodes": [
          {
            "name": "itmo-build-deploy-vm1",
            "timestamp": "2026-10-28T09:27:15Z",
            "usage": {
              "cpu": "4439325224n",
              "memory": "1432268Ki"
            }
          },
          {
            "name": "itmo-build-deploy-vm2",
            "timestamp": "2026-10-28T09:27:25Z",
            "usage": {
              "cpu": "1993785198n",
              "memory": "555116Ki"
            }
          }
        ],
        "scope": "Metrics API returns fresh CPU and memory samples for both guest nodes; these are guest metrics, not physical Windows CPU/RAM."
      },
      "path": "../course/evidence/kubernetes-node-metrics.json"
    },
    {
      "id": "kubernetes-dashboard",
      "title": "Dashboard и metrics-scraper",
      "group": "cluster",
      "summary": "Готовность workloads и краткоживущий токен; браузер проверяется отдельно",
      "data": {
        "checked_at": "2026-10-28T09:27:54.411Z",
        "revision": "1e48ae623f32b1a18f2a4e57b83e3b4a09e69941",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "assignment_date": "2026-10-22",
        "environment": "Two independent Ubuntu QEMU guests / K3s",
        "namespace": "itmo-build-deploy-dashboard",
        "version": "v2.7.0",
        "ready_pods": [
          {
            "name": "dashboard-metrics-scraper-6dc4c8888d-x8xgh",
            "node": "itmo-build-deploy-vm1",
            "ready": true
          },
          {
            "name": "kubernetes-dashboard-7788d678c8-qj2kf",
            "node": "itmo-build-deploy-vm1",
            "ready": true
          }
        ],
        "token_created": true,
        "token_duration": "1h",
        "token_file_ignored": true,
        "human_access": "Read-only viewer; Secrets read and workload mutation explicitly denied",
        "access_checks": [
          {
            "verb": "list",
            "resource": "nodes",
            "allowed": true
          },
          {
            "verb": "list",
            "resource": "replicasets.apps",
            "allowed": true
          },
          {
            "verb": "get",
            "resource": "secrets",
            "allowed": false
          },
          {
            "verb": "create",
            "resource": "deployments.apps",
            "allowed": false
          }
        ],
        "former_admin_sample_revoked": true,
        "metrics_api_available": true,
        "scope": "Dashboard and scraper workloads are Ready; the viewer token is read-only, with Secrets access and deployment creation denied. Browser login and UI resource display require the separate UI check."
      },
      "path": "../course/evidence/kubernetes-dashboard.json"
    },
    {
      "id": "kubernetes-dashboard-ui",
      "title": "Вход и данные в Dashboard",
      "group": "cluster",
      "summary": "Реальный вход в отдельном браузере, два узла и nginx ReplicaSet",
      "data": null,
      "path": "../course/evidence/kubernetes-dashboard-ui.json"
    },
    {
      "id": "kubernetes-replicaset",
      "title": "Восстановление и масштабирование",
      "group": "cluster",
      "summary": "Три Ready → удаление → новый UID → пять Ready и HTTP каждой реплики",
      "data": {
        "checked_at": "2026-10-28T09:38:49.640Z",
        "revision": "1e48ae623f32b1a18f2a4e57b83e3b4a09e69941",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "assignment_date": "2026-10-22",
        "namespace": "itmo-build-deploy-replicaset",
        "environment": "Two independent Ubuntu QEMU guests / K3s",
        "initial": {
          "replicas": 3,
          "replicaset_uid": "018085b9-a636-46e3-a02e-85ab7bb485c6",
          "pods": [
            {
              "name": "nginx-replicaset-8r7t2",
              "uid": "e8db8f89-c6db-4731-ab18-eb7cf0577c99",
              "node": "itmo-build-deploy-vm2",
              "ip": "10.42.2.19",
              "ready": true
            },
            {
              "name": "nginx-replicaset-rs5hq",
              "uid": "57dacff8-de59-48eb-854f-2857fc3ae097",
              "node": "itmo-build-deploy-vm1",
              "ip": "10.42.0.22",
              "ready": true
            },
            {
              "name": "nginx-replicaset-wzpgw",
              "uid": "a940c2f3-64b3-4b6d-8be7-28e270010252",
              "node": "itmo-build-deploy-vm1",
              "ip": "10.42.0.18",
              "ready": true
            }
          ]
        },
        "preparation_rebalanced": true,
        "deleted": {
          "name": "nginx-replicaset-8r7t2",
          "uid": "e8db8f89-c6db-4731-ab18-eb7cf0577c99",
          "node": "itmo-build-deploy-vm2",
          "ip": "10.42.2.19",
          "ready": true
        },
        "recovered": {
          "replicas": 3,
          "replicaset_uid": "018085b9-a636-46e3-a02e-85ab7bb485c6",
          "pods": [
            {
              "name": "nginx-replicaset-rs5hq",
              "uid": "57dacff8-de59-48eb-854f-2857fc3ae097",
              "node": "itmo-build-deploy-vm1",
              "ip": "10.42.0.22",
              "ready": true
            },
            {
              "name": "nginx-replicaset-vhgtn",
              "uid": "75756f68-1577-4a38-87ee-a49604c48544",
              "node": "itmo-build-deploy-vm2",
              "ip": "10.42.2.20",
              "ready": true
            },
            {
              "name": "nginx-replicaset-wzpgw",
              "uid": "a940c2f3-64b3-4b6d-8be7-28e270010252",
              "node": "itmo-build-deploy-vm1",
              "ip": "10.42.0.18",
              "ready": true
            }
          ]
        },
        "replacement": {
          "name": "nginx-replicaset-vhgtn",
          "uid": "75756f68-1577-4a38-87ee-a49604c48544",
          "node": "itmo-build-deploy-vm2",
          "ip": "10.42.2.20",
          "ready": true
        },
        "scaled": {
          "replicas": 5,
          "replicaset_uid": "018085b9-a636-46e3-a02e-85ab7bb485c6",
          "pods": [
            {
              "name": "nginx-replicaset-6wkvs",
              "uid": "ad02cbbc-3f3a-4d5e-92e1-7f028a5acc75",
              "node": "itmo-build-deploy-vm2",
              "ip": "10.42.2.21",
              "ready": true
            },
            {
              "name": "nginx-replicaset-c2xxj",
              "uid": "e91a5955-2096-4a35-a18a-54cfffb6c37f",
              "node": "itmo-build-deploy-vm2",
              "ip": "10.42.2.22",
              "ready": true
            },
            {
              "name": "nginx-replicaset-rs5hq",
              "uid": "57dacff8-de59-48eb-854f-2857fc3ae097",
              "node": "itmo-build-deploy-vm1",
              "ip": "10.42.0.22",
              "ready": true
            },
            {
              "name": "nginx-replicaset-vhgtn",
              "uid": "75756f68-1577-4a38-87ee-a49604c48544",
              "node": "itmo-build-deploy-vm2",
              "ip": "10.42.2.20",
              "ready": true
            },
            {
              "name": "nginx-replicaset-wzpgw",
              "uid": "a940c2f3-64b3-4b6d-8be7-28e270010252",
              "node": "itmo-build-deploy-vm1",
              "ip": "10.42.0.18",
              "ready": true
            }
          ]
        },
        "http": [
          {
            "pod": "nginx-replicaset-6wkvs",
            "http_responded": true
          },
          {
            "pod": "nginx-replicaset-c2xxj",
            "http_responded": true
          },
          {
            "pod": "nginx-replicaset-rs5hq",
            "http_responded": true
          },
          {
            "pod": "nginx-replicaset-vhgtn",
            "http_responded": true
          },
          {
            "pod": "nginx-replicaset-wzpgw",
            "http_responded": true
          }
        ],
        "source": "ReplicaSet (Практика).docx and nginx-replicaset.yaml supplied 2026-10-22",
        "scope": "Actual 3 Ready nginx replicas, deletion and recovery with a new pod UID, scaling to 5 Ready replicas across two nodes, and HTTP from all five pods. Five replicas remain for demonstration."
      },
      "path": "../course/evidence/kubernetes-replicaset.json"
    },
    {
      "id": "kubernetes-observability-acceptance",
      "title": "Контролируемый отказ API",
      "group": "reliability",
      "summary": "Targets UP, firing/active alert и восстановление; окружение k3d",
      "data": {
        "checked_at": "2026-10-09T09:06:21.788Z",
        "revision": "5ee259e792cbd160368f82051d1566a45dc32726",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "Isolated coursework Kubernetes namespace",
        "targets": [
          {
            "job": "course-api",
            "health": "up"
          }
        ],
        "metrics": [
          {
            "expression": "up{job=\"course-api\"}",
            "samples": 1
          },
          {
            "expression": "mesh_outbox_pending",
            "samples": 1
          },
          {
            "expression": "mesh_outbox_oldest_seconds",
            "samples": 1
          },
          {
            "expression": "up{job=\"course-node\"}",
            "samples": 1
          },
          {
            "expression": "node_memory_MemAvailable_bytes",
            "samples": 1
          },
          {
            "expression": "node_cpu_seconds_total",
            "samples": 176
          }
        ],
        "dashboard": {
          "uid": "itmo-build-deploy",
          "panels": 6
        },
        "log_probe": {
          "marker": "9287cdb0-b25b-4894-8324-481e4d710580",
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
      "path": "../course/evidence/kubernetes-observability-acceptance.json"
    },
    {
      "id": "kubernetes-logs",
      "title": "Доставка и поиск логов",
      "group": "reliability",
      "summary": "Уникальный marker найден в Loki, данные только выделенного namespace",
      "data": {
        "checked_at": "2026-10-09T10:06:23.100Z",
        "revision": "81871cda8ca816193d99fecb39c057f965efbe19",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "Isolated coursework namespace",
        "accepted_records": 144,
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
      "path": "../course/evidence/kubernetes-logs.json"
    },
    {
      "id": "terraform-lifecycle",
      "title": "Жизненный цикл инфраструктуры",
      "group": "delivery",
      "summary": "Apply, повторный plan без изменений и destroy отдельного пустого namespace",
      "data": {
        "checked_at": "2026-10-09T09:28:42.643Z",
        "revision": "795b750bf77f5acdb62b5df0eed925bfaf29a029",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "namespace": "itmo-build-deploy-iac-probe-1791538103480",
        "environment": "An independently generated empty namespace inside only the course k3d cluster",
        "apply_summary": "Apply complete! Resources: 3 added, 0 changed, 0 destroyed.\u001b[0m",
        "second_plan_exitcode": 0,
        "destroy_summary": "Destroy complete! Resources: 3 destroyed.\u001b[0m",
        "deleted": true,
        "scope": "Creation, no-change plan and deletion of three probe resources. The application namespace and its data were preserved."
      },
      "path": "../course/evidence/terraform-lifecycle.json"
    },
    {
      "id": "terraform-cloud-validation",
      "title": "Конфигурация облачной ВМ",
      "group": "delivery",
      "summary": "Init/validate без создания облачных ресурсов",
      "data": {
        "checked_at": "2026-10-09T09:46:45.401Z",
        "revision": "34994f10b9cbe3b81f20e4e1842f915150c8cf0e",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "Local Windows Terraform; disabled cloud module",
        "provider": "yandex-cloud/yandex 0.238.0",
        "platform_lock": [
          "windows_amd64",
          "linux_amd64"
        ],
        "init": "completed using the documented Yandex mirror",
        "validate": "passed",
        "cloud_resources_created": false,
        "scope": "Configuration/schema validation only. Cloud plan, apply, SSH and destroy were not executed."
      },
      "path": "../course/evidence/terraform-cloud-validation.json"
    },
    {
      "id": "terraform-two-vm",
      "title": "Окружение двух ВМ через Terraform",
      "group": "delivery",
      "summary": "Создание сети и двух launchers с сохранением дисков, повторный plan без изменений",
      "data": {
        "checked_at": "2026-11-30T22:45:40.303Z",
        "revision": "36d678a8b3e2af451ca619127fb36e506bc15dab",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "Terraform network and two stopped QEMU launchers; guest boot checked separately",
        "guests": {
          "vm1": {
            "hostname": "itmo-build-deploy-vm1",
            "id": "670b5683cb7033c229625a62f9b2ecd75ca14016d8d8e7230e3424a298bd779d",
            "memory_mib": 2048
          },
          "vm2": {
            "hostname": "itmo-build-deploy-vm2",
            "id": "8a96a5257def244b0088ac6cbb1cac3a3ddf36220eafdd4368ff63b5bdff4a8e",
            "memory_mib": 2048
          }
        },
        "migrated_stopped_launchers": [],
        "second_plan_exitcode": 0,
        "scope": "Terraform creates the network and both launchers; persistent guest disks are external and preserved. Guest boot, Kubernetes and application acceptance are separate checks. No cloud resources or charges.",
        "persistent_guest_disk_stats_preserved": true,
        "launcher_memory_limit_mib_each": 2496,
        "guest_memory_mib_each": 2048,
        "translation_cache_mib_each": 256
      },
      "path": "../course/evidence/terraform-two-vm.json"
    },
    {
      "id": "ansible-storage",
      "title": "Общее хранилище двух узлов",
      "group": "delivery",
      "summary": "Применение NFS-конфигурации и повторная идемпотентная настройка",
      "data": {
        "checked_at": "2026-11-30T22:40:08.710Z",
        "revision": "36d678a8b3e2af451ca619127fb36e506bc15dab",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "Two dedicated Ubuntu guests; ephemeral Ansible control container",
        "results": [
          {
            "pass": 1,
            "failed": 0,
            "idempotent": false
          },
          {
            "pass": 2,
            "failed": 0,
            "idempotent": true
          }
        ],
        "scope": "NFS client on both guests, dedicated root-squashed export on VM1 for the two guest IPs, repeat apply changed=0. Cross-node mounted-file persistence is checked by application acceptance."
      },
      "path": "../course/evidence/ansible-storage.json"
    },
    {
      "id": "kubernetes-two-vm-application",
      "title": "MESH на двух машинах",
      "group": "cluster",
      "summary": "HTTP-версия сборки, две API replica на разных узлах, сохранность проекта и общего файла",
      "data": null,
      "path": "../course/evidence/kubernetes-two-vm-application.json"
    },
    {
      "id": "kubernetes-two-vm-observability-acceptance",
      "title": "Наблюдаемость двух машин",
      "group": "cluster",
      "summary": "CPU, RAM и диск каждого узла, состояние Kubernetes, логи, алерт и восстановление",
      "data": null,
      "path": "../course/evidence/kubernetes-two-vm-observability-acceptance.json"
    },
    {
      "id": "static",
      "title": "Проверки исходников",
      "group": "delivery",
      "summary": "Контракт, TypeScript, regression tests, Helm, actionlint и Terraform validate",
      "data": {
        "checked_at": "2026-11-30T22:48:34.128Z",
        "revision": "36d678a8b3e2af451ca619127fb36e506bc15dab",
        "worktree_dirty": true,
        "platform": "win32",
        "node": "v22.17.0",
        "environment": "Native file and unit checks; no infrastructure execution",
        "checks": [
          {
            "name": "YAML/JSON syntax, Compose isolation and CI dependency gates",
            "status": "passed",
            "yaml_files": 27
          },
          {
            "name": "Node syntax scripts\\course\\accept-compact-queue.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\accept-compose.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\accept-kubernetes.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\accept-observability.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\accept-registry.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\accept-shared-storage.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\ansible-local.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\ansible-storage.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\ansible.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\audit-delivery.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\backend-check.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\backup-restore.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\build-docs.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\capture-dashboard.cjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\check-docs.cjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\check.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\ci-engine.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\ci-engine.test.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\cleanup-ci.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\cleanup-ci.test.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\cluster-edge.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\cluster-metrics.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\cluster-metrics.test.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\cluster-profile.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\cluster-profile.test.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\collect-logs.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\common.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\config-validation.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\config-validation.test.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\connect-vm-git.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\gateway-dependency.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\gitverse.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\install-gitlab-runner.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\kubernetes-observability.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\kubernetes-oct22.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\kubernetes.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\log-forwarder.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\log-forwarder.test.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\metrics-tcg.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\prepare-deploy-job.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\prepare-observability.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\prepare-oct22-guests.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\prepare-vms.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\prepare.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\resource-guard.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\resource-guard.test.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\save-ci-evidence.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\serve-docs.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\start-gitlab-runner.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\start-vm-runner.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\start-wsl-runner.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\terraform-provider.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\terraform-two-vm.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\trust-native-registry.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\two-vm-acceptance.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\two-vm-acceptance.test.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\two-vm-kubernetes.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\two-vm-launcher.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\verify.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\vm-access.mjs",
            "status": "passed"
          },
          {
            "name": "Node syntax scripts\\course\\write-release.mjs",
            "status": "passed"
          },
          {
            "name": "check-contract.mjs",
            "status": "passed"
          },
          {
            "name": "check-boundaries.mjs",
            "status": "passed"
          },
          {
            "name": "Release and course regression tests",
            "status": "passed"
          },
          {
            "name": "TypeScript web",
            "status": "passed"
          },
          {
            "name": "TypeScript partner",
            "status": "passed"
          },
          {
            "name": "Git diff whitespace",
            "status": "passed"
          },
          {
            "name": "Helm lint (synthetic digests)",
            "status": "passed"
          },
          {
            "name": "Helm render (synthetic digests)",
            "status": "passed"
          },
          {
            "name": "Helm two-node profile",
            "status": "passed"
          },
          {
            "name": "Rendered Kubernetes probes, digest refs, Secrets and HTTPS routing",
            "status": "passed"
          },
          {
            "name": "GitHub workflows actionlint",
            "status": "passed"
          },
          {
            "name": "Terraform QEMU configuration validate",
            "status": "passed"
          },
          {
            "name": "Terraform two-node configuration validate",
            "status": "passed"
          },
          {
            "name": "Terraform two-node positive and negative plans",
            "status": "passed"
          },
          {
            "name": "Shell syntax infra/course/vm-entrypoint.sh",
            "status": "passed"
          },
          {
            "name": "Shell syntax scripts/course/registry-certificates.sh",
            "status": "passed"
          },
          {
            "name": "Shell syntax scripts/course/setup-rootless-ci.sh",
            "status": "passed"
          },
          {
            "name": "Private course credentials excluded from publishable files",
            "status": "passed"
          }
        ],
        "skipped": [],
        "scope": "No Docker, Ubuntu guest, Ansible apply, live Kubernetes, scrape, log ingestion or remote CI success is established."
      },
      "path": "../course/evidence/static.json"
    }
  ],
  "screenshots": [
    {
      "file": "kubernetes-project.png",
      "title": "Пользовательский результат",
      "caption": "MESH через HTTPS в одноузловом k3d. Проект сохранён и доступен после замены API pod.",
      "path": "../course/screenshots/kubernetes-project.png"
    },
    {
      "file": "grafana-dashboard.png",
      "title": "Метрики и логи",
      "caption": "Grafana для окружения приложения. Работоспособность алерта и Loki подтверждена отдельными сценариями отказа и marker.",
      "path": "../course/screenshots/grafana-dashboard.png"
    },
    {
      "file": "gitlab-success.png",
      "title": "Поставка через CI",
      "caption": "GitLab pipeline на ревизии, указанной в evidence: проверки, сборка образов и deploy.",
      "path": "../course/screenshots/gitlab-success.png"
    }
  ],
  "generated_at": "2026-11-30T22:53:23.009Z",
  "source": {
    "revision": "36d678a8b3e2af451ca619127fb36e506bc15dab",
    "worktree_dirty": true,
    "platform": "win32",
    "node": "v22.17.0"
  }
};
