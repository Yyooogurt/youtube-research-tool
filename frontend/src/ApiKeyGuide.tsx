import { ArrowUpRight } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { tr } from "./i18n"

export function ApiKeyGuide() {
  return <Card id="api-key-guide" className="api-key-guide">
    <CardHeader>
      <CardTitle>{tr("Як отримати API-ключ")}</CardTitle>
      <CardDescription>{tr("Створіть власний ключ у Google Cloud і додайте його вище.")}</CardDescription>
    </CardHeader>
    <CardContent>
      <ol className="api-key-steps">
        <li><strong>{tr("Увійдіть і створіть проєкт")}</strong><p>{tr("Відкрийте Google Cloud Console, увійдіть у свій Google-акаунт і створіть або виберіть проєкт у верхньому меню.")}</p><a className="inline-link" href="https://console.cloud.google.com/projectselector2/home/dashboard" target="_blank" rel="noreferrer">{tr("Відкрити Google Cloud Console")} <ArrowUpRight size={13}/></a></li>
        <li><strong>{tr("Увімкніть YouTube Data API v3")}</strong><p>{tr("Переконайтеся, що вибрано потрібний проєкт, відкрийте сторінку API та натисніть Enable (Увімкнути). Якщо API вже ввімкнено, переходьте далі.")}</p><a className="inline-link" href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noreferrer">{tr("Відкрити YouTube Data API v3")} <ArrowUpRight size={13}/></a></li>
        <li><strong>{tr("Створіть ключ")}</strong><p>{tr("У тому самому проєкті відкрийте Credentials (Облікові дані), натисніть Create credentials → API key. Оберіть звичайний API-ключ без прив’язки до сервісного акаунта.")}</p><a className="inline-link" href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">{tr("Відкрити Credentials")} <ArrowUpRight size={13}/></a></li>
        <li><strong>{tr("Обмежте доступ ключа")}</strong><p>{tr("Під час створення або в налаштуваннях ключа в API restrictions оберіть Restrict key і лише YouTube Data API v3, потім збережіть. Не використовуйте обмеження Websites: запити надсилає сервер, а не браузер. Якщо відома стала зовнішня IP-адреса сервера, можна додатково дозволити її в Application restrictions → IP addresses.")}</p></li>
        <li><strong>{tr("Додайте ключ у застосунок")}</strong><p>{tr("Скопіюйте ключ, вставте його в поле вище та натисніть «Зберегти ключ». Перевірка відбудеться під час першого пошуку або завантаження коментарів.")}</p></li>
      </ol>
      <div className="api-key-tips">
        <p>{tr("Не надсилайте ключ іншим людям і не публікуйте його. Якщо він став відомий стороннім, видаліть або замініть його в Google Cloud.")}</p>
        <p>{tr("Запити витрачають квоту вашого проєкту. Якщо виникла помилка, перевірте вибраний проєкт, увімкнене API, обмеження ключа та квоту; нові налаштування можуть застосуватися не одразу.")}</p>
        <a className="inline-link" href="https://cloud.google.com/docs/authentication/api-keys" target="_blank" rel="noreferrer">{tr("Інструкція Google щодо API-ключів")} <ArrowUpRight size={13}/></a>
      </div>
    </CardContent>
  </Card>
}
