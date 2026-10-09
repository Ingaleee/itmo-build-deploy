from pathlib import Path
import re
from xml.sax.saxutils import escape
from reportlab.pdfgen import canvas
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Image, PageBreak, KeepTogether
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_CENTER
from reportlab.lib import colors
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import ImageReader
ROOT=Path(__file__).resolve().parents[3]
PAGE_WIDTH,PAGE_HEIGHT=595.2756,841.8898
MARGIN=(PAGE_WIDTH-468)/2
fonts=Path('C:/Windows/Fonts')
font_files=['arial.ttf','arialbd.ttf','ariali.ttf']
if not (fonts/font_files[0]).exists():
    fonts=Path('/usr/share/fonts/truetype/dejavu')
    font_files=['DejaVuSans.ttf','DejaVuSans-Bold.ttf','DejaVuSans-Oblique.ttf']
for name,file in zip(['Arial','Arial-Bold','Arial-Italic'],font_files):
    pdfmetrics.registerFont(TTFont(name,str(fonts/file)))
pdfmetrics.registerFontFamily('Arial',normal='Arial',bold='Arial-Bold',italic='Arial-Italic',boldItalic='Arial-Bold')
body=ParagraphStyle('Body',fontName='Arial',fontSize=11,leading=15,spaceAfter=7,allowWidows=0,allowOrphans=0)
h1=ParagraphStyle('H1',parent=body,fontName='Arial-Bold',fontSize=16,leading=20,spaceBefore=15,spaceAfter=9,keepWithNext=True)
h2=ParagraphStyle('H2',parent=body,fontName='Arial-Bold',fontSize=13,leading=17,spaceBefore=12,spaceAfter=8,keepWithNext=True)
caption=ParagraphStyle('Caption',parent=body,fontSize=9,leading=12,spaceAfter=12)
title=ParagraphStyle('Title',parent=h1,fontSize=21,leading=27,alignment=TA_CENTER,spaceBefore=0,spaceAfter=15)
code=ParagraphStyle('Code',parent=body,fontSize=8.5,leading=11,wordWrap='CJK',spaceAfter=6)
report=(ROOT/'docs/course/REPORT.md').read_text(encoding='utf-8').replace('\u2011','-').replace('\u2013','-').replace('\u2014','-')
def inline(text):
    text=escape(text)
    text=re.sub(r'\*\*(.*?)\*\*',r'<b>\1</b>',text)
    text=re.sub(r'`([^`]+)`',r'<font size="10">\1</font>',text)
    text=re.sub(r'\[([^]]+)\]\(([^)]+)\)',lambda m: '<link href="'+m[2]+'" color="#145A8D">'+m[1]+'</link>' if m[2].startswith('https://') else m[1],text)
    # Allow readable wrapping of paths and long immutable hashes.
    text=re.sub(r'([a-f0-9]{32})(?=[a-f0-9]{16,})',r'\1<wbr/>',text)
    return text
story=[]
story.append(Spacer(1,72))
story.append(Paragraph('Университет ИТМО',ParagraphStyle('Uni',parent=body,alignment=TA_CENTER,fontSize=14,leading=19)))
story.append(Spacer(1,30))
story.append(Paragraph('Технологии сборки и развёртывания ПО',title))
story.append(Paragraph('Общий отчёт по лабораторным работам',ParagraphStyle('Sub',parent=body,alignment=TA_CENTER,fontSize=14,leading=20)))
story.append(Spacer(1,35))
for line in ['Проект MESH','Соловьев Егор Юрьевич','Группа 4206','9 октября 2026 года']:
    story.append(Paragraph(line,ParagraphStyle('Meta',parent=body,alignment=TA_CENTER,spaceAfter=10)))
story.append(Spacer(1,45))
story.append(Paragraph('Учебный проект охватывает сборку, тестирование, публикацию образов, развёртывание Kubernetes и проверку мониторинга. Фактические результаты и границы выполненных работ приведены в отчёте и файлах evidence.',body))
story.append(PageBreak())
lines=report.splitlines(); paragraph=[]; fence=False
for line in lines[1:]:
    if line.startswith('Студент:') or line.startswith('Проект:') or line.startswith('Дата:'):continue
    if line.startswith('```'):
        if paragraph:story.append(Paragraph(inline(' '.join(paragraph)),body));paragraph=[]
        fence=not fence
        if not fence:
            # A compact textual topology keeps the report editable and readable.
            story.append(Paragraph('Браузер → HTTPS Ingress → Next.js и Rails API → PostgreSQL. Worker и dispatcher используют очередь и gateway. Prometheus опрашивает API и node exporter, Grafana отображает метрики и логи Loki, Alertmanager принимает оповещения.',body))
        continue
    if fence:continue
    if line.startswith('##'):
        if paragraph:story.append(Paragraph(inline(' '.join(paragraph)),body));paragraph=[]
        story.append(Paragraph(inline(line.lstrip('# ').strip()),h2 if line.startswith('###') else h1))
    elif not line.strip():
        if paragraph:story.append(Paragraph(inline(' '.join(paragraph)),body));paragraph=[]
    else:paragraph.append(line.strip())
if paragraph:story.append(Paragraph(inline(' '.join(paragraph)),body))
story.append(PageBreak());story.append(Paragraph('Снимки работающего стенда',h1))
for file,text in [('kubernetes-project.png','Проект создан через HTTPS API в учебном Kubernetes namespace. Данные остались доступны после замены одного pod API.'),('grafana-dashboard.png','Grafana показывает доступность API, очередь, CPU и память Linux хоста. Факт поиска строки в Loki и срабатывания алерта подтверждён отдельным acceptance JSON.'),('gitlab-success.png','Успешный GitLab pipeline учебного проекта: проверка кода, backend tests, Ansible, публикация образов и Kubernetes deploy с приёмкой мониторинга.')]:
    path=ROOT/'docs/course/screenshots'/file
    if not path.exists():continue
    width,height=ImageReader(str(path)).getSize()
    draw_w=468;draw_h=draw_w*height/width
    story.append(KeepTogether([Image(str(path),width=draw_w,height=draw_h),Spacer(1,7),Paragraph(text,caption)]))
    if file in ['kubernetes-project.png','grafana-dashboard.png']:story.append(PageBreak())
class NumberedCanvas(canvas.Canvas):
    def __init__(self,*a,**kw):super().__init__(*a,**kw);self.states=[]
    def showPage(self):self.states.append(dict(self.__dict__));self._startPage()
    def save(self):
        total=len(self.states)
        for state in self.states:
            self.__dict__.update(state)
            if self._pageNumber>1:
                self.setFont('Arial',9);self.setFillColor(colors.HexColor('#555555'));self.drawRightString(PAGE_WIDTH-MARGIN,30,f'{self._pageNumber} / {total}')
            super().showPage()
        super().save()
output=ROOT/'output/pdf/ITMO-build-deploy-report.pdf';output.parent.mkdir(parents=True,exist_ok=True)
SimpleDocTemplate(str(output),pagesize=(PAGE_WIDTH,PAGE_HEIGHT),leftMargin=MARGIN,rightMargin=MARGIN,topMargin=54,bottomMargin=54,title='Технологии сборки и развёртывания ПО',author='Соловьев Егор Юрьевич').build(story,canvasmaker=NumberedCanvas)
print(output)
