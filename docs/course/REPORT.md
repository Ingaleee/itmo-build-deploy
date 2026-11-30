# MESH: архитектура, поставка и эксплуатация

Студент: **Соловьев Егор Юрьевич**. Группа: **4206**.
Проект: MESH / Ingaleee/itmo-build-deploy.
Дата обновления: 1 декабря 2026 года. Версия приложения: 0.2.0.

Инженерное руководство по системе: границы, решения, развёртывание и проверяемые эксплуатационные свойства.

Интерактивная версия: [Инженерное руководство](../engineering/index.html). Подробные операционные процедуры: [RUNBOOK](RUNBOOK.md). Этот документ генерируется из docs/engineering/handbook.json; результаты проверок подставляются из evidence без изменения их дат и ревизий.

## Обзор: От исходников до работающей системы

MESH связывает заказчика и автора: от брифа и предложения до проекта с материалами. Платформа поставки делает сборку, публикацию и развёртывание этой системы воспроизводимыми и проверяемыми.

### Состояние поставки

Целевая версия 0.2.0 связывает Terraform, две Ubuntu ВМ, общий том файлов, поставку по digest и мониторинг каждого узла. Исходники опубликованы; новые lint, backend и Ansible прошли CI. Сборка образов прервана после заполнения диска рабочей станции. Полная двухмашинная приёмка остаётся открытой: её статус, предусловия и исторические результаты приведены раздельно в разделе «Проверки».

### Критический пользовательский путь

Заказчик создаёт и редактирует бриф; автор открывает его и отправляет предложение с материалом. API проверяет сессию, права доступа и контракт запроса, сохраняет состояние в PostgreSQL и выдаёт данные интерфейсу Next.js. Эти действия проверяются браузерными сценариями, а сохранность проекта — повторным чтением после замены API pod.

### Критерий готовности изменения

Изменение должно пройти проверки контракта и границ модулей, тесты backend, сборку runtime-образов, публикацию по digest и приёмку развёрнутого приложения. Успех теста исходников не означает успех deploy; статус сборки не заменяет проверку пользовательского пути. Результат всегда связан с ревизией и конкретным окружением.

### Границы интеграций

В демонстрационном профиле платёжный шлюз является симулятором. Реальные выплаты, публикация материалов сторонним партнёрам и ClamAV отключены. Эти переключатели относятся к профилю приложения и не должны незаметно переноситься в среду с реальными данными.

**Docker Compose.** Назначение: Разработка, интеграционные проверки, демонстрация интерфейса. Граница результата: Семь сервисов и отдельные volumes; публикация портов на loopback.

**K3s / k3d.** Назначение: Helm-поставка MESH, миграции, HTTPS, наблюдаемость. Граница результата: Один узел; замена pod проверена, отказ узла не покрывается.

**K3s / две Ubuntu ВМ.** Назначение: Основной контур поставки MESH: control-plane и worker. Граница результата: Два независимых ядра; один control-plane. Конфигурация 0.2.0 подготовлена; её полный runtime-результат фиксируется отдельно.

**Выделенная Ubuntu CI.** Назначение: Сборка и проверка исходников; независимый rootless Docker. Граница результата: Собственный user/data namespace и Registry credentials на время job; Windows runner выполняет только deploy доверенного private main.

## Архитектура: Явные границы и владельцы данных

Интерфейс, синхронный API и фоновые процессы развёртываются отдельно. Общие данные требуют согласованной схемы и совместимого порядка выпуска компонентов.

### Запрос и доверие

Пользователь обращается к edge или Ingress. Next.js отвечает за интерфейс; Rails API владеет авторизацией, CSRF, проверкой входных данных и бизнес-операциями. PostgreSQL является источником истины. Удачный HTTP-ответ шлюза не считается подтверждением всей бизнес-операции без сохранения её состояния.

### Данные и фоновые задачи

Worker и dispatcher используют базу очереди и outbox. Dispatcher передаёт события симулятору gateway. У процессов разные жизненные циклы, но общая схема и контракт данных; миграции выполняются отдельным Job до приёмки приложения. Runtime-роль БД не получает полномочия владельца схемы.

### Файлы и состояние

PostgreSQL использует отдельный локальный persistent volume. Материалы проекта в двухмашинном профиле доступны обеим API replica через NFS ReadWriteMany: Ansible настраивает отдельный каталог VM1, доступ только двух адресов гостевой сети и root_squash. Replica приложения распределяются по hostname узла. Диски qcow2 существуют отдельно от Terraform launchers и сохраняются при их замене. Единственный PostgreSQL, NFS server и control-plane остаются точками отказа; это интеграционный стенд, а не HA-хранилище. Для отказа диска нужны независимая копия и restore.

### Контракт и связность

OpenAPI проверяется вместе с TypeScript-типами клиента. Отдельная проверка границ модулей блокирует нежелательные зависимости. Изменение схемы данных требует совместимости миграции с работающей версией API и фоновыми процессами; rollback контейнера не откатывает данные автоматически.

