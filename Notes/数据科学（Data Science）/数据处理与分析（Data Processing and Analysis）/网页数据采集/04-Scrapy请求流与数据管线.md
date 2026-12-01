---
title: Scrapy请求流与数据管线
status: promoted
tags:
  - programming/web-collection
version_scope: Scrapy 2.19 文档接口；运行环境须锁定依赖
---
# Scrapy请求流与数据管线

概念参考：[[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/网页数据采集/00-网页数据采集知识笔记#17. Scrapy的请求流与对象合同|Scrapy知识层]]。

我们已经会从一页 HTML 提取字段。现在任务变成：读取两页文章目录，进入每篇文章，保存标题，失败时重试，而且不能给网站同时发出几百个请求。

难点不再只是“标题怎么选”，而是：**谁记着还没下载的地址？响应回来交给谁？记录何时才算保存成功？** Scrapy 是管理这条采集流程的框架，不是浏览器，也不会自动执行网页中的 JavaScript。

本篇沿“目录 → 详情 → 合格记录 → 输出”走一遍，再补运行配置和恢复。只需知道 HTTP 请求/响应、Python 类与 `yield`，以及 CSS/XPath 用于选取页面节点；不要求先学 Selenium。

## 1. 先分清两种产物：待办请求与已经提取的记录

假设目录中发现 `/articles/7`。此时我们只有地址，没有标题，应该产生一个**请求对象（Request）**，意思是“请之后下载这个地址，并把响应交给指定函数”。创建它不等于已经访问网站。

下载完成后，回调函数（Callback）收到响应，提取 `{"url": "...", "title": "采集基础"}`。这才是供后续校验、保存的**数据项（Item）**，不是新网络请求。

Scrapy 围绕这两种产物安排分工：

```text
Spider 产生 Request → Scheduler 排队与请求去重 → Downloader 下载
下载结果 Response → Spider callback
callback 产生 Request → 再次排队
callback 产生 Item → Item Pipeline 校验与存储
```

引擎（Engine）负责协调这些组件。调度器（Scheduler）保存等待下载的工作；下载器（Downloader）处理 HTTP；爬虫（Spider）决定导航和提取规则；数据管线（Item Pipeline）接手记录。中间件和扩展稍后再解释，不必现在背完名称。

这是事件驱动：一个请求等待网络时，其他请求可以推进。它不意味着 callback 里的 CPU 密集计算或同步数据库调用不会阻塞，也不意味着并发越高越好。一次运行的设置、统计和引擎由 `Crawler` 运行时对象组织；Spider 类只是定义站点行为，不应通过模块全局变量偷偷共享多次运行的状态。

## 2. 一份详情请求怎样携带下一步

先看真实 API 的离线例子。`HtmlResponse` 将我们给出的 HTML 包装成文本响应，不会联网。目录中的相对地址由 `response.follow()` 解析，避免手工拼接遗漏路径规则。

```python
import scrapy
from scrapy.http import HtmlResponse

class ArticleSpider(scrapy.Spider):
    name = "articles"
    allowed_domains = ["example.test"]
    start_urls = ["https://example.test/articles"]

    def parse(self, response):
        for card in response.css("article.card"):
            href = card.css("a::attr(href)").get()
            if not href:
                continue  # 无地址就不能生成详情工作；生产任务应统计这种缺失。
            yield response.follow(
                href,
                callback=self.parse_detail,
                cb_kwargs={"list_title": card.xpath("string(h2)").get(default="").strip()},
            )
        next_href = response.css("a.next::attr(href)").get()
        if next_href:
            yield response.follow(next_href, callback=self.parse)

    def parse_detail(self, response, list_title=""):
        # string(h1) 汇总标题内嵌标签文字；空详情标题才回退到目录标题。
        title = response.xpath("string(//h1)").get(default="").strip() or list_title
        yield {"url": response.url, "title": title}

spider = ArticleSpider()
listing = HtmlResponse(
    url="https://example.test/articles",
    body='<article class="card"><h2>目录标题</h2><a href="/articles/7">详情</a></article>',
    encoding="utf-8",
)
requests = list(spider.parse(listing))
request = requests[0]
print(request.url)  # 输出: https://example.test/articles/7
detail = HtmlResponse(
    url=request.url, body="<h1>采集<b>基础</b></h1>", encoding="utf-8", request=request,
)
items = list(request.callback(detail, **request.cb_kwargs))
print(items[0]["title"])  # 输出: 采集基础
# 结果: 手工调用两个回调得到一个请求、一条记录；没有启动引擎、下载或自动执行Pipeline。
```

这里 `yield` 把产物交出去；在正式运行时由引擎消费，在测试里由 `list(...)` 消费。`callback` 是未来处理响应的函数，不要写成 `callback=self.parse_detail()` 提前调用它。`cb_kwargs` 将业务参数交给回调；`meta` 则常携带中间件控制或跨请求状态，例如 Cookie 分组。不要不加选择地复制整个旧 `meta`，其中可能有重试计数；两种字典都不适合放浏览器、连接或大块内存对象。

`Request` 还可指定 `method`、`headers`、字节 `body` 和错误回调 `errback`。`dont_filter=True` 会绕过请求去重，应有具体理由，不能当作“抓不到就打开”的通用修复。下载后的普通 `Response` 提供 `status/url/headers/body`；这里的 `HtmlResponse` 属于文本响应，才有解码后的 `text` 和选择器入口，不能假设所有二进制响应都有这些能力。

`start_urls` 适合固定入口。需要动态初始请求时，Scrapy 2.13 起可定义异步生成器 `async def start(self)`，逐个 `yield Request(...)`。异步入口不要求把普通解析函数全部改成异步；升级旧项目时要核对版本和入口生命周期，而不是同时维护两套起点。

### 选择器返回了值，还要问“应当有几个”

`.get()` 只取首个结果；`.getall()` 返回全部结果。标题预期唯一，标签允许多个，两者不能用同一默认策略。上例假定页面最多一个主要 `h1`；真实页面若必须严格唯一，应先计数，再提取，不能悄悄用第一个掩盖改版。

每张卡片内部提取能避免把不同文章的标题和地址拼错。下一页存在也不代表应该无限继续：站点可能循环，或用不同查询参数返回同一页。请求指纹去重只是第一道保护，还需要明确 URL 范围、页数/时间预算和业务重复检查。

选择器细节见 [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/网页数据采集/02-从页面结构到字段契约|从页面结构到字段契约]]。用 `scrapy shell URL` 调试会发起真实请求；保存响应作为离线测试素材（Fixture）才便于重复验证页面改版。

> [!question] 理解检查
> 上例打印出了详情 URL，是否已经证明“详情只下载了一次，而且保存成功”？

> [!answer]- 展开答案
> 没有。这里没有运行调度器、网络或Pipeline，只证明请求构造与回调解析。下载去重要看引擎运行，保存成功要看输出/数据库提交，不能用一个离线测试替代全部层级。

## 3. 从“有字段”到“可交付”：Pipeline 接住不合格记录

详情页可能没有标题，目录也没提供回退值。与其把空字符串保存成正常文章，不如让管线明确拒收。Item 可以是 dict、dataclass 或 `scrapy.Item`；它们本身不自动保证字段含义正确。

`ItemAdapter` 让管线用同一接口访问不同 Item 类型。它是对原数据的适配，不是隔离副本。下面先验证类型再清理空白，避免把 `None` 转成看似有内容的字符串 `"None"`。

```python
from itemadapter import ItemAdapter
from scrapy.exceptions import DropItem

class ValidateArticlePipeline:
    def process_item(self, item):
        adapter = ItemAdapter(item)
        title = adapter.get("title")
        if not isinstance(title, str) or not title.strip():
            raise DropItem("title must be a non-empty string")
        adapter["title"] = " ".join(title.split())
        return item  # 后继管线需要处理后的Item，漏写return会交出None。

pipeline = ValidateArticlePipeline()
print(pipeline.process_item({"title": "  采集   基础 "}))
# 输出: {'title': '采集 基础'}
try:
    pipeline.process_item({"title": None})
except DropItem:
    print("rejected")
    # 输出: rejected
```

本例采用 Scrapy 2.19 文档的 `process_item(self, item)` 签名；不要照搬旧教程中的必需 `spider` 参数。需要运行对象时可通过 `from_crawler(cls, crawler)` 注入，生命周期有 `open_spider(self)` 与 `close_spider(self)`；这些方法也支持协程。返回 Item 表示继续，`DropItem` 表示有意拒收，与数据库故障不是同一件事。[Pipeline 接口](https://docs.scrapy.org/en/latest/topics/item-pipeline.html)

为什么先校验后存储？因为“后面抛错”不会自动撤销前面已提交的 SQL。配置 `ITEM_PIPELINES` 将完整类路径映射到整数优先级，例如校验类100、数据库类300，小数字先执行。只定义类不配置，管线不会凭空运行。

数据库管线还要处理连接/连接池的创建与释放、批量提交边界、唯一业务键，以及写入失败的停止、有限重试或失败队列。日志里打印“失败”后仍让记录走成功路径，会制造虚假的完成数。慢同步写入可能阻塞事件循环；异步并不免除事务和背压设计。

### 文件输出与媒体下载不是一回事

Feed Export 把经过管线的记录输出为 JSONL、CSV 等。JSONL 每行一条 JSON，方便逐条处理；重复执行时仍可能重复写入。`-O` 覆盖文件，`-o` 追加，不要把续跑和追加等同于业务去重。

文章里的 PDF/图片则要再次下载。`FilesPipeline` 接收 `file_urls` 列表，并默认在 `files` 中放成功结果；`ImagesPipeline` 处理图片，使用相应图片字段。下载失败不能假装得到了附件：如果字段必须全部成功，应核对请求数、成功数及失败日志，必要时自定义完成处理。

```python
# settings.py片段：只配置媒体处理，不包含文章校验/数据库管线。
ITEM_PIPELINES = {"scrapy.pipelines.files.FilesPipeline": 200}
FILES_URLS_FIELD = "file_urls"
FILES_RESULT_FIELD = "files"
FILES_STORE = "downloads"
# 输入: Item["file_urls"]中的URL列表。
# 副作用: 运行时将成功下载文件写入downloads，并回填路径、checksum等结果。
# 边界: 本段只是配置，执行它不会联网；成功下载不等于文件安全或有权传播。
```

媒体还需限制来源、体积与类型，核对内容和命名冲突。框架提供保存机制，不代表已经为你的业务执行了所有安全校验。

## 4. 把回调交给框架：入口、配置与运行边界

前面的离线测试只手工传递了响应。真正运行时，命令加载项目配置、创建 Crawler 和 Spider，再启动调度与下载。常见文件职责如下：

```text
newsbot/
  scrapy.cfg                 项目入口配置
  newsbot/
    __init__.py              Python包
    settings.py              组件与运行参数
    items.py                 记录类型
    pipelines.py             校验与存储
    middlewares.py           请求/响应边界处理
    spiders/articles.py      导航与提取
```

```bash
scrapy startproject newsbot
# 副作用: 创建项目骨架，尚未采集。
cd newsbot
scrapy genspider articles example.test
# 副作用: 创建Spider骨架；须改成授权测试地址、选择器和输出合同。
scrapy crawl articles -O articles.jsonl
# 副作用: 发起真实采集并覆盖articles.jsonl；不要在尚未确认范围时运行。
```

将上例 Spider 放到 `spiders/articles.py`，管线类放到 `pipelines.py` 后，还需启用管线、配置测试站点并锁定依赖。示例域名不是可直接采集的服务器。

|设置|输入和运行含义|为什么需要边界|
|---|---|---|
|`ROBOTSTXT_OBEY`|布尔值，启用robots规则检查|robots不是账号权限或资料使用授权|
|`CONCURRENT_REQUESTS`|整数，本次爬虫下载并发上限|不是进程数，也不是每秒请求数|
|`CONCURRENT_REQUESTS_PER_DOMAIN`|整数，每域并发约束|多进程会叠加，不能当全系统限额|
|`DOWNLOAD_DELAY`|秒数，同下载槽的请求间延迟|通常有随机化；不是精密定时器|
|`DOWNLOAD_TIMEOUT`|秒数，下载超时界限|一次超时仍需结合重试与总时间预算|
|`RETRY_TIMES`|重试次数，不含第一次尝试|只对配置的失败重试，不自动修复解析错误|
|`AUTOTHROTTLE_ENABLED`|根据下载延迟调节节奏|仍需设置起点、最大延迟及并发边界|
|`JOBDIR`|本次任务独占目录，保存可持久化的调度状态|不是数据库提交证明，也不是任意崩溃零丢失保证|

可从每域并发2、延迟1秒、下载超时15秒、重试2次起步，再按授权额度和观测调整。重试不能机械按“全部4xx都禁止”判断：429可能表示暂时限流；404通常不会靠原样请求立即恢复。具体 HTTP 状态、异常类别、`Retry-After` 支持和写操作幂等性都要核对，不能只增大 `RETRY_TIMES`。

同一设置可能被多处定义，优先级通常是命令行、Spider设置、项目设置、插件/add-on设置、命令默认及全局默认。诊断应查看最终生效值，而不是只看 `settings.py`。

`JOBDIR` 要求请求内容和回调引用可以序列化，同一目录不能给两个同时运行的任务共享；暂停恢复还取决于代码兼容性和 Cookie 是否仍有效。正常停止后恢复与强杀进程不是同一种保证。即使请求恢复成功，也应通过数据库唯一约束抵抗业务重复。

## 5. 更复杂的导航：规则抓取与授权表单

目录逻辑只有几个分支时，普通 Spider 最直观。文档站链接规律稳定时，可用 `CrawlSpider` 的 `Rule` 把链接发现规则交给框架。

```python
from scrapy.linkextractors import LinkExtractor
from scrapy.spiders import CrawlSpider, Rule

class DocsSpider(CrawlSpider):
    name = "docs"
    allowed_domains = ["example.test"]
    start_urls = ["https://example.test/docs/"]
    rules = (
        Rule(
            LinkExtractor(allow=r"/docs/[a-z0-9-]+/$", restrict_css="main"),
            callback="parse_doc", follow=True,
        ),
    )

    def parse_doc(self, response):
        yield {"url": response.url, "title": response.xpath("string(//h1)").get(default="").strip()}

# 结果: 定义在main内发现匹配路径、交给parse_doc并继续跟踪的Spider；尚未运行。
# 此回调仍可产出空标题，运行项目须启用标题校验，不把规则匹配等同内容正确。
```

`LinkExtractor` 可用 `allow/deny` 正则、域名及 `restrict_css/restrict_xpaths` 缩小发现范围；`follow` 决定从匹配页面继续发现链接。不要用自己的 `parse` 覆盖 `CrawlSpider` 的内部调度入口；业务提取另命名。规则描述的是导航，不是登录授权。

遇到授权表单时，`FormRequest.from_response()` 会读取指定表单的默认字段，并用 `formdata` 覆盖目标值，结果仍是 Request。以下只定义一个请求构造函数：

> [!warning] 版本边界
> Scrapy 2.19 实际运行会对 `FormRequest.from_response()` 发出弃用警告，提示迁移到 `form2request`。下面保留它用于理解和维护已有项目，并非推荐新项目长期依赖；升级时按目标库接口迁移并重测隐藏字段、字段覆盖和编码，不把“仍能运行”说成“未弃用”。

```python
import scrapy

def login_request(response, username, password, after_login, on_error):
    return scrapy.FormRequest.from_response(
        response,
        formcss="form#login",
        formdata={"username": username, "password": password},
        callback=after_login,
        errback=on_error,
        meta={"cookiejar": "account-a"},
    )
# 结果: 定义函数；调用后得到待发送Request，不代表登录成功。
# 敏感状态: 请求可能含凭据，不能打印、提交到版本库或记录完整body。
```

`after_login` 必须依据测试站点的明确契约确认身份，例如预期账户标记及已登录接口返回值；“登录表单消失”也可能只是错误页，不能作为充分证明。表单辅助不会绕过 CSRF、MFA 或访问权限。

CookieMiddleware 在 Cookie jar 内维护会话。多个账号要隔离 jar；后续请求继续显式携带对应 `meta["cookiejar"]`，不要假设这个键自动粘在所有新请求上。测试结束处理敏感状态，不把浏览器 Cookie 长期写进配置。

## 6. 页面回来了，却没记录：按失败位置找责任

先定位链路停止在哪里，而不是给所有错误加网络重试：

|观察|首先核对|处理方向|
|---|---|---|
|请求失败，未得到可用响应|超时、连接、重试用尽或被HTTP错误中间件拒绝|检查 `errback` 和失败类别|
|有响应，callback抛错|选择器、字段基数、页面版本|修解析合同或隔离坏样本，不盲目重下载|
|Item被拒收|`DropItem` 原因及数量|区分预期坏数据与系统性页面改版|
|存储失败|连接、唯一约束、事务提交|明确重试/停止/失败队列，不宣称成功|

错误回调拿到的是 Twisted `Failure`，它包装异常信息；常可从 `failure.request` 找到相关 Request。记录阶段、请求标识和异常类型即可，不必把带令牌的完整 URL 写进日志。callback自身抛出的解析异常不应假定全部会进入 Request 的下载错误回调；应单独观测 Spider 错误。

下载中间件（Downloader Middleware）在引擎与下载器之间统一处理请求、响应和下载异常；Spider 中间件处理 Spider 输入/输出；扩展（Extension）通常通过信号（Signal）观测生命周期和统计，不承担每条记录的清洗。

例如只想计数响应码，可写一个不改变响应内容的下载中间件：

```python
class StatusStatsMiddleware:
    def __init__(self, stats):
        self.stats = stats

    @classmethod
    def from_crawler(cls, crawler):
        return cls(crawler.stats)

    def process_response(self, request, response):
        self.stats.inc_value(f"response_status/{response.status}")
        return response

# 结果: 定义2.19接口的组件；启用后每次经过该钩子会计数并继续传递原Response。
# 边界: 有重试/重定向时，该计数不是唯一文章数；定义类本身不会产生统计。
```

`DOWNLOADER_MIDDLEWARES` 配置类路径和顺序；请求方向按小数值到大数值，响应方向反过来。响应钩子返回新 Request 会改变后续流程，返回原 Response 也可能已产生统计副作用。[中间件接口](https://docs.scrapy.org/en/latest/topics/downloader-middleware.html)

观察请求数、状态码、重试、去重、Item成功/丢弃、解析失败、队列积压和数据库延迟，才能区分“网站慢”“解析坏了”“库写不动”。User-Agent与代理用于诚实标识及合法网络路径，不以伪造身份绕过网站限制。

## 7. 验证链路，不把“跑完了”误当全部正确

先用本篇离线响应验证 Request 和 Item 合同，再用本地固定测试站点做小规模集成。站点设置两个列表页、重复详情链接、空标题详情、一次临时错误和永久404；输出先选独立 JSONL，再连接测试数据库，不要拿生产库试错误分支。

一次有意义的集成验收应观察：

1. 两个列表页生成预期详情请求，重复请求在调度层被过滤，而不是只在结果文件里删行。
2. 合格标题输出、空标题有拒收计数；临时错误有限重试，404不无限循环。
3. JSONL每行能独立解析；数据库用唯一业务键抵抗重放，观察实际提交而非只看“提取数”。
4. 正常中断后从独占 `JOBDIR` 续跑，确认未完成工作可继续；再单独测试强杀窗口，不能由正常退出推断崩溃安全。
5. 对比队列、输出和数据库，解释缺失或重复；恢复状态与业务保存之间仍可能存在窗口。

```bash
scrapy check
# 输出范围: 只运行已定义的Spider contracts；没有contract不等于获得完整测试覆盖。
scrapy crawl articles -s CLOSESPIDER_ITEMCOUNT=20 -O smoke.jsonl
# 副作用: 在测试项目中运行并覆盖smoke.jsonl；达到Item关闭条件后请求关闭。
# 边界: 下载器中仍有工作会继续处理，最终条数可能超过20；它不是精确输出配额。
```

关闭阈值限制试运行规模，但不能代替严格预算；在途请求和一个响应产出多个 Item 都可能让最终计数超过阈值。[关闭扩展边界](https://docs.scrapy.org/en/latest/topics/extensions.html#close-spider-extension)

> [!question] 综合检查
> 设置了 `JOBDIR`、输出用追加模式，又开启请求去重，是否就不需要数据库唯一键？

> [!answer]- 展开答案
> 仍需要。请求指纹处理的是抓取工作，JOBDIR处理的是调度状态，追加文件也不检查业务身份。保存已成功但任务完成状态尚未可靠记录时，恢复可能重放；业务唯一键保护的是最终记录。

本篇离线片段、真实网络集成和数据库恢复是不同验证层级。不要把回调测试通过说成真实站点、MySQL或崩溃恢复均已验证；运行记录应分别保存环境、输入和结论。
