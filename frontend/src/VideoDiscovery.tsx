import { tr, translateError, getLocale } from "./i18n"
import React, { useEffect, useRef, useState } from "react"
import { ArrowUpRight, GripVertical, LoaderCircle, Search, Trash2, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { categories, type SavedChannel } from "./Discovery"

type Video = { id:string; title:string; channelTitle:string; description:string; published:string; thumbnail?:string|null; viewCount?:string|null; commentCount?:string|null; language?:string|null; languageSource?:string|null }
type Params = { query:string; language:string; includeUnknown:boolean; order:string; demo:boolean }
const count=(value?:string|null)=>value==null?tr("недоступно"):new Intl.NumberFormat(getLocale()).format(Number(value))
const date=(value:string)=>{const d=new Date(value);return isNaN(d.getTime())?value:d.toLocaleDateString(getLocale())}

export function VideoDiscovery({hasKey,savedChannels,openChannel,onChannelOpened,onNavigateChannels,onImport}:{hasKey:boolean;savedChannels:SavedChannel[];openChannel:SavedChannel|null;onChannelOpened:()=>void;onNavigateChannels:()=>void;onImport:(ids:string[],demo:boolean)=>Promise<void>}) {
  const [category,setCategory]=useState(categories[0].id), [queryInput,setQueryInput]=useState(""), [language,setLanguage]=useState(""), [includeUnknown,setIncludeUnknown]=useState(false), [order,setOrder]=useState("relevance")
  const [params,setParams]=useState<Params|null>(null), [videos,setVideos]=useState<Video[]>([]), [next,setNext]=useState("")
  const [channelResult,setChannelResult]=useState<SavedChannel|null>(null)
  const [videoFilter,setVideoFilter]=useState("")
  const [basket,setBasket]=useState<Video[]>([]), [basketDemo,setBasketDemo]=useState<boolean|null>(null)
  const [busy,setBusy]=useState(false), [error,setError]=useState(""), [dragging,setDragging]=useState(false)
  const requestId=useRef(0)
  const current=categories.find(c=>c.id===category) || categories[0]
  const query=queryInput.trim() || (language==="en" || (!language && getLocale()==="en-US")?current.en:current.uk)
  const runSearch=async (p:Params,token="")=>{
    const request=++requestId.current
    setBusy(true);setError("")
    if(!token) {setParams(p);setChannelResult(null);setVideos([]);setNext("");setVideoFilter("")}
    try {
      const response=await fetch("/api/discovery/search-videos",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...p,pageToken:token})})
      const data=await response.json();if(!response.ok) throw new Error(data.error||tr("Не вдалося знайти відео."))
      if(request!==requestId.current) return
      if(token) setVideos(old=>[...old,...data.videos.filter((v:Video)=>!old.some(x=>x.id===v.id))])
      else setVideos(data.videos)
      setParams(p);setNext(data.nextPageToken||"")
    } catch(e) {if(request===requestId.current)setError((e as Error).message)} finally {if(request===requestId.current)setBusy(false)}
  }
  const loadChannel=async (item:SavedChannel,token="")=>{
    const request=++requestId.current
    setBusy(true);setError("")
    if(!token) {setChannelResult(item);setParams(null);setVideos([]);setNext("");setVideoFilter("");requestAnimationFrame(()=>document.getElementById("video-discovery-results")?.scrollIntoView({behavior:"smooth",block:"start"}))}
    try {
      const response=await fetch("/api/discovery/videos",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({channelId:item.channel.id,pageToken:token,demo:item.demo})})
      const data=await response.json();if(!response.ok) throw new Error(data.error||tr("Не вдалося знайти відео."))
      if(request!==requestId.current) return
      const found:Video[]=data.videos.map((v:Video)=>({...v,channelTitle:item.channel.title}))
      if(token) setVideos(old=>[...old,...found.filter(v=>!old.some(x=>x.id===v.id))])
      else setVideos(found)
      setNext(data.nextPageToken||"")
    } catch(e) {if(request===requestId.current)setError((e as Error).message)} finally {if(request===requestId.current)setBusy(false)}
  }
  useEffect(()=>{if(openChannel){void loadChannel(openChannel);onChannelOpened()}},[openChannel])
  useEffect(()=>{if(channelResult&&!savedChannels.some(item=>item.channel.id===channelResult.channel.id&&item.demo===channelResult.demo)){requestId.current++;setChannelResult(null);setVideos([]);setNext("");setBusy(false);setError("")}},[savedChannels,channelResult])
  const clearResults=()=>{requestId.current++;setVideos([]);setParams(null);setChannelResult(null);setNext("");setBusy(false);setError("");setDragging(false)}
  const clearBasket=()=>{setBasket([]);setBasketDemo(null);setError("")}
  const add=(video:Video)=>{
    const demo=channelResult?.demo ?? params?.demo
    if(demo===undefined) return
    if(basketDemo!==null && basketDemo!==demo) {setError(tr("Демо та реальні відео не можна змішувати. Очистьте добірку."));return}
    if(basket.some(v=>v.id===video.id)) {setError(tr("Це відео вже в добірці."));return}
    if(basket.length>=10) {setError(tr("У добірці може бути не більше 10 відео."));return}
    setError("");setBasketDemo(demo);setBasket(old=>[...old,video])
  }
  const remove=(id:string)=>{const remaining=basket.filter(v=>v.id!==id);setBasket(remaining);if(!remaining.length)setBasketDemo(null)}
  const visibleVideos=channelResult?videos.filter(v=>`${v.title} ${v.description}`.toLocaleLowerCase().includes(videoFilter.trim().toLocaleLowerCase())):videos
  const popularVideo=channelResult&&!channelResult.demo?videos.filter(v=>v.viewCount!=null&&/^\d+$/.test(v.viewCount)).reduce<Video|null>((best,v)=>!best||Number(v.viewCount)>Number(best.viewCount)?v:best,null):null
  return <section className="discovery">
    <div className="page-heading"><div className="eyebrow">{tr("ПОШУК YOUTUBE")}</div><h1>{tr("Пошук відео")}</h1><p>{tr("Оберіть канал із добірки або знайдіть окремі відео за темою.")}</p></div>
    <Card className="saved-channels-panel"><CardHeader><div className="results-heading"><CardTitle>{tr("Ваші канали")} · {savedChannels.length}</CardTitle><Button size="sm" variant="outline" onClick={onNavigateChannels}>{tr("Пошук каналів")}</Button></div><CardDescription>{tr("Оберіть канал, щоб завантажити його відео. Потім додайте потрібні відео до добірки коментарів.")}</CardDescription></CardHeader><CardContent>
      {!savedChannels.length?<p className="muted">{tr("Каналів ще немає. Знайдіть і додайте їх у вкладці «Пошук каналів».")}</p>:<div className="saved-channel-list">{savedChannels.map(item=><div className="saved-channel" key={`${item.demo}:${item.channel.id}`}><div className="channel-avatar">{item.channel.thumbnail?<img src={item.channel.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<UserRound size={18}/>}</div><div className="saved-channel-name"><strong>{item.channel.title}</strong>{item.demo&&<span className="muted">{tr("Демо")}</span>}</div><Button size="sm" variant={channelResult?.channel.id===item.channel.id&&channelResult.demo===item.demo?"secondary":"outline"} disabled={busy||(!item.demo&&!hasKey)} onClick={()=>loadChannel(item)}>{tr("Показати відео")}</Button></div>)}</div>}
      {!hasKey&&savedChannels.some(item=>!item.demo)&&<p className="discovery-hint">{tr("Щоб завантажити відео реальних каналів, додайте ключ YouTube API у налаштуваннях.")}</p>}
    </CardContent></Card>
    <Card><CardHeader><CardTitle>{tr("Знайти відео")}</CardTitle><CardDescription>{tr("Оберіть категорію або введіть власний запит.")}</CardDescription></CardHeader><CardContent>
      <form className="discovery-form" onSubmit={e=>{e.preventDefault();runSearch({query,language,includeUnknown,order,demo:false})}}>
        <div><label className="field-label" htmlFor="video-category">{tr("Категорія")}</label><select id="video-category" value={category} onChange={e=>{setCategory(e.target.value);setQueryInput("")}}>{categories.map(c=><option key={c.id} value={c.id}>{tr(c.label)}</option>)}</select></div>
        <div><label className="field-label" htmlFor="video-query">{tr("Власний запит")}</label><Input id="video-query" value={queryInput} maxLength={150} placeholder={language==="en" || (!language && getLocale()==="en-US")?current.en||tr("Ключові слова"):current.uk||tr("Ключові слова")} onChange={e=>setQueryInput(e.target.value)}/></div>
        <div><label className="field-label" htmlFor="video-language">{tr("Мова")}</label><select id="video-language" value={language} onChange={e=>setLanguage(e.target.value)}><option value="">{tr("Будь-яка")}</option><option value="uk">{tr("Українська")}</option><option value="en">{tr("Англійська")}</option></select></div>
        <div><label className="field-label" htmlFor="video-order">{tr("Сортування")}</label><select id="video-order" value={order} onChange={e=>setOrder(e.target.value)}><option value="relevance">{tr("За відповідністю")}</option><option value="date">{tr("Найновіші")}</option><option value="viewCount">{tr("За переглядами")}</option></select></div>
        <Button type="submit" disabled={busy||!query||!hasKey}>{busy?<LoaderCircle className="animate-spin"/>:<Search/>} {tr("Знайти")}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={()=>runSearch({query:query||"бізнес",language,includeUnknown,order,demo:true})}>{tr("Спробувати демо")}</Button>
      </form>
      {current.keywords.length>0&&<div className="keyword-list"><span>{tr("Варіанти запиту:")}</span>{current.keywords.map(word=><button type="button" key={word} onClick={()=>setQueryInput(word)}>{word}</button>)}</div>}
      {language&&<label className="language-option"><Checkbox checked={includeUnknown} onCheckedChange={v=>setIncludeUnknown(v===true)}/> {tr("Показувати відео без зазначеної мови")}</label>}
      <p className="discovery-hint">{tr("Запит:")} {query||tr("вкажіть ключові слова")}{tr(". Мова перевіряється за метаданими аудіо, а якщо їх немає — назви й опису; це не гарантує мову відео. YouTube може не вказувати мову. Кожна сторінка пошуку витрачає квоту API.")}{!hasKey&&tr(" Для реального пошуку додайте ключ YouTube API у налаштуваннях.")}</p>
    </CardContent></Card>
    <div className="video-search-grid" id="video-discovery-results">
      <Card><CardHeader><div className="results-heading"><CardTitle>{tr("Результати")} {(channelResult?.demo??params?.demo)&&tr("· Демо")}</CardTitle>{(params||channelResult)&&<Button size="sm" variant="outline" disabled={busy} onClick={clearResults}>{tr("Очистити результати")}</Button>}</div><CardDescription>{channelResult?tr("Відео каналу: {0}",[channelResult.channel.title]):params?tr("Запит: {0}", [params.query]):tr("Оберіть канал або запустіть пошук відео.")}</CardDescription></CardHeader><CardContent>
        {error&&<p role="alert" className="error-text discovery-error">{translateError(error)}</p>}
        {busy&&<p role="status" className="discovery-hint">{tr("Завантажуємо відео…")}</p>}
        {popularVideo&&<div className="channel-feature"><div className="channel-feature-label">{tr("Найбільше переглядів серед завантажених відео")}</div><a href={`https://www.youtube.com/watch?v=${popularVideo.id}`} target="_blank" rel="noreferrer">{popularVideo.thumbnail&&<img src={popularVideo.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer"/>}<span><strong>{popularVideo.title}</strong><small>{count(popularVideo.viewCount)} {tr("переглядів · YouTube ↗")}</small></span></a></div>}
        {channelResult&&videos.length>0&&<><Input aria-label={tr("Фільтр відео за текстом")} placeholder={tr("Пошук у завантажених відео")} value={videoFilter} onChange={e=>setVideoFilter(e.target.value)}/><p className="discovery-hint">{tr("Пошук у назвах та описах уже завантажених відео.")}</p></>}
        {(params||channelResult)&&!videos.length&&!busy&&!error&&<p className="muted">{tr("На цій сторінці відео немає. Змініть запит або завантажте більше.")}</p>}
        {channelResult&&videos.length>0&&!visibleVideos.length&&<p className="muted">{tr("Відео не знайдено. Змініть фільтр або оберіть інший канал.")}</p>}
        <div className="discovery-list">{visibleVideos.map(v=><div key={v.id} draggable={!busy} className="video-search-result" data-video-id={v.id} onDragStart={e=>{e.dataTransfer.effectAllowed="copy";e.dataTransfer.setData("text/plain",v.id)}}><GripVertical size={17} className="drag-grip"/>{v.thumbnail&&<img className="video-thumbnail" src={v.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer"/>}<div className="video-result-copy"><strong>{v.title}</strong><p>{v.channelTitle} · {date(v.published)}</p>{!(channelResult?.demo??params?.demo)&&<><p>{tr("Перегляди:")} {count(v.viewCount)} {tr("· Коментарі:")} {count(v.commentCount)} {!channelResult&&<>{tr("· Мова")} {v.languageSource==="audio"?tr("аудіо"):v.languageSource==="metadata"?tr("опису"):""}: {v.language||tr("не вказана")}</>}</p><a className="inline-link" href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer">YouTube <ArrowUpRight size={13}/></a></>}</div><Button size="sm" variant="outline" disabled={busy||basket.some(x=>x.id===v.id)} onClick={()=>add(v)}>{basket.some(x=>x.id===v.id)?tr("Додано"):tr("Додати")}</Button></div>)}</div>
        {next&&(params||channelResult)&&<Button variant="outline" className="discovery-more" disabled={busy} onClick={()=>channelResult?loadChannel(channelResult,next):params&&runSearch(params,next)}>{tr("Більше відео")}</Button>}
      </CardContent></Card>
      <Card><CardHeader><div className="results-heading"><CardTitle>{tr("Добірка ·")} {basket.length}/10</CardTitle>{basket.length>0&&<Button size="sm" variant="outline" disabled={busy} onClick={clearBasket}>{tr("Очистити добірку")}</Button>}</div><CardDescription>{tr("Перетягніть відео сюди або натисніть «Додати».")}</CardDescription></CardHeader><CardContent>
        <div className={`video-drop-zone ${dragging?"is-dragging":""}`} aria-label={tr("Добірка відео для збору коментарів")} onDragOver={e=>{e.preventDefault();e.dataTransfer.dropEffect="copy";setDragging(true)}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false)}} onDrop={e=>{e.preventDefault();setDragging(false);const id=e.dataTransfer.getData("text/plain");const video=videos.find(v=>v.id===id);if(video)add(video)}}>
          {!basket.length?<p className="muted">{tr("Тут з’являться вибрані відео.")}</p>:basket.map(v=><div className="basket-item" key={v.id}><span>{v.title}</span><button aria-label={tr("Прибрати відео: {0}", [v.title])} onClick={()=>remove(v.id)}><Trash2 size={16}/></button></div>)}
        </div>
        <Button className="discovery-import" disabled={busy||!basket.length} onClick={async()=>{setBusy(true);setError("");try{await onImport(basket.map(v=>v.id),!!basketDemo);setBasket([]);setBasketDemo(null)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}}>{busy&&<LoaderCircle className="animate-spin"/>}{basketDemo?tr("Переглянути демокоментарі"):tr("Зібрати коментарі")} ({basket.length})</Button>
      </CardContent></Card>
    </div>
  </section>
}
