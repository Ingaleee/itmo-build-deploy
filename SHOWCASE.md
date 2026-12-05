# Build & Deploy · Технический паспорт

| Параметр               | Реализация                                                                        |
| ---------------------- | --------------------------------------------------------------------------------- |
| Объект автоматизации   | Контейнерное приложение: frontend, API, PostgreSQL и фоновые процессы             |
| Целевая среда          | Две Ubuntu 24.04.5 ВМ, KVM/QEMU, K3s server/agent                                 |
| Infrastructure as Code | Terraform, закреплённый Docker provider, отдельный state                          |
| Конфигурация Linux     | Ansible: Docker Engine, Compose plugin, NFS и Registry                            |
| Сборка                 | Multi-stage Dockerfiles, lockfiles, verification и non-root runtime               |
| Локальная интеграция   | Compose, bridge DNS, health checks, persistent volumes                            |
| Хранение образов       | Private GitLab Registry; отдельные сценарии TLS Registry и GitVerse               |
| CI                     | GitHub Actions и GitLab CI, отдельная Ubuntu с rootless Docker                    |
| CD                     | Один владелец deploy — GitHub Actions, image digest, migration Job, Helm rollout  |
| Данные                 | PostgreSQL persistent volume, общие файлы NFS ReadWriteMany                       |
| Наблюдаемость          | Prometheus, node-exporter, kube-state-metrics, Grafana, Loki, Alertmanager        |
| Доступ                 | Loopback management ports, SSH host keys, Kubernetes Secrets, RBAC, NetworkPolicy |
| Выпуск                 | 0.2.3 / d1a9d613, два успешных CI и 24 протокола                                  |

## Распределение обязанностей

Terraform создаёт инфраструктурные ресурсы. Ansible конфигурирует Linux-гостей.
Dockerfiles формируют артефакты; Registry хранит их идентичность. Helm и
Kubernetes управляют workloads. CI координирует порядок действий и блокирует
переход при ошибках. Приёмка устанавливает, что работающий контур соответствует
ожидаемым версии, данным и эксплуатационным свойствам.

## Подтверждения

- [GitHub: полный build/deploy/acceptance](https://github.com/Ingaleee/itmo-build-deploy/actions/runs/47430602301)
- [GitLab: verify/test/images](https://gitlab.com/Ingaleee/itmo-build-deploy/-/pipelines/3155601002)
- [Архив протоколов](docs/engineering/release-evidence.json)
- [Архитектура и решения](docs/engineering/SYSTEM.md)
- [Команды и диагностика](docs/course/RUNBOOK.md)

## Эксплуатационные границы

Результаты описывают локальный интеграционный контур. Один control-plane,
один PostgreSQL и один NFS server не обеспечивают высокую доступность всей
системы. Сборочная WSL и две ВМ работают последовательно; остановка гостей
сохраняет диски. Доказательства конкретного выпуска отделены от текущего
состояния включения ресурсов.
