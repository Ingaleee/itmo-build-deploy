# Отчёт по технологиям сборки и развёртывания ПО

Студент: **Соловьев Егор Юрьевич**. Группа: **4206**.
Проект: MESH, отдельная учебная копия `Ingaleee/itmo-build-deploy`.
Дата: 9 октября 2026 года. Версия приложения: 0.1.0.

## Результат

Подготовлен и проверен единый проект: Ubuntu ВМ и Git, контейнерная сборка,
Compose, Ansible, собственный Registry с TLS, GitVerse, Kubernetes,
Prometheus, Grafana, Alertmanager, Loki и Terraform. Приложение сохраняет
пользовательские данные при пересоздании контейнера БД и замене pod API.
Свежие результаты находятся в `docs/course/evidence`; перенесённые
`docs/evidence` исходного приложения не используются как доказательства курса.

GitHub-репозиторий остаётся приватным. PR № 1 слит в develop,
PR № 2 перенёс лабораторные в main.
GitHub Actions [run 37924486679](https://github.com/Ingaleee/itmo-build-deploy/actions/runs/37924486679)
завершился success: lint, backend, Ansible, images, Kubernetes и observability.
Проверенная ревизия — `b4060f2c059f47894aeaf1c8abf659b51daac1ae`.
Статусы и ссылки на jobs находятся в `evidence/github.json`, фактические JSON
результаты — в `evidence/ci/github/37924486679`. GitLab CI на той же ревизии
также завершился success: [pipeline 2930300325](https://gitlab.com/Ingaleee/itmo-build-deploy/-/pipelines/2930300325).
GitHub-hosted jobs ранее не запускались из-за ограничения аккаунта;
успешный pipeline выполнен в отдельной Ubuntu WSL с её собственным Docker.
Ни Docker socket Windows, ни ключи доступа к исходному MESH runner не получает.

Итоговый коммит после CI добавляет только документацию, результаты проверок
и материалы отчёта; проверенный код приложения и инфраструктуры не меняется.
Поле `worktree_dirty` в JSON может быть true из-за сохранения результатов
в checkout во время проверки. Ревизия исходников записана отдельно в каждом JSON.

Лабораторная 1 РПД допускает Debian/Ubuntu ВМ или Yandex Cloud: использованы
локальные Ubuntu ВМ. Лабораторная 11 формулирует знакомство с Terraform и
написание конфигурации для облачной ВМ. Такая конфигурация находится в
`infra/course/terraform-cloud`, её init/validate выполнены. Облачные ресурсы
не создавались. Отдельная локальная демонстрация дополнительно проверяет
Terraform apply, отсутствие изменений при повторном plan и destroy.

## Архитектура и изоляция

Исходники перенесены с историей из `Ingaleee/MESH-showcase`, commit
`6de4d949e17cf402fa6b836e134efb171c31f055`. Исходный репозиторий,
его окружение и данные не изменялись. Учебные имена начинаются
с `itmo-build-deploy`; порты, SSH-ключи, конфигурации, БД и volumes отдельные.

```mermaid
flowchart LR
  Browser[Браузер] --> Edge[Caddy или HTTPS Ingress]
  Edge --> Web[Next.js]
  Edge --> API[Rails API]
  API --> DB[(PostgreSQL)]
  Worker[Worker] --> DB
  Dispatcher[Outbox dispatcher] --> DB
  Dispatcher --> Gateway[Платёжный симулятор]
  Gateway --> DB
  Prometheus --> API
  Prometheus --> Exporter[Node exporter]
  Grafana --> Prometheus
  Grafana --> Loki
  Collector[Сборщик логов учебной среды] --> Loki
  Prometheus --> Alertmanager
```

API, очередь и симулятор используют отдельные логические базы PostgreSQL.
Настоящие платежи и публикация сторонним партнёрам в учебном профиле выключены.
Файлы проекта используют собственный persistent volume. Сквозное сканирование
файлов ClamAV в компактном учебном профиле выключено.

## Лабораторные работы

### 1 Виртуальные машины и SSH

Созданы две полные Ubuntu 24.04.5 LTS QEMU ВМ с отдельными дисками и ядрами.
SSH по ключу: VM1 порт 3421, VM2 порт 3422, пользователь student.
Парольный SSH и root login выключены. Cloud-init завершён; проверены hostname,
версия ОС, ядро `6.8.0-142-generic`, Ansible ping и facts.
VM1 клонирует приватный GitHub-репозиторий собственным read-only deploy key.
VM2 содержит собственный Registry и независимый Docker daemon.

Docker QEMU launchers описаны Terraform. Проверки ВМ выполнены через QEMU/WHPX.
Затем kernel panic повторился с одним и двумя vCPU: этот режим на данном ПК
оказался нестабилен. Диски и логи сохранены; VM1 также загрузилась в TCG
и штатно выключена по SSH. TCG использует программную эмуляцию и работает медленнее.
Для CI создан самостоятельный WSL дистрибутив `itmo-build-deploy-ci` с Ubuntu
24.04.5 и собственным Docker 29.9.0. Автоматические Windows mounts и interop
отключены; runner не получает Docker socket исходного приложения.
Диски и cloud-init находятся в игнорируемой `.cache/course/vms`.

Доказательства: `vm1-ad-hoc.json`, `vm-git.json`, `ansible-local.json`,
`ansible-vm2.json`, `registry.json`.

### 2 Git и работа с ветками

Создан отдельный private repo с main, develop и feature/course-labs.
PR № 1 оформлен и слит. Коммиты описывают конфигурации и исправления,
`.gitignore` исключает токены, ключи, VM disks, `.env.course` и Terraform state.
Ключ VM1 ограничен чтением именно учебного репозитория.
Итоговая версия находится в main; выпуск — [v0.1.0](https://github.com/Ingaleee/itmo-build-deploy/releases/tag/v0.1.0).

### 3 Dockerfile и оптимизация образов

Собраны multi-stage Rails API и Next.js web, а также PostgreSQL.
Verification target API дополнен PostgreSQL client и SQL-файлом подготовки
ограниченной роли; в нём выполнены RSpec и RuboCop.
Слои зависимостей отделены от исходников, чтобы повторная сборка их переиспользовала.
Runtime запускается непривилегированным пользователем, без инструментов сборки.

Размеры, полученные Docker inspect: API 98 668 221 байт, web 118 520 695,
PostgreSQL 123 077 182. Это значение Docker image size данного движка,
а не оценка RAM или размера всех локальных слоёв. IDs и digest сохранены
в `compose-volume.json`.

В первом успешном Linux CI Docker отдельно измерил API 328 772 061 байт, web 411 945 085,
PostgreSQL 443 858 775. Verification target API - 1 412 643 964 байт;
production runtime существенно меньше этого образа с инструментами тестирования
и сборки. Данные CI находятся в `evidence/ci/github/37920702328/images`.
Размеры разных Docker engines не используются как прямая оценка экономии.

Отдельный C-пример компилируется в builder, запускается в scratch с UID 65534.
Он выведен, опубликован и исполнен на VM2; digest одинаков в обоих Registry.

### 4 Compose и persistent volumes

`infra/course/compose.yaml` запускает API, web, PostgreSQL, worker,
dispatcher, gateway и Caddy. DNS имена сервисов работают внутри своей bridge-сети.
Проверки `/`, `/ready`, `/api/v1/session` вернули HTTP 200.
Контейнер БД действительно пересоздан: IDs до и после различаются,
а случайная SQL-запись сохранилась в именованном volume.
Проверочная запись затем удалена, сервисы восстановлены.

Два браузерных сценария Playwright прошли: публичный бриф и навигация,
сохранение проекта, доступность интерфейса и адаптивность; создание проекта
заказчиком, изменение брифа и отправка предложения автором с материалом.
Доказательства: `compose.json`, `compose-volume.json`, `playwright.json`.

### 5 Непрерывная интеграция

`.github/workflows/course.yml` связывает проверки исходников, backend,
Ansible, сборку и публикацию образов. Main дополнительно проходит Kubernetes
и мониторинг. PR не публикует образы. Ошибка тестов блокирует сборку и deploy.
Каждый JIT runner обслуживает одну job внутри отдельной учебной Ubuntu WSL.
Доступ к исходному приложению и Docker хоста ему не предоставлен.

Локально: 129 RSpec examples, 0 failures; RuboCop проверил 237 файлов без нарушений.
Статическая проверка: 49 пунктов, TypeScript двух приложений, 52 операции
OpenAPI-контракта, границы модулей, 17 regression/release tests passed,
1 Windows-only skip проверки Linux flock. В Linux CI flock проверяется.
GitHub statuses и URL сохраняются отдельно: `github.json`.

GitHub artifact storage quota аккаунта заполнена. Только дополнительная загрузка
remote artifacts допускает ошибку; обязательная копия JSON сохраняется внутри
учебной Ubuntu и перенесена в `evidence/ci`. Все tests, builds, Ansible,
Compose, Kubernetes, metrics, logs и alert acceptance остаются обязательными.

`.gitlab-ci.yml` реально выполнен в приватном проекте GitLab.
[Pipeline 2930300325](https://gitlab.com/Ingaleee/itmo-build-deploy/-/pipelines/2930300325)
прошёл verify, backend, Ansible, images и deploy на ревизии
`b4060f2c059f47894aeaf1c8abf659b51daac1ae`. Предыдущий полный прогон
`2930185105` на `ccbf3f1e` также завершился success.
Встроенный GitLab Registry получил три образа с tags sha-commit; Compose и
Kubernetes использовали их immutable digest. Артефакты GitLab успешно загружены
на сервер и сохранены в `evidence/ci/gitlab/2930300325`.
Runner 19.4.1 привязан только к этому private проекту и protected refs;
instance runners выключены. Его token/config имеют mode 0600, исходники —
читаемые контейнерами права. Консольная очистка `.bash_logout` ограничена
интерактивным выходом, чтобы noninteractive shell CI не завершалась ошибкой.

### 6 Registry GitVerse и SemVer

Registry работает внутри VM2, использует HTTPS с собственной CA и htpasswd.
VM1 доверяет CA, авторизуется и публикует `itmo-build-deploy-probe:0.1.0`.
VM2 скачивает образ отдельным daemon и запускает его. Digest совпадает:
`sha256:568941c58b5d7ae70614480df9fb95aca5d2819729708e7a109216d615e65ae0`.
Этот же сценарий выполнен через GitVerse аккаунта Ingale.
Дополнительный пункт скачивания на другую машину также выполнен.
API и web опубликованы в GitVerse и используются Kubernetes по digest.
Пакеты GitVerse публичные по разрешению владельца; GitHub repo приватный.

GitVerse токен ограничен пакетами, действует до 6 января 2027 года.
Он вводится Docker через stdin, не входит в Git, отчёт или evidence.
Копия токена на VM1 удалена после публикации, выполнен Docker logout.

0.1.0 обозначает начальную разработку. Образы CI используют tags sha-commit
и immutable digest при развёртывании. Выпущенную версию не заменяют;
совместимые исправления повышают patch, новые возможности minor,
несовместимые изменения stable API major. Основа: https://semver.org/lang/ru/.

### 7 Kubernetes

Создан single-node k3d cluster с K3s, отдельным kubeconfig и namespace
`itmo-build-deploy-course`. Helm управляет двумя API replicas, web,
worker и dispatcher; отдельные Deployment создают БД и gateway.
Services ClusterIP соединяют компоненты, Ingress маршрутизирует HTTPS.
API и web используют настоящие опубликованные `@sha256` refs.

TLS проверен с собственной доверенной CA и hostname, без отключения проверки
сертификата в acceptance. Исправлен приоритет Traefik: путь `/ready`
попадает в API, а корневой маршрут в web.
По HTTPS зарегистрирован независимый аккаунт и создан проект;
повторный POST с тем же Idempotency-Key вернул тот же проект.
После удаления одного API pod Deployment восстановил два экземпляра,
сессия и проект остались доступны.

Доказательства: `kubernetes.json`, `kubernetes-application.json`.
Это локальная демонстрация; два pod на одном узле не дают отказоустойчивость
при падении узла и не означают внешнюю промышленную эксплуатацию.

### 8 Конфигурация секреты и CD

Runtime ConfigMap передаёт несекретные параметры; Secret содержит независимые
случайные значения. TLS и pull credentials находятся в отдельных Secrets.
Миграции выполняет отдельная Job с владельцем схемы; API использует
роль mesh_runtime без прав администратора и изменения схемы.
Pods запускаются без root, без повышения привилегий и без service account token,
с readiness probes, ограничениями ресурсов, PVC и NetworkPolicy.

Main pipeline получает digest от успешно завершённой сборки и развёртывает
эти артефакты. CI cluster после приёмки удаляется, локальный demo cluster
сохраняется отдельно. Выполнение main CD подтверждается только успешной
job kubernetes в `github.json`, deploy в `gitlab.json` и их свежими evidence.

### 9 Мониторинг и алерты

Prometheus собирает метрики API и node exporter; bearer token scrape
находится в Secret. Grafana содержит шесть панелей: доступность backend,
outbox backlog и возраст, логи, доступная RAM и CPU.
Node exporter показывает счётчики Linux kernel хоста k3d; на Docker Desktop
это WSL host, а не отдельная физическая машина и не лимит pod.

Проверены API и node targets UP, конечные значения метрик и dashboard.
При уменьшении API replicas до нуля `CourseBackendUnavailable` стал firing
в Prometheus и active в Alertmanager. API возвращён к двум replicas,
scrape снова UP. Результат: `kubernetes-observability-acceptance.json`.
Внешние email или мессенджер уведомления не настроены.

### 10 Централизованные логи

Loki хранит логи в persistent volume с retention. Сборщик читает
stdout/stderr только учебного namespace и все replicas API.
Проверены API, web, worker, dispatcher, gateway и DB; Loki принял 389 записей
в первом контрольном прогоне (`kubernetes-logs-control.json`) и 144 при обновлении
снимка Grafana (`kubernetes-logs.json`). Уникальный request marker найден через LogQL
в пяти записях. Числа относятся к данному прогону, а не фиксированному объёму.
Для непрерывного сбора предусмотрен режим без `--once`.

В независимом GitHub CI прогоне Loki принял 337 записей; marker найден,
алерт достиг firing/active и API восстановлен. JSON этого прогона находятся
в `evidence/ci/github/37920702328/deploy`.

В последнем GitLab CI прогоне Loki принял 329 записей; поиск marker,
firing/active alert и восстановление API прошли. Результаты относятся к
ревизии `b4060f2c` и находятся в `evidence/ci/gitlab/2930300325/deploy`.

Доказательства: `kubernetes-logs.json`, `kubernetes-observability-acceptance.json`.
Сборщик и поиск логов не обращаются к чужим namespace или исходному MESH.

### 11 Инфраструктура как код

Terraform namespace module создал ограниченный namespace,
ResourceQuota и LimitRange. Второй plan вернул exit 0 без изменений. Для отдельного пустого probe namespace
также выполнены apply (3 ресурса), plan exit 0 и destroy (3 ресурса); удаление
подтверждено ответом NotFound, данные приложения сохранены.
Локальный QEMU module описывает launchers, сеть, память и порты.
Runtime state и диски не включаются в Git.

Отдельный `terraform-cloud` описывает Ubuntu VM в Yandex Cloud, её сеть,
subnet и security group. Он выключен по умолчанию. Provider зафиксирован;
init и validate выполнены без создания ресурсов. Облачный plan/apply,
SSH и destroy требуют аккаунта и отдельного разрешения на возможные расходы.
Облачная конфигурация покрывает явно названную в РПД часть лабораторной 11.
Локальный apply не выдаётся за создание ВМ в облаке; если преподаватель
дополнительно потребует такой прогон, понадобятся аккаунт и бюджет.

### Ansible и практики 1–12

Docker role применена локально внутри Ubuntu VM1 и VM2.
Второй запуск Docker и lessons дал changed=0, failed=0.
Практики покрывают inventory, facts, file/copy, defaults/group_vars/host_vars,
extra-vars, условия when, with_items, with_nested и tags.
Проверены --tags loops, --skip-tags loops и несуществующий tag;
extra-vars меняет значение; mode_code=0640 устанавливает ожидаемые права;
ошибочный mode_code отвергается assert. Собственный Registry также описан playbook.

Доказательства: `ansible-local.json`, `ansible-vm2.json`, `vm1-ad-hoc.json`.
Задания адаптированы к проекту; номера DOCX практик не совпадают с номерами РПД.
Apache из web_server.rar был предложен преподавателем как дополнительная тренировка.

## Демонстрация и воспроизведение

Подробные команды: [RUNBOOK.md](RUNBOOK.md). На защите показать репозиторий
и merge PR, SSH в Ubuntu, Dockerfiles и сборку, Compose и сохранность volume,
TLS push/pull на разных VM и GitVerse, успешный pipeline, Kubernetes приложение,
имена ConfigMap/Secrets без их содержимого, dashboard, LogQL и алерт с восстановлением,
Terraform apply и повторный plan. Токены, пароли и приватные ключи не показывать.

Снимки реально работающего приложения и Grafana: `docs/course/screenshots`.
Краткий список перед сдачей: [CHECKLIST.md](CHECKLIST.md).
PDF пересобирается из этого текста командой `python docs/course/tools/report-pdf.py`;
зависимости и шрифты описаны в `tools/README.md`.

## Сроки и итоговая аттестация

В сообщении 17 сентября и РПД предусмотрены единый отчёт и демонстрация
к концу семестра, работы можно выполнять в свободном темпе.
Точная календарная дата и почта для сдачи в материалах отсутствуют.
Даты 10, 17, 24 сентября и 1, 8 октября обозначают выдачу поручений;
подтверждения пропущенного срока нет.

РПД предусматривает письменный экзамен, переписка преподавателя говорит о зачёте.
Баллы отдельных лабораторных суммируются в 75 при заявленном максимуме 60.
Нужно уточнить дату, способ сдачи, форму аттестации, пересчёт баллов и
допустимость локального k3d и необходимость облачного прогона сверх написания
конфигурации, явно указанного в лабораторной 11.
Самостоятельная защита и обоснование технологий остаются частью сдачи.
