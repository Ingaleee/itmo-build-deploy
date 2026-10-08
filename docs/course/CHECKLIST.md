# Что осталось для итоговой сдачи

Обновлено 9 октября 2026. Код и сценарии подготовлены; это список незавершённых
реальных проверок. Доказательства исходного MESH в этот список не засчитываются.
Точные команды: [RUNBOOK.md](RUNBOOK.md), текущие результаты: [REPORT.md](REPORT.md).

| Работа | Подготовленные файлы | Что нужно получить фактически |
|---|---|---|
| 1 ВМ | `infra/course/terraform`, cloud-init/QEMU scripts | SSH на обе Ubuntu, hostname/OS/kernel/cloud-init, ресурсы; локальная контейнерная эмуляция отличается от облачной ВМ |
| 2 Git | private repo, feature/develop/main, PR 1 | clone private repo с ВМ, PR merge и история; release после тестов |
| 3 Docker | API/web/PostgreSQL Dockerfiles, `examples/Dockerfile.multistage` | Повторная сборка текущего commit, размеры образов, C/scratch пример и его вывод |
| 4 Compose | `infra/course/compose.yaml`, `accept-compose.mjs` | Свежие HTTP и health results, новый container ID БД и та же SQL запись после пересоздания |
| 5 CI | `.github/workflows/course.yml`, `verify.mjs` | Рабочий runner, RSpec/RuboCop и зелёный pipeline; сейчас jobs не запускаются из-за GitHub billing |
| 6 Registry | Ansible TLS Registry, GitVerse publisher, VERSION | TLS push с VM1, pull/run с VM2 и совпадающий digest; публикация в GitVerse с ВМ |
| 7 Kubernetes | k3d + Helm + gateway + DB + Ingress | Deployment readiness, Services, HTTPS Ingress, реальный прикладной сценарий |
| 8 Config/CD | ConfigMap/Secrets, migration Job, SQL grants, image pull Secret | Успешные migration/rollout по реальным digest refs и deploy stage pipeline |
| 9 Метрики | Prometheus/Grafana/Alertmanager, node exporter | Targets UP, API и node metrics, dashboard, firing alert и восстановление API |
| 10 Логи | Loki, collector всех API replicas | Уникальный request marker найден через LogQL; принятые записи в JSON evidence |
| 11 Terraform | QEMU module + namespace module | plan без изменений после apply, управляемое удаление только учебных ресурсов; согласование локального вместо облачного варианта |
| Ansible 1–12 | inventory, Docker role, lessons/prompt/registry playbooks | ping/facts, role locally on guest, второй запуск changed=0, vars precedence, invalid input, loops и tags |

## Доказательства и порядок

1. После восстановления среды выполнить приложение и Compose acceptance. Сохранить
   `compose.json` и `compose-volume.json`. Проверить вход и создание проекта в браузере.
2. Остановить только учебное приложение с сохранением volumes; пройти ВМ, Git, Ansible
   и Registry. Записать реальные результаты без токенов и приватных ключей.
3. Остановить учебные ВМ; выполнить Kubernetes на доступном Docker-host или отдельной
   Linux машине. Последовательно собрать deployment, monitoring и acceptance evidence.
4. Получить зелёный CI на доступном runner. Сохранить URL и artifacts. Только после
   успешных проверок завершить Gitflow и `v0.1.0`.
5. Обновить REPORT по evidence; заполнить ФИО и группу, добавить screenshots
   приложения, dashboard и LogQL. Не подменять реальные прогоны примером вывода.

На текущем ПК Docker/WSL не перезапускается: последнее разрешение пользователя —
работать только с файлами и GitHub. Платные cloud/runner ресурсы не создаются.
До изменения этих условий можно обновлять исходники и проходить `course:verify`.

## Что уточнить у преподавателя

- Точную дату и способ отправки общего отчёта; в переписке указан конец семестра.
- Зачёт или письменный экзамен, и пересчёт баллов 75 → 60 в РПД.
- Допустимость GitHub Actions вместо указанного GitLab CI, k3d для демонстрации
  Kubernetes вместо k3s на отдельной ВМ, локального Terraform вместо облака.

Пункт pull/run GitVerse на второй машине в сообщении 8 октября дополнительный.
Удалённая проверка собственного Registry из сообщения 24 сентября обязательна.

## Как практики Docker связаны с проектом

| Документ | Собственный аналог |
|---|---|
| Загрузка образа и создание контейнера | Image build/inspect и запуск компонентов своего Compose |
| Взаимодействие с контейнером | `compose exec -T db psql`, exec проверка API, stdout/stderr |
| Контейнер с веб-приложением | Next.js frontend и Rails API Dockerfiles |
| Multi-stage | Stage dependencies/build/runtime, отдельный C → scratch пример |
| Bridge | Пользовательская Compose bridge-сеть; DNS `db`, `api`, `web`, `gateway` |
| Volume | Именованные database/private_files, acceptance с пересозданием `db` |
| Docker Registry | TLS + htpasswd Registry VM2; клиент VM1 и отдельные Docker daemons |

Примеры адаптированы к приложению пользователя. Номера DOCX практик Ansible
не являются номерами одиннадцати лабораторных РПД. Дополнительный Apache из
`web_server.rar` не входит в обязательную роль установки Docker.
