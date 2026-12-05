# DevOps Engineering · Документация

| Задача                                        | Материал                                                                                                                                   |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Понять всю цепочку автоматизации              | [Обзор](../README.md), [технический паспорт](../SHOWCASE.md)                                                                               |
| Изучить инфраструктуру, контейнеры и поставку | [Интерактивное руководство](engineering/index.html), [текстовая версия](engineering/SYSTEM.md)                                             |
| Запустить, обновить или остановить среду      | [Runbook](course/RUNBOOK.md)                                                                                                               |
| Сопоставить код, артефакты и runtime          | [Протоколы 0.2.3](engineering/release-evidence.json), [приватный релиз](https://github.com/Ingaleee/itmo-build-deploy/releases/tag/v0.2.3) |
| Посмотреть инфраструктурные экраны            | [Галерея](engineering/index.html#gallery)                                                                                                  |

## Предмет документации

Инфраструктура двух Linux-гостей, Terraform, Ansible, Docker/Compose, Registry,
GitHub Actions, GitLab CI, Kubernetes/Helm, хранение данных, секреты, метрики,
журналы, алерты и восстановление. Приложение используется как нагрузка для
проверки сборки и поставки; его продуктовые функции не входят в это руководство.

## Источники и воспроизведение

Описание хранится в engineering/handbook.json. Генератор формирует автономный
интерфейс и SYSTEM.md из одного источника. Протоколы выпуска 0.2.3 закреплены
за ревизией d1a9d613; изменение документации не создаёт нового runtime-результата.

```powershell
node scripts/course/build-docs.mjs
node scripts/course/serve-docs.mjs
node scripts/course/check-docs.cjs
```

Основные пути конфигурации: infra/course, infra/helm/mesh, infra/ansible,
.github/workflows/course.yml и .gitlab-ci.yml. Старые исследования исходного
приложения сохраняют собственное происхождение и не определяют структуру
документации DevOps-контура.
