# Задание от 15 октября: Kubernetes на двух машинах

Соловьев Егор Юрьевич, группа 4206. Состояние на 15 октября 2026.

Формулировка преподавателя на присланном снимке переписки:
«Установка K8S на кластере из 2-х машин».

**Сейчас подготовлены файлы и проверены загрузки. ВМ не запускались,
K3s на них ещё не установлен, результат `2 Ready` не получен.**
Пользователь выбрал подготовку файлов с запуском позже из-за нехватки памяти.
Предыдущий успешный k3d с одним узлом не закрывает новое требование.
Общий PDF и выпуск v0.1.0 фиксируют результаты от 9 октября;
доказательством выполнения этого нового задания они не являются.

## Что будет развёрнуто

Используются две ранее подготовленные полные Ubuntu QEMU ВМ с отдельными
дисками и ядрами. Новые Ubuntu или платный сервер покупать не требуется.

| Машина | Роль | Адрес внутри кластера | SSH с Windows | RAM по умолчанию |
|---|---|---|---|---|
| itmo-build-deploy-vm1 | K3s server / control-plane | 172.29.240.11 | student@127.0.0.1:3421 | 2048 MiB |
| itmo-build-deploy-vm2 | K3s agent / worker | 172.29.240.12 | student@127.0.0.1:3422 | 1024 MiB |

Один управляющий и один рабочий узел образуют двухузловой кластер;
отказоустойчивость управляющего узла здесь не заявляется.
K3s - дистрибутив Kubernetes, установленный как systemd service непосредственно
в каждой Ubuntu. Два контейнера k3d вместо двух машин не используются.

Вторая NIC `course0` соединяет ВМ через QEMU socket на Windows loopback:3469.
Эта Ethernet-сеть не добавляет маршруты или TAP-интерфейсы Windows.
Основная NAT NIC сохраняет SSH и интернет. API 6443, Flannel UDP 8472 и kubelet
10250 доступны между гостями по отдельной сети.

С Windows доступны только loopback порты:

- `https://127.0.0.1:3464`: Kubernetes API с отдельным kubeconfig.
- `http://127.0.0.1:3460`: маленькое проверочное HTTP-приложение через NodePort.
- `127.0.0.1:3469`: внутренняя Ethernet-связь двух QEMU процессов.

Проверочное приложение возвращает имя узла. Это проверка установки и сети;
полный MESH на этом новом кластере пока не развёртывался. Его прежние успешные
проверки в k3d сохранены отдельно и не приписываются двум ВМ.

## Что уже подготовлено

Конфигурации: `infra/course/kubernetes-two-vm/server.yaml`, `worker.yaml`.
`artifacts.lock.json` фиксирует K3s v1.35.5+k3s1, SHA-256 бинарника и airgap
архива, commit/SHA-256 официального установщика и digest BusyBox linux/amd64.
Версия совпадает с версией ранее проверенного учебного k3d.

`Prepare` сохраняет бинарник и архив в игнорируемой `.cache`, проверяя размер
и SHA-256. Он не вызывает Docker, SSH или запуск ВМ. Фактические контрольные
суммы загрузок: `evidence/kubernetes-two-vm-preparation.json`.
52 проверки файлов проекта, включая девять новых unit tests приёмки,
прошли: `evidence/kubernetes-two-vm-file-validation.json`.
Дополнительный разбор PowerShell/shell и SHA-256 подготовленных исходников:
`evidence/kubernetes-two-vm-script-validation.json`.
Статические проверки и тесты не доказывают работоспособность будущего кластера.

## Как запустить позже

Команды выполняются из корня `itmo-build-deploy` в PowerShell 7.
Нужны уже созданные диски VM1/VM2, `.cache/tools/qemu`, SSH key и known_hosts,
описанные в [RUNBOOK.md](RUNBOOK.md). Другие проекты не останавливаются.

Сначала самостоятельно освободить не менее **3840 MiB (3,75 GiB)** памяти
Windows: 2 GiB server + 1 GiB worker + 768 MiB запаса. `Start` проверяет память
до запуска. Для полного MESH потребовался бы больший бюджет, чем для этой
проверки установки. Свободное место нужно также для распакованных образов.

