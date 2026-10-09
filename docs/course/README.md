# Учебный проект ИТМО

Соловьев Егор Юрьевич, группа 4206. Отдельная приватная копия MESH.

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
