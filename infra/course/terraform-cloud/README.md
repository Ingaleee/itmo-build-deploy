# Облачная конфигурация Terraform

Дополнение для буквального облачного варианта РПД: отдельная Ubuntu VM,
сеть, subnet и security group с SSH только из заданного CIDR.
По умолчанию `enabled=false`; облачные ресурсы не создавались.

Аутентификация: `YC_TOKEN` или `YC_SERVICE_ACCOUNT_KEY_FILE` вне Git.
Параметры `folder_id`, `ssh_public_key`, `ssh_cidr` и `enabled` задаются
в игнорируемом `runtime.auto.tfvars`. Публичный IP и VM могут тарифицироваться.
Проверить plan и стоимость до включения; автоматический pipeline этого модуля нет.

После отдельного разрешения на облачный запуск: init, plan, apply сохранённого
плана, SSH, Ansible Docker role, повторный plan, затем destroy только этой
конфигурации. Не переносить local VM state в cloud module.

Основа: [официальный пример создания Linux VM](https://yandex.cloud/en/docs/compute/operations/vm-create/create-linux-vm)
и [настройка Terraform](https://yandex.cloud/en/docs/terraform/quickstart).