### Владение инфраструктурой

Terraform управляет сетью и QEMU launchers. Ansible устанавливает системные зависимости и общий NFS-каталог; фиксированный установщик K3s конфигурирует server/agent. Helm управляет API, интерфейсом и фоновыми процессами. Registry хранит артефакты. GitHub Actions является единственным контроллером автоматической поставки постоянного стенда; GitLab CI отдельно проверяет и публикует исходники без конкурирующего deploy.

## Поставка: Один артефакт проходит все этапы

Между проверкой и развёртыванием передаётся идентичность собранного образа. Тег удобен для навигации; решение о deploy принимает проверенный SHA-256 digest.

### Контроль качества

Verify проверяет YAML/JSON, синтаксис, OpenAPI, зависимости модулей, TypeScript, regression tests и отрисовку Helm. Отдельный профиль Helm требует распределения API по узлам и достаточного окна startup под TCG. Backend выполняет RSpec и RuboCop. CI проверяет синтаксис Ansible; реальное применение Docker role и идемпотентность системной конфигурации являются отдельными инфраструктурными проверками. Обязательные проверки должны завершиться до публикации и deploy.

### Образ как единица поставки

Multi-stage Dockerfile отделяет сборку и тестовые зависимости от runtime. Lockfiles копируются и зависимости устанавливаются раньше исходников для повторного использования кеша. Приложение работает без root. Тег sha-<полный commit SHA> связывает артефакт с исходниками; Registry digest фиксирует конкретное содержимое. Frontend содержит /release.json с версией и SHA сборки, а OCI label сохраняет revision. Один commit не обещает побитово одинаковый результат при изменении внешних package repositories; фактическая поставка всегда привязана к полученному digest.

### Версии и совместимость

SemVer различает несовместимое изменение API (MAJOR), совместимое расширение (MINOR) и исправление (PATCH). Для версии 0.x стабильность интерфейса ещё не гарантируется номером. Исходный выпуск 0.1.0 сохраняется; версия исходников 0.2.0 добавляет проверяемую идентичность работающего frontend. Успех обновления требует ответа /release.json с ожидаемым SHA, успешного rollout и сохранности данных. Номер версии, commit и digest имеют разные назначения.

### Развёртывание и миграции

Helm получает опубликованные immutable image refs и существующие Secrets. Job миграции использует отдельную роль владельца схемы; имя каждой попытки уникально. После успешной миграции применяются runtime-полномочия. Две API replica распределяются по двум hostname, используют общий том и readiness. HTTPS edge в namespace доступен через loopback NodePort. Приёмка проверяет версию сборки, HTTPS, сессию, CSRF, создание проекта, идемпотентность и чтение данных и общего файла после замены pod. Постоянный кластер и его PVC не удаляются в конце CI.

### Неудачный выпуск

Сначала фиксируются ревизия, digest, состояние rollout, события и ошибка миграции. Публикация нового тега не исправляет ранее развёрнутый digest. Возврат предыдущего Helm release допустим только при совместимой схеме данных. Автоматический откат состояния БД не реализован; решение о data migration принимается отдельно.

### Доверие к CI

Linux runner допускается только к именованному rootless engine с data-root выделенного пользователя; обычный Desktop socket не используется. Registry credentials ограничены временем job. Windows deploy runner запускается однократно для private main, выбирает явный kubeconfig/context и не получает host Docker socket для выполнения deploy. Это доверенный локальный CI проекта; изоляция от произвольного враждебного кода не заявляется. Исторический pipeline подтверждает только свою ревизию.

### Компактная конфигурация очередей

Для локальной демонстрации Solid Queue 1.7.0 получает отдельный config/queue.course.yml и штатный async supervisor. Один worker с двумя потоками обслуживает critical, events, default и files; dispatcher и расписания сохраняются. Приёмка с настоящим PostgreSQL поставила четыре отложенных задания и проверила результат каждого потребителя по файлу. Worker работал с лимитом 384 MiB; замер Docker показал 129,3 MiB без OOM. Это проверка очередей, полный бюджет приложения и мониторинга измеряется отдельно.

### Проверить исходники и инфраструктурные файлы

```powershell
node scripts/course/verify.mjs --infrastructure
```

Не запускает окружения. Сохраняет отдельный результат статической проверки.

### Проверить компактный worker

```powershell
node scripts/course/accept-compact-queue.mjs
```

Использует локальный API image и временную PostgreSQL. Проверяет отложенные задания всех четырёх очередей и удаляет собственные временные контейнеры; приложение и его данные не подключаются.

### Проверить выбранный профиль приложения

```powershell
$env:COURSE_CLUSTER_PROFILE='two-vm'
node scripts/course/accept-kubernetes.mjs
```

Требует уже развёрнутой сборки текущей ревизии и двух Ready узлов. Создаёт отдельные тестовые данные и проверяет сохранность после замены API pod. Не является командой создания окружения.

## Эксплуатация: Процедура имеет проверяемый результат

