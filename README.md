# Технологии сборки и развёртывания ПО

Приватная учебная копия MESH для курса ИТМО. Код и история перенесены из
`Ingaleee/MESH-showcase` в отдельный `Ingaleee/itmo-build-deploy`.
Исходный репозиторий и его настройки не изменены.

Начать с [отчёта и статуса лабораторных](docs/course/REPORT.md) и
[инструкции запуска](docs/course/RUNBOOK.md). Текущая работа находится в
ветке `feature/course-labs`, [PR № 1](https://github.com/Ingaleee/itmo-build-deploy/pull/1).

Проект содержит Rails API, Next.js frontend, PostgreSQL, worker, outbox
dispatcher и платёжный симулятор. Для курса подготовлены Dockerfiles,
Compose, Ansible, Terraform, TLS Registry, Kubernetes, CI/CD, Prometheus,
Grafana, Alertmanager и Loki. Имена, порты, volumes и секреты учебной среды
независимы от исходного проекта.

```powershell
pwsh -NoProfile -File scripts/course/run.ps1
```

Учебное приложение использует http://localhost:3400, API — порт 3401.
Подробные условия запуска и достаточная свободная память указаны в RUNBOOK.
Сейчас Docker Desktop/WSL не отвечает, а GitHub Actions не запускается из-за
ограничения платежей/лимита аккаунта. Запуски ещё требуется завершить.

Локально подтверждены сборка трёх образов, HTTP ответы 200, TypeScript,
52 операции API-контракта, границы модулей и четыре release-state tests.
Статические проверки прошли. Это не означает выполнение всех лабораторных.

9 октября добавлены переносимые проверки и девять регрессионных тестов,
автоматическая проверка volume, метрик/dashboard/LogQL/алерта, node exporter
и недостающий gateway для Kubernetes. Последующие runtime-прогоны ещё нужны.
Проверка файлов без Docker: `npm run course:verify`.
Перечень оставшихся доказательств: [CHECKLIST.md](docs/course/CHECKLIST.md).

Новые доказательства: `docs/course/evidence`. Исторические `docs/evidence`
и остальные исходные документы сохранены вместе с приложением; они относятся
к MESH-showcase и не засчитываются за новые прогоны.
[Оригинальный README](docs/course/UPSTREAM_README.md) сохранён отдельно.

Не публиковать `.env.course`, `.cache`, ключи, токены, VM disks и Terraform state.
GitHub сохраняется private. Пользователь разрешил публичные пакеты GitVerse.
