# Технологии сборки и развёртывания ПО

Один учебный проект на основе MESH: Ruby/Rails API, Next.js frontend,
PostgreSQL, worker, dispatcher и платёжный симулятор.
Репозиторий `Ingaleee/itmo-build-deploy` приватный. Исходный
`Ingaleee/MESH-showcase` и его работающая среда не изменяются.

## Запуск приложения

```powershell
pwsh -NoProfile -File scripts/course/run.ps1
```

Приложение: http://localhost:3400. API: http://localhost:3401.
Для остановки с сохранением данных:

```powershell
docker compose --env-file .env.course -f infra/course/compose.yaml stop
```

Секреты генерируются в игнорируемом `.env.course`. Повторный запуск
их сохраняет. Не переносите `.env` исходного MESH и не используйте его volumes.

## Программа

Лабораторные 1–11 соответствуют РПД: ВМ, Git, Dockerfile, Compose, CI,
Registry, Kubernetes, конфигурация/CD, мониторинг, логи и Terraform.
Дополнительно выполняется роль Docker и серия упражнений Ansible из практики
1 октября. Полный отчёт: [REPORT.md](REPORT.md).

GitHub Actions реализует CI в выбранном пользователем GitHub. В РПД
использован GitLab, поэтому допустимость платформы нужно подтвердить при сдаче.
Публикация в GitVerse требует отдельного аккаунта и токена пользователя.

Исторические `docs/evidence` перенесены вместе с кодом, но не являются
доказательством выполнения этой копии. Новые доказательства находятся
в `docs/course/evidence`, с датой, окружением и ревизией.
