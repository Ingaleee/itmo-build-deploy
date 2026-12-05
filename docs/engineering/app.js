/* Offline documentation UI. All strings are inserted as text, never HTML. */
(() => {
  "use strict";
  const { handbook, evidence, screenshots, release } = window.MESH_DOCS;
  const $ = (id) => document.getElementById(id);
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const append = (parent, ...children) => {
    parent.append(...children.filter(Boolean));
    return parent;
  };
  const dialog = $("detail");
  function detail(title, nodes) {
    $("detail-title").textContent = title;
    $("detail-body").replaceChildren(...nodes);
    dialog.showModal();
  }
  $("close-detail").onclick = () => dialog.close();
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  let toastTimer;
  function toast(text) {
    $("toast").textContent = text;
    $("toast").classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").classList.remove("visible"), 2200);
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast("Команда скопирована");
    } catch {
      detail("Команда для копирования", [element("pre", "", text)]);
    }
  }
  const pages = [
    ...handbook.sections,
    {
      id: "evidence",
      label: "Проверки",
      eyebrow: "09 / Приёмка",
      title: "Что подтверждено на практике",
      lead: "Каждая проверка имеет окружение, дату и происхождение. Откройте исходный результат: снимок успешного прогона не означает, что среда запущена сейчас.",
    },
    {
      id: "gallery",
      label: "Галерея",
      eyebrow: "10 / Работающая система",
      title: "Результат виден в интерфейсе",
      lead: "Реальные снимки приложения, CI, наблюдаемости и Kubernetes. Каждое изображение относится к названному окружению; техническая приёмка приведена отдельно.",
    },
  ];
  pages.forEach((page, index) => {
    const link = element("a", "nav-link");
    link.href = "#" + page.id;
    link.dataset.page = page.id;
    append(
      link,
      element("span", "num", String(index + 1).padStart(2, "0")),
      element("span", "", page.label),
    );
    $("navigation").append(link);
    const section = element("section", "section");
    section.id = page.id;
    section.setAttribute("aria-labelledby", page.id + "-title");
    const title = element("h1", "", page.title);
    title.id = page.id + "-title";
    append(
      section,
      append(
        element("div", "section-intro"),
        element("p", "eyebrow", page.eyebrow),
        title,
        element("p", "lead", page.lead),
      ),
    );
    if (page.id === "overview") {
      const verifiedNodes =
        evidence.find((e) => e.id === "kubernetes-two-vm")?.data?.nodes?.length || "—";
      const panel = element("div", "release-panel");
      append(
        panel,
        element("span", "release-kicker", "ПРИНЯТЫЙ ВЫПУСК / " + release.version),
        element("h2", "", "Изменение проходит путь до работающего приложения"),
        element(
          "p",
          "",
          "Две Ubuntu ВМ с KVM, поставка по digest и сохранность данных между выпусками. Каждый результат связан с конкретной ревизией.",
        ),
      );
      const actions = element("div", "release-actions");
      for (const [label, url] of [
        ["Релиз " + release.version, release.url],
        ["GitHub CI ↗", release.github],
        ["GitLab CI ↗", release.gitlab],
        ["Протоколы JSON", "release-evidence.json"],
      ]) {
        const link = element("a", "", label);
        link.href = url;
        actions.append(link);
      }
      panel.append(actions);
      section.append(panel);
      const stats = element("div", "stats");
      const backendSummary = evidence
        .find((item) => item.id === "backend")
        ?.data?.checks?.find((check) => check.name === "rspec")?.summary;
      const examples = backendSummary?.match(/(\d+) examples/)?.[1] || "—";
      for (const [number, label] of [
        [verifiedNodes, "Независимые Ubuntu ВМ"],
        [release.protocols, "Протокола принятого выпуска"],
        [examples, "RSpec examples без ошибок"],
        ["SHA-256", "Идентичность артефакта"],
      ])
        append(
          stats,
          append(element("div", "stat"), element("strong", "", number), element("span", "", label)),
        );
      section.append(
        stats,
        element(
          "p",
          "note",
          "Профиль исполнения: две независимые Ubuntu ВМ и выделенная среда сборки. Протоколы связаны с точной ревизией; эксплуатационные границы и восстановление описаны в разделе «Надёжность».",
        ),
      );
    }
    if (page.id === "product") {
      const image = element("img", "product-preview");
      image.src = "../screenshots/home-redesign/first-screen-desktop.png";
      image.alt = "MESH: каталог проектов и авторов, сохранённый продуктовый интерфейс";
      section.append(image);
    }
    if (page.id === "architecture") section.append(makeDiagram());
    if (page.blocks) {
      const blocks = element("div", "blocks");
      page.blocks.forEach((block) =>
        append(
          blocks,
          append(
            element("article", "block"),
            element("h2", "", block.title),
            element("p", "", block.text),
          ),
        ),
      );
      section.append(blocks);
    }
    if (page.table) {
      const table = element("table");
      const head = element("tr");
      page.table.columns.forEach((column) => {
        const th = element("th", "", column);
        th.scope = "col";
        head.append(th);
      });
      append(table, append(element("thead"), head));
      const body = element("tbody");
      page.table.rows.forEach((row) => {
        const tr = element("tr");
        row.forEach((cell) => tr.append(element("td", "", cell)));
        body.append(tr);
      });
      table.append(body);
      section.append(append(element("div", "table-wrap"), table));
    }
    page.commands?.forEach((command) => {
      const card = element("article", "command");
      const button = element("button", "copy", "Копировать");
      button.setAttribute("aria-label", "Копировать: " + command.title);
      button.onclick = () => copy(command.code);
      append(
        card,
        append(element("div", "command-head"), element("h3", "", command.title), button),
        element("pre", "", command.code),
        element("p", "effect", command.effect),
      );
      section.append(card);
    });
    page.decisions?.forEach((item) => {
      const card = element("details", "decision");
      const summary = append(
        element("summary"),
        element("span", "adr-id", item.id),
        element("span", "", item.title),
      );
      const dl = element("dl", "decision-body");
      for (const [label, text] of [
        ["Решение", item.decision],
        ["Основание", item.reason],
        ["Последствия", item.tradeoff],
      ])
        append(dl, element("dt", "", label), element("dd", "", text));
      append(card, summary, dl);
      section.append(card);
    });
    if (page.id === "decisions") {
      section.append(element("h2", "", "Спецификации и исходные материалы"));
      const list = element("ul", "references");
      for (const reference of handbook.references || []) {
        const link = element("a", "", reference.title);
        link.href = reference.url;
        link.target = "_blank";
        link.rel = "noopener";
        list.append(append(element("li"), link));
      }
      section.append(list);
    }
    if (page.id === "evidence") renderEvidence(section);
    if (page.id === "gallery") {
      section.append(
        element(
          "p",
          "gallery-note",
          "Откройте снимок, чтобы рассмотреть детали. Даты и ревизии технических проверок находятся в разделе «Проверки».",
        ),
      );
      const gallery = element("div", "gallery");
      screenshots.forEach((item) => {
        const figure = element("figure", "figure"),
          button = element("button"),
          img = element("img");
        img.src = item.path;
        img.alt = item.title;
        img.loading = "lazy";
        button.setAttribute("aria-label", "Открыть снимок: " + item.title);
        button.onclick = () => {
          const full = element("img");
          full.src = item.path;
          full.alt = item.title;
          detail(item.title, [full, element("p", "", item.caption)]);
        };
        append(
          figure,
          append(button, img),
          append(
            element("figcaption"),
            element("strong", "", item.title),
            element("span", "", item.caption),
          ),
        );
        gallery.append(figure);
      });
      section.append(gallery);
    }
    $("content").append(section);
  });
  function renderEvidence(section) {
    const filters = element("div", "filters"),
      list = element("div", "evidence-list");
    const groups = {
      all: "Все результаты",
      application: "Приложение",
      delivery: "Поставка",
      cluster: "Две ВМ",
      reliability: "Надёжность",
    };
    for (const [key, label] of Object.entries(groups)) {
      const button = element("button", "filter", label);
      button.dataset.group = key;
      button.setAttribute("aria-pressed", String(key === "all"));
      button.onclick = () => {
        for (const sibling of filters.children)
          sibling.setAttribute("aria-pressed", String(sibling === button));
        for (const item of list.children) item.hidden = key !== "all" && item.dataset.group !== key;
      };
      filters.append(button);
    }
    evidence.forEach((item) => {
      const row = element("article", "evidence-item");
      row.dataset.group = item.group;
      const body = element("div");
      append(
        body,
        element(
          "span",
          "status" +
            (item.data && !["blocked", "changed", "prepared"].includes(item.data.status)
              ? ""
              : " pending"),
          item.historical
            ? "Отдельный исторический прогон"
            : item.data?.status === "blocked"
              ? "Запуск заблокирован проверкой"
              : item.data?.status === "prepared"
                ? "Профиль подготовлен; приёмка ожидает"
                : item.data?.status === "changed"
                  ? "Требуется проверка новой версии"
                  : item.data
                    ? "Принятый выпуск " + release.version
                    : "Результат не зафиксирован",
        ),
        element("h3", "", item.title),
        element("p", "", item.summary),
      );
      if (item.data) {
        const revision = item.data.revision || item.data.pipelines?.[0]?.sha || "внутри JSON";
        body.append(
          element(
            "div",
            "evidence-meta",
            `${item.data.checked_at || "Дата в JSON"} · ${revision.slice(0, 12)}`,
          ),
        );
      }
      const button = element("button", "details-button", "Открыть результат");
      button.disabled = !item.data;
      button.onclick = () => {
        const link = element("a", "", "Исходный JSON ↗");
        link.href = item.path;
        link.target = "_blank";
        link.rel = "noopener";
        detail(item.title, [
          element("p", "", item.summary),
          link,
          element("pre", "", JSON.stringify(item.data, null, 2)),
        ]);
      };
      append(row, body, button);
      list.append(row);
    });
    append(section, filters, list);
  }
  function makeDiagram() {
    const wrapper = element("div", "diagram"),
      tabs = element("div", "tabs"),
      body = element("div", "topology");
    const maps = {
      app: {
        label: "Приложение",
        caption:
          "Сплошные линии — основной запрос. Пунктир — фоновые процессы и телеметрия. Выберите компонент для деталей.",
        nodes: [
          [
            "Браузер",
            "Пользовательский путь",
            15,
            140,
            "Клиент не обращается к БД напрямую. Сессия и CSRF проверяются API; Next.js отображает состояние.",
          ],
          [
            "Edge / Ingress",
            "Вход и маршрутизация",
            200,
            140,
            "Caddy в Compose, Ingress в k3d или HTTPS edge на двух узлах направляет запросы в web и API. Внешние порты стендов привязаны к loopback.",
          ],
          [
            "Next.js",
            "Интерфейс",
            405,
            25,
            "Веб-приложение использует типы OpenAPI. Runtime-образ строится отдельно от API.",
          ],
          [
            "Rails API",
            "Контракт и доступ",
            405,
            140,
            "API владеет авторизацией, сессией, CSRF и бизнес-операциями. Состояние и материалы вынесены из процесса.",
          ],
          [
            "Worker / dispatcher",
            "Очередь и outbox",
            405,
            265,
            "Фоновые процессы используют базу очереди и outbox; dispatcher взаимодействует с отдельным gateway-симулятором.",
          ],
          [
            "PostgreSQL",
            "Данные и очередь",
            640,
            140,
            "Основная база, очередь и данные симулятора разделены логически. Migration role владеет схемой; runtime role ограничена операциями с данными.",
          ],
          [
            "Private files",
            "Материалы проекта",
            640,
            265,
            "Отдельный persistent volume. Пересоздание API не должно удалять материалы; backup и размещение хранилища рассматриваются отдельно.",
          ],
          [
            "Observability",
            "Метрики · логи · алерт",
            855,
            140,
            "Prometheus, Grafana, Loki и Alertmanager проверяются HTTP, уникальным marker и контролируемым отказом API.",
          ],
        ],
        edges: [
          [155, 175, 200, 175],
          [350, 160, 405, 60],
          [350, 175, 405, 175],
          [555, 175, 640, 175],
          [480, 210, 480, 265, true],
          [555, 300, 640, 200, true],
          [555, 195, 640, 290],
          [790, 175, 855, 175, true],
        ],
      },
      ci: {
        label: "Поставка",
        caption:
          "Каждый следующий этап использует подтверждённый результат предыдущего. Выберите этап для входов и критериев завершения.",
        nodes: [
          [
            "Коммит",
            "Ревизия исходников",
            15,
            140,
            "Коммит и protected ref определяют источник поставки. Исторический успешный pipeline не подтверждает последующие изменения.",
          ],
          [
            "Verify / tests",
            "Обязательные gates",
            200,
            140,
            "Контракт, TypeScript, границы модулей, regression tests, RSpec, RuboCop и Ansible должны пройти до публикации.",
          ],
          [
            "Build",
            "Runtime images",
            405,
            140,
            "Multi-stage сборка отделяет инструменты компиляции от runtime. Lockfiles фиксируют зависимости.",
          ],
          [
            "Registry",
            "SHA-256 digest",
            640,
            140,
            "Результат сборки публикуется с неизменяемой идентичностью. TLS и аутентификация обязательны.",
          ],
          [
            "Helm / migration",
            "Deploy и readiness",
            855,
            140,
            "Helm использует digest и существующие Secrets. Отдельный Job применяет миграции; runtime-процессы не владеют схемой.",
          ],
          [
            "Acceptance",
            "HTTP · state · alert",
            640,
            265,
            "Проверяются HTTPS, сессия, сохранённый проект после замены pod, доставка логов и алерт с восстановлением.",
          ],
        ],
        edges: [
          [155, 175, 200, 175],
          [350, 175, 405, 175],
          [555, 175, 640, 175],
          [790, 175, 855, 175],
          [930, 210, 790, 300],
        ],
      },
      cluster: {
        label: "Кластер",
        caption:
          "Два независимых ядра Ubuntu. Socket-сеть QEMU связывает только эти ВМ; управляющий узел один.",
        nodes: [
          [
            "Windows / Docker",
            "Launcher, не узел K8s",
            15,
            140,
            "Terraform создаёт сеть и два QEMU launchers. Узлами Kubernetes являются полные Ubuntu с отдельными ядрами и сохраняемыми qcow2.",
          ],
          [
            "VM1 / K3s server",
            "172.29.240.11",
            250,
            80,
            "Управляющий узел и workloads. API с хоста: loopback 3464. Отдельные machine ID, boot ID и DMI UUID сверяются по SSH.",
          ],
          [
            "VM2 / K3s agent",
            "172.29.240.12",
            250,
            255,
            "Рабочий узел с независимым ядром и containerd. Доступ SSH с хоста через loopback 3422.",
          ],
          [
            "course0 / Flannel",
            "Межузловая сеть",
            510,
            165,
            "Вторая NIC связывает гостей через QEMU Ethernet socket. Проверяются pod HTTP в обе стороны, Service DNS и NodePort.",
          ],
          [
            "Grafana / metrics",
            "CPU / RAM / диск / K8s",
            805,
            60,
            "Prometheus обнаруживает node-exporter обоих гостей и сохраняет node label. Приёмка 0.2.3 подтвердила CPU, RAM, корневой диск и состояние K8s, 9 панелей Grafana, Loki marker, firing/active alert и восстановление API.",
          ],
          [
            "MESH / shared NFS",
            "Две API replica / RWX",
            805,
            255,
            "Две API replica размещаются на разных hostname. Topology spread учитывает pod-template-hash, отдельно для каждой версии. NFS на VM1 доступен обоим гостям. Приёмка 0.2.3 проверяет общий файл и размещение после замены API pod; состояние данных вынесено из процесса.",
          ],
        ],
        edges: [
          [155, 175, 250, 115],
          [155, 175, 250, 290],
          [400, 115, 510, 190],
          [400, 290, 510, 210],
          [660, 190, 805, 95],
          [660, 210, 805, 290],
        ],
      },
    };
    function draw(key) {
      const map = maps[key];
      body.replaceChildren();
      const ns = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(ns, "svg");
      svg.setAttribute("viewBox", "0 0 1020 380");
      svg.setAttribute("role", "group");
      svg.setAttribute("aria-label", map.label + ": интерактивная схема");
      const defs = document.createElementNS(ns, "defs"),
        marker = document.createElementNS(ns, "marker");
      marker.id = "arrow-" + key;
      for (const [name, value] of Object.entries({
        viewBox: "0 0 10 10",
        refX: "9",
        refY: "5",
        markerWidth: "6",
        markerHeight: "6",
        orient: "auto-start-reverse",
      }))
        marker.setAttribute(name, value);
      const arrow = document.createElementNS(ns, "path");
      arrow.setAttribute("d", "M 0 0 L 10 5 L 0 10 z");
      arrow.setAttribute("fill", "#6a8b78");
      marker.append(arrow);
      defs.append(marker);
      svg.append(defs);
      map.edges.forEach(([x1, y1, x2, y2, dashed]) => {
        const line = document.createElementNS(ns, "path");
        line.setAttribute("d", `M${x1} ${y1} L${x2} ${y2}`);
        line.setAttribute("stroke", "#7c9987");
        line.setAttribute("stroke-width", "1.5");
        line.setAttribute("fill", "none");
        line.setAttribute("marker-end", `url(#arrow-${key})`);
        if (dashed) line.setAttribute("stroke-dasharray", "5 5");
        svg.append(line);
      });
      map.nodes.forEach(([title, label, x, y, text]) => {
        const group = document.createElementNS(ns, "g");
        group.setAttribute("role", "button");
        group.setAttribute("tabindex", "0");
        group.setAttribute("aria-label", title + ": подробнее");
        group.classList.add("svg-node");
        const rect = document.createElementNS(ns, "rect");
        for (const [name, value] of Object.entries({
          x,
          y,
          width: 150,
          height: 70,
          rx: 3,
          fill: "#f2f7f0",
          stroke: "#a7c2ad",
        }))
          rect.setAttribute(name, value);
        group.append(rect);
        for (const [value, dy, size, fill] of [
          [title, 29, 12, "#193c36"],
          [label, 48, 9, "#5c7469"],
        ]) {
          const t = document.createElementNS(ns, "text");
          t.textContent = value;
          t.setAttribute("x", x + 12);
          t.setAttribute("y", y + dy);
          t.setAttribute("font-size", size);
          t.setAttribute("fill", fill);
          t.setAttribute("font-weight", dy === 29 ? "600" : "400");
          group.append(t);
        }
        const open = () => detail(title, [element("p", "", text)]);
        group.addEventListener("click", open);
        group.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            open();
          }
        });
        svg.append(group);
      });
      body.append(svg);
      caption.textContent = map.caption;
      for (const button of tabs.children)
        button.setAttribute("aria-pressed", String(button.dataset.map === key));
    }
    for (const [key, map] of Object.entries(maps)) {
      const button = element("button", "tab", map.label);
      button.dataset.map = key;
      button.onclick = () => draw(key);
      tabs.append(button);
    }
    const caption = element("p", "diagram-caption");
    append(
      wrapper,
      append(element("div", "diagram-top"), element("strong", "", "Карта системы"), tabs),
      body,
      caption,
    );
    draw("app");
    return wrapper;
  }
  function showPage(id) {
    const target = pages.find((page) => page.id === id) || pages[0];
    for (const section of document.querySelectorAll(".section"))
      section.classList.toggle("active", section.id === target.id);
    for (const link of document.querySelectorAll(".nav-link")) {
      if (link.dataset.page === target.id) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    $("crumb").textContent = target.label;
    $("search-results").hidden = true;
    $("content").hidden = false;
    $("search").value = "";
    document.querySelector(".sidebar").classList.remove("open");
    $("menu").setAttribute("aria-expanded", "false");
    window.scrollTo(0, 0);
    document.title = target.label + " · MESH Engineering";
  }
  window.addEventListener("hashchange", () => showPage(location.hash.slice(1)));
  showPage(location.hash.slice(1));
  $("version").textContent = handbook.version;
  $("provenance").textContent = `Приёмка ${release.version} · ${release.revision.slice(0, 8)}`;
  $("menu").onclick = () => {
    const open = document.querySelector(".sidebar").classList.toggle("open");
    $("menu").setAttribute("aria-expanded", String(open));
  };
  $("print").onclick = () => {
    document.querySelectorAll("details").forEach((item) => (item.open = true));
    window.print();
  };
  $("search").addEventListener("input", (event) => {
    const query = event.target.value.trim().toLocaleLowerCase("ru");
    if (!query) {
      $("search-results").hidden = true;
      $("content").hidden = false;
      return;
    }
    $("content").hidden = true;
    const results = $("search-results");
    results.hidden = false;
    results.replaceChildren(element("h2", "", "Поиск по руководству"));
    let found = 0;
    for (const page of pages) {
      const text = JSON.stringify(page).toLocaleLowerCase("ru");
      if (!text.includes(query)) continue;
      found++;
      const result = element("button", "search-result");
      append(
        result,
        element("strong", "", page.label + " / " + page.title),
        element("span", "", page.lead),
      );
      result.onclick = () => {
        if (location.hash === "#" + page.id) showPage(page.id);
        else location.hash = page.id;
      };
      results.append(result);
    }
    if (!found)
      results.append(
        element(
          "p",
          "",
          "Ничего не найдено. Попробуйте название компонента, операции или проверки.",
        ),
      );
  });
  document.addEventListener("keydown", (event) => {
    if (
      event.key === "/" &&
      !/INPUT|TEXTAREA/.test(document.activeElement.tagName) &&
      !dialog.open
    ) {
      event.preventDefault();
      $("search").focus();
    }
    if (event.key === "Escape" && !dialog.open && $("search").value) {
      $("search").value = "";
      $("search").dispatchEvent(new Event("input"));
    }
  });
})();
