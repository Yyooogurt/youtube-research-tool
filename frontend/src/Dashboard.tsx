import { ArrowRight, Check, Compass, MessageSquareText, PlaySquare, Search, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { tr } from "./i18n"

type Video = { id:string; title:string; source:string; status:string; roots:number; replies:number }
type DashboardProps = { videos:Video[]; onNavigate:(page:string)=>void; onOpenVideo:(id:string)=>void }

export function Dashboard({videos,onNavigate,onOpenVideo}:DashboardProps) {
  const steps = [
    {number:"01", icon:Compass, title:"Знайдіть канали", description:"Оберіть категорію та перегляньте канали за темою.", action:"Шукати канали", page:"discovery"},
    {number:"02", icon:PlaySquare, title:"Оберіть відео", description:"Знайдіть окремі відео або виберіть їх на каналі.", action:"Шукати відео", page:"video-discovery"},
    {number:"03", icon:MessageSquareText, title:"Зберіть коментарі", description:"Читайте гілки, позначайте важливе та експортуйте дані.", action:"Відкрити коментарі", page:"workspace"},
  ]
  const latest=[...videos].reverse().slice(0,4)
  return <section className="dashboard">
    <div className="page-heading dashboard-heading"><div><div className="eyebrow">{tr("РОБОЧИЙ ПРОСТІР")}</div><h1>{tr("Дослідження YouTube")}</h1><p>{tr("Від пошуку корисних каналів до роботи з коментарями — в одному місці.")}</p></div><Button variant="outline" className="guide-shortcut" onClick={()=>onNavigate("guide")}>{tr("Як це працює")} <ArrowRight/></Button></div>
    <div className="workflow-intro"><div><span className="workflow-kicker"><Sparkles size={14}/>{tr("ВАШ РОБОЧИЙ ПРОЦЕС")}</span><h2>{tr("Знаходьте змістовні обговорення")}</h2><p>{tr("Три прості кроки, щоб перейти від теми до коментарів під відео.")}</p></div><Button onClick={()=>onNavigate("discovery")}>{tr("Почати пошук")} <ArrowRight/></Button></div>
    <div className="dashboard-section-heading"><div><h2>{tr("З чого почати")}</h2><p>{tr("Оберіть будь-який крок або рухайтеся послідовно.")}</p></div></div>
    <div className="workflow-grid">{steps.map(step=><button type="button" className="workflow-card" key={step.page} onClick={()=>onNavigate(step.page)}><div className="workflow-card-top"><span className="workflow-icon"><step.icon size={19}/></span><span className="workflow-number">{step.number}</span></div><h3>{tr(step.title)}</h3><p>{tr(step.description)}</p><span className="workflow-link">{tr(step.action)} <ArrowRight size={15}/></span></button>)}</div>
    <Card className="dashboard-recent"><CardHeader><div className="results-heading"><div><CardTitle>{tr("Відео у робочому просторі")}</CardTitle><CardDescription>{tr("Останні додані відео та стан їхніх обговорень.")}</CardDescription></div><Button variant="outline" size="sm" onClick={()=>onNavigate("workspace")}>{tr("Усі відео")} <ArrowRight/></Button></div></CardHeader><CardContent>
      {latest.length?<div className="recent-list">{latest.map(video=><div className="recent-row" key={video.id}><span className="recent-icon"><PlaySquare size={17}/></span><div className="recent-copy"><strong>{video.title}</strong><span>{video.source==="demo"?`${tr("Демо")} · `:""}{tr("Коментарі")} {video.roots} · {tr("Відповіді")} {video.replies}</span></div><span className="recent-status">{video.status==="complete"?<Check size={14}/>:null}{tr(video.status==="complete"?"Завантажено":video.status==="loading"?"Завантаження":video.status==="queued"?"У черзі":video.status==="disabled"?"Коментарі вимкнено":video.status==="unavailable"?"Відео недоступне":video.status==="quota"?"Квоту вичерпано":"Не завершено")}</span><Button variant="ghost" size="sm" onClick={()=>onOpenVideo(video.id)}>{tr("Відкрити")} <ArrowRight/></Button></div>)}</div>:<div className="dashboard-empty"><Search size={20}/><span>{tr("Додайте відео, щоб побачити його тут.")}</span></div>}
    </CardContent></Card>
  </section>
}
