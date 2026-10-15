# Технологии сборки и развёртывания ПО

Приватная учебная копия MESH для ИТМО. Студент: Соловьев Егор Юрьевич, группа 4206.
Исходный `Ingaleee/MESH-showcase` не изменяется. PR № 1 слит в develop,
PR № 2 — в main.

**Обновление 15 октября:** получено новое задание «K8S на кластере из 2-х машин».
Для двух Ubuntu ВМ подготовлены конфигурации, установщик и проверка сети;
по просьбе владельца запуск отложен. **Этот новый пункт ещё не выполнен.**
[План и команды запуска](docs/course/KUBERNETES-TWO-VM.md).
Отчёт/PDF и выпуск v0.1.0 отражают проверки от 9 октября с одним узлом k3d.

[Отчёт](docs/course/REPORT.md) · [Запуск и демонстрация](docs/course/RUNBOOK.md) ·
[Проверка перед сдачей](docs/course/CHECKLIST.md) ·
[План защиты](docs/course/DEFENSE.md) · [PDF](output/pdf/ITMO-build-deploy-report.pdf).

Реально проверены Docker/Compose и сохранность данных, 129 backend tests,
RuboCop, два браузерных сценария, Ubuntu ВМ, локальный Ansible с changed=0,
TLS Registry и GitVerse между двумя ВМ, Kubernetes HTTPS и проект после замены pod,
Prometheus/Grafana/Loki, срабатывание и восстановление алерта, Terraform namespace.
Точный CI status и source revisions: `docs/course/evidence`.

```powershell
pwsh -NoProfile -File scripts/course/run.ps1
```

Compose приложение: http://localhost:3400. Kubernetes: https://itmo-build-deploy.localhost:3443.
Крупные окружения запускать последовательно по RUNBOOK.
Для проверки файлов: `npm run course:verify`.

GitHub Actions и GitLab CI реально выполняют проверки на отдельной Ubuntu WSL
с собственным Docker. [GitLab проект](https://gitlab.com/Ingaleee/itmo-build-deploy)
и его Registry приватные; instance runners выключены, project runner принимает
только protected refs. Статусы и ссылки на успешные прогоны: `evidence/github.json`
и `evidence/gitlab.json` внутри `docs/course`; отдельные результаты — `evidence/ci`.
Конфигурация облачной ВМ для лабораторной 11 написана и прошла init/validate.
Платное облако не создавалось; локальный Terraform прошёл apply/plan/destroy.
Общий отчёт сдаётся к концу семестра; точной даты в присланных материалах нет.

Новые доказательства: `docs/course/evidence`. Исторические `docs/evidence`
сохранены вместе с исходниками; они не подтверждают прогоны учебной копии.
[Исходный README](docs/course/UPSTREAM_README.md).
Не публиковать `.env.course`, `.cache`, VM disks, токены, ключи и Terraform state.
GitHub private; публичные GitVerse packages разрешены владельцем.
