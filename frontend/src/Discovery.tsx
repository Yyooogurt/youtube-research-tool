import { tr, translateError, getLocale } from "./i18n"
import React, { useState } from "react"
import { ArrowUpRight, GripVertical, LoaderCircle, Play, Search, Trash2, UserRound } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"

export type Channel = { id:string; title:string; description:string; thumbnail?:string|null; trailerId?:string|null; defaultLanguage?:string|null; subscriberCount?:string|null; videoCount?:string|null }
type SearchParams = { query:string; language:string; demo:boolean; includeUnknown:boolean }
export type SavedChannel = { channel:Channel; demo:boolean }
export const categories = [
  {id:"business",label:"Бізнес і підприємництво",uk:"бізнес",en:"business",keywords:["entrepreneurship","business strategy","small business","бізнес ідеї"]},
  {id:"ecommerce",label:"Електронна комерція",uk:"ecommerce",en:"ecommerce",keywords:["Shopify","marketplace","online store","Etsy"]},
  {id:"erp",label:"ERP та інтеграції",uk:"ERP інтеграція",en:"ERP integration",keywords:["ERP","API integration","inventory management","синхронізація"]},
  {id:"crm",label:"CRM і продажі",uk:"CRM продажі",en:"CRM sales",keywords:["Salesforce","HubSpot","sales pipeline","управління клієнтами"]},
  {id:"automation",label:"Автоматизація бізнесу",uk:"автоматизація бізнесу",en:"business automation",keywords:["workflow automation","no-code","Zapier","автоматизація процесів"]},
  {id:"apps",label:"Застосунки та сервіси",uk:"програми для бізнесу",en:"business software",keywords:["SaaS","productivity apps","software review","корисні програми"]},
  {id:"web",label:"Сайти та веброзробка",uk:"веброзробка",en:"web development",keywords:["website development","web apps","UX design","розробка сайтів"]},
  {id:"marketing",label:"Маркетинг",uk:"маркетинг бізнес",en:"business marketing",keywords:["digital marketing","content marketing","lead generation","маркетинг"]},
  {id:"seo",label:"SEO та аналітика",uk:"SEO аналітика",en:"SEO analytics",keywords:["SEO","Google Analytics","conversion rate","пошукова оптимізація"]},
  {id:"operations",label:"Операційне управління",uk:"управління бізнесом",en:"business operations",keywords:["operations management","business processes","supply chain","операційний менеджмент"]},
  {id:"finance",label:"Фінанси та облік",uk:"фінанси бізнесу",en:"business finance",keywords:["financial planning","accounting software","cash flow","фінансовий облік"]},
  {id:"logistics",label:"Логістика та склад",uk:"логістика склад",en:"warehouse logistics",keywords:["warehouse management","inventory","fulfillment","складський облік"]},
  {id:"product",label:"Продукт і стартапи",uk:"стартап продукт",en:"startup product management",keywords:["product management","MVP","startup","управління продуктом"]},
  {id:"security",label:"Кібербезпека",uk:"кібербезпека бізнес",en:"business cybersecurity",keywords:["cybersecurity","data privacy","security audit","захист даних"]},
  {id:"healthcare",label:"Охорона здоров’я та медицина",uk:"медичний бізнес",en:"healthcare business",keywords:["healthcare technology","medical practice","patient portal","управління клінікою"]},
  {id:"wellness",label:"Здоровий спосіб життя та wellness",uk:"wellness здоровий спосіб життя бізнес",en:"wellness business",keywords:["wellness business","fitness studio","wellness apps","оздоровчий бізнес"]},
  {id:"entertainment",label:"Розваги та медіа",uk:"розважальний бізнес медіа",en:"entertainment media business",keywords:["entertainment business","media production","event platform","розважальний бізнес"]},
  {id:"realestate",label:"Нерухомість",uk:"нерухомість бізнес агенція",en:"real estate business",keywords:["real estate technology","property management","real estate marketing","управління нерухомістю"]},
  {id:"education",label:"Освіта та онлайн-навчання",uk:"освітній бізнес онлайн навчання",en:"education business online learning",keywords:["edtech","online courses","learning platform","освітня платформа"]},
  {id:"hospitality",label:"Готелі та туризм",uk:"готельний бізнес туризм",en:"hospitality tourism business",keywords:["hotel management","travel technology","booking system","готельний бізнес"]},
  {id:"restaurants",label:"Ресторани та їжа",uk:"ресторанний бізнес",en:"restaurant business",keywords:["restaurant management","food delivery","restaurant marketing","ресторанний бізнес"]},
  {id:"retail",label:"Роздрібна торгівля",uk:"роздрібна торгівля бізнес",en:"retail business",keywords:["retail technology","omnichannel retail","point of sale","роздрібна торгівля"]},
  {id:"manufacturing",label:"Виробництво",uk:"виробництво промисловість бізнес",en:"manufacturing business",keywords:["manufacturing technology","production management","industry 4.0","управління виробництвом"]},
  {id:"construction",label:"Будівництво та ремонт",uk:"будівельний бізнес",en:"construction business",keywords:["construction management","construction technology","contractor business","будівельна компанія"]},
  {id:"legal",label:"Юридичні послуги",uk:"юридичний бізнес",en:"legal services business",keywords:["legal technology","law firm marketing","client portal","юридична компанія"]},
  {id:"beauty",label:"Краса та косметологія",uk:"бізнес краса косметологія",en:"beauty business",keywords:["beauty salon business","spa management","salon booking","салон краси"]},
  {id:"events",label:"Події та організація заходів",uk:"організація заходів бізнес",en:"event planning business",keywords:["event management","event marketing","ticketing platform","організація подій"]},
  {id:"automotive",label:"Автомобілі та автосервіс",uk:"автомобільний бізнес автосервіс",en:"automotive business",keywords:["auto repair business","car dealership","automotive marketing","автосервіс"]},
  {id:"agriculture",label:"Агробізнес",uk:"агробізнес фермерство",en:"agriculture business",keywords:["agribusiness","farm management","agtech","управління фермою"]},
  {id:"nonprofit",label:"Неприбуткові організації",uk:"громадська організація благодійність",en:"nonprofit organization",keywords:["nonprofit fundraising","donation platform","community engagement","благодійна організація"]},
  {id:"custom",label:"Власний запит",uk:"",en:"",keywords:[]},
]
const count = (value?:string|null) => value==null ? tr("недоступно") : new Intl.NumberFormat(getLocale()).format(Number(value))
async function post(path:string,body:object) {
  const response=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})
  const data=await response.json()
  if(!response.ok) throw new Error(data.error||tr("Не вдалося виконати запит."))
  return data
}

