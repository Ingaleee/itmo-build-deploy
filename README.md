<p align="center">
  <img src="docs/engineering/assets/platform-overview.svg" alt="MESH — продуктовая платформа и воспроизводимая система поставки" width="1200">
</p>

<p align="center">
  <a href="#продукт">Продукт</a> ·
  <a href="#архитектура">Архитектура</a> ·
  <a href="#поставка">CI/CD</a> ·
  <a href="#наблюдаемость">Наблюдаемость</a> ·
  <a href="#запуск">Запуск</a> ·
  <a href="docs/engineering/index.html">Инженерное руководство</a>
</p>

# MESH · Product & Platform Engineering

**Платформа совместной работы заказчиков и независимых авторов с воспроизводимой поставкой на Kubernetes**

MESH объединяет полный цикл проекта: публикацию брифа, предложения исполнителей,
согласование условий, передачу версий работы, приватные материалы и приёмку результата.
Rails API, Next.js и фоновые процессы поставляются как отдельные контейнеры.
Инфраструктура, конфигурация, миграции и наблюдаемость управляются кодом.

| Подтверждённый выпуск                                                      | Среда исполнения          | Поставка                         | Проверка обновления                             |
| -------------------------------------------------------------------------- | ------------------------- | -------------------------------- | ----------------------------------------------- |
| [0.2.3](https://github.com/Ingaleee/itmo-build-deploy/releases/tag/v0.2.3) | Две Ubuntu ВМ · KVM · K3s | GitHub Actions → Registry → Helm | Сессия, проект и файл из 0.2.1 доступны в 0.2.3 |

[GitHub CI: успешно](https://github.com/Ingaleee/itmo-build-deploy/actions/runs/47430602301) ·
[GitLab CI: успешно](https://gitlab.com/Ingaleee/itmo-build-deploy/-/pipelines/3155601002) ·
[Протоколы приёмки](docs/engineering/release-evidence.json) ·
[Эксплуатационные процедуры](docs/course/RUNBOOK.md)

## Продукт

Пользователь работает с проектом как с последовательностью проверяемых состояний.
Заказчик формулирует задачу и выбирает предложение; автор передаёт версии результата;
участники обсуждают изменения и видят зафиксированные условия. Доступ к материалам
определяется участием в проекте, а не знанием адреса файла.

| Возможность                | Реализация                                                                             |
| -------------------------- | -------------------------------------------------------------------------------------- |
| Каталог проектов и авторов | Поиск, категории, карточки, профили и сохранённые проекты                              |
| Бриф и предложения         | Структурированные требования, бюджет, сроки и предложение исполнителя                  |
| Рабочее пространство       | Версии результата, обратная связь, приватные файлы и история событий                   |
| Доступ и согласованность   | Сессии, CSRF, проверки прав, идемпотентные операции и ограничения БД                   |
| Фоновая обработка          | Solid Queue, outbox, dispatcher; очереди critical, events, default и files             |
| Интеграции                 | Контракт API и отдельный gateway; в локальном профиле расчёты моделируются симулятором |

![Каталог и интерфейс MESH](docs/screenshots/home-redesign/first-screen-desktop.png)

<details>
<summary><strong>Рабочее пространство: версии, материалы и условия проекта</strong></summary>

![Рабочее пространство проекта](docs/screenshots/workspace-redesign/workspace-desktop.png)

Снимки интерфейса сохранены при разработке исходного приложения. Они показывают
продуктовые сценарии; результаты инфраструктурного выпуска 0.2.3 приведены отдельно.
Больше экранов и описание сценариев: [возможности платформы](SHOWCASE.md).

</details>

## Архитектура

Приложение построено как модульный Rails backend с отдельными процессами исполнения.
Доменные пакеты identity, marketplace, talent, engagements, finance, notifications
и publishing разделяют обязанности внутри API. HTTP-процессы и фоновые потребители
используют общие контракты и согласованную схему данных.

```mermaid
flowchart LR
    User[Браузер] --> Edge[HTTPS edge]
    Edge --> Web[Next.js · React]
    Edge --> API[Rails API]
    API --> DB[(PostgreSQL)]
    API --> Files[(Приватные файлы)]
    Worker[Solid Queue worker] --> DB
    Dispatcher[Outbox dispatcher] --> DB
    Dispatcher --> Gateway[Gateway simulator]
    API -. метрики и логи .-> Observe[Prometheus · Loki · Grafana]
    Worker -. телеметрия .-> Observe
```

| Слой             | Технологии                                       | Обязанность                                           |
| ---------------- | ------------------------------------------------ | ----------------------------------------------------- |
| Web              | Next.js 16 · React 19 · TypeScript               | Интерфейс, клиентские состояния и типы API            |
| Backend          | Ruby 3.4 · Rails 8.1 · OpenAPI                   | Контракт, доступ, доменные операции и транзакции      |
| Фоновые процессы | Solid Queue 1.7 · outbox                         | Асинхронные задания и доставка событий                |
| Данные           | PostgreSQL · persistent volumes · NFS RWX        | Состояние приложения, очередь и общие материалы       |
| Платформа        | Docker · KVM/QEMU · K3s · Helm                   | Сборка, изоляция процессов и жизненный цикл workloads |
| Автоматизация    | Terraform · Ansible · GitHub Actions · GitLab CI | Provisioning, конфигурация и поставка                 |
| Наблюдаемость    | Prometheus · Grafana · Loki · Alertmanager       | Метрики, диагностика, логи и проверка восстановления  |

### Два независимых узла

Контейнеры launcher запускают полноценные Ubuntu-гости с собственными ядрами,
machine ID, boot ID и дисками. Terraform управляет сетью и launchers; Ansible
настраивает системные зависимости и общий файловый каталог. K3s работает как
systemd-служба server/agent внутри гостей.

```mermaid
flowchart TB
    TF[Terraform · сеть и launchers] --> VM1
    TF --> VM2
    AS[Ansible · Docker и NFS] --> VM1
    AS --> VM2
    subgraph VM1[Ubuntu VM1 · K3s control-plane]
      API1[API replica 1]
      DB1[(PostgreSQL · persistent disk)]
      NFS[(NFS server · RWX)]
    end
    subgraph VM2[Ubuntu VM2 · K3s worker]
      API2[API replica 2]
    end
    API1 --> DB1
    API2 --> DB1
    API1 --> NFS
    API2 --> NFS
    VM1 <-->|Flannel / Service DNS| VM2
```

Распределение API учитывает pod-template-hash: старые и новые ReplicaSet не мешают
размещению двух реплик по разным hostname при rolling update. Приёмка проверяет
это распределение повторно после замены API-пода.

## Поставка

GitHub Actions владеет обновлением постоянного окружения. GitLab CI независимо
проверяет тот же исходный код и публикует образы. Два CI не выполняют конкурирующие
миграции или изменения одного Helm release.

```mermaid
flowchart LR
    Push[git push] --> Verify[Контракт · TypeScript · Helm · Terraform]
    Verify --> Tests[RSpec · RuboCop · Ansible]
    Tests --> Build[API · Web · PostgreSQL]
    Build --> Registry[Private GitLab Registry]
    Registry --> Migration[Job миграции]
    Migration --> Rollout[Helm rolling update]
    Rollout --> Accept[HTTPS · данные · замена pod]
    Accept --> Monitor[Метрики · логи · алерт · восстановление]
```

1. Образы получают тег sha с полным commit SHA и OCI metadata исходной ревизии
2. Деплой получает опубликованный digest, без пересборки на целевом узле
3. Миграции выполняются отдельным Job и отдельной ролью БД
4. После rollout проверяются версия, HTTPS, сессия, проект, идемпотентность и файлы
5. Контролируемый отказ API проверяет полный путь до Alertmanager и восстановление

На рабочей станции сборка и две ВМ запускаются последовательно. Выделенная Ubuntu CI
использует собственный rootless Docker, отдельные socket и data-root. Одноразовый
Windows runner выполняет только доверенный этап поставки.

## Наблюдаемость

Prometheus сохраняет node label для каждого гостя: CPU, доступная память и корневая
файловая система видны отдельно по VM1 и VM2. kube-state-metrics добавляет состояние
узлов и deployment. Grafana объединяет метрики, Loki — журналы приложения.

![Grafana: метрики и логи](docs/course/screenshots/grafana-dashboard.png)

Снимок Grafana относится к ранее проверенному окружению приложения. Текущая
двухмашинная приёмка 0.2.3 подтверждает 9 панелей, метрики обеих ВМ, поиск marker
в Loki и цепочку firing → active → восстановление API.

<details>
<summary><strong>Отдельные метрики CPU, памяти и диска двух Ubuntu ВМ</strong></summary>

![CPU двух ВМ](docs/course/screenshots/two-vm-cpu-2026-12-04.jpg)
![Память двух ВМ](docs/course/screenshots/two-vm-memory-2026-12-04.jpg)
![Корневая файловая система двух ВМ](docs/course/screenshots/two-vm-root-disk-2026-12-04.jpg)

Это сохранённые наблюдения работающего двухмашинного стенда. Даты и ревизии
автоматической приёмки приведены в [протоколах выпуска](docs/engineering/release-evidence.json).

</details>

## Гарантии и границы

| Проверяемое свойство  | Результат                                                                               |
| --------------------- | --------------------------------------------------------------------------------------- |
| Идентичность поставки | Версия 0.2.3, commit d1a9d613, три образа независимо проверены по digest и OCI revision |
| Обновление приложения | Сессия, проект и файл, созданные в 0.2.1, читаются в 0.2.3                              |
| Замена процесса       | Новый UID API-пода, данные сохранены, реплики остаются на двух узлах                    |
| Terraform             | Настоящий apply, повторный plan с exit 0                                                |
| Наблюдаемость         | Метрики обоих узлов, Loki marker, firing/active alert и восстановленный API             |
| Контракт и backend    | 90 проверок исходников; 129 RSpec examples без ошибок; RuboCop без замечаний            |

Контур предназначен для интеграции и проверки поставки. Один control-plane,
единственные PostgreSQL и NFS server остаются точками отказа. Проверка замены
пода не является проверкой отказа диска; численные SLO и независимое offsite-восстановление
требуют отдельного эксплуатационного контура.

## Запуск

Нужны Node.js 22, PowerShell 7 и Docker Desktop. Для двухмашинного профиля используются
существующий Linux backend, KVM и сохранённые диски гостей. Секреты, kubeconfig и
Terraform state не входят в Git. Полные предпосылки: [runbook](docs/course/RUNBOOK.md).

```powershell
npm ci --ignore-scripts --registry=https://registry.npmjs.org --no-audit --no-fund
npm run course:verify
```

Локальное Compose-окружение:

```powershell
pwsh -NoProfile -File scripts/course/run.ps1
```

Приложение: http://localhost:3400. Эта команда создаёт собственное окружение;
постоянные volumes сохраняются между запусками.

Интерактивная документация, без запуска приложения или ВМ:

```powershell
node scripts/course/build-docs.mjs
node scripts/course/serve-docs.mjs
```

Открыть http://127.0.0.1:3475/docs/engineering/.
Руководство содержит поиск, три интерактивные карты, архитектурные решения,
команды с копированием, фильтры протоколов и галерею. Оно также работает напрямую
из локального index.html.

## Навигация по репозиторию

| Каталог                     | Содержание                                                       |
| --------------------------- | ---------------------------------------------------------------- |
| apps/api                    | Rails API, доменные пакеты, worker и dispatcher                  |
| apps/web                    | Next.js frontend                                                 |
| apps/gateway · apps/partner | Изолированные симуляторы интеграций                              |
| contracts                   | OpenAPI и опубликованные контракты модулей                       |
| infra/helm/mesh             | Workloads, probes, конфигурация, Secrets refs и сетевые политики |
| infra/course                | Compose, Ansible, Terraform и два профиля Kubernetes             |
| scripts/course              | Provisioning, CI-host, проверки и сборка документации            |
| docs/engineering            | Архитектурное руководство, галерея и подтверждённый выпуск       |
| docs/course/evidence        | Исходные результаты отдельных прогонов                           |

[Документация](docs/README.md) · [Возможности продукта](SHOWCASE.md) ·
[Архитектура и решения](docs/engineering/SYSTEM.md) · [Эксплуатация](docs/course/RUNBOOK.md) ·
[Происхождение исходников](docs/course/UPSTREAM_README.md)