Перед действием выбираются окружение, kubeconfig и namespace. После действия проверяется поведение системы. Полные предпосылки и команды находятся в операционном руководстве.

### Профиль ресурсов

Две ВМ получают по 2048 MiB: server 8 vCPU, worker 4 vCPU, TCG cache 256 MiB на процесс. Предстартовый бюджет общего WSL backend — 4992 MiB: 4096 MiB гостей и 896 MiB накладных расходов QEMU. Отдельный запас Windows — 512 MiB. Сборка и демонстрация выполняются последовательно. Запуск существующих дисков требует 4 GiB свободного места, сборка проверяет собственный запас. Бюджет памяти задаёт условие запуска; работоспособность подтверждается API, пользовательскими сценариями и наблюдаемыми ресурсами обеих машин.

### Подготовка кластера

Terraform создаёт сеть и два выключенных launcher-контейнера, а управляющий сценарий запускает их в порядке готовности QEMU Ethernet socket. При миграции снимаются только прежние собственные stopped launchers; диски не удаляются. Проверяются SHA-256 K3s, airgap-архива и установщика. У каждого гостя отдельные machine ID, boot ID и DMI UUID. Приёмка сопоставляет их с Kubernetes, проверяет межузловой HTTP, Service DNS и NodePort. Повторный Terraform plan должен не содержать изменений. Модуль использует отдельный lock Docker provider 4.7.0: в нём исправлено чтение портов выключенных контейнеров. Реальный apply сети и двух остановленных launchers завершён; повторный plan не меняет их. Загрузка гостевых систем является следующим отдельным этапом.

### Проверка общего хранилища

На обоих гостях установлен NFS-клиент, на VM1 — export для двух адресов гостевой сети с root_squash. Ansible явно создаёт /etc/exports.d; повторное применение завершилось с changed=0 на обеих ВМ. Независимые NFSv4.2 mount подтвердили запись под UID/GID 10001, чтение и изменение файла вторым гостем, затем обратное чтение первым. Запись root через NFS получила Permission denied. Временные файлы и mount удалены. PVC и замену pod проверяет приёмка приложения.

### Dashboard и контроллер реплик

Dashboard открывается через loopback port-forward с краткоживущим токеном. ReplicaSet поддерживает желаемое число pod: после удаления одной из трёх реплик контроллер создаёт pod с новым UID; затем число реплик увеличивается до пяти. Проверка требует готовности, распределения между узлами и HTTP-ответа от каждой реплики.

### Остановка

Сначала завершаются собственные port-forward и сборщики логов. ВМ выключаются штатно через SSH; диски сохраняются. Повторный Start не пересоздаёт работающих гостей. Принудительное завершение QEMU и удаление volumes не являются обычной процедурой остановки.

### Запустить интерфейс и API в Compose

```powershell
pwsh -NoProfile -File scripts/course/run.ps1
node scripts/course/accept-compose.mjs
```

Адрес интерфейса http://localhost:3400. Требуются Docker Desktop и подготовленная .env.course.

### Применить общее хранилище

```powershell
node scripts/course/ansible-storage.mjs
```

Применяет Ansible на двух гостях дважды и требует changed=0 при повторе. Затем проверяет NFS-запись и чтение в обе стороны под UID/GID приложения и отказ root в записи; временные файлы и mount удаляются.

### Запустить две Ubuntu ВМ

```powershell
pwsh -NoProfile -File scripts/course/two-vm-kubernetes.ps1 -Action Start -Launcher Docker
```

Проверяет память и владельца дисков. Существующий кластер сохраняется.

### Проверить установку и сеть

```powershell
pwsh -NoProfile -File scripts/course/two-vm-kubernetes.ps1 -Action Verify -Launcher Docker
```

Проверяет две независимые ВМ, Ready узлы, HTTP между узлами, DNS и NodePort.

### Воспроизвести операции Kubernetes

```powershell
node scripts/course/kubernetes-oct22.mjs all
```

Проверяет текущую загрузку гостей и образы; применяет профиль метрик, Dashboard и полный цикл ReplicaSet.

### Проверить Dashboard в браузере

```powershell
node scripts/course/capture-dashboard.cjs
```

Создаёт отдельный временный Edge-профиль, проверяет TLS и вход, сохраняет снимки без токена.

### Штатно выключить ВМ

```powershell
pwsh -NoProfile -File scripts/course/two-vm-kubernetes.ps1 -Action Stop -Launcher Docker
```

Сохраняет оба qcow2 и состояние кластера. Другие проекты не затрагивает.

## Надёжность: Гарантии следуют из сценариев отказа

Две реплики приложения на одном узле и два узла с одним control-plane решают разные задачи. Ни одна из этих схем сама по себе не обеспечивает отказоустойчивость всей системы.

### Сигнал и диагностика

