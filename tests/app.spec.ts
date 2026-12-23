import {test,expect,type Page} from "@playwright/test"
const url="http://127.0.0.1:4174/"
const F1='扉が開いた。\n\n  「おはよう」\n彼女はこちらを見た。\n「今日は出かけよう」'
const F2='｜月影《つきかげ》が揺れた。\n漢字《かんじ》を書く。\n\n《《大事な言葉》》'
function ui(p:Page){
const btn=(name:string)=>p.getByRole("button",{name,exact:true})
const tap=(name:string)=>btn(name).first().click()
const fill=(name:string,v:string)=>p.getByLabel(name,{exact:true}).fill(v)
async function create(name="星降る庭"){
await p.getByPlaceholder("作品タイトル").fill(name);await tap("＋ 作品を作成");await expect(p.getByText("章一覧",{exact:true})).toBeVisible()
}
async function paste(v:string){
await tap("＋ 原稿を貼り付け");await fill("原稿",v);await tap("ブロック化")
}
async function image(){
const data=await p.evaluate(()=>{
const c=document.createElement("canvas");c.width=576;c.height=288
const ctx=c.getContext("2d")
if(ctx)for(let i=0;i<8;i++){ctx.fillStyle="hsl("+i*43+" 70% 50%)";ctx.fillRect(i%4*144,Math.floor(i/4)*144,144,144)}
return c.toDataURL()
})
await p.locator("input[type=file]").evaluate((input,url)=>{
const data=new DataTransfer()
data.items.add(new File([Uint8Array.from(atob(url.split(",")[1]),s=>s.charCodeAt(0))],"IMG-A.png",{type:"image/png"}))
;(input as HTMLInputElement).files=data.files
input.dispatchEvent(new Event("change",{bubbles:true}))
},data)
await tap("画像を登録")
await expect(p.locator(".grid")).toBeVisible()
}
async function people(){
await tap("人物・顔グラ管理")
await p.locator("summary").click()
await p.getByPlaceholder("カテゴリ名").fill("主人公");await tap("カテゴリ追加")
await fill("内部管理名","美咲");await fill("別名（1行に1つ）","？？？\n謎の少女")
await p.getByLabel("人物カテゴリ").selectOption({label:"主人公"})
await tap("人物を登録");await image()
for(const [n,name] of ["通常","笑顔"].entries()){
await fill("選択列",String(n+1))
await p.getByPlaceholder("表情名").fill(name);await tap("表情を登録")
await expect(p.getByText(name,{exact:true})).toBeVisible()
}
await tap("‹ 章一覧")
}
async function face(name:string){
await tap("＋ 顔グラ未設定");await tap(name);await tap("完了")
await expect(btn("顔グラ変更")).toBeVisible()
}
return {tap,fill,btn,paste,create,people,face,image}
}
test.beforeEach(async({page})=>{await page.goto(url)})
test("AT-E01 制作、前章の名前、読者、復帰、別作品",async({page:p})=>{
test.setTimeout(90000)
const {tap,fill,create,paste,people,face}=ui(p)
await create();await tap("改名");await fill("章タイトル","出会い");await tap("名前を保存")
await expect(p.getByText("出会い")).toBeVisible()
await fill("章タイトル","旅立ち");await tap("章を作成")
await p.getByText("出会い").click();await paste(F1)
const cards=p.locator("article")
await cards.first().locator(".link").tap();await expect(p.getByLabel("本文")).toHaveValue(F1)
await tap("改行分割");await expect(cards).toHaveCount(4)
await expect(cards.locator("small")).toHaveText(["1 地の文","2 会話","3 地の文","4 会話"])
await tap("‹ 章一覧");await people()
await p.getByText("出会い").click()
await cards.nth(1).locator(".link").click();await face("通常");await fill("表示名","？？？")
await cards.nth(3).locator(".link").click();await face("笑顔")
await expect(p.getByLabel("表示名")).toHaveValue("？？？")
await tap("‹ 章一覧");await p.getByText("旅立ち").click()
await paste("「出発」\n旅路");await cards.first().locator(".link").click();await tap("改行分割")
await cards.first().locator(".link").click();await face("通常");await expect(p.getByLabel("表示名")).toHaveValue("？？？")
await cards.last().locator(".link").click();await fill("本文","旅路"+F2);await tap("装飾");await tap("路");await tap("旅");await tap("傍点")
await expect(p.getByLabel("本文")).toHaveValue("《《旅路》》"+F2)
await cards.first().locator(".link").click();await p.locator("summary").click();await tap("下へ");await tap("削除");await tap("↶ Undo")
await expect(p.getByLabel("表示名")).toHaveValue("？？？")
await tap("↶ Undo");await tap("‹ 章一覧");await p.getByText("出会い").click()
await cards.nth(1).locator(".link").click();await tap("読者画面")
await expect(p.locator(".paper .name")).toHaveText("？？？")
await expect.poll(()=>p.locator(".paper canvas").evaluate(e=>(e as HTMLCanvasElement).width)).toBe(144)
for(let i=0;i<4;i++)await tap("次へ")
await expect(p.locator("rt")).toHaveText(["つきかげ","かんじ"])
await expect(p.locator(".dots")).toHaveText(["旅路","大事な言葉"])
await tap("スクロール表示");await p.locator(".paper button").first().click();await expect(p.locator(".paper")).toHaveText("扉が開いた。")
await tap("‹ 編集に戻る");await expect(p.getByLabel("本文")).toHaveValue("  「おはよう」")
await expect(p.getByRole("status")).toHaveText("保存済み")
await p.reload();await tap("続きから編集");await expect(p.getByLabel("表示名")).toHaveValue("？？？")
await expect(cards).toHaveCount(4)
await expect.poll(()=>p.locator(".selected canvas").evaluate(e=>(e as HTMLCanvasElement).width)).toBe(144)
await tap("‹ 章一覧");await p.getByText("旅立ち").click();await cards.last().locator(".link").click();await expect(p.getByLabel("本文")).toHaveValue("《《旅路》》"+F2)
await tap("‹ 章一覧");await tap("‹ 作品棚");await create("雨の駅");await tap("人物・顔グラ管理")
await expect(p.getByText("人物がありません")).toBeVisible();await expect(p.getByText("画像がありません")).toBeVisible()
expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
})
async function fault(p:Page,on:boolean){
await p.evaluate(active=>{
const proto=IDBObjectStore.prototype
if(active){
const put=proto.put
proto.put=function(...args){
if(this.name==="works"){this.transaction.abort();throw new DOMException("テスト容量不足","QuotaExceededError")}
return put.apply(this,args)
}
Object.assign(window,{restore:()=>{proto.put=put}})
}else (window as unknown as Window & {restore:()=>void}).restore()
},on)
}
test("AT-E02 保存障害、再試行、取消、履歴",async({page:p})=>{
const {tap,fill,create,paste,people,face}=ui(p)
await create();await people();await p.getByText("無題の章").click()
await paste("「朝」");await p.locator("article .link").click();await tap("会話");await face("通常")
await fault(p,true);await fill("本文","「夜」");await tap("‹ 章一覧")
await expect(p.getByRole("alert")).toContainText("保存失敗")
await expect(p.getByLabel("本文")).toHaveValue("「夜」")
await fault(p,false);await tap("再試行");await tap("顔グラ変更");await tap("笑顔");await tap("キャンセル")
await expect(p.locator(".selected .portrait")).toHaveAttribute("title","通常")
await p.locator("summary").click();await tap("削除")
await fault(p,true);await tap("↶ Undo");await expect(p.getByRole("alert")).toBeVisible()
await expect(p.locator("article")).toHaveCount(0)
await fault(p,false);await tap("再試行")
await tap("読者画面");await expect(p.locator(".text")).toHaveText("「夜」")
await expect(p.locator(".portrait")).toHaveAttribute("title","通常")
await p.reload();await tap("続きから編集");await expect(p.getByLabel("本文")).toHaveValue("「夜」")
await expect(p.locator(".portrait")).toHaveAttribute("title","通常")
})
test("AT-B/U/S 分割、挿入、失敗の巻き戻し、連続履歴",async({page:p})=>{
const {tap,btn,fill,paste,create}=ui(p)
for(const title of ["","　 "]){
await p.getByPlaceholder("作品タイトル").fill(title);await tap("＋ 作品を作成")
await expect(p.getByRole("alert")).toContainText("作品タイトル")
await tap("再試行")
}
await create();await p.getByText("無題の章").click()
await tap("読者画面");await expect(p.getByText("まだ本文がありません")).toBeVisible();await tap("‹ 編集に戻る")
await paste(F1)
const cards=p.locator("article"),area=p.getByLabel("本文")
await cards.first().locator(".link").click()
await fault(p,true);await tap("改行分割");await expect(p.getByRole("alert")).toBeVisible()
await expect(cards).toHaveCount(1);await expect(area).toHaveValue(F1)
await fault(p,false);await tap("再試行");await expect(cards).toHaveCount(4)
await tap("↶ Undo");await expect(area).toHaveValue(F1)
await tap("↷ Redo");await expect(cards).toHaveCount(4)
await fill("本文","前半後半")
await area.evaluate((e:HTMLTextAreaElement)=>e.setSelectionRange(2,2))
await tap("位置分割");await expect(area).toHaveValue("前半");await expect(cards.nth(1)).toContainText("後半")
await cards.nth(1).locator(".link").click();await p.locator("summary").click();await tap("前と結合");await expect(area).toHaveValue("前半\n後半")
if(!await btn("直後に原稿挿入").isVisible())await p.locator("summary").click()
await tap("直後に原稿挿入");const raw="ひとつめ\n\n ふたつめ  \n"
await fill("原稿",raw);await tap("ブロック化")
await cards.nth(1).locator(".link").click();await expect(area).toHaveValue(raw)
await tap("会話");await tap("↶ Undo");await tap("地の文");await expect(btn("↷ Redo")).toBeDisabled()
await fill("本文","最新");await tap("‹ 章一覧");await p.getByText("無題の章").click();await expect(cards.nth(1)).toContainText("最新")
})
test("AT-T/R/S 長文、装飾変更、入力保全と通信",async({page:p})=>{
const {tap,btn,create,fill}=ui(p)
const requests:string[]=[]
p.on("request",r=>{if(r.url().startsWith("http"))requests.push(r.url())})
await create();await p.getByText("無題の章").click()
await tap("空ブロック追加");await fill("本文","月影が揺れる")
await tap("装飾");await tap("月");await tap("影");await fill("読み","つきかげ");await tap("ルビ")
await tap("装飾");await tap("月影");await fill("読み","げつえい");await tap("読み変更")
await expect(p.getByLabel("本文")).toHaveValue("｜月影《げつえい》が揺れる")
await tap("装飾");await tap("月影");await tap("装飾削除");await expect(p.getByLabel("本文")).toHaveValue("月影が揺れる")
await tap("↶ Undo");await tap("↷ Redo")
const text='<img src="/never"><script>0</script>\n'+"🌸 か\u3099 \n".repeat(350)
await fill("本文",text);await expect(p.getByRole("status")).toHaveText("保存済み")
await tap("編集を終える");await tap("空ブロック追加");await fill("本文","終")
await tap("読者画面");await tap("前へ")
await expect(p.locator(".paper .text")).toHaveJSProperty("textContent",text)
await expect(p.getByText("↓ 下に続きます")).toBeVisible()
await expect(btn("前へ")).toBeDisabled()
await p.locator(".paper").click();await tap("次へ");await expect(btn("次へ")).toBeDisabled()
await expect(p.locator(".paper")).toHaveText("終");expect(requests).toEqual([])
})
