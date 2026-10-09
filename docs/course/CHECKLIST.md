# Проверка перед итоговой сдачей

Студент: Соловьев Егор Юрьевич. Группа: 4206. Обновлено 9 октября 2026.

| Блок | Фактически выполнено | Что учесть при сдаче |
|---|---|---|
| ВМ и Git | Ubuntu SSH, clone private repo, ветки, merge PR № 1 | Запустить выключенную VM2 для показа Registry |
| Docker и Compose | Production builds, C/scratch, семь сервисов, SQL marker пережил пересоздание БД | Показать Dockerfile и объяснить cache/volume |
| Тесты | 129 RSpec, RuboCop 237 файлов, 45 static checks, два Playwright сценария | Linux flock отдельно проверяется в CI |
| Ansible | Local role VM1/VM2, idempotence, vars/loops/conditions/tags и отрицательная проверка | Объяснить role, inventory и приоритеты vars |
| Registry GitVerse | TLS push VM1, pull/run VM2, одинаковый digest; API/web published | Токен не показывать; срок до 6 января 2027 |
| Kubernetes | Helm readiness, миграции, HTTPS, проект и сессия после замены API pod | Один узел; реальная промышленная HA не заявляется |
| Config Secrets CD | Самостоятельные Secrets, least-privilege DB; pipeline deploy | Main CD должен иметь success в GitHub evidence |
| Мониторинг и логи | UP targets, 6 панелей, Loki marker, firing/active alert и восстановление | Внешняя отправка уведомлений не настроена |
| Terraform | Namespace apply и второй plan без изменений | Локальный вариант и cloud template различаются |
| Отчёт | REPORT.md с ФИО/группой и отдельными evidence | Обновить ссылки на итоговые CI/release перед отправкой |

## Отличия от буквальной РПД

Рабочий CI использует GitHub Actions. `.gitlab-ci.yml` подготовлен,
но реальный GitLab server pipeline не выполнен. Cloud Terraform module
проверен без создания облачных ресурсов. Если преподаватель требует именно
GitLab и облако, понадобятся доступ к этим средам и облачный прогон;
наличие YAML/TF не считается таким прогоном.

## Уточнения преподавателю

Точная дата и email для сдачи; зачёт или письменный экзамен; пересчёт баллов
75 к 60; допустимость GitHub Actions, k3d и локального IaC.
Дедлайн по доступным материалам — конец семестра без календарной даты.

При показе пройти цепочку «коммит → тесты → образы → deploy → мониторинг».
Показать успешный URL CI, project read после замены pod, Grafana/LogQL,
второй Ansible changed=0 и Terraform plan exit 0. Не демонстрировать содержимое
Secrets, приватные ключи или токены. Отправка отчёта преподавателю не выполнялась.
