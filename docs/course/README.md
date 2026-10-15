# Учебный проект ИТМО

Соловьев Егор Юрьевич, группа 4206. Отдельная приватная копия MESH.

- [Новое задание от 15 октября: Kubernetes на двух ВМ](KUBERNETES-TWO-VM.md) — файлы подготовлены, запуск отложен; выполнение пока не подтверждено.
- [Общий отчёт](REPORT.md).
- [Запуск и демонстрация](RUNBOOK.md).
- [Что проверить перед сдачей](CHECKLIST.md).
- [Короткий план защиты](DEFENSE.md).
- [PDF для печати](../../output/pdf/ITMO-build-deploy-report.pdf).
- [Пересборка PDF](tools/README.md).
- [Фактические evidence](evidence).

Проверены приложение, контейнеризация, ВМ, Ansible, Registry/GitVerse,
Kubernetes, метрики, алерт и логи. Реальные GitHub Actions и GitLab CI прошли
полную цепочку до Kubernetes/monitoring. Статусы: evidence/github.json и
evidence/gitlab.json; результаты отдельных прогонов: evidence/ci.
Cloud VM configuration написана и прошла init/validate; облачные ресурсы не создавались.

Эти успешные проверки и общий PDF относятся к состоянию 9 октября.
Новый двухмашинный кластер ещё не запускался; старый один узел k3d
не считается выполнением задания от 15 октября.
