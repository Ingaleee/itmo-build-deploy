from pathlib import Path
import re
import hashlib
from xml.sax.saxutils import escape
from reportlab.platypus import BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, PageBreak, KeepTogether, Image, NextPageTemplate
from reportlab.platypus.tableofcontents import TableOfContents
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib import colors
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import ImageReader
from reportlab.lib.enums import TA_LEFT
from reportlab.graphics.shapes import Drawing, Rect, String, Line, Polygon

ROOT=Path(__file__).resolve().parents[3]
W,H=595.2756,841.8898
LW,LH=H,W
M=54
INK=colors.HexColor('#16353b')
TEAL=colors.HexColor('#08645e')
MUTED=colors.HexColor('#546a70')
fonts=Path('C:/Windows/Fonts')
files=['arial.ttf','arialbd.ttf','ariali.ttf']
if not (fonts/files[0]).exists():
    fonts=Path('/usr/share/fonts/truetype/dejavu')
    files=['DejaVuSans.ttf','DejaVuSans-Bold.ttf','DejaVuSans-Oblique.ttf']
for name,file in zip(['Body','Body-Bold','Body-Italic'],files):
    pdfmetrics.registerFont(TTFont(name,str(fonts/file)))
pdfmetrics.registerFontFamily('Body',normal='Body',bold='Body-Bold',italic='Body-Italic',boldItalic='Body-Bold')
body=ParagraphStyle('Body',fontName='Body',fontSize=10,leading=15,spaceAfter=9,textColor=INK,allowWidows=0,allowOrphans=0)
h1=ParagraphStyle('Section',parent=body,fontName='Body-Bold',fontSize=19,leading=24,spaceBefore=20,spaceAfter=13,keepWithNext=True)
h2=ParagraphStyle('Subsection',parent=body,fontName='Body-Bold',fontSize=12,leading=17,spaceBefore=13,spaceAfter=7,keepWithNext=True)
code=ParagraphStyle('Code',parent=body,fontName='Courier',fontSize=8,leading=11,spaceBefore=5,spaceAfter=12,backColor=colors.HexColor('#eef3ef'),borderPadding=10,wordWrap='CJK',keepWithNext=True)
caption=ParagraphStyle('Caption',parent=body,fontSize=10,leading=14,textColor=MUTED)
report=(ROOT/'docs/course/REPORT.md').read_text(encoding='utf-8').replace('\u2011','-').replace('\u2013','-').replace('\u2014','-')
report_date=re.search(r'^Дата(?: обновления)?: (.+?)\. Версия приложения:',report,re.M).group(1)
report_version=re.search(r'Версия приложения: ([^\s.]+(?:\.[^\s.]+){2})',report).group(1)

def inline(text):
    text=escape(text)
    text=re.sub(r'\*\*(.*?)\*\*',r'<b>\1</b>',text)
    text=re.sub(r'`([^`]+)`',r'<font size="9">\1</font>',text)
    return re.sub(r'\[([^]]+)\]\(([^)]+)\)',lambda m:'<link href="'+m[2]+'" color="#08645e">'+m[1]+'</link>' if m[2].startswith('https://') else m[1],text)

def footer(canvas,doc):
    width,height=canvas._pagesize
    canvas.setStrokeColor(colors.HexColor('#cfdbd3'));canvas.line(M,38,width-M,38)
    canvas.setFont('Body',8);canvas.setFillColor(MUTED)
    canvas.drawString(M,25,'MESH / Архитектура, поставка и эксплуатация')
    canvas.drawRightString(width-M,25,str(doc.page))
    if doc.page>1:
        canvas.setFont('Body',8);canvas.drawString(M,height-30,'ИНЖЕНЕРНОЕ РУКОВОДСТВО')

class Handbook(BaseDocTemplate):
    def afterFlowable(self,flowable):
        if isinstance(flowable,Paragraph) and flowable.style.name=='Section':
            text=flowable.getPlainText();key='section-'+hashlib.sha256(text.encode()).hexdigest()[:12]
            self.canv.bookmarkPage(key);self.canv.addOutlineEntry(text,key,0)
            self.notify('TOCEntry',(0,text,self.page,key))

output=ROOT/'output/pdf/ITMO-build-deploy-report.pdf';output.parent.mkdir(parents=True,exist_ok=True)
doc=Handbook(str(output),pagesize=(W,H),leftMargin=M,rightMargin=M,topMargin=53,bottomMargin=55,title='MESH: архитектура, поставка и эксплуатация',author='Соловьев Егор Юрьевич')
doc.addPageTemplates([PageTemplate(id='portrait',frames=[Frame(M,55,W-2*M,H-108,leftPadding=0,rightPadding=0,topPadding=0,bottomPadding=0)],onPage=footer),PageTemplate(id='landscape',pagesize=(LW,LH),frames=[Frame(M,53,LW-2*M,LH-102,leftPadding=0,rightPadding=0,topPadding=0,bottomPadding=0)],onPage=footer)])
story=[]
story.append(Spacer(1,58))
story.append(Paragraph('MESH',ParagraphStyle('Brand',parent=body,fontName='Body-Bold',fontSize=54,leading=60,textColor=TEAL)))
story.append(Spacer(1,24))
story.append(Paragraph('Архитектура,<br/>поставка и эксплуатация',ParagraphStyle('Title',parent=body,fontName='Body-Bold',fontSize=28,leading=35,spaceAfter=22)))
story.append(Paragraph('Инженерное руководство',ParagraphStyle('Subtitle',parent=body,fontSize=17,leading=24,textColor=MUTED)))
story.append(Spacer(1,24))
story.append(Paragraph('Устройство системы, границы доверия, воспроизводимый выпуск, эксплуатационные процедуры и результаты практических проверок.',body))
story.append(Spacer(1,62))
for line in ['Версия приложения '+report_version,report_date,'Соловьев Егор Юрьевич · группа 4206','Университет ИТМО · Технологии сборки и развёртывания ПО']:
    story.append(Paragraph(line,caption))