Prometheus обнаруживает node-exporter по Kubernetes pod metadata и сохраняет метку node. Проверяются CPU, доступная RAM и корневая файловая система каждого гостя; kube-state-metrics добавляет Ready-состояния узлов и доступность deployment. Grafana объединяет метрики и Loki-логи. Один UP или усреднённая CPU без метки узла не доказывают мониторинг двух машин. Алерт принимается после firing в Prometheus, active в Alertmanager и восстановления UP.

### Логическое восстановление БД

Полный pg_dump основной базы приложения восстановлен в отдельную временную БД. Сверены миграции, набор таблиц, количество проектов и уникальная контрольная запись. Исходная БД не заменяется; временная копия и проба удаляются с проверкой очистки. Длительность и SHA-256 архива зафиксированы в database-restore.json. Копия остаётся в защищённом runtime-кэше: файл dump не включается в Git или документацию. Тест не покрывает очередь, материалы проекта, независимое хранение копий и отказ диска всей машины.

### SLO и восстановление

Численные SLO, RTO и RPO для реальной нагрузки пока не установлены. Для них нужны профиль трафика, допустимый бюджет ошибок, независимое хранение backup и замер восстановления. Значения не выводятся из зелёного health check или единичной демонстрации.

### Следующий уровень среды

Для эксплуатации с реальными данными нужны аппаратная виртуализация или выделенные узлы, резервирование control-plane, внешнее устойчивое хранилище, проверенная процедура backup/restore, внешний канал оповещений и управление секретами. Этот список является границей внедрения, а не утверждением о реализованной production-среде.

**Удалён API pod.** Механизм: Deployment создаёт замену; состояние хранится вне процесса. Подтверждение / ограничение: Созданный проект читается после замены pod.

**Пересоздан контейнер PostgreSQL.** Механизм: Именованный volume сохраняет данные. Подтверждение / ограничение: SQL marker остаётся; отказ самого диска не покрыт.

**Удалён nginx pod.** Механизм: ReplicaSet восстанавливает желаемое число. Подтверждение / ограничение: Новый UID, три Ready; затем пять Ready и HTTP каждого.

**Остановлен API.** Механизм: Prometheus → Alertmanager → восстановление. Подтверждение / ограничение: Firing/active и возвращение UP проверены; внешняя доставка не настроена.

**Не отвечает один из узлов.** Механизм: Readiness и пересоздание не заменяют резервирование данных. Подтверждение / ограничение: Два узла и один control-plane не дают HA.

**Повреждён диск БД.** Механизм: Нужны независимая резервная копия и restore. Подтверждение / ограничение: Логический restore основной БД проверен; независимое хранение, очередь и private files требуют отдельного контура.

### Проверить backup/restore основной БД

```powershell
node scripts/course/backup-restore.mjs
```

Требует остановленных собственных API, worker, dispatcher и gateway. Восстанавливает копию в новую временную БД, не заменяя исходную; проверяет данные и уборку.

## Безопасность: Минимальные полномочия и явные исключения

Секреты не являются частью исходников, отчёта или пакета поставки. Наличие Secret в Kubernetes не заменяет контроль доступа к API, state и узлам.

### Секреты и ротация

Runtime и migration credentials разделены; значения не попадают в Git, отчёт или изображения. GitVerse token хранится в зашифрованном Secret приватного CI и передаётся Docker login только внутри job. Для публичных GitVerse images кластеру не требуется постоянный pull token. SSH deploy key ограничен чтением репозитория. Dashboard использует краткоживущий viewer token. Ротация требует новой учётной записи, проверки потребителей и отзыва старой.

### TLS и SSH

Registry проверяет собственный CA и использует аутентификацию. SSH проверяет известный host key. В эмулируемом профиле GODEBUG=tlsmlkem=0 переключает обмен ключами на классический TLS; шифрование и проверка CA остаются. Постквантовые свойства этого профиля не заявляются.

### Доступ Dashboard

По умолчанию Dashboard использует read-only viewer: просмотр workloads, узлов и метрик разрешён, чтение Secrets и изменение ресурсов запрещены отдельными проверками RBAC. Ранее созданный admin sample отзывается при обычной установке. Его манифест сохранён отдельно для явного административного сценария и не применяется по умолчанию. Вход выполняется краткоживущим токеном через loopback. Браузерная проверка использует временный профиль и сверяет публичный сертификат через доверенный Kubernetes/SSH-канал без изменения системного хранилища сертификатов.

### Область воздействия

Имена ресурсов начинаются с itmo-build-deploy. Скрипты проверяют владельца launcher, идентичность гостя, kubeconfig, context и адреса узлов. Исходный MESH и другие проекты не меняются. Учебный rootless Docker имеет отдельные socket, data-root, CLI config и сеть данных. У первоначального пустого course daemon предотвращён повторный rootful запуск; настройка Desktop не изменялась. Cloud-модуль выключен; validate не считается созданием ресурсов.

**DB runtime role.** Где используется: API, worker, dispatcher. Контроль: Операции с данными без владения схемой.

**DB migration role.** Где используется: Однократный Job. Контроль: Полномочия на миграции, отдельный Secret.

