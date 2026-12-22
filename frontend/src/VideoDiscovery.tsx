import { tr, translateError, getLocale } from "./i18n"
import React, { useState } from "react"
import { ArrowUpRight, GripVertical, LoaderCircle, Search, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { categories } from "./Discovery"

type Video = { id:string; title:string; channelTitle:string; description:string; published:string; thumbnail?:string|null; viewCount?:string|null; commentCount?:string|null; language?:string|null; languageSource?:string|null }
type Params = { query:string; language:string; includeUnknown:boolean; order:string; demo:boolean }
const count=(value?:string|null)=>value==null?tr("недоступно"):new Intl.NumberFormat(getLocale()).format(Number(value))
const date=(value:string)=>{const d=new Date(value);return isNaN(d.getTime())?value:d.toLocaleDateString(getLocale())}

export function VideoDiscovery({hasKey,onImport}:{hasKey:boolean;onImport:(ids:string[],demo:boolean)=>Promise<void>}) {
  const [category,setCategory]=useState(categories[0].id), [queryInput,setQueryInput]=useState(""), [language,setLanguage]=useState(""), [includeUnknown,setIncludeUnknown]=useState(false), [order,setOrder]=useState("relevance")
  const [params,setParams]=useState<Params|null>(null), [videos,setVideos]=useState<Video[]>([]), [next,setNext]=useState("")
  const [basket,setBasket]=useState<Video[]>([]), [basketDemo,setBasketDemo]=useState<boolean|null>(null)
  const [busy,setBusy]=useState(false), [error,setError]=useState(""), [dragging,setDragging]=useState(false)
  const current=categories.find(c=>c.id===category) || categories[0]
  const query=queryInput.trim() || (language==="en" || (!language && getLocale()==="en-US")?current.en:current.uk)
  const runSearch=async (p:Params,token="")=>{
    setBusy(true);setError("")
    try {
      const response=await fetch("/api/discovery/search-videos",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...p,pageToken:token})})
      const data=await response.json();if(!response.ok) throw new Error(data.error||tr("Не вдалося знайти відео."))
      if(token) setVideos(old=>[...old,...data.videos.filter((v:Video)=>!old.some(x=>x.id===v.id))])
      else setVideos(data.videos)
      setParams(p);setNext(data.nextPageToken||"")
    } catch(e) {setError((e as Error).message)} finally {setBusy(false)}
  }
  const clearResults=()=>{setVideos([]);setParams(null);setNext("");setError("");setDragging(false)}
  const clearBasket=()=>{setBasket([]);setBasketDemo(null);setError("")}
  const add=(video:Video)=>{
    if(!params) return
    if(basketDemo!==null && basketDemo!==params.demo) {setError(tr("Демо та реальні відео не можна змішувати. Очистьте добірку."));return}
    if(basket.some(v=>v.id===video.id)) {setError(tr("Це відео вже в добірці."));return}
    if(basket.length>=10) {setError(tr("У добірці може бути не більше 10 відео."));return}
    setError("");setBasketDemo(params.demo);setBasket(old=>[...old,video])
  }
  const remove=(id:string)=>{const remaining=basket.filter(v=>v.id!==id);setBasket(remaining);if(!remaining.length)setBasketDemo(null)}
  return <section className="discovery">
    <div className="page-heading"><div className="eyebrow">{tr("ПОШУК YOUTUBE")}</div><h1>{tr("Пошук відео")}</h1><p>{tr("Знайдіть відео за темою та додайте їх до збору коментарів.")}</p></div>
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
      {error&&<p role="alert" className="error-text discovery-error">{translateError(error)}</p>}
    </CardContent></Card>
    <div className="video-search-grid">
      <Card><CardHeader><div className="results-heading"><CardTitle>{tr("Результати")} {params?.demo&&tr("· Демо")}</CardTitle>{params&&<Button size="sm" variant="outline" disabled={busy} onClick={clearResults}>{tr("Очистити результати")}</Button>}</div><CardDescription>{params?tr("Запит: {0}", [params.query]):tr("Оберіть параметри та запустіть пошук.")}</CardDescription></CardHeader><CardContent>
        {params&&!videos.length&&<p className="muted">{tr("На цій сторінці відео немає. Змініть запит або завантажте більше.")}</p>}
        <div className="discovery-list">{videos.map(v=><div key={v.id} draggable={!busy} className="video-search-result" data-video-id={v.id} onDragStart={e=>{e.dataTransfer.effectAllowed="copy";e.dataTransfer.setData("text/plain",v.id)}}><GripVertical size={17} className="drag-grip"/>{v.thumbnail&&<img className="video-thumbnail" src={v.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer"/>}<div className="video-result-copy"><strong>{v.title}</strong><p>{v.channelTitle} · {date(v.published)}</p>{!params?.demo&&<><p>{tr("Перегляди:")} {count(v.viewCount)} {tr("· Коментарі:")} {count(v.commentCount)} {tr("· Мова")} {v.languageSource==="audio"?tr("аудіо"):v.languageSource==="metadata"?tr("опису"):""}: {v.language||tr("не вказана")}</p><a className="inline-link" href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer">YouTube <ArrowUpRight size={13}/></a></>}</div><Button size="sm" variant="outline" disabled={busy||basket.some(x=>x.id===v.id)} onClick={()=>add(v)}>{basket.some(x=>x.id===v.id)?tr("Додано"):tr("Додати")}</Button></div>)}</div>
        {next&&params&&<Button variant="outline" className="discovery-more" disabled={busy} onClick={()=>runSearch(params,next)}>{tr("Більше відео")}</Button>}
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
