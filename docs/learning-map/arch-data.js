// Architecture is a conceptual map, not a mandatory deployment recipe.
// skillIds refer only to data.js. noteOverrides may narrow a skill to exact note titles.
window.ARCHMAP = (() => {
  'use strict';
  const choice = (name, tier, use, pros, cons) => ({ name, tier, use, pros, cons });
  const light = '个人轻量', prod = '通用生产', large = '大规模';
  const nodes = [
    { id:'client', name:'客户端与前端', alias:'门面', en:'Browser / SPA / SSR', desc:'接收用户操作，展示页面与流式结果。', skillIds:['browser','react','frontend-engineering'], simple:['必须','用户需要交互入口；可从静态页面起步，不必单独部署 SSR 服务。'], debug:'浏览器 Network 检查状态码、CORS 与 SSE 分块；Console 检查水合和运行时错误。', choices:[
      choice('React + Vite',light,'交互式 SPA','组件生态丰富，静态制品易托管','首屏与 SEO 需额外设计；客户端不能保存服务密钥'),
      choice('Next.js',prod,'需要 SSR 与全栈路由的 React 应用','服务端渲染与路由整合','服务端/客户端边界及缓存失效容易混淆'),
      choice('Vue + Nuxt',prod,'Vue 全栈与内容站点','约定式路由，支持服务端渲染','要理解水合、运行时和部署适配') ] },
    { id:'dns', name:'DNS 域名解析', alias:'指路牌', en:'Domain Name System', desc:'把域名解析到服务地址；不是 HTTP 转发站。', skillIds:[], simple:['可被托管合并','开发时可用 localhost；公开域名仍需要 DNS，可交给域名或云平台。'], debug:'dig example.com A\ndig example.com CNAME（核对权威记录、TTL 与本地缓存）', choices:[
      choice('Cloudflare DNS',light,'统一域名与边缘接入','DNS 与代理配置集中','代理模式和 DNS-only 不同，需核对源站地址'),
      choice('Amazon Route 53',prod,'AWS 域名与故障切换','可结合健康检查与 AWS 资源','路由策略、查询费用和 TTL 要管理'),
      choice('BIND',large,'需要自行控制权威 DNS','协议成熟、配置可控','需自行维护冗余、更新与安全配置') ] },
    { id:'cdn', name:'CDN 与边缘网络', alias:'前置分店', en:'Content Delivery Network / Edge', desc:'就近分发静态资源，按缓存策略减少回源。', skillIds:['http-protocol'], simple:['可被托管合并','Vercel 或 Cloudflare 可吸收分发职责；用户私有响应不能无条件共享缓存。'], debug:'curl -I https://example.com\n检查 Cache-Control、Age、Vary 与平台缓存命中头。', choices:[
      choice('Cloudflare CDN',light,'静态内容与反向代理缓存','边缘缓存和安全能力可组合','缓存键与清理规则配置不当会串数据'),
      choice('Vercel CDN',light,'前端框架与静态制品托管','部署与资源分发整合','动态缓存规则和用量限制需核对'),
      choice('Amazon CloudFront',large,'AWS 对象存储与多源站','源站策略和分发规则灵活','失效、签名 URL 与回源权限配置较多') ] },
    { id:'waf', name:'WAF / DDoS 防护', alias:'安检门', en:'Web Application Firewall', desc:'拦截恶意流量；不替代业务授权和输入校验。', skillIds:['observability'], noteOverrides:{observability:['06-安全边界：让不可信输入停在权限之外']}, simple:['可被托管合并','公网应用可复用平台防护；不能把托管理解为所有规则自动正确。'], debug:'按请求 ID 检查 WAF 规则命中、403/429、源 IP 与误拦截；再核对源站日志。', choices:[
      choice('Cloudflare WAF',light,'公网 Web 边缘防护','与 CDN 和流量策略整合','规则可用性受套餐影响，需处理误报'),
      choice('AWS WAF + Shield',prod,'AWS 边缘及负载均衡入口','可组合托管规则与 AWS 防护','规则成本与受保护资源边界要核实'),
      choice('ModSecurity + CRS',prod,'自建反向代理 WAF','规则可审查、可定制','调优和升级自担；无法单独抵御大流量链路耗尽') ] },
    { id:'lb', name:'负载均衡 / 反向代理', alias:'总机', en:'Load Balancer / Reverse Proxy', desc:'把请求转给健康实例，终止或转发 TLS。', skillIds:['deployment','http-protocol'], simple:['可被托管合并','单实例可以不另设 LB，托管平台通常提供入口；仍需关注超时与请求体限制。'], debug:'502 检查上游地址与进程；504 检查超时。\nnginx -t（仅适用于 Nginx，检查配置语法）', choices:[
      choice('Caddy',light,'小型服务 HTTPS 入口','自动证书与简洁配置','复杂流量策略需额外模块或组件'),
      choice('Nginx',prod,'反向代理、静态服务与负载均衡','生态成熟，缓冲和超时可调','SSE 缓冲、转发头和配置重载容易踩坑'),
      choice('HAProxy',large,'高吞吐连接与流量调度','健康检查和负载均衡能力强','配置与排障需要网络基础') ] },
    { id:'gateway', name:'API 网关与鉴权', alias:'前台登记', en:'API Gateway / Authentication', desc:'验证调用身份、限流并路由；资源授权仍由业务层负责。', skillIds:['api-service'], simple:['可被托管合并','小项目可用应用中间件与 Supabase Auth；鉴权职责不能省略，独立网关可以。'], debug:'区分 401（身份无效）、403（无权限）与 429（限流）；核对 JWT 的 issuer、audience 和过期时间。', choices:[
      choice('Supabase Auth',light,'托管身份与数据库权限协作','减少登录系统搭建工作','需正确配置 RLS；不能把客户端身份等同于资源授权'),
      choice('Kong',prod,'多服务 API 管理','认证、限流和插件扩展','需管理网关配置及插件兼容性'),
      choice('Apache APISIX',large,'动态路由与高流量网关','动态配置和丰富插件','控制面、存储与插件增加运维复杂度') ] },
    { id:'app', name:'Web / 应用服务层', alias:'业务车间', en:'Application Service / Backend', desc:'执行业务规则、资源授权与事务，组织下游调用。', skillIds:['api-service','python','typescript'], simple:['必须','业务逻辑必须有归属，可合并在 Serverless 函数或全栈框架中。'], debug:'用请求 ID 串联日志；检查校验失败、线程/事件循环阻塞、连接池与下游超时。', choices:[
      choice('FastAPI',light,'Python API 与 AI 服务','类型校验、异步接口和 OpenAPI 集成','同步阻塞会拖慢事件循环；重任务需独立 worker'),
      choice('Django',prod,'管理后台与完整业务系统','ORM、认证、后台管理配套齐全','框架约定较多，异步与 ORM 边界需理解'),
      choice('NestJS',prod,'TypeScript 模块化后端','依赖注入与模块组织清晰','抽象与样板较多，运行时输入仍需校验') ] },
    { id:'ai-orchestrator', name:'AI 编排与模型网关', alias:'智能大脑', en:'LLM / RAG / Agent', desc:'组织检索、工具和模型调用，控制成本与输出契约。', skillIds:['llm-api','rag','agent','mcp-workflows'], simple:['可跳过','非 AI 项目不需要；简单 AI 调用可直接使用模型 SDK，不必先引入 Agent。'], debug:'记录模型、提示词版本、检索证据、token 用量与首 token 延迟；检查工具超时和结构化输出校验。', choices:[
      choice('模型 SDK + 显式工作流',light,'固定步骤的模型应用','依赖少，调用和失败路径透明','重试、追踪与状态恢复需要自行实现'),
      choice('LangGraph',prod,'有分支、循环和恢复的 Agent','状态图与检查点便于控制执行','状态建模与副作用幂等需精心设计'),
      choice('LiteLLM',prod,'多供应商模型网关','统一调用、路由和用量观测','供应商能力并不完全等价，仍需适配验证'),
      choice('LlamaIndex',prod,'围绕文档索引构建 RAG','数据连接和检索组件丰富','默认分块与检索配置不保证业务质量') ] },
    { id:'cache', name:'缓存层', alias:'桌面便签', en:'Cache / TTL', desc:'复用热点结果与短期状态，降低重复读取成本。', skillIds:['cache-queues'], noteOverrides:{'cache-queues':['03-Redis：从重复读取到缓存一致性','00-SQL与Redis存储知识笔记']}, simple:['可跳过','低流量可先直接查库；增加缓存前先定义失效和一致性策略。'], debug:'redis-cli INFO stats\n检查命中率、TTL、内存淘汰与热点 key；避免在生产执行 KEYS *。', choices:[
      choice('进程内 LRU / cachetools',light,'单进程热点与短期结果','延迟低、无额外服务','多实例不共享；重启丢失，容量需有界'),
      choice('Redis',prod,'共享缓存、计数与短期状态','丰富数据类型与 TTL','缓存击穿、热 key 和持久化边界需设计'),
      choice('Memcached',large,'简单分布式键值缓存','协议简单，适合纯缓存','无复杂数据结构；失效与恢复要由应用处理') ] },
    { id:'db', name:'关系型与文档数据库', alias:'主档案室', en:'Relational / Document Database', desc:'持久保存业务事实，提供查询、约束与事务。', skillIds:['sql'], simple:['可被托管合并','有持久业务数据时必须保留存储职责；可使用 Supabase 托管 PostgreSQL。'], debug:'EXPLAIN 分析慢查询；检查索引、锁等待、连接池和迁移版本。先评估成本再执行 EXPLAIN ANALYZE。', choices:[
      choice('SQLite',light,'单机应用与本地原型','无需独立服务，备份迁移方便','并发写与多机共享受限，文件持久化要可靠'),
      choice('PostgreSQL / Supabase',prod,'事务型业务与结构化数据','SQL、约束、事务与扩展丰富','连接数、索引、备份恢复仍需管理'),
      choice('MongoDB',prod,'聚合文档与灵活结构','文档模型贴近部分业务对象','灵活结构不等于免建模；跨文档查询和事务需权衡') ] },
    { id:'vector-search', name:'向量库与搜索引擎', alias:'语义检索柜', en:'Vector Database / Search Engine', desc:'按语义或关键词召回候选，供检索与重排使用。', skillIds:['vector-search','rag'], simple:['可跳过','没有检索需求可省略；小规模 RAG 可合并到 PostgreSQL 的 pgvector 扩展。'], debug:'核对 embedding 模型、维度、距离度量与过滤条件；用标注样本评估召回，再调索引参数。', choices:[
      choice('pgvector',light,'已有 PostgreSQL 的中小型 RAG','元数据和向量同库，运维组件少','索引、过滤与召回/延迟需共同调优'),
      choice('Milvus',large,'独立的大规模向量检索','面向向量索引与扩展设计','部署和资源管理复杂度高于单库扩展'),
      choice('Elasticsearch',prod,'关键词与向量混合检索','文本检索、过滤与聚合成熟','映射、分片和集群资源需要规划') ] },
    { id:'object-storage', name:'对象存储', alias:'大件仓库', en:'Object Storage / Blob', desc:'保存上传文件、媒体与模型制品，数据库只存引用。', skillIds:[], simple:['可被托管合并','有文件时可用 Supabase Storage；无上传需求可以省略，不把临时磁盘当永久仓库。'], debug:'核对 bucket 权限、对象 key、签名 URL 有效期和 CORS；403 与 404 不一定代表对象不存在。', choices:[
      choice('Supabase Storage',light,'应用文件与托管身份集成','存储 API 与权限体系整合','必须配置访问策略，流量与容量计费需核对'),
      choice('Amazon S3',prod,'耐久对象与生命周期管理','生态广泛，分层存储和版本控制','请求/流量费用、权限与区域配置复杂'),
      choice('Cloudflare R2',prod,'面向边缘的对象访问','S3 兼容接口便于集成','API 兼容性需核对，不能当 POSIX 文件系统') ] },
    { id:'mq', name:'消息队列与后台任务', alias:'传送带', en:'Message Queue / Worker', desc:'把耗时工作移出请求，处理重试、确认与幂等。', skillIds:['cache-queues','api-service'], simple:['可跳过','没有长任务可先不用；可靠任务不能只放进 Web 进程内存。'], debug:'检查队列积压、消费延迟、重试和死信；核对 worker 存活、确认时机与幂等键。', choices:[
      choice('Celery + Redis',light,'Python 异步任务','任务调度和重试生态成熟','broker 与 worker 均需维护；重复执行必须可接受'),
      choice('RabbitMQ',prod,'需要路由和确认的业务消息','灵活路由、确认与死信机制','确认不是业务恰好一次；堆积与集群需治理'),
      choice('Kafka',large,'可回放事件流与多消费者','分区日志、吞吐和回放能力强','分区设计和运维复杂；不等同于普通任务队列') ] },
    { id:'vpc-runtime', name:'VPC 网络隔离与容器运行层', alias:'大楼与机位', en:'VPC / Container Runtime', desc:'承载服务进程并控制网络边界；不是请求的最后一站。', skillIds:['deployment'], simple:['可被托管合并','运行环境不可消失；平台可托管容器和网络，小项目不必自建 Kubernetes。'], debug:'docker compose ps；docker compose logs --tail=100\n检查监听地址、端口映射、路由、安全组与就绪探针。', choices:[
      choice('Docker Compose',light,'单机多服务应用','声明服务、网络和卷，易于复现','单机故障域；不提供多机调度与自动高可用'),
      choice('AWS ECS / Fargate',prod,'托管容器与 VPC','减少主机管理，可结合网络隔离','任务网络、IAM 与云费用需理解'),
      choice('Kubernetes',large,'多服务、多团队容器平台','调度、自愈与声明式协调','控制面、网络、权限和升级成本高') ] },
    { id:'git-dev', name:'本地开发与版本控制', alias:'代码源头', en:'Git / Development', desc:'把代码与变更理由变成可审查、可追溯的版本。', skillIds:['reproducibility'], simple:['必须','个人项目也应记录可恢复的版本；不要把密钥提交到仓库。'], debug:'git status --short\ngit diff --check（检查未提交变更与空白问题）', choices:[
      choice('Git + GitHub',light,'个人项目与协作审查','分支、PR 与生态集成成熟','仓库权限、密钥和大文件需独立管理'),
      choice('GitLab',prod,'代码审查与交付平台整合','代码和流水线统一管理','自托管版本需要升级、备份与资源维护'),
      choice('Forgejo',light,'轻量自托管代码协作','资源开销较小，自主控制仓库','备份、访问控制和 CI 集成由自己负责') ] },
    { id:'ci-cd', name:'CI/CD 自动构建与测试', alias:'质检流水线', en:'Continuous Integration / Delivery', desc:'在隔离环境验证代码，产出可重复交付的制品。', skillIds:['reproducibility','frontend-engineering'], simple:['可被托管合并','可由 Vercel 的 Git 构建集成承担；测试与构建验证仍应存在。'], debug:'核对锁文件、运行时版本、环境变量和失败步骤日志；用同一命令复现 CI 失败。', choices:[
      choice('GitHub Actions',light,'GitHub 仓库自动化','事件驱动，生态广泛','第三方 action 与 token 权限需限制，缓存可能掩盖问题'),
      choice('GitLab CI',prod,'仓库内声明流水线','流水线、runner 与制品衔接','runner 隔离与资源配额需要治理'),
      choice('Jenkins',large,'大量既有企业集成','扩展插件丰富，自定义自由','插件、凭据与控制器维护负担重') ] },
    { id:'registry', name:'容器镜像与制品库', alias:'打包仓库', en:'Container / Artifact Registry', desc:'按版本或摘要保存构建产物，部署不再现场编译。', skillIds:['deployment'], simple:['可被托管合并','Vercel 等平台可内部保存制品；非容器项目无需额外镜像仓库。'], debug:'核对镜像 digest、CPU 架构、拉取凭据与标签；镜像拉取失败先检查网络和权限。', choices:[
      choice('GitHub Container Registry',light,'GitHub 项目的 OCI 镜像','与仓库和 Actions 衔接方便','包可见性和拉取权限容易配置错'),
      choice('Amazon ECR',prod,'AWS 内部容器交付','IAM 与 AWS 容器服务整合','跨账号权限、区域及生命周期策略需配置'),
      choice('Harbor',large,'企业自托管制品管理','项目权限、复制与镜像扫描','需维护存储、证书、备份与升级') ] },
    { id:'deploy-config', name:'部署、配置与回滚', alias:'发布调度', en:'Deployment / Configuration / Rollback', desc:'把确定版本发布到环境，并保留安全恢复路径。', skillIds:['deployment'], simple:['可被托管合并','平台可完成发布与版本回退；数据库迁移和外部副作用不一定能随代码回滚。'], debug:'核对发布 digest、配置版本、健康检查和变更时间；回滚前确认数据库兼容性。', choices:[
      choice('Vercel',light,'前端与全栈框架托管','预览部署和发布版本管理方便','运行时、区域和长任务约束需核对'),
      choice('Docker Compose + 配置文件',light,'少量服务的单机部署','命令和配置透明，易于上手','发布原子性、备份与回滚需要自行设计'),
      choice('Argo CD + Helm',large,'Kubernetes GitOps','声明状态、差异检查与同步','错误配置也会被自动传播；密钥和迁移须另行治理') ] },
    { id:'observability', name:'可观测性与评测', alias:'仪表盘与黑匣子', en:'Logs / Metrics / Traces / Evaluation', desc:'用遥测定位故障，用评测验证 AI 输出质量。', skillIds:['observability','rag-evaluation'], simple:['必须','至少保留结构化日志、错误追踪与基本告警；AI 应用还需固定评测样本。'], debug:'从错误率、延迟与饱和度定位，再用 trace ID 关联日志；AI 失败分开检查检索、生成和工具执行。', choices:[
      choice('Sentry',light,'应用错误与性能追踪','异常聚合和版本关联直观','不能替代完整基础设施指标或业务评测'),
      choice('OpenTelemetry + Prometheus + Grafana',prod,'跨服务指标与链路','开放采集协议与可组合后端','采样、高基数、存储和告警规则需治理'),
      choice('Langfuse',prod,'LLM 调用追踪与评测','提示词、调用和质量分析集中','需要脱敏和质量标注；追踪不自动证明回答正确') ] }
  ];
  // 7 columns: access row, service/resource row, independent delivery lane.
  nodes.forEach((n,i) => { n.lane = i < 14 ? 'request' : 'delivery'; n.x = 32 + (i < 14 ? i % 7 : i - 14) * 300; n.y = i < 7 ? 88 : i < 14 ? 394 : 790; });
  const edges = [];
  const edge = (from,to,kind,label,via) => edges.push({from,to,kind,label,via});
  edge('client','dns','branch','解析域名');
  edge('client','cdn','main','解析后发起 HTTPS', {y:62});
  for(const [a,b] of [['cdn','waf'],['waf','lb'],['lb','gateway'],['gateway','app']]) edge(a,b,'main','请求');
  // Orthogonal buses use row gaps, never pass through unrelated cards.
  ['ai-orchestrator','cache','db','vector-search','object-storage','mq'].forEach((id,i)=>edge('app',id,'branch',id==='mq'?'异步投递':'调用 / 读写',{y:290+i*12}));
  edge('ai-orchestrator','vector-search','branch','检索证据',{y:580});
  edge('mq','object-storage','branch','处理文件',{y:604});
  edge('vpc-runtime','app','branch','承载 / 隔离');
  for(const [a,b] of [['git-dev','ci-cd'],['ci-cd','registry'],['registry','deploy-config'],['deploy-config','observability']]) edge(a,b,'main','交付 / 发布验证');
  edge('deploy-config','vpc-runtime','branch','部署落地',{y:680});
  edge('app','observability','branch','日志 / 指标 / 链路',{x:2130});
  edge('ai-orchestrator','observability','branch','调用追踪 / 评测',{y:640});
  const solo = {
    dns:['Cloudflare 托管','DNS 托管，解析职责保留。'],cdn:['Vercel 托管','部署平台提供资源分发；也可选 Cloudflare CDN。'],
    waf:['Cloudflare 托管','按实际套餐和规则配置防护，不等于无限防御。'],lb:['Vercel 托管','平台接入与调度吸收独立 LB。'],
    gateway:['Supabase 托管','Auth 承担身份认证，应用和 RLS 保留资源授权。'],
    'ai-orchestrator':['可跳过','普通 Web 项目不引入模型链路。'], cache:['可跳过','先直接查库，出现热点再引入缓存。'],
    db:['Supabase 托管','托管 PostgreSQL，仍需表结构、权限与备份策略。'], 'vector-search':['可跳过','没有语义检索时不用独立向量索引。'],
    'object-storage':['Supabase 托管','有上传文件才配置存储桶与访问策略。'],mq:['可跳过','无长任务时省略；需要可靠后台任务再补充。'],
    'vpc-runtime':['Vercel 托管','运行平台吸收机位与网络运维，不代表自行获得完整 VPC 控制。'],
    'ci-cd':['Vercel 托管','Git 集成构建可合并交付流程；测试仍应配置。'], registry:['Vercel 托管','平台管理部署制品，无需自建镜像仓库。'],
    'deploy-config':['Vercel 托管','平台发布和回退代码，迁移恢复另外设计。']
  };
  const presets = [
    {id:'full',name:'完整全景',note:'上下对照：上方为请求与资源关系，下方为研发交付。DNS 是解析旁路，VPC 是承载层；箭头表示逻辑关系，响应通常沿请求返回。CDN 与 WAF 可集成在同一边缘平台。',roles:{}},
    {id:'solo-web',name:'个人 / 极简 Web 项目',note:'极简组合示例：Vercel 前端与应用 + Supabase 数据 / 身份 / 文件 + 可选 Cloudflare DNS / 防护。淡化层由托管吸收或按需省略；并非每次请求都经过全部组件。',roles:solo},
    {id:'classic-saas',name:'经典 Web 全栈 / SaaS',note:'生产 Web：接入 → 网关 → 应用，连接数据库、缓存、文件与队列；完整交付、隔离运行和观测。AI 与向量检索按需扩展。',roles:{'ai-orchestrator':['按需扩展','常规业务不强制引入模型。'],'vector-search':['按需扩展','需要语义检索时再加入。']}},
    {id:'ai-app',name:'AI / RAG / Agent 应用',note:'流式交互 → 接入与应用 → 模型编排 / 检索；业务库保存状态，对象存储保存资料，队列处理索引。重点关注超时、成本、权限与评测闭环。',roles:{}, emphasis:['client','gateway','app','ai-orchestrator','vector-search','db','cache','object-storage','mq','observability']}
  ];
  return {nodes,edges,presets,width:2170,height:1010,card:{width:254,height:170},sources:[
    {title:'Vercel：部署、分发与运行平台',url:'https://vercel.com/docs'},
    {title:'Supabase：数据库、身份与存储',url:'https://supabase.com/docs'},
    {title:'Docker Compose：多容器应用',url:'https://docs.docker.com/compose/'}
  ]};
})();
