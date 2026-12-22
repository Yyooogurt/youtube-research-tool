import { ArrowRight, Compass, MessageSquareText, PlaySquare, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { tr } from "./i18n"

export function Guide({onNavigate}:{onNavigate:(page:string)=>void}) {
  const steps=[
    {number:"01",icon:Compass,title:"Знайдіть канал",text:"У розділі «Пошук каналів» оберіть тему або введіть запит. Додайте цікаві канали до добірки та перейдіть до пошуку відео.",action:"Пошук каналів",page:"discovery"},
    {number:"02",icon:PlaySquare,title:"Оберіть відео",text:"У розділі «Пошук відео» відкрийте вибраний канал або знайдіть відео за темою. Додайте до 10 відео та натисніть «Зібрати коментарі».",action:"Пошук відео",page:"video-discovery"},
    {number:"03",icon:MessageSquareText,title:"Працюйте з коментарями",text:"У розділі «Коментарі» переглядайте відповіді, відкривайте оригінал на YouTube та позначайте важливе. Експортуйте вибрані коментарі або всі коментарі відео в CSV чи JSON.",action:"Коментарі",page:"workspace"},
  ]
  return <section className="guide" aria-labelledby="guide-title"><div className="page-heading"><div className="eyebrow">{tr("ДОВІДКА")}</div><h1 id="guide-title">{tr("Як це працює")}</h1><p>{tr("Три кроки до коментарів, які можна переглянути та зберегти.")}</p></div>
    <div className="guide-cards">{steps.map(step=><Card className="guide-step-card" key={step.page}><CardContent><span className="guide-step-icon"><step.icon size={20}/></span><div className="guide-step-body"><span className="guide-step-number">{tr("КРОК")} {step.number}</span><h2>{tr(step.title)}</h2><p>{tr(step.text)}</p><Button variant="outline" size="sm" onClick={()=>onNavigate(step.page)}>{tr(step.action)} <ArrowRight/></Button></div></CardContent></Card>)}</div>
    <Card className="guide-info"><CardHeader><div className="guide-info-heading"><ShieldCheck size={18}/><div><CardTitle>{tr("Корисно знати")}</CardTitle><CardDescription>{tr("Про завантаження та зберігання даних.")}</CardDescription></div></div></CardHeader><CardContent><ul><li>{tr("Можна також вставити до 10 посилань просто в розділі «Коментарі».")}</li><li>{tr("Якщо завантаження перервалося, натисніть «Продовжити» біля відео. Вже отримані дані залишаться.")}</li><li>{tr("Додайте власний ключ YouTube API у налаштуваннях. Демо використовує вигадані приклади.")}</li><li>{tr("Коментарі зберігаються локально; дані YouTube видаляються через 29 днів при запуску або зверненні до сервера. Якщо застосунок вимкнено, видаліть базу до 30 днів. Експортовані файли видаляйте окремо.")}</li><li>{tr("Застосунок не аналізує коментарі за допомогою AI та не надсилає повідомлень авторам.")}</li></ul></CardContent></Card>
  </section>
}