**Git deploy key.** Где используется: Клонирование на VM1. Контроль: Read-only, один репозиторий.

**Registry token.** Где используется: Публикация и получение образов. Контроль: Отдельный scope, локальное хранение вне Git.

**Dashboard token.** Где используется: Локальная демонстрация. Контроль: Один час, loopback; read-only viewer без доступа к Secrets и мутациям.

## Решения: Решение включает цену и предел применимости

Технический выбор оценивается по требованиям, ресурсам и проверяемому поведению, а не по количеству инструментов в схеме.

### ADR-001: K3s для интеграционного стенда

Решение: Устанавливать server и agent как systemd-службы в двух полных Ubuntu ВМ.

Основание: Нужны независимые машины, реальные kubelet/containerd и межузловая сеть при ограниченной памяти рабочей станции.

Последствия: Один control-plane, локальные диски и TCG ограничивают отказоустойчивость и производительность. Перед переносом в рабочую среду требуется иной профиль ресурсов и резервирование.

### ADR-002: Immutable образы между CI и deploy

Решение: Передавать image digest как результат сборки; не пересобирать приложение на этапе deploy.

Основание: Тесты и развёртывание должны относиться к одному артефакту; изменение mutable tag не должно незаметно менять работающую систему.

Последствия: Нужно хранить происхождение digest и доступ к Registry. Rollback зависит от наличия старого образа и совместимости схемы данных.

### ADR-003: Отдельная роль миграций

Решение: Выполнять изменения схемы через одноразовый Job с отдельным Secret.

Основание: Runtime-компрометация не должна автоматически давать права владельца схемы; запуск нескольких API replica не должен конкурировать за миграцию.

Последствия: Усложняется порядок выпуска. Необходимо проектировать совместимые миграции; обратимость контейнера не обеспечивает обратимость данных.

### ADR-004: Изоляция исполнения CI

Решение: Допускать runner только на выделенный Docker daemon с проверенной идентичностью.

Основание: Socket Docker фактически даёт управление всем движком. Разделения имён контейнеров недостаточно для защиты других проектов.

Последствия: Runner требует самостоятельной среды и обслуживания. При нарушении изоляции pipeline должен останавливаться до исполнения job.

### ADR-005: Наблюдаемость проверяется отказом

Решение: Проверять доставку логов по уникальному marker, алерт — через контролируемое отключение API и последующее восстановление.

Основание: Наличие dashboard или YAML-правила не доказывает работу контура наблюдаемости.

Последствия: Проверка временно нарушает доступность собственного стенда и требует гарантированного восстановления. Она не проверяет внешнюю доставку уведомлений.

### ADR-006: Общий том для файлов двух узлов

Решение: Использовать NFS ReadWriteMany в закрытой гостевой сети, с фиксированными UID/GID приложения и root_squash.

Основание: Локальный ReadWriteOnce не позволяет распределить использующие один том API replica между двумя машинами. Конфигурация хранения должна соответствовать топологии приложения.

Последствия: VM1 остаётся единственным NFS server. Это обеспечивает общий доступ, но не отказоустойчивость диска или всей машины. Нужны отдельные backup/restore и устойчивое хранилище при переносе в рабочую среду.

### ADR-007: Один контроллер постоянной поставки

Решение: GitHub Actions управляет deploy; GitLab CI проверяет и публикует тот же проект как самостоятельный вариант сборки.

Основание: Два независимых CI не должны одновременно выполнять миграции и менять один Helm release или Terraform state. Проверки и публикация допускают несколько реализаций; постоянному окружению нужен один владелец поставки.

Последствия: Успех GitLab build не объявляется успехом deploy. Отказ выбранного контроллера поставки требует явного переключения владельца, а не параллельного запуска двух систем.

## Проверки и происхождение результатов

Результаты описывают конкретный прогон, а не непрерывный мониторинг. CI подтверждает только указанную ревизию. Последующие инфраструктурные изменения имеют собственные локальные проверки и runtime evidence. Полный MESH проверен в k3d; приёмка двух Ubuntu ВМ проверяет другой контур. Исторический выпуск v0.1.0 не перезаписывается.

### Общий файл между машинами

Два NFS-клиента проверяют запись и чтение в обе стороны под UID/GID приложения и отказ root в записи.

Зафиксировано: 2026-11-30T22:41:34.138Z. Ревизия: 36d678a8b3e2af451ca619127fb36e506bc15dab. Файл: evidence/shared-storage-acceptance.json.

Граница результата: Independent client mounts, two-way file visibility under the application identity and root-squash rejection. Does not establish Kubernetes PVC mounting or application pod replacement persistence.

### Обработка четырёх очередей

Отложенные задания прошли dispatcher и настоящий async worker; результат каждого потребителя проверен по файлу.

Зафиксировано: 2026-11-30T22:04:22.583Z. Ревизия: 36d678a8b3e2af451ca619127fb36e506bc15dab. Файл: evidence/compact-queue-acceptance.json.

