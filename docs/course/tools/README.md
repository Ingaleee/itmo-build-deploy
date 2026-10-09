# Сборка отчёта

Скрипт читает REPORT.md и реальные снимки из screenshots, создаёт итоговый
A4 PDF с титульным листом, ссылками и нумерацией. Из корня проекта:

```sh
python -m pip install -r docs/course/tools/requirements.txt
python docs/course/tools/report-pdf.py
```

Используются системные Arial на Windows или DejaVu Sans на Linux.
Проверенная версия ReportLab указана в requirements.txt.
После изменения текста пересобрать PDF, отрендерить через pdftoppm и
проверить каждую страницу. Токены и runtime-файлы генератор не читает.
