import { readFile, writeFile, access } from "node:fs/promises";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { requireCourseRoot, sourceInfo } from "./common.mjs";
await requireCourseRoot();
const handbook = JSON.parse(await readFile("docs/engineering/handbook.json", "utf8"));
const ids = handbook.sections.map((s) => s.id);
assert.equal(new Set(ids).size, ids.length);
for (const reference of handbook.references || []) assert.ok(reference.url.startsWith("https://"));
const records = [
  [
    "shared-storage-acceptance",
    "Общий файл между машинами",
    "cluster",
    "Два NFS-клиента проверяют запись и чтение в обе стороны под UID/GID приложения и отказ root в записи",
  ],
  [
    "compact-queue-acceptance",
    "Обработка четырёх очередей",
    "delivery",
    "Отложенные задания прошли dispatcher и настоящий async worker; результат каждого потребителя проверен по файлу",
  ],
  [
    "compact-profile",
    "Компактный бюджет памяти",
    "delivery",
    "Две ВМ по 2 GiB; штатный async supervisor очереди, отдельная проверка библиотеки и ожидающая runtime-приёмка",
  ],
  [
    "runtime-preflight",
    "Ресурсы текущего стенда",
    "delivery",
    "Свободный диск и память перед сборкой и запуском двух машин; блокировка не является дефектом приложения",
  ],
  [
    "application-source-provenance",
    "Связь приложения с проверенной ревизией",
    "delivery",
    "Сопоставление текущих исходников с исторической проверкой; новая версия требует собственной приёмки",
  ],
  [
    "ci-isolation",
    "Изоляция текущего runner",
    "delivery",
    "Проверка фактического endpoint; запуск блокируется, если он ведёт в движок рабочей станции",
  ],
  [
    "database-restore",
    "Логическое восстановление БД",
    "reliability",
    "Полный dump приложения восстановлен в отдельную БД; схема, проекты, marker и очистка сверены",
  ],
  [
    "documentation-ui",
    "Интерактивное руководство",
    "delivery",
    "Поиск, схемы, точное копирование команд, фильтры результатов, галерея, мобильная версия и WCAG A/AA",
  ],
  [
    "backend",
    "Backend и стиль кода",
    "application",
    "RSpec и RuboCop в собранном verification-образе",
  ],
  [
    "playwright",
    "Пользовательские сценарии",
    "application",
    "Бриф, предложение, материалы и сохранение проекта",
  ],
  [
    "compose-volume",
    "Сохранность данных Compose",
    "application",
    "Пересоздание контейнера PostgreSQL и повторное чтение SQL marker",
  ],
  [
    "kubernetes-application",
    "Приёмка MESH в Kubernetes",
    "application",
    "HTTPS, сессия и проект после замены pod API; одноузловой k3d",
  ],
  [
    "registry",
    "TLS Registry и GitVerse",
    "delivery",
    "VM1 публикует, независимая VM2 получает и исполняет тот же digest",
  ],
  [
    "ansible-local",
    "Идемпотентность конфигурации",
    "delivery",
    "Применение роли внутри Ubuntu, повторный changed=0 и отрицательные проверки",
  ],
  [
    "github",
    "GitHub Actions",
    "delivery",
    "Статусы отдельных jobs и полного workflow с точной ревизией; неполный прогон не считается поставкой",
  ],
  [
    "gitlab",
    "GitLab CI и Registry",
    "delivery",
    "Проверки и Registry в отдельном private проекте; исторический k3d deploy имеет свою ревизию",
  ],
  [
    "kubernetes-two-vm",
    "Независимые машины и сеть",
    "cluster",
    "Два Ready узла, разные guest identities, межузловой HTTP, Service DNS и NodePort",
  ],
  [
    "kubernetes-practice-images",
    "Происхождение образов",
    "cluster",
    "Полнота слоёв и unpacked snapshots для закреплённых digest",
  ],
  [
    "kubernetes-node-metrics",
    "Метрики обеих Ubuntu ВМ",
    "cluster",
    "Свежие CPU/RAM samples; гостевые метрики, а не физическая Windows",
  ],
  [
    "kubernetes-dashboard",
    "Dashboard и metrics-scraper",
    "cluster",
    "Готовность workloads и краткоживущий токен; браузер проверяется отдельно",
  ],
  [
    "kubernetes-dashboard-ui",
    "Вход и данные в Dashboard",
    "cluster",
    "Реальный вход в отдельном браузере, два узла и nginx ReplicaSet",
  ],
  [
    "kubernetes-replicaset",
    "Восстановление и масштабирование",
    "cluster",
    "Три Ready → удаление → новый UID → пять Ready и HTTP каждой реплики",
  ],
  [
    "kubernetes-observability-acceptance",
    "Контролируемый отказ API",
    "reliability",
    "Targets UP, firing/active alert и восстановление; окружение k3d",
  ],
  [
    "kubernetes-logs",
    "Доставка и поиск логов",
    "reliability",
    "Уникальный marker найден в Loki, данные только выделенного namespace",
  ],
  [
    "terraform-lifecycle",
    "Жизненный цикл инфраструктуры",
    "delivery",
    "Apply, повторный plan без изменений и destroy отдельного пустого namespace",
  ],
  [
    "terraform-cloud-validation",
    "Конфигурация облачной ВМ",
    "delivery",
    "Init/validate без создания облачных ресурсов",
  ],
  [
    "terraform-two-vm",
    "Окружение двух ВМ через Terraform",
    "delivery",
    "Создание сети и двух launchers с сохранением дисков, повторный plan без изменений",
  ],
  [
    "ansible-storage",
    "Общее хранилище двух узлов",
    "delivery",
    "Применение NFS-конфигурации и повторная идемпотентная настройка",
  ],
  [
    "kubernetes-two-vm-application",
    "MESH на двух машинах",
    "cluster",
    "HTTP-версия сборки, две API replica на разных узлах, сохранность проекта и общего файла",
  ],
  [
    "kubernetes-two-vm-observability-acceptance",
    "Наблюдаемость двух машин",
    "cluster",
    "CPU, RAM и диск каждого узла, состояние Kubernetes, логи, алерт и восстановление",
  ],
  [
    "static",
    "Проверки исходников",
    "delivery",
    "Контракт, TypeScript, regression tests, Helm, actionlint и Terraform validate",
  ],
];
const evidence = [];
for (const [id, title, group, summary] of records) {
  let data = null;
  try {
    data = JSON.parse(await readFile(`docs/course/evidence/${id}.json`, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  evidence.push({ id, title, group, summary, data, path: `../course/evidence/${id}.json` });
}
const screenshots = [];
for (const [file, title, caption] of [
  [
    "kubernetes-project.png",
    "Пользовательский результат",
    "MESH через HTTPS в одноузловом k3d. Проект сохранён и доступен после замены API pod.",
  ],
  [
    "grafana-dashboard.png",
    "Метрики и логи",
    "Grafana для окружения приложения. Работоспособность алерта и Loki подтверждена отдельными сценариями отказа и marker.",
  ],
  [
    "gitlab-success.png",
    "Поставка через CI",
    "GitLab pipeline на ревизии, указанной в evidence: проверки, сборка образов и deploy.",
  ],
  [
    "dashboard-two-nodes.png",
    "Две независимые машины",
    "Nodes в Kubernetes Dashboard после входа. Оба узла работают в самостоятельных Ubuntu ВМ.",
  ],
  [
    "dashboard-replicaset-five.png",
    "Пять реплик после восстановления",
    "ReplicaSet после удаления pod с новым UID замены и масштабирования до пяти. HTTP каждой реплики проверен отдельно.",
  ],
]) {
  if (
    await access(`docs/course/screenshots/${file}`).then(
      () => true,
      () => false,
    )
  )
    screenshots.push({ file, title, caption, path: `../course/screenshots/${file}` });
}
const dataset = {
  handbook,
  evidence,
  screenshots,
  generated_at: new Date().toISOString(),
  source: sourceInfo(),
};
await writeFile(
  "docs/engineering/data.js",
  "window.MESH_DOCS = " + JSON.stringify(dataset, null, 2).replaceAll("<", "\\u003c") + ";\n",
);
const report = [
  "# MESH: архитектура, поставка и эксплуатация",
  "",
  "Студент: **Соловьев Егор Юрьевич**. Группа: **4206**.",
  "Проект: MESH / Ingaleee/itmo-build-deploy.",
  "Дата обновления: 1 декабря 2026 года. Версия приложения: 0.2.0.",
  "",
  handbook.subtitle,
  "",
  "Интерактивная версия: [Инженерное руководство](../engineering/index.html). Подробные операционные процедуры: [RUNBOOK](RUNBOOK.md). Этот документ генерируется из docs/engineering/handbook.json; результаты проверок подставляются из evidence без изменения их дат и ревизий.",
  "",
];
for (const section of handbook.sections) {
  report.push(`## ${section.label}: ${section.title}`, "", section.lead, "");
  for (const block of section.blocks || []) report.push(`### ${block.title}`, "", block.text, "");
  if (section.table)
    for (const row of section.table.rows)
      report.push(
        `**${row[0]}.** ` +
          row
            .slice(1)
            .map((value, i) => `${section.table.columns[i + 1]}: ${value}`)
            .join(". ") +
          ".",
        "",
      );
  for (const decision of section.decisions || [])
    report.push(
      `### ${decision.id}: ${decision.title}`,
      "",
      `Решение: ${decision.decision}`,
      "",
      `Основание: ${decision.reason}`,
      "",
      `Последствия: ${decision.tradeoff}`,
      "",
    );
  for (const command of section.commands || [])
    report.push(
      `### ${command.title}`,
      "",
      "```powershell",
      command.code,
      "```",
      "",
      command.effect,
      "",
    );
}
report.push(
  "## Проверки и происхождение результатов",
  "",
  "Результаты описывают конкретный прогон, а не непрерывный мониторинг. CI подтверждает только указанную ревизию. Последующие инфраструктурные изменения имеют собственные локальные проверки и runtime evidence. Полный MESH проверен в k3d; приёмка двух Ubuntu ВМ проверяет другой контур. Исторический выпуск v0.1.0 не перезаписывается.",
  "",
);
for (const item of evidence) {
  report.push(`### ${item.title}`, "", item.summary + ".", "");
  if (item.data)
    report.push(
      `Зафиксировано: ${item.data.checked_at || "смотреть JSON"}. Ревизия: ${item.data.revision || item.data.pipelines?.[0]?.sha || "указана внутри результата"}. Файл: evidence/${item.id}.json.`,
      "",
    );
  else
    report.push(
      "Успешный результат пока не зафиксирован; готовность этого пункта не заявляется.",
      "",
    );
  if (item.data?.scope) report.push("Граница результата: " + item.data.scope, "");
  if (item.data?.status === "changed")
    report.push(
      "Текущие исходники изменены; историческая проверка не подтверждает новую версию.",
      "",
    );
  if (item.data?.status === "blocked")
    report.push(
      "Статус: запуск заблокирован. " +
        (item.data.blocked_reason ||
          "Причина и требуемые условия продолжения указаны в исходном JSON; этот результат не подтверждает успешную поставку."),
      "",
    );
}
report.push("## Спецификации и исходные материалы", "");
for (const reference of handbook.references || [])
  report.push(`[${reference.title}](${reference.url}).`, "");
await writeFile("docs/course/REPORT.md", report.join("\n").trimEnd() + "\n");
const hash = createHash("sha256")
  .update(await readFile("docs/engineering/handbook.json"))
  .digest("hex");
console.log(
  JSON.stringify({
    sections: ids.length,
    evidence: evidence.length,
    recorded: evidence.filter((e) => e.data).length,
    screenshots: screenshots.length,
    handbook_sha256: hash,
  }),
);