Граница результата: Scheduled-to-ready dispatch and real consumer results for all four queues under the compact profile. Recurring scheduler remains enabled. This is not the full application or two-node cluster memory acceptance.

### Компактный бюджет памяти

Две ВМ по 2 GiB; штатный async supervisor очереди, отдельная проверка библиотеки и ожидающая runtime-приёмка.

Зафиксировано: 2026-11-30T22:27:58.234Z. Ревизия: 36d678a8b3e2af451ca619127fb36e506bc15dab. Файл: evidence/compact-profile.json.

Граница результата: Compact guest RAM remains 2 GiB each; reduced translation caches did not establish a stable cluster. Restore the historically verified 256 MiB translation cache without increasing guest RAM. Full application and monitoring acceptance remain open.

### Ресурсы текущего стенда

Свободный диск и память перед сборкой и запуском двух машин; блокировка не является дефектом приложения.

Зафиксировано: 2026-11-30T22:51:03.810Z. Ревизия: 36d678a8b3e2af451ca619127fb36e506bc15dab. Файл: evidence/runtime-preflight.json.

Граница результата: Capacity snapshot and sequential stage plan. Guest RAM is not reserved twice against Windows and WSL. Full application and monitoring acceptance remain open.

### Связь приложения с проверенной ревизией

Сопоставление текущих исходников с исторической проверкой; новая версия требует собственной приёмки.

Зафиксировано: 2026-11-30T19:31:51.791925+00:00. Ревизия: 86f0fc44d688759862877b3f167d1fb1e9b76cb0. Файл: evidence/application-source-provenance.json.

Граница результата: Application/Helm/build sources have changed since the historical successful CI. A new pipeline and application acceptance are required.

Текущие исходники изменены; историческая проверка не подтверждает новую версию.

### Изоляция текущего runner

Проверка фактического endpoint; запуск блокируется, если он ведёт в движок рабочей станции.

Зафиксировано: 2026-11-30T22:51:03.712Z. Ревизия: 36d678a8b3e2af451ca619127fb36e506bc15dab. Файл: evidence/ci-isolation.json.

Граница результата: Restored endpoint identity, rootless security, actual 32 MiB cgroup enforcement and DNS from a disposable container. Both engine endpoints coexist; Desktop was not restarted. No CI job, application deployment or hostile-code isolation is established.

### Логическое восстановление БД

Полный dump приложения восстановлен в отдельную БД; схема, проекты, marker и очистка сверены.

Зафиксировано: 2026-10-28T08:56:39.030Z. Ревизия: 1e48ae623f32b1a18f2a4e57b83e3b4a09e69941. Файл: evidence/database-restore.json.

Граница результата: A full logical copy of the application database was restored into a new isolated database; migrations, table set, project count and a unique marker matched. The source database was not replaced. Queue, private-file volume, off-host retention, disk disaster recovery and a system-wide RTO/RPO are not established.

### Интерактивное руководство

Поиск, схемы, точное копирование команд, фильтры результатов, галерея, мобильная версия и WCAG A/AA.

Зафиксировано: 2026-11-30T22:51:11.510Z. Ревизия: 36d678a8b3e2af451ca619127fb36e506bc15dab. Файл: evidence/documentation-ui.json.

Граница результата: Documentation navigation, search, diagram interaction, exact command copy, evidence filtering, gallery, accessibility and mobile layout. Does not establish live application or cluster readiness.

### Backend и стиль кода

RSpec и RuboCop в собранном verification-образе.

Зафиксировано: 2026-10-09T07:38:37.512Z. Ревизия: fda6d6434a60188e5e69c3b8319996385b367086. Файл: evidence/backend.json.

Граница результата: RSpec and RuboCop executed inside a Linux verification container against only mesh_test and mesh_queue_test.

### Пользовательские сценарии

Бриф, предложение, материалы и сохранение проекта.

Зафиксировано: смотреть JSON. Ревизия: указана внутри результата. Файл: evidence/playwright.json.

### Сохранность данных Compose

Пересоздание контейнера PostgreSQL и повторное чтение SQL marker.

Зафиксировано: 2026-10-09T07:32:47.028Z. Ревизия: fda6d6434a60188e5e69c3b8319996385b367086. Файл: evidence/compose-volume.json.

Граница результата: A unique SQL probe survived actual DB container recreation with the named volume retained.

### Приёмка MESH в Kubernetes

HTTPS, сессия и проект после замены pod API; одноузловой k3d.

Зафиксировано: 2026-10-09T08:56:04.504Z. Ревизия: 9808e7cbd594cd55228a4517b2d64e7d14e3ffd6. Файл: evidence/kubernetes-application.json.

Граница результата: An independent synthetic account and project are retained in the course database for demonstration. Credentials and cookies are omitted.

### TLS Registry и GitVerse

VM1 публикует, независимая VM2 получает и исполняет тот же digest.

Зафиксировано: 2026-10-09T08:36:15.182Z. Ревизия: d35fb796e6aeb1784b8f9c71d4fc26aee510f02a. Файл: evidence/registry.json.