```powershell
# Только файлы; этот шаг уже выполнен, повторный проверяет кэш:
pwsh -NoProfile -File scripts/course/two-vm-kubernetes.ps1 -Action Prepare

# Запускает две ВМ в TCG и добавляет выделенную сеть:
pwsh -NoProfile -File scripts/course/two-vm-kubernetes.ps1 -Action Start

# Ждёт SSH/cloud-init, устанавливает server/agent и выполняет приёмку:
pwsh -NoProfile -File scripts/course/two-vm-kubernetes.ps1 -Action Install

# Повторная проверка установленного кластера без переустановки:
pwsh -NoProfile -File scripts/course/two-vm-kubernetes.ps1 -Action Verify
```

Используется TCG: режим WHPX на данном ПК ранее давал kernel panic.
Загрузка и распаковка под программной эмуляцией могут занять десятки минут.
Начинать показ следует заранее. Если ВМ уже работают без cluster NIC,
завершить их штатно через `native-vm.ps1 -Action Stop`, затем выполнить `Start`.
Не открывать один диск одновременно native QEMU и Docker launcher.

Установщик ограничен hostname `itmo-build-deploy-vm1/vm2` и QEMU virtualization.
Он не выключает firewall и swap автоматически: при обнаружении таких настроек
останавливается с объяснением. При собственном guest firewall разрешить на
`course0` 6443/TCP к VM1, 8472/UDP и 10250/TCP между двумя адресами, а также
pod/service CIDR; следовать официальным требованиям K3s.

Agent secret генерируется отдельно от server token. Полный agent join token
передаётся по SSH stdin; файл и kubeconfig имеют mode 0600 и не публикуются.
Общий kubeconfig пользователя и старый k3d context не меняются.

## Как принимается результат

Успех записывается в `evidence/kubernetes-two-vm.json` только после всех проверок:

1. Ровно два узла `Ready` с ожидаемыми ролями, адресами и версией K3s.
2. SSH подтверждает две QEMU Ubuntu с разными boot ID, machine ID и DMI UUID;
   эти идентификаторы совпадают с Kubernetes NodeInfo.
3. DaemonSet создаёт ровно по одному готовому pod на каждой машине.
4. Pod с VM1 читает HTTP-ответ pod на VM2 и наоборот через Flannel.
5. В обоих pod работает Kubernetes Service DNS и обращение через ClusterIP.
6. HTTP-проверка с Windows проходит через `127.0.0.1:3460` и NodePort.

Пока такого JSON с успешной проверкой нет, задание не отмечается выполненным.
Тесты проверяющего кода специально отвергают один узел, `NotReady`, общие
идентификаторы гостя и попытку выдать контейнеры за отдельные ВМ.

Для показа после установки:

```powershell
$courseKube='.cache/course/kubernetes-two-vm/kubeconfig.local'
.cache/tools/kubectl/kubectl.exe --kubeconfig $courseKube --context itmo-build-deploy-two-vm get nodes -o wide
.cache/tools/kubectl/kubectl.exe --kubeconfig $courseKube --context itmo-build-deploy-two-vm -n itmo-build-deploy-two-vm get pods -o wide
```

Штатная остановка сохраняет оба диска и состояние Kubernetes:

```powershell
pwsh -NoProfile -File scripts/course/two-vm-kubernetes.ps1 -Action Stop
```

## Официальные источники

- [K3s: установка server и присоединение agent](https://docs.k3s.io/quick-start).
- [Требования к памяти и сетевым портам](https://docs.k3s.io/installation/requirements).
- [Установка с подготовленными бинарником и архивом образов](https://docs.k3s.io/installation/airgap).
- [Типы и формат join tokens](https://docs.k3s.io/cli/token).
- [Зафиксированный выпуск K3s](https://github.com/k3s-io/k3s/releases/tag/v1.35.5%2Bk3s1).
- [QEMU: сеть между независимыми гостями](https://www.qemu.org/docs/master/system/devices/net.html#connecting-emulated-networks-between-qemu-instances).