story.append(PageBreak())
story.append(Paragraph('Содержание',ParagraphStyle('ContentsTitle',parent=h1)))
toc=TableOfContents();toc.levelStyles=[ParagraphStyle('TOC',parent=body,fontSize=11,leading=17,spaceBefore=9,leftIndent=0,firstLineIndent=0)]
story.append(toc);story.append(Spacer(1,28));story.append(Paragraph('Интерактивная версия содержит схемы с раскрытием компонентов, поиск, копирование точных команд, фильтры результатов и полноразмерные снимки. Исходный файл: docs/engineering/index.html. Операционные предпосылки и диагностика: docs/course/RUNBOOK.md.',body))
story.append(PageBreak())
paragraph=[];fence=False;code_lines=[]
def flush():
    if paragraph:
        story.append(Paragraph(inline(' '.join(paragraph)),body));paragraph.clear()

def architecture():
    drawing=Drawing(W-2*M,235)
    def box(x,y,width,title,subtitle):
        drawing.add(Rect(x,y,width,48,rx=3,ry=3,fillColor=colors.HexColor('#eef4ef'),strokeColor=colors.HexColor('#aac9bb')))
        drawing.add(String(x+10,y+29,title,fontName='Body-Bold',fontSize=10,fillColor=INK))
        drawing.add(String(x+10,y+12,subtitle,fontName='Body',fontSize=8,fillColor=MUTED))
    def arrow(x1,y1,x2,y2):
        drawing.add(Line(x1,y1,x2,y2,strokeColor=TEAL,strokeWidth=1))
        drawing.add(Polygon([x2,y2,x2-4,y2+5,x2+4,y2+5],fillColor=TEAL,strokeColor=TEAL))
    box(119,184,250,'HTTPS edge / Next.js','Образы по digest; /release.json = SHA сборки')
    box(0,104,225,'Ubuntu VM1 / K3s server','API replica / отдельное ядро')
    box(262,104,225,'Ubuntu VM2 / K3s agent','API replica / отдельное ядро')
    arrow(210,184,112,152);arrow(278,184,374,152)
    box(0,15,225,'NFS / VM1 / ReadWriteMany','Общий файл двух replica; root_squash')
    box(262,15,225,'PostgreSQL / local-path','Единая БД; миграции отдельным Job')
    arrow(112,104,112,63);arrow(374,104,374,63)
    drawing.add(Line(374,83,112,83,strokeColor=TEAL,strokeDashArray=[3,2]))
    drawing.add(String(0,0,'Целевая топология 0.2.0. NFS, БД и control-plane не резервированы.',fontName='Body',fontSize=8,fillColor=MUTED))
    return drawing

for line in report.splitlines()[1:]:
    if line.startswith(('Студент:','Проект:','Дата:','Дата обновления:')):continue
    if line.startswith('```'):
        flush()
        if fence:
            story.append(Paragraph('<br/>'.join(escape(row).replace(' ','&nbsp;') for row in code_lines),code));code_lines=[]
        fence=not fence;continue
    if fence:code_lines.append(line);continue
    if line.startswith('##'):
        flush();story.append(Paragraph(inline(line.lstrip('# ').strip()),h2 if line.startswith('###') else h1))
        if line.startswith('## Архитектура:'):
            story.append(Spacer(1,8));story.append(architecture());story.append(Spacer(1,12))
    elif not line.strip():flush()
    else:paragraph.append(line.strip())
flush()
shots=[('kubernetes-project.png','Пользовательский путь MESH','Приложение через HTTPS в одноузловом k3d. Созданный проект остаётся доступен после замены API pod.'),('grafana-dashboard.png','Наблюдаемость приложения','Панели Grafana для окружения MESH. Доставка логов, поиск marker и алерт с восстановлением подтверждены отдельными acceptance JSON.'),('gitlab-success.png','Поставка через GitLab CI','Pipeline проверяет код, backend, Ansible, образы и deploy. Его исходная ревизия указана в evidence; изображение не подтверждает последующие изменения.'),('dashboard-two-nodes.png','Две независимые машины Kubernetes','Реальный вход в Dashboard и представление Nodes. Идентичности гостей и межузловая сеть подтверждены отдельной приёмкой.'),('dashboard-replicaset-five.png','Восстановление и пять реплик','ReplicaSet после удаления pod, создания нового UID и масштабирования. HTTP проверен у каждой реплики.')]
shots=[item for item in shots if (ROOT/'docs/course/screenshots'/item[0]).exists()]
if shots:story.append(NextPageTemplate('landscape'));story.append(PageBreak())
for index,(filename,title,text) in enumerate(shots):
    story.append(Paragraph(title,h1));story.append(Paragraph(text,caption))
    path=ROOT/'docs/course/screenshots'/filename;width,height=ImageReader(str(path)).getSize()
    scale=min((LW-2*M)/width,360/height)
    story.append(Image(str(path),width=width*scale,height=height*scale,hAlign='LEFT'))
    story.append(Spacer(1,10));story.append(Paragraph('Полноразмерный снимок: docs/course/screenshots/'+filename,caption))
    if index<len(shots)-1:story.append(PageBreak())
doc.multiBuild(story)
print(output)