Граница результата: Own Registry uses verified TLS and authentication; GitVerse publication originates on VM1; VM2 pulls and executes both artifacts.

### Идемпотентность конфигурации

Применение роли внутри Ubuntu, повторный changed=0 и отрицательные проверки.

Зафиксировано: 2026-10-09T08:15:19.634Z. Ревизия: 9f896632f01031fece450120805d4a2a01843814. Файл: evidence/ansible-local.json.

Граница результата: Docker role, idempotence, variables, conditions, loops, tags and expected invalid-input rejection.

### GitHub Actions

Статусы отдельных jobs и полного workflow с точной ревизией; неполный прогон не считается поставкой.

Зафиксировано: 2026-11-30T14:28:08.604959+00:00. Ревизия: 86f0fc44d688759862877b3f167d1fb1e9b76cb0. Файл: evidence/github.json.

Граница результата: Actual GitHub repository visibility, merged PRs, revisions, latest jobs and run conclusions. Only success establishes a completed CI stage; cancelled or pending runs do not.

Статус: запуск заблокирован. На 86f0fc4 завершились lint, backend и Ansible syntax. Images прерван вместе с WSL после заполнения Windows-диска; workflow отменён. Новые образы и deploy этим прогоном не подтверждены.

### GitLab CI и Registry

Проверки и Registry в отдельном private проекте; исторический k3d deploy имеет свою ревизию.

Зафиксировано: 2026-11-30T19:05:05.186379+00:00. Ревизия: 86f0fc44d688759862877b3f167d1fb1e9b76cb0. Файл: evidence/gitlab.json.

Граница результата: Actual private GitLab project, pipeline and jobs. Success only establishes completed stages.

Статус: запуск заблокирован. Последняя job verify не запускалась: GitLab сообщил stuck_pending_no_matching_runners, started_at отсутствует. Проектный runner приостановлен до восстановления локальных ресурсов. Исторические успешные pipeline относятся к своим ревизиям.

### Независимые машины и сеть

Два Ready узла, разные guest identities, межузловой HTTP, Service DNS и NodePort.

Зафиксировано: 2026-10-28T09:42:11.091Z. Ревизия: 1e48ae623f32b1a18f2a4e57b83e3b4a09e69941. Файл: evidence/kubernetes-two-vm.json.

Граница результата: Installation, two Ready nodes, distinct guest/boot identities, cross-node pod HTTP, Kubernetes Service DNS and host NodePort. Full MESH deployment on this two-VM cluster is not established by these checks.

### Происхождение образов

Полнота слоёв и unpacked snapshots для закреплённых digest.

Зафиксировано: 2026-10-28T09:27:31.039Z. Ревизия: 1e48ae623f32b1a18f2a4e57b83e3b4a09e69941. Файл: evidence/kubernetes-practice-images.json.

Граница результата: Pinned public image content, canonical references and unpacked snapshots verified with ctr images check --quiet. This does not establish workload readiness or browser login.

### Метрики обеих Ubuntu ВМ

Свежие CPU/RAM samples; гостевые метрики, а не физическая Windows.

Зафиксировано: 2026-10-28T09:27:33.894Z. Ревизия: 1e48ae623f32b1a18f2a4e57b83e3b4a09e69941. Файл: evidence/kubernetes-node-metrics.json.

Граница результата: Metrics API returns fresh CPU and memory samples for both guest nodes; these are guest metrics, not physical Windows CPU/RAM.

### Dashboard и metrics-scraper

Готовность workloads и краткоживущий токен; браузер проверяется отдельно.

Зафиксировано: 2026-10-28T09:27:54.411Z. Ревизия: 1e48ae623f32b1a18f2a4e57b83e3b4a09e69941. Файл: evidence/kubernetes-dashboard.json.

Граница результата: Dashboard and scraper workloads are Ready; the viewer token is read-only, with Secrets access and deployment creation denied. Browser login and UI resource display require the separate UI check.

### Вход и данные в Dashboard

Реальный вход в отдельном браузере, два узла и nginx ReplicaSet.

Успешный результат пока не зафиксирован; готовность этого пункта не заявляется.

### Восстановление и масштабирование

Три Ready → удаление → новый UID → пять Ready и HTTP каждой реплики.

Зафиксировано: 2026-10-28T09:38:49.640Z. Ревизия: 1e48ae623f32b1a18f2a4e57b83e3b4a09e69941. Файл: evidence/kubernetes-replicaset.json.

Граница результата: Actual 3 Ready nginx replicas, deletion and recovery with a new pod UID, scaling to 5 Ready replicas across two nodes, and HTTP from all five pods. Five replicas remain for demonstration.

### Контролируемый отказ API

Targets UP, firing/active alert и восстановление; окружение k3d.

Зафиксировано: 2026-10-09T09:06:21.788Z. Ревизия: 5ee259e792cbd160368f82051d1566a45dc32726. Файл: evidence/kubernetes-observability-acceptance.json.