export function Discovery({hasKey,savedChannels,setSavedChannels,onOpenVideos}:{hasKey:boolean;savedChannels:SavedChannel[];setSavedChannels:React.Dispatch<React.SetStateAction<SavedChannel[]>>;onOpenVideos:(channel?:SavedChannel)=>void}) {
  const [category,setCategory]=useState(categories[0].id), [tags,setTags]=useState(""), [language,setLanguage]=useState(""), [includeUnknown,setIncludeUnknown]=useState(false)
  const [channels,setChannels]=useState<Channel[]>([])
  const [dragging,setDragging]=useState(false)
  const [searchParams,setSearchParams]=useState<SearchParams|null>(null), [nextChannels,setNextChannels]=useState("")
  const [busy,setBusy]=useState(""), [error,setError]=useState("")
  const selectedCategory=categories.find(c=>c.id===category) || categories[0]
  const query=tags.trim() || (language==="en" || (!language && getLocale()==="en-US")?selectedCategory.en:selectedCategory.uk)
  const runSearch=async (params:SearchParams,token="")=>{
    setBusy("search");setError("")
    try {
      const data=await post("/api/discovery/search",{...params,pageToken:token})
      if(token) setChannels(old=>[...old,...data.channels.filter((c:Channel)=>!old.some(x=>x.id===c.id))])
      else setChannels(data.channels)
      setSearchParams(params);setNextChannels(data.nextPageToken||"")
    } catch(e) {setError((e as Error).message)} finally {setBusy("")}
  }
  const clearResults=()=>{setChannels([]);setSearchParams(null);setNextChannels("");setError("");setDragging(false)}
  const addChannel=(chosen:Channel,demo:boolean)=>{
    setSavedChannels(old=>old.some(item=>item.channel.id===chosen.id&&item.demo===demo)?old:[...old,{channel:chosen,demo}])
  }
  const removeChannel=(id:string,demo:boolean)=>setSavedChannels(old=>old.filter(item=>item.channel.id!==id||item.demo!==demo))
  return <section className="discovery">
    <div className="page-heading"><div className="eyebrow">{tr("ПОШУК YOUTUBE")}</div><h1>{tr("Пошук каналів")}</h1><p>{tr("Знайдіть канали, додайте їх до добірки та перейдіть до їхніх відео.")}</p></div>
    <Card><CardHeader><CardTitle>{tr("Знайти канали")}</CardTitle><CardDescription>{tr("Категорія та ключові слова формують запит до YouTube.")}</CardDescription></CardHeader><CardContent>
      <form className="discovery-form" onSubmit={e=>{e.preventDefault();runSearch({query,language,demo:false,includeUnknown})}}>
        <div><label className="field-label" htmlFor="channel-category">{tr("Категорія")}</label><select id="channel-category" value={category} onChange={e=>{setCategory(e.target.value);setTags("")}}>{categories.map(c=><option key={c.id} value={c.id}>{tr(c.label)}</option>)}</select></div>
        <div><label className="field-label" htmlFor="channel-tags">{tr("Власний запит")}</label><Input id="channel-tags" placeholder={language==="en" || (!language && getLocale()==="en-US")?selectedCategory.en||tr("Ключові слова"):selectedCategory.uk||tr("Ключові слова")} value={tags} maxLength={150} onChange={e=>setTags(e.target.value)}/></div>
        <div><label className="field-label" htmlFor="channel-language">{tr("Мова")}</label><select id="channel-language" value={language} onChange={e=>setLanguage(e.target.value)}><option value="">{tr("Будь-яка")}</option><option value="uk">{tr("Українська")}</option><option value="en">{tr("Англійська")}</option></select></div>
        <Button type="submit" disabled={!!busy||!query.trim()||!hasKey}>{busy==="search"?<LoaderCircle className="animate-spin"/>:<Search/>} {tr("Знайти")}</Button>
        <Button type="button" variant="outline" disabled={!!busy} onClick={()=>runSearch({query:query||"бізнес",language,demo:true,includeUnknown})}>{tr("Спробувати демо")}</Button>
      </form>
      {selectedCategory.keywords.length>0&&<div className="keyword-list"><span>{tr("Варіанти запиту:")}</span>{selectedCategory.keywords.map(word=><button type="button" key={word} onClick={()=>setTags(word)}>{word}</button>)}</div>}
      {language&&<label className="language-option"><Checkbox checked={includeUnknown} onCheckedChange={v=>setIncludeUnknown(v===true)}/> {tr("Показувати канали, де YouTube не вказав мову")}</label>}
      <p className="discovery-hint">{tr("Запит:")} {query || tr("вкажіть ключові слова")}{tr(". Варіанти замінюють запит, а не додають зайві обов’язкові слова. Мова фільтрується за мовою назви й опису каналу, не відео. Для багатьох каналів YouTube не вказує мову. Варіанти підібрані вручну, не є рейтингом популярності. Кожна сторінка витрачає квоту API.")}{!hasKey&&tr(" Для реального пошуку додайте ключ YouTube API у налаштуваннях.")}</p>
      {error&&<p role="alert" className="error-text discovery-error">{translateError(error)}</p>}
    </CardContent></Card>
    <div className="channel-research-grid">
      <Card><CardHeader><div className="results-heading"><CardTitle>{tr("Канали")} {searchParams?.demo&&<Badge variant="secondary">{tr("Демо")}</Badge>}</CardTitle>{searchParams&&<Button size="sm" variant="outline" disabled={!!busy} onClick={clearResults}>{tr("Очистити результати")}</Button>}</div><CardDescription>{searchParams?(searchParams.demo?tr("Вигадані приклади для ознайомлення."):tr("Запит: {0}", [searchParams.query])):tr("Оберіть параметри та запустіть пошук.")}</CardDescription></CardHeader><CardContent className="discovery-list">
        {searchParams&&!channels.length&&<p className="muted">{tr("На цій сторінці відповідних каналів немає. Змініть запит або завантажте більше каналів.")}</p>}
        {channels.map(c=><div key={c.id} draggable={!busy} onDragStart={e=>{e.dataTransfer.effectAllowed="copy";e.dataTransfer.setData("application/x-research-channel",c.id)}} className="discovery-channel channel-search-result"><GripVertical size={17} className="drag-grip"/><div className="channel-avatar">{c.thumbnail?<img src={c.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<UserRound size={20}/>}</div><div className="channel-details"><strong>{c.title}</strong><p>{c.description}</p>{!searchParams?.demo&&<><p>{tr("Мова опису:")} {c.defaultLanguage||tr("не вказана")} {tr("· Підписники:")} {count(c.subscriberCount)} {tr("· Відео:")} {count(c.videoCount)}</p><a href={`https://www.youtube.com/channel/${c.id}`} target="_blank" rel="noreferrer" className="inline-link">YouTube <ArrowUpRight size={13}/></a>{c.trailerId&&<a href={`https://www.youtube.com/watch?v=${c.trailerId}`} target="_blank" rel="noreferrer" className="channel-trailer"><img src={`https://i.ytimg.com/vi/${c.trailerId}/mqdefault.jpg`} alt="" loading="lazy" referrerPolicy="no-referrer"/><span><Play size={14}/> {tr("Трейлер каналу")}</span></a>}</>}</div><div className="channel-result-actions"><Button size="sm" variant="outline" disabled={!!busy||savedChannels.some(item=>item.channel.id===c.id&&item.demo===searchParams?.demo)} onClick={()=>searchParams&&addChannel(c,searchParams.demo)}>{savedChannels.some(item=>item.channel.id===c.id&&item.demo===searchParams?.demo)?tr("Додано"):tr("Додати")}</Button><Button size="sm" variant="ghost" disabled={!!busy||(!searchParams?.demo&&!hasKey)} onClick={()=>{if(searchParams){addChannel(c,searchParams.demo);onOpenVideos({channel:c,demo:searchParams.demo})}}}>{tr("Відео")}</Button></div></div>)}
        {nextChannels&&searchParams&&<Button variant="outline" className="discovery-more" disabled={!!busy} onClick={()=>runSearch(searchParams,nextChannels)}>{tr("Більше каналів")}</Button>}
      </CardContent></Card>
      <Card><CardHeader><div className="results-heading"><CardTitle>{tr("Добірка каналів")} · {savedChannels.length}</CardTitle>{savedChannels.length>0&&<Button size="sm" variant="outline" disabled={!!busy} onClick={()=>setSavedChannels([])}>{tr("Очистити добірку")}</Button>}</div><CardDescription>{tr("Перетягніть канали сюди або натисніть «Додати».")}</CardDescription></CardHeader><CardContent>
        <div className={`video-drop-zone channel-drop-zone ${dragging?"is-dragging":""}`} aria-label={tr("Добірка каналів")} onDragOver={e=>{if(Array.from(e.dataTransfer.types).includes("application/x-research-channel")){e.preventDefault();e.dataTransfer.dropEffect="copy";setDragging(true)}}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false)}} onDrop={e=>{e.preventDefault();setDragging(false);const chosen=channels.find(c=>c.id===e.dataTransfer.getData("application/x-research-channel"));if(chosen&&searchParams)addChannel(chosen,searchParams.demo)}}>
          {!savedChannels.length?<p className="muted">{tr("Додайте канали, щоб переглянути їхні відео на наступному кроці.")}</p>:savedChannels.map(item=><div className="saved-channel" key={`${item.demo}:${item.channel.id}`}><div className="channel-avatar">{item.channel.thumbnail?<img src={item.channel.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<UserRound size={18}/>}</div><div className="saved-channel-name"><strong>{item.channel.title}</strong>{item.demo&&<Badge variant="secondary">{tr("Демо")}</Badge>}</div><Button size="sm" variant="outline" disabled={!!busy||(!item.demo&&!hasKey)} onClick={()=>onOpenVideos(item)}>{tr("Відео")}</Button><Button size="icon-sm" variant="ghost" disabled={!!busy} aria-label={tr("Прибрати канал: {0}",[item.channel.title])} onClick={()=>removeChannel(item.channel.id,item.demo)}><Trash2 size={16}/></Button></div>)}
        </div><p className="discovery-hint">{tr("Канали доступні у вкладці «Пошук відео» до оновлення сторінки.")}</p><Button className="discovery-import" disabled={!savedChannels.length} onClick={()=>onOpenVideos()}>{tr("Перейти до відео")} ({savedChannels.length})</Button>
      </CardContent></Card>
    </div>
  </section>
}
