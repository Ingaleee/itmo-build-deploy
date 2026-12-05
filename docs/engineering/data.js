window.MESH_DOCS = {
  "handbook": {
    "title": "MESH · Product & Platform Engineering",
    "subtitle": "Продуктовая архитектура, воспроизводимая поставка и эксплуатация: от пользовательского действия до проверенного состояния системы.",
    "version": "0.2.3",
    "sections": [
      {
        "id": "overview",
        "label": "Обзор",
        "eyebrow": "01 / Обзор",
        "title": "Продукт. Платформа. Проверяемый результат.",
        "lead": "MESH связывает заказчика и автора: от брифа и предложения до проекта с материалами. Платформа поставки делает сборку, публикацию и развёртывание этой системы воспроизводимыми и проверяемыми.",
        "blocks": [
          {
            "title": "Подтверждённый выпуск 0.2.3",
            "text": "GitHub Actions и GitLab CI завершились успешно на ревизии d1a9d613. GitHub выполнил автоматическую поставку на две независимые Ubuntu ВМ с KVM и K3s. HTTPS-приёмка подтвердила версию, доступ к данным из 0.2.1, общий файл и восстановление после замены API-пода. Контур наблюдаемости принят проверкой метрик, логов, алерта и восстановления API. Протоколы выпуска сохранены отдельно от изменяемого текста документации."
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
          },
          {
            "title": "Карта документации",
            "text": "Обзор показывает состав продукта и подтверждённый выпуск. Архитектура раскрывает три интерактивные карты: приложение, поставка и кластер. Эксплуатация описывает предпосылки, действия и проверяемые результаты. Раздел проверок открывает исходные JSON, галерея — сохранённые экраны приложения и инфраструктуры. Руководство работает без внешних скриптов, шрифтов и сервисов."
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
              "Два независимых ядра, один control-plane; две API-реплики на разных узлах, общий NFS RWX, приёмка 0.2.3 завершена"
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
        "id": "product",
        "label": "Продукт",
        "eyebrow": "02 / Продукт",
        "title": "От брифа до принятого результата",
        "lead": "MESH организует совместную работу заказчика и независимого автора. Интерфейс отражает договорённости, версии материалов и состояние проекта; сервер проверяет доступ и согласованность каждого перехода.",
        "blocks": [
          {
            "title": "Найти задачу и исполнителя",
            "text": "Каталоги проектов и авторов объединяют поиск, категории, бюджет, сроки и профили. Заказчик публикует бриф; автор отправляет предложение с подходом и условиями."
          },
          {
            "title": "Согласовать и выполнить",
            "text": "Принятое предложение определяет условия работы. Рабочее пространство хранит версии результата, приватные материалы, отзывы и события. Запрос изменений не уничтожает предыдущую версию."
          },
          {
            "title": "Границы домена",
            "text": "Identity отвечает за доступ; marketplace и talent — за каталог; engagements — за предложения и рабочий цикл; finance — за состояния расчётов; notifications — за события; publishing — за отдельный сценарий выпуска материалов. Это модульный backend с общими контрактами, а не набор независимо согласуемых БД."
          },
          {
            "title": "Согласованность и интеграции",
            "text": "Авторизация, CSRF, транзакции, идемпотентность и ограничения БД образуют разные уровни контроля. Внешний gateway отделён от API; локальный профиль использует симулятор. Доставка событий выполняется вне пользовательского запроса через dispatcher и outbox."
          }
        ]
      },
      {
        "id": "architecture",
        "label": "Архитектура",
        "eyebrow": "03 / Архитектура",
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
        "eyebrow": "04 / Поставка",
        "title": "Один артефакт проходит все этапы",
        "lead": "Между проверкой и развёртыванием передаётся идентичность собранного образа. Тег удобен для навигации; решение о deploy принимает проверенный SHA-256 digest.",
        "blocks": [
          {
            "title": "Контроль качества",
            "text": "Verify проверяет YAML/JSON, синтаксис, OpenAPI, зависимости модулей, TypeScript, regression tests и отрисовку Helm. Отдельный профиль Helm требует распределения API по узлам и достаточного окна startup компактного профиля. Backend выполняет RSpec и RuboCop. CI проверяет синтаксис Ansible; реальное применение Docker role и идемпотентность системной конфигурации являются отдельными инфраструктурными проверками. Обязательные проверки должны завершиться до публикации и deploy."
          },
          {
            "title": "Образ как единица поставки",
            "text": "Multi-stage Dockerfile отделяет сборку и тестовые зависимости от runtime. Lockfiles копируются и зависимости устанавливаются раньше исходников для повторного использования кеша. Приложение работает без root. Тег sha-\u003cполный commit SHA> связывает артефакт с исходниками; Registry digest фиксирует конкретное содержимое. Frontend содержит /release.json с версией и SHA сборки, а OCI label сохраняет revision. Один commit не обещает побитово одинаковый результат при изменении внешних package repositories; фактическая поставка всегда привязана к полученному digest."
          },
          {
            "title": "Версии и совместимость",
            "text": "SemVer разделяет несовместимые изменения, совместимые расширения и исправления. Выпуск 0.2.3 принят на ревизии d1a9d613. Номер версии помогает навигации, commit идентифицирует исходники, digest — фактический образ. /release.json возвращает версию и полный SHA. Данные, созданные при принятом выпуске 0.2.1, проверены на 0.2.3; это свидетельство сохранности данных между принятыми выпусками, а не обещание автоматической обратимости схемы."
          },
          {
            "title": "Развёртывание и миграции",
            "text": "Helm получает опубликованные immutable image refs и существующие Secrets. Job миграции использует отдельную роль владельца схемы; имя каждой попытки уникально. После успешной миграции применяются runtime-полномочия. Две API replica распределяются по двум hostname, используют общий том и readiness. HTTPS edge в namespace доступен через loopback NodePort. Приёмка проверяет версию сборки, HTTPS, сессию, CSRF, создание проекта, идемпотентность и чтение данных и общего файла после замены pod. Постоянный кластер и его PVC не удаляются в конце CI. Topology spread использует pod-template-hash: распределение считается отдельно для каждой ревизии ReplicaSet. Это сохраняет разные hostname у двух API-реплик при rolling update с maxSurge=1 и maxUnavailable=0. Регрессионная проверка отвергает прежний selector без разделения ревизий."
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
        "eyebrow": "05 / Эксплуатация",
        "title": "Процедура имеет проверяемый результат",
        "lead": "Перед действием выбираются окружение, kubeconfig и namespace. После действия проверяется поведение системы. Полные предпосылки и команды находятся в операционном руководстве.",
        "blocks": [
          {
            "title": "Профиль ресурсов",
            "text": "Гости получают по 2048 MiB: control-plane 8 vCPU, worker 4 vCPU. KVM проверяется отдельной бездисковой пробой QEMU. Предстартовый бюджет общего WSL backend — 4992 MiB с накладными расходами; сборка проверяет 20 GiB свободного диска. Сборочные и двухмашинные среды исполняются последовательно. После приёмки гости могут быть штатно выключены с сохранением дисков и состояния приложения."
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
        "eyebrow": "06 / Надёжность",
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
            "text": "KVM обеспечивает аппаратное исполнение обоих Ubuntu-гостей. Для среды с требованиями высокой доступности нужны дополнительные control-plane узлы, устойчивое внешнее хранилище, независимые backup, проверенное восстановление и внешний канал оповещений. Эти обязанности отделены от проверенной локальной поставки."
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
        "eyebrow": "07 / Безопасность",
        "title": "Минимальные полномочия и явные исключения",
        "lead": "Секреты не являются частью исходников, отчёта или пакета поставки. Наличие Secret в Kubernetes не заменяет контроль доступа к API, state и узлам.",
        "blocks": [
          {
            "title": "Секреты и ротация",
            "text": "Runtime и migration credentials разделены. Private GitLab Registry использует отдельные токены публикации и чтения; job credentials ограничены задачей, pull credential хранится в отдельном Kubernetes Secret. Пароли, токены, SSH private keys, Terraform state и cookies проверки сохранности остаются вне Git и документации. GitVerse используется отдельным Registry-сценарием. Ротация требует проверки всех потребителей и отзыва старого доступа."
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
            "text": "Имена ресурсов и contexts изолируют окружение проекта. Скрипты проверяют владельца launcher, идентичность гостей, kubeconfig и адреса узлов. Выделенная Ubuntu CI использует собственный rootless Docker; интеграция Docker Desktop для неё отключена. Конфигурация чужих проектов не применяется в этом контуре. Облачный модуль проверяется без создания оплачиваемых ресурсов."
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
        "eyebrow": "08 / Решения",
        "title": "Решение включает цену и предел применимости",
        "lead": "Технический выбор оценивается по требованиям, ресурсам и проверяемому поведению, а не по количеству инструментов в схеме.",
        "decisions": [
          {
            "id": "ADR-001",
            "title": "K3s для интеграционного стенда",
            "decision": "Устанавливать server и agent как systemd-службы в двух полных Ubuntu ВМ.",
            "reason": "Нужны независимые машины, реальные kubelet/containerd и межузловая сеть при ограниченной памяти рабочей станции.",
            "tradeoff": "Один control-plane и локальные диски ограничивают доступность всего контура. Аппаратное ускорение KVM проверяется перед стартом; TCG остаётся явным медленным резервным режимом, а не профилем принятой поставки."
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
          },
          {
            "id": "ADR-008",
            "title": "Распределение реплик внутри ревизии",
            "decision": "Использовать hostname topology spread с matchLabelKeys=pod-template-hash и проверять размещение после обновления и замены пода.",
            "reason": "Общий selector старых и новых ReplicaSet может оставить обе новые API-реплики на одном узле после rolling update. Проблема воспроизведена при реальном выпуске; исправление принято в 0.2.3.",
            "tradeoff": "Для штатного завершения двухрепличной поставки нужны оба подходящих узла. Это гарантия распределения приложения, а не резервирование единственного control-plane или БД."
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
      "path": "../screenshots/home-redesign/first-screen-desktop.png",
      "title": "Каталог проектов",
      "caption": "Продуктовый интерфейс исходного приложения. Сохранённый экран, отдельно от инфраструктурной приёмки 0.2.3."
    },
    {
      "path": "../screenshots/project-redesign/first-screen-desktop.png",
      "title": "Бриф и проект",
      "caption": "Карточка проекта и условия задачи. Сохранённый продуктовый экран исходного приложения."
    },
    {
      "path": "../screenshots/proposal-redesign/proposal-desktop.png",
      "title": "Предложение автора",
      "caption": "Подход, условия и материалы предложения. Сохранённый продуктовый экран."
    },
    {
      "path": "../screenshots/workspace-redesign/workspace-desktop.png",
      "title": "Рабочее пространство",
      "caption": "Версии результата, приватные материалы, отзывы и зафиксированные условия. Сохранённый продуктовый экран."
    },
    {
      "path": "../course/screenshots/kubernetes-project.png",
      "title": "MESH через Kubernetes HTTPS",
      "caption": "Ранее принятая одноузловая поставка k3d. Двухмашинная приёмка 0.2.3 хранится в протоколах выпуска."
    },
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
  "generated_at": "2026-12-05T06:49:43.058Z"
};