Граница результата: Live scrape, finite metric samples, provisioned dashboard and LogQL probe. Alert completion is recorded only when tested.

### Доставка и поиск логов

Уникальный marker найден в Loki, данные только выделенного namespace.

Зафиксировано: 2026-10-09T10:06:23.100Z. Ревизия: 81871cda8ca816193d99fecb39c057f965efbe19. Файл: evidence/kubernetes-logs.json.

Граница результата: Timestamped stdout/stderr records accepted by Loki. LogQL and alert verification are separate checks.

### Жизненный цикл инфраструктуры

Apply, повторный plan без изменений и destroy отдельного пустого namespace.

Зафиксировано: 2026-10-09T09:28:42.643Z. Ревизия: 795b750bf77f5acdb62b5df0eed925bfaf29a029. Файл: evidence/terraform-lifecycle.json.

Граница результата: Creation, no-change plan and deletion of three probe resources. The application namespace and its data were preserved.

### Конфигурация облачной ВМ

Init/validate без создания облачных ресурсов.

Зафиксировано: 2026-10-09T09:46:45.401Z. Ревизия: 34994f10b9cbe3b81f20e4e1842f915150c8cf0e. Файл: evidence/terraform-cloud-validation.json.

Граница результата: Configuration/schema validation only. Cloud plan, apply, SSH and destroy were not executed.

### Окружение двух ВМ через Terraform

Создание сети и двух launchers с сохранением дисков, повторный plan без изменений.

Зафиксировано: 2026-11-30T22:45:40.303Z. Ревизия: 36d678a8b3e2af451ca619127fb36e506bc15dab. Файл: evidence/terraform-two-vm.json.

Граница результата: Terraform creates the network and both launchers; persistent guest disks are external and preserved. Guest boot, Kubernetes and application acceptance are separate checks. No cloud resources or charges.

### Общее хранилище двух узлов

Применение NFS-конфигурации и повторная идемпотентная настройка.

Зафиксировано: 2026-11-30T22:40:08.710Z. Ревизия: 36d678a8b3e2af451ca619127fb36e506bc15dab. Файл: evidence/ansible-storage.json.

Граница результата: NFS client on both guests, dedicated root-squashed export on VM1 for the two guest IPs, repeat apply changed=0. Cross-node mounted-file persistence is checked by application acceptance.

### MESH на двух машинах

HTTP-версия сборки, две API replica на разных узлах, сохранность проекта и общего файла.

Успешный результат пока не зафиксирован; готовность этого пункта не заявляется.

### Наблюдаемость двух машин

CPU, RAM и диск каждого узла, состояние Kubernetes, логи, алерт и восстановление.

Успешный результат пока не зафиксирован; готовность этого пункта не заявляется.

### Проверки исходников

Контракт, TypeScript, regression tests, Helm, actionlint и Terraform validate.

Зафиксировано: 2026-11-30T22:48:34.128Z. Ревизия: 36d678a8b3e2af451ca619127fb36e506bc15dab. Файл: evidence/static.json.

Граница результата: No Docker, Ubuntu guest, Ansible apply, live Kubernetes, scrape, log ingestion or remote CI success is established.

## Спецификации и исходные материалы

[Kubernetes: Service и маршрутизация](https://kubernetes.io/docs/concepts/services-networking/service/).

[Kubernetes: ReplicaSet](https://kubernetes.io/docs/concepts/workloads/controllers/replicaset/).

[K3s: требования среды и сетевые порты](https://docs.k3s.io/installation/requirements).

[Dashboard v2.7.0: исходный манифест](https://github.com/kubernetes/dashboard/blob/v2.7.0/aio/deploy/recommended.yaml).

[containerd: импорт и идентичность образов](https://github.com/containerd/containerd/blob/v2.2.3/cmd/ctr/commands/images/import.go).

[Go: настройки совместимости GODEBUG](https://go.dev/doc/godebug#go-124).

[Metrics Server: параметры v0.8.1](https://github.com/kubernetes-sigs/metrics-server/blob/v0.8.1/docs/command-line-flags.txt).

[Semantic Versioning 2.0.0](https://semver.org/lang/ru/).

[Kubernetes: persistent volumes и режимы доступа](https://kubernetes.io/docs/concepts/storage/persistent-volumes/).

[Ubuntu: NFS](https://ubuntu.com/server/docs/how-to/networking/install-nfs/).

[Docker: rootless mode](https://docs.docker.com/engine/security/rootless/).

[Docker: кеш сборки](https://docs.docker.com/build/cache/optimize/).

[rsync: справочник](https://rsync.samba.org/ftp/rsync/rsync.1).

[Terraform Docker provider: порты остановленных контейнеров](https://github.com/kreuzwerker/terraform-provider-docker/pull/842).

[Docker: общий бюджет WSL backend](https://docs.docker.com/desktop/features/vmm/).

[Solid Queue 1.7.0: штатный async supervisor и config_file](https://github.com/rails/solid_queue/tree/v1.7.0).
