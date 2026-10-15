# Проверка перед итоговой сдачей

Студент: Соловьев Егор Юрьевич. Группа: 4206. Обновлено 15 октября 2026.

**Новое требование от 15 октября пока не закрыто:** Kubernetes на двух машинах.
Подготовлены файлы и проверенные загрузки; запуск и приёмка отложены пользователем.
[Инструкция](KUBERNETES-TWO-VM.md). Старый k3d с одним узлом этого не заменяет.

| Блок | Фактически выполнено | Что учесть при сдаче |
|---|---|---|
| Новое задание 15 октября: две машины K8s | Только подготовка файлов и статические проверки, установка ещё не выполнялась | Запустить две ВМ, установить K3s и получить свежую успешную приёмку |
| ВМ и Git | Ubuntu SSH, clone private repo, ветки, merge PR № 1 и № 2, main | Для показа Registry заранее запустить QEMU/TCG VM1 и VM2 |
| Docker и Compose | Production builds, C/scratch, семь сервисов, SQL marker пережил пересоздание БД | Показать Dockerfile и объяснить cache/volume |
| Тесты | 129 RSpec, RuboCop 237 файлов, 49 static checks, два Playwright сценария | Linux flock также прошёл в CI |
| GitLab CI | Реальные verify, backend, Ansible, images и deploy; private Registry | Показать success pipeline и SHA опубликованных образов |
| Ansible | Local role VM1/VM2, idempotence, vars/loops/conditions/tags и отрицательная проверка | Объяснить role, inventory и приоритеты vars |
| Registry GitVerse | TLS push VM1, pull/run VM2, одинаковый digest; API/web published | Токен не показывать; срок до 6 января 2027 |
| Kubernetes | Helm readiness, миграции, HTTPS, проект и сессия после замены API pod | Один узел; реальная промышленная HA не заявляется |
| Config Secrets CD | Самостоятельные Secrets, least-privilege DB; GitHub и GitLab deploy | Success и свежие JSON находятся в evidence/ci |
| Мониторинг и логи | UP targets, 6 панелей, Loki marker, firing/active alert и восстановление | Внешняя отправка уведомлений не настроена |
| Terraform | Namespace apply/plan; lifecycle пустого namespace; cloud VM configuration init/validate | Облачные ресурсы не создавались |
| Отчёт | REPORT.md, итоговый PDF, ФИО/группа, свежие evidence и план защиты | Репозиторий private; доступ для преподавателя согласовать перед сдачей |

## Отличия от буквальной РПД

GitLab CI и его Registry проверены реальным server pipeline; GitHub Actions
также проверен. Кластер — локальный single-node K3s через k3d в Ubuntu/WSL,
промышленная HA не заявляется. В лабораторной 1 РПД допускается Ubuntu ВМ;
в лабораторной 11 явно требуется написать конфигурацию для облачной ВМ —
она готова и прошла init/validate. Облачный apply не выполнялся. Если его
дополнительно потребуют на защите, нужен отдельный аккаунт и бюджет.

## Уточнения преподавателю

Точная дата и email для сдачи; зачёт или письменный экзамен; пересчёт баллов
75 к 60; допустимость локального k3d и необходимость облачного запуска сверх
написания конфигурации из лабораторной 11.
Дедлайн по доступным материалам — конец семестра без календарной даты.

При показе пройти цепочку «коммит → тесты → образы → deploy → мониторинг».
Показать успешный URL CI, project read после замены pod, Grafana/LogQL,
второй Ansible changed=0 и Terraform plan exit 0. Не демонстрировать содержимое
Secrets, приватные ключи или токены. Отправка отчёта преподавателю не выполнялась.
