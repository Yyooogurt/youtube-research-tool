import { tr, translateError, getLocale, setLanguage, type Language } from "./i18n"
import React, { useEffect, useMemo, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import { ArrowDownToLine, ArrowUpRight, ChevronRight, LoaderCircle, MessageSquare, Moon, Sun, Play, Search, Star, Video, LayoutDashboard, Compass, Clapperboard, BookOpen, Settings, ChevronRight as NavArrow } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Discovery } from "./Discovery"
import { VideoDiscovery } from "./VideoDiscovery"
import { Dashboard } from "./Dashboard"
import { Guide } from "./Guide"
import "./style.css"

type Comment = { id:string; video_id:string; parent_id:string|null; author:string; author_id:string|null; text:string; published:string; url:string; starred:boolean }
type VideoItem = { id:string; title:string; source:string; status:string; error:string; roots:number; replies:number; pending:number }
type State = { videos:VideoItem[]; comments:Comment[]; hasKey:boolean; keySource:"session"|"server"|"none"; hosted:boolean }
const initial:State = { videos:[], comments:[], hasKey:false, keySource:"none", hosted:false }
const date = (value:string) => { const d = new Date(value); return isNaN(d.getTime()) ? value : d.toLocaleDateString(getLocale(), { day:"numeric", month:"short", year:"numeric" }) }
const plural = (n:number, one:string, few:string, many:string) => { if(getLocale()==="en-US") return `${n} ${one==="коментар"?(n===1?"comment":"comments"):(n===1?"reply":"replies")}`; const forms:Record<string,string> = {one,few,many,other:many}; return `${n} ${forms[new Intl.PluralRules("uk").select(n)] || many}` }
async function post(path:string, body:object = {}) { const response = await fetch(path, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body) }); const data = await response.json(); if (!response.ok) throw new Error(data.error || tr("Сталася помилка")); return data }
function downloadFile(content:string, filename:string, type:string) {
  const a=document.createElement("a")
  a.href=URL.createObjectURL(new Blob([content],{type}))
  a.download=filename
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function downloadCsv(rows:string[][], filename:string) {
  const csv="\ufeff"+rows.map(row=>row.map(value=>'"'+String(value??"").replace(/^[\s]*[=+\-@\t\r]/,"'$&").replace(/"/g,'""')+'"').join(";")).join("\r\n")
  downloadFile(csv,filename,"text/csv;charset=utf-8")
}
const statusNames:Record<string,string> = {complete:"Завантажено", loading:"Завантаження", queued:"У черзі", interrupted:"Не завершено", disabled:"Коментарі вимкнено", unavailable:"Відео недоступне", quota:"Квоту вичерпано"}

function App() {
  const [uiLanguage,setUiLanguage] = useState<Language>(()=>(localStorage.getItem("research-language")??localStorage.getItem("ternala-language"))==="en"?"en":"uk")
  const [theme,setTheme] = useState<"dark"|"light">(()=>(localStorage.getItem("research-theme")??localStorage.getItem("ternala-theme"))==="light"?"light":"dark")
  setLanguage(uiLanguage)
  useEffect(()=>{ document.documentElement.classList.toggle("dark",theme==="dark"); document.documentElement.style.colorScheme=theme; localStorage.setItem("research-theme",theme); localStorage.removeItem("ternala-theme") },[theme])
  useEffect(()=>{ document.documentElement.lang=uiLanguage; document.title=uiLanguage==="en"?"YouTube Research — comment research":"YouTube Research — дослідження коментарів"; localStorage.setItem("research-language",uiLanguage); localStorage.removeItem("ternala-language") },[uiLanguage])
  const [state,setState] = useState<State>(initial)
  const [page,setPage] = useState("dashboard")
  const [apiKey,setApiKey] = useState("")
  const [keyMessage,setKeyMessage] = useState("")
  const [keyBusy,setKeyBusy] = useState(false)
  const [tab,setTab] = useState("comments"), [filter,setFilter] = useState("all"), [search,setSearch] = useState(""), [urls,setUrls] = useState("")
  const [selected,setSelected] = useState<Set<string>>(new Set()), [message,setMessage] = useState(""), [collecting,setCollecting] = useState(false), [threadTarget,setThreadTarget] = useState(""), [visibleCount,setVisibleCount] = useState(30)
  const initialized = useRef(false), lastState = useRef("")
  const videos = useMemo(() => new Map(state.videos.map(v=>[v.id,v])), [state.videos])
  const commentsById = useMemo(() => new Map(state.comments.map(c=>[c.id,c])), [state.comments])
  const refresh = async () => { try { const r=await fetch("/api/state"); if(!r.ok) throw Error(); const next:State=await r.json(); if (!initialized.current) { initialized.current=true; const live=next.videos.filter(v=>v.source==="live"); if(live.length) setFilter(live[live.length-1].id) } const serialized=JSON.stringify(next); if(lastState.current!==serialized) {lastState.current=serialized;setState(next)} setMessage(current=>translateError(current)===tr("Не вдалося зв’язатися із сервером.")?"":current) } catch { setMessage(tr("Не вдалося зв’язатися із сервером.")) } }
  useEffect(()=>{ refresh(); const timer=setInterval(refresh,2000); return ()=>clearInterval(timer) },[])
  const toggle = (id:string, checked:boolean) => setSelected(old=>{const next=new Set(old); checked?next.add(id):next.delete(id); return next})
  const mark = async (c:Comment) => {try { await post("/api/highlight",{id:c.id,marked:!c.starred}); await refresh() } catch(e) {setMessage((e as Error).message)} }
  const openThread = (c:Comment) => { setFilter(c.video_id); setSearch(""); setTab("comments"); setThreadTarget(c.parent_id||c.id) }
  const showComments = (id:string) => {setTab("comments");setFilter(id);setSearch("");setVisibleCount(30);requestAnimationFrame(()=>document.getElementById("results")?.scrollIntoView({behavior:"smooth",block:"start"}))}
  const showImportedComments = (ids:string[]) => {if(ids.length) showComments(ids[0])}
  const deleteVideo = async (video:VideoItem) => {
    if(!window.confirm(tr("Видалити «{0}» із застосунку разом із завантаженими коментарями та позначками? На YouTube відео залишиться.", [video.title]))) return
    try {
      await post("/api/delete-video",{id:video.id})
      setSelected(old=>new Set([...old].filter(key=>!state.comments.some(c=>c.video_id===video.id&&key===`comment:${c.id}`))))
      if(filter===video.id) setFilter("all")
      setThreadTarget("")
      await refresh()
      setMessage(tr("Відео та його коментарі видалено із застосунку."))
    } catch(e) {setMessage((e as Error).message)}
  }
  const matches = (c:Comment) => !search.trim() || `${c.text} ${c.author}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
  const filtered = (c:Comment) => filter !== "all" && c.video_id === filter
  const selectedInFilter = [...selected].filter(key=>{const c=commentsById.get(key.slice("comment:".length));return c && filtered(c)}).length
  const important = state.comments.filter(c=>c.starred && filtered(c) && matches(c))
  const replies = useMemo(()=>{const map=new Map<string,Comment[]>(); state.comments.forEach(c=>{if(c.parent_id) map.set(c.parent_id,[...(map.get(c.parent_id)||[]),c])}); return map},[state.comments])
  const roots = state.comments.filter(c=>!c.parent_id && filtered(c) && (matches(c)||(replies.get(c.id)||[]).some(matches)))
  useEffect(()=>{if(!threadTarget) setVisibleCount(30)},[filter,search])
  useEffect(()=>{ if(threadTarget && tab==="comments") { const index=roots.findIndex(c=>c.id===threadTarget); if(index>=visibleCount) {setVisibleCount(index+1);return} const target=document.getElementById(`thread-${threadTarget}`); if(target) {target.scrollIntoView({behavior:"smooth",block:"center"});setThreadTarget("")} } },[threadTarget,tab,state,filter,search,visibleCount])
  const link = (c:Comment) => videos.get(c.video_id)?.source === "demo" ? <span className="text-muted-foreground">{tr("Демо-посилання")}</span> : <a className="inline-link" href={c.url} target="_blank" rel="noreferrer">YouTube <ArrowUpRight size={13}/></a>
  const quote = (c:Comment, text:string) => { const current=commentsById.get(c.id)||c; return <div className={`quote ${current.starred?"quote-starred":""}`}><p>{text}</p><div className="quote-meta"><strong>{c.author}</strong><span>{date(c.published)}</span>{link(c)}<button onClick={()=>openThread(c)}>{tr("Гілка")}</button><button onClick={()=>mark(current)} className={current.starred?"marked":""}>{current.starred?tr("★ Позначено"):tr("☆ Позначити")}</button></div></div> }
  const exportCsv=()=>{ const rows:string[][]=[[tr("Тип"),tr("Автор"),tr("Текст"),tr("Дата"),tr("Посилання"),tr("ID батьківського коментаря")]]; selected.forEach(key=>{const id=key.slice("comment:".length); const c=state.comments.find(c=>c.id===id); if(c&&filtered(c)) rows.push([c.parent_id?tr("Відповідь"):tr("Коментар"),c.author,c.text,c.published,c.url,c.parent_id||""])}); if(rows.length===1){setMessage(tr("Виберіть коментарі для експорту."));return} downloadCsv(rows,"youtube-comments-selected.csv") }
  const exportVideo=async (id:string,format:"csv"|"json")=>{
    try {
      const response=await fetch("/api/state",{cache:"no-store"})
      if(!response.ok) throw new Error(tr("Не вдалося отримати актуальні коментарі."))
      const current:State=await response.json()
      const video=current.videos.find(v=>v.id===id)
      if(!video) throw new Error(tr("Відео більше недоступне в застосунку."))
      const comments=current.comments.filter(c=>c.video_id===id)
      if(!comments.length) throw new Error(tr("Для цього відео ще немає завантажених коментарів."))
      const partial=video.status!=="complete" || video.pending>0
      const filename=`youtube-comments-${video.id.replace(/[^a-zA-Z0-9_-]/g,"_")}${partial?"-partial":""}.${format}`
      if(format==="csv") {
        const rows:string[][]=[[tr("Відео"),tr("ID відео"),tr("Джерело"),tr("Тип"),tr("ID коментаря"),tr("ID батьківського коментаря"),tr("Автор"),tr("Дата"),tr("Текст"),tr("Посилання")]]
        comments.forEach(c=>rows.push([video.title,video.id,video.source==="demo"?tr("Демо (вигадані дані)"):"YouTube",c.parent_id?tr("Відповідь"):tr("Коментар"),c.id,c.parent_id||"",c.author,c.published,c.text,c.url]))
        downloadCsv(rows,filename)
      } else {
        downloadFile(JSON.stringify({video:{id:video.id,title:video.title,source:video.source,status:video.status,partial},comments},null,2),filename,"application/json;charset=utf-8")
      }
      setMessage(partial?tr("Експортовано лише коментарі, отримані на цей момент: завантаження не завершено."):tr("Коментарі відео експортовано в {0}.", [format.toUpperCase()]))
    } catch(e) {setMessage((e as Error).message || tr("Не вдалося експортувати коментарі."))}
  }
  const selectBox=(id:string,label:string)=> <Checkbox aria-label={label} checked={selected.has(id)} onCheckedChange={v=>toggle(id,v===true)}/>
  const navigation = [
    {id:"dashboard", label:"Огляд", icon:LayoutDashboard},
    {id:"discovery", label:"Пошук каналів", icon:Compass},
    {id:"video-discovery", label:"Пошук відео", icon:Clapperboard},
    {id:"workspace", label:"Коментарі", icon:MessageSquare},
    {id:"guide", label:"Як це працює", icon:BookOpen},
    {id:"settings", label:"Налаштування", icon:Settings},
  ]
  const activeSection=navigation.find(item=>item.id===page) || navigation[0]
  return <div className="app-shell dashboard-shell">
    <aside className="sidebar">
      <div className="sidebar-brand"><div className="product-brand"><span className="product-brand-icon"><Search size={18}/></span><strong>YouTube Research</strong></div><small>COMMENT WORKSPACE</small></div>
      <div className="sidebar-section-label">{tr("РОБОЧИЙ ПРОСТІР")}</div>
      <nav className="sidebar-nav" aria-label={tr("Розділи застосунку")}>
        {navigation.slice(0,4).map(({id,label,icon:Icon})=><button type="button" className={page===id?"sidebar-link active":"sidebar-link"} key={id} onClick={()=>setPage(id)} aria-current={page===id?"page":undefined}><Icon size={18}/><span>{tr(label)}</span>{page===id&&<NavArrow className="sidebar-arrow" size={15}/>}</button>)}
        <div className="sidebar-divider"/>
        <button type="button" className={page==="guide"?"sidebar-link active":"sidebar-link"} onClick={()=>setPage("guide")} aria-current={page==="guide"?"page":undefined}><BookOpen size={18}/><span>{tr("Як це працює")}</span>{page==="guide"&&<NavArrow className="sidebar-arrow" size={15}/>}</button>
        <button type="button" className={page==="settings"?"sidebar-link active":"sidebar-link"} onClick={()=>setPage("settings")} aria-current={page==="settings"?"page":undefined}><Settings size={18}/><span>{tr("Налаштування")}</span>{page==="settings"&&<NavArrow className="sidebar-arrow" size={15}/>}</button>
      </nav>
      <div className="sidebar-bottom"><span className="sidebar-bottom-icon"><Search size={16}/></span><div><strong>{tr("Дослідження YouTube")}</strong><small>{tr("Знайдіть важливі обговорення")}</small></div></div>
    </aside>
    <div className="dashboard-main">
      <header className="topbar"><div className="topbar-inner"><div className="topbar-breadcrumb"><span>{tr("Робочий простір")}</span><ChevronRight size={14}/><strong>{tr(activeSection.label)}</strong></div><div className="topbar-actions"><Badge variant="outline" className="mode-badge"><span className="status-dot"/>{state.hosted?tr("Закритий тест"):state.hasKey?tr("Локально"):tr("Деморежим")}</Badge><select className="ui-language" aria-label={tr("Мова інтерфейсу")} value={uiLanguage} onChange={e=>setUiLanguage(e.target.value as Language)}><option value="uk">Українська</option><option value="en">English</option></select><Button variant="outline" size="icon-sm" aria-label={theme==="dark"?tr("Світла тема"):tr("Темна тема")} title={theme==="dark"?tr("Світла тема"):tr("Темна тема")} onClick={()=>setTheme(theme==="dark"?"light":"dark")}>{theme==="dark"?<Sun/>:<Moon/>}</Button></div></div></header>
      <main className="workspace">
      {state.hosted&&<div className="hosted-notice" role="note">{tr("Спільний тестовий простір: усі тестувальники бачать ті самі відео й коментарі. Дані можуть зникнути після простою або перезапуску.")}</div>}
      <div className="page-tabs">
      <div hidden={page!=="dashboard"}><Dashboard videos={state.videos} onNavigate={setPage} onOpenVideo={id=>{setPage("workspace");showComments(id)}}/></div>
      <div hidden={page!=="workspace"}>
      <div className="page-heading"><div><div className="eyebrow">{tr("ДОСЛІДЖЕННЯ YOUTUBE")}</div><h1>{tr("Коментарі YouTube")}</h1><p>{tr("Переглядайте обговорення, позначайте важливе та експортуйте коментарі.")}</p></div></div>
      <div className="overview-grid">
        <Card className="source-card"><CardHeader><div className="card-heading"><div><CardTitle>{tr("Додати відео")}</CardTitle><CardDescription>{tr("До 10 посилань, кожне з нового рядка.")}</CardDescription></div><div className="icon-box"><Video size={18}/></div></div></CardHeader><CardContent><label className="field-label" htmlFor="urls">{tr("Посилання на YouTube")}</label><Textarea id="urls" value={urls} onChange={e=>setUrls(e.target.value)} placeholder={'https://youtube.com/watch?v=...\nhttps://youtu.be/...'} className="url-input"/><div className="source-actions"><Button disabled={collecting} onClick={async()=>{setMessage("");setCollecting(true);try{const result=await post("/api/import",{urls});await refresh();showImportedComments(result.ids);setMessage(result.alreadyComplete?tr("Ці відео вже завантажено. Коментарі відкрито нижче."):tr("Завантаження розпочато. Коментарі з’являтимуться нижче."))}catch(e){setMessage((e as Error).message)}finally{setCollecting(false)}}}>{collecting?<LoaderCircle className="animate-spin"/>:<Play size={15}/>} {collecting?tr("Запускаємо…"):tr("Зібрати коментарі")}</Button></div>{message&&<p role="status" className="message">{translateError(message)}</p>}</CardContent></Card>
        <Card className="videos-card"><CardHeader><div className="card-heading"><div><CardTitle>{tr("Відео")} <span className="count-inline">{state.videos.length}</span></CardTitle><CardDescription>{tr("Стан завантаження коментарів.")}</CardDescription></div><div className="icon-box"><MessageSquare size={18}/></div></div></CardHeader><CardContent className="video-list">{state.videos.map(v=><div className="video-row" key={v.id}><div className="video-icon"><Play size={15}/></div><div className="video-copy"><div className="video-title">{v.title} {v.source==="demo"&&<Badge variant="secondary">{tr("Демо")}</Badge>}</div><div className="video-meta">{plural(v.roots,"коментар","коментарі","коментарів")} · {plural(v.replies,"відповідь","відповіді","відповідей")}{v.pending?tr(" · гілок залишилось: {0}", [v.pending]):""}</div>{v.error&&<div className="error-text">{translateError(v.error)}</div>}{(v.roots+v.replies)>0&&<><div className="video-actions"><button className="video-view" onClick={()=>showComments(v.id)}>{tr("Переглянути коментарі →")}</button><button className="video-view" aria-label={tr("Експортувати всі коментарі в CSV: {0}", [v.title])} onClick={()=>exportVideo(v.id,"csv")}>CSV ↓</button><button className="video-view" aria-label={tr("Експортувати всі коментарі в JSON: {0}", [v.title])} onClick={()=>exportVideo(v.id,"json")}>JSON ↓</button></div>{(v.status!=="complete"||v.pending>0)&&<div className="video-meta">{tr("Експорт міститиме лише вже завантажені коментарі.")}</div>}</>}</div><div className="video-status"><Badge variant={v.status==="complete"?"secondary":"outline"}>{v.status==="complete"&&!v.roots?tr("Немає коментарів"):tr(statusNames[v.status]||v.status)}</Badge>{v.source==="live"&&!['loading','queued','complete'].includes(v.status)&&<Button size="xs" variant="ghost" onClick={async()=>{try{await post("/api/resume",{id:v.id});await refresh()}catch(e){setMessage((e as Error).message)}}}>{tr("Продовжити")}</Button>}<Button size="xs" variant="ghost" aria-label={tr("Видалити відео: {0}", [v.title])} disabled={['loading','queued'].includes(v.status)} onClick={()=>deleteVideo(v)}>{tr("Видалити")}</Button></div></div>)}</CardContent></Card>
      </div>
      <section id="results" className="results-section"><div className="section-heading"><div><h2>{tr("Коментарі")}</h2><p>{tr("Переглядайте обговорення та зберігайте важливе.")}</p></div></div>
        <Card className="results-card"><Tabs value={tab} onValueChange={v=>{setTab(v);setSearch("")}}><div className="result-toolbar"><TabsList className="tabs-list"><TabsTrigger value="attention">{tr("Важливі")} <span>{important.length}</span></TabsTrigger><TabsTrigger value="comments">{tr("Усі коментарі")}</TabsTrigger></TabsList><div className="filters">{(tab==="comments"||tab==="attention")&&<div className="search-wrap"><Search size={16}/><Input aria-label={tr("Пошук коментарів")} placeholder={tr("Пошук")} value={search} onChange={e=>setSearch(e.target.value)}/></div>}<select aria-label={tr("Фільтр за відео")} value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">{tr("Оберіть відео")}</option>{state.videos.map(v=><option key={v.id} value={v.id}>{v.title}</option>)}</select><Button variant="outline" size="sm" onClick={exportCsv}><ArrowDownToLine/> CSV {selectedInFilter>0&&`(${selectedInFilter})`}</Button></div></div>
          {tab==="attention"&&(important.length?<div className="table-scroll"><Table><TableHeader><TableRow><TableHead className="check-col"><span className="sr-only">{tr("Вибрати")}</span></TableHead><TableHead>{tr("Коментар")}</TableHead><TableHead>{tr("Джерело")}</TableHead></TableRow></TableHeader><TableBody>{important.map(c=><TableRow key={c.id} className="attention-row"><TableCell>{selectBox(`comment:${c.id}`,tr("Вибрати коментар {0}", [c.author]))}</TableCell><TableCell><Badge variant="outline" className="important-badge">{tr("Позначено")}</Badge><p className="table-comment">{c.text}</p><span className="muted">{c.author} · {date(c.published)} · {c.parent_id?tr("Відповідь"):tr("Коментар")}</span></TableCell><TableCell className="source-cell"><strong>{videos.get(c.video_id)?.title}</strong>{link(c)}<button onClick={()=>openThread(c)}>{tr("Переглянути гілку")} <ChevronRight size={14}/></button><button onClick={()=>mark(c)}>{c.starred?tr("Прибрати позначку"):tr("Позначити")}</button></TableCell></TableRow>)}</TableBody></Table></div>:<Empty title={filter==="all"?tr("Оберіть відео"):tr("Важливих коментарів поки немає")} text={filter==="all"?tr("Оберіть відео у фільтрі, щоб переглянути його коментарі."):tr("Позначте коментар у загальному списку.")}/>)}
          {tab==="comments"&&(roots.length?<div className="result-list"><div className="comment-count">{tr("Показано")} {Math.min(visibleCount,roots.length)} {tr("із")} {roots.length} {tr("гілок")}</div>{roots.slice(0,visibleCount).map(c=><article className="thread-card" key={c.id} id={`thread-${c.id}`}><div className="item-heading"><div className="item-kicker">{videos.get(c.video_id)?.title} {videos.get(c.video_id)?.source==="demo"&&<Badge variant="secondary">{tr("Демо")}</Badge>}</div>{selectBox(`comment:${c.id}`,tr("Вибрати коментар {0}", [c.author]))}</div>{quote(c,c.text)}<div className="replies">{(replies.get(c.id)||[]).map(r=><React.Fragment key={r.id}>{quote(r,r.text)}<div className="reply-select">{selectBox(`comment:${r.id}`,tr("Вибрати відповідь {0}", [r.author]))} <span>{tr("Вибрати відповідь")}</span></div></React.Fragment>)}{!replies.get(c.id)?.length&&<span className="muted">{tr("Відповідей немає")}</span>}</div></article>)}{visibleCount<roots.length&&<Button variant="outline" className="show-more" onClick={()=>setVisibleCount(count=>count+30)}>{tr("Показати ще")}</Button>}</div>:<Empty title={filter!=="all"&&["loading","queued"].includes(videos.get(filter)?.status||"")?tr("Завантажуємо коментарі"):filter==="all"?tr("Оберіть відео"):tr("Коментарів не знайдено")} text={filter!=="all"&&["loading","queued"].includes(videos.get(filter)?.status||"")?tr("Вони з’являться тут автоматично після отримання."):filter==="all"?tr("Оберіть відео у фільтрі, щоб переглянути його коментарі."):tr("Перевірте стан відео або змініть пошук і фільтр.")}/>)}
        </Tabs></Card>
      </section></div>
      <div hidden={page!=="discovery"}><Discovery hasKey={state.hasKey} onImport={async(ids,demo)=>{if(!demo) {const result=await post("/api/import",{urls:ids.map(id=>`https://www.youtube.com/watch?v=${id}`).join("\n")});await refresh();setMessage(result.alreadyComplete?tr("Ці відео вже завантажено. Коментарі відкрито нижче."):tr("Завантаження розпочато. Коментарі з’являтимуться нижче."))} else {await post("/api/restore-demo",{ids});await refresh();setMessage(tr("Відкрито вигадані демокоментарі."))}setPage("workspace");showImportedComments(ids)}}/></div>
      <div hidden={page!=="video-discovery"}><VideoDiscovery hasKey={state.hasKey} onImport={async(ids,demo)=>{if(demo){await post("/api/restore-demo",{ids});setMessage(tr("Відкрито вигадані демокоментарі."))}else{const result=await post("/api/import",{urls:ids.map(id=>`https://www.youtube.com/watch?v=${id}`).join("\n")});setMessage(result.alreadyComplete?tr("Ці відео вже завантажено."):tr("Завантаження розпочато. Коментарі з’являтимуться нижче."))}await refresh();setPage("workspace");showImportedComments(ids)}}/></div>
      <div hidden={page!=="guide"}><Guide onNavigate={setPage}/></div>
      <div hidden={page!=="settings"} className="settings-page">
        <div className="page-heading"><div className="eyebrow">YOUTUBE API</div><h1>{tr("Налаштування")}</h1><p>{tr("Використовуйте власний ключ для пошуку та збору коментарів.")}</p></div>
        <Card><CardHeader><CardTitle>{tr("Ключ YouTube Data API")}</CardTitle><CardDescription>{tr("Ключ не є входом в обліковий запис YouTube. Запити використовують квоту проєкту Google Cloud, якому він належить.")}</CardDescription></CardHeader><CardContent>
          <div className="key-status"><Badge variant="outline">{state.keySource==="session"?tr("Особистий ключ додано"):state.keySource==="server"?tr("Використовується ключ сервера"):tr("Ключ не додано")}</Badge></div>
          <form onSubmit={async e=>{e.preventDefault();setKeyMessage("");setKeyBusy(true);try{await post("/api/key",{key:apiKey.trim()});setApiKey("");await refresh();setKeyMessage(tr("Ключ збережено. Його буде перевірено під час наступного запиту до YouTube."))}catch(e){setKeyMessage(translateError((e as Error).message))}finally{setKeyBusy(false)}}}>
            <label className="field-label" htmlFor="youtube-key">{tr("Ваш API-ключ")}</label><Input id="youtube-key" type="password" autoComplete="off" spellCheck={false} value={apiKey} onChange={e=>setApiKey(e.target.value)} placeholder={tr("Вставте ключ YouTube API")}/>
            <div className="settings-actions"><Button type="submit" disabled={keyBusy||!apiKey.trim()}>{tr("Зберегти ключ")}</Button>{state.keySource==="session"&&<Button type="button" variant="outline" disabled={keyBusy} onClick={async()=>{setKeyBusy(true);setKeyMessage("");try{await post("/api/key/remove");setApiKey("");await refresh();setKeyMessage(tr("Особистий ключ видалено з сесії."))}catch(e){setKeyMessage(translateError((e as Error).message))}finally{setKeyBusy(false)}}}>{tr("Видалити ключ")}</Button>}</div>
          </form>
          {keyMessage&&<p role="status" className="settings-message">{translateError(keyMessage)}</p>}
          <div className="settings-note"><p>{tr(state.hosted?"Ключ зберігається лише в пам’яті сервера до 12 годин або до перезапуску чи видалення. Серверний ключ у тестовому режимі вимкнено. Уже запущені завантаження продовжують використовувати початковий ключ.":"Ключ зберігається лише в пам’яті сервера до 12 годин або до перезапуску чи видалення. Після видалення використовується ключ сервера, якщо він налаштований. Уже запущені завантаження продовжують використовувати початковий ключ.")}</p><p>{tr("Відео й коментарі спільні для всіх користувачів цього сервера. Окремих облікових записів та приватних даних поки немає.")}</p><a className="inline-link" href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">{tr("Створити ключ у Google Cloud")} <ArrowUpRight size={13}/></a></div>
        </CardContent></Card>
      </div>
      </div>
    </main></div></div>
}
function Empty({title,text}:{title:string;text:string}) {return <div className="empty"><div className="empty-icon"><Star size={18}/></div><h3>{title}</h3><p>{text}</p></div>}

createRoot(document.getElementById("root")!).render(<App/>)
