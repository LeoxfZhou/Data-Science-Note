---
title: "Python 并发与网络编程速查表（Python Concurrency and Network Programming Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - python/concurrency
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "Python 3.11–3.14；HTTP 客户端示例以 requests/httpx 当前稳定版为准"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-09-26
verified_at: 2026-09-26
---
# Python 并发与网络编程速查表（Python Concurrency and Network Programming Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
阻塞型 I/O 常用线程，支持异步接口的 I/O 可用 `asyncio`；常规启用 GIL 的 CPython 中，CPU 密集 Python 代码常考虑多进程。释放 GIL 的扩展库和 free-threaded 构建需另行评估，模型选择仍受依赖接口、数据搬运和任务粒度影响。网络调用必须设置超时、重试边界和凭据保护。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级依赖后按受影响行为核对文档，必要时做最小验证；本页示例输出为预期，不代表在本机逐项实测。
## 线程与锁（Threading and Locks）
线程共享进程内存，适合阻塞型 I/O；共享可变状态必须同步。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|创建线程|`threading.Thread(target=fn, args=(x,))`|返回 Thread|
|启动线程|`thread.start()`|调度执行，返回 None|
|等待线程|`thread.join(timeout=None)`|返回 None；超时后用 `is_alive()` 判断是否仍运行，不会转抛线程目标异常|
|互斥锁|`threading.Lock()`|返回非重入锁|
|重入锁|`threading.RLock()`|返回同线程可重复获取的锁|
|事件通知|`threading.Event()`|返回线程安全事件对象|
|信号量|`threading.Semaphore(value)`|限制并发进入数量|
|线程本地状态|`threading.local()`|返回线程独享属性容器|
|线程池|`ThreadPoolExecutor(max_workers=n)`|返回执行器|
|提交任务|`executor.submit(fn, *args)`|返回 Future|
|按完成顺序|`concurrent.futures.as_completed(futures)`|返回 Future 迭代器|

### 参数与边界（Parameters and Boundaries）
- `start()` 才启动新线程，直接 `run()` 是当前线程调用；同一线程对象不能重复启动。
- `map` 按输入顺序交付；`as_completed` 按完成情况交付，应另存 Future 与输入的对应。
- 锁保护整个读改写关系；GIL 不等于业务操作原子。用结果队列或池 Future 汇合异常。

### 组合示例（Combined Example）
```python
from concurrent.futures import ThreadPoolExecutor
def square(x: int) -> int:
    return x * x

with ThreadPoolExecutor(max_workers=2) as pool:
    print(list(pool.map(square, [1, 2, 3])))
# 期望输出:
# [1, 4, 9]
```
## 多进程（Multiprocessing）
进程隔离内存并绕过常规 CPython GIL 对 CPU 密集 Python 代码的限制，但有序列化开销。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|创建进程|`multiprocessing.Process(target=fn)`|返回 Process|
|启动进程|`process.start()`|启动子进程，返回 None|
|等待进程|`process.join()`|等待结束，返回 None|
|进程池|`ProcessPoolExecutor(max_workers=n)`|返回进程执行器|
|进程队列|`multiprocessing.Queue()`|返回跨进程队列|
|共享值|`multiprocessing.Value(typecode, value)`|返回同步共享标量|
|CPU 数量|`os.cpu_count()`|返回逻辑 CPU 数或 None|
|关闭执行器|`executor.shutdown(wait=True, cancel_futures=False)`|停止接收新任务；默认等待已提交任务，不能强制终止运行中的调用|

### 参数与边界（Parameters and Boundaries）
- 目标函数需可导入，参数和返回值通常须可序列化；启动方式与平台、Python 版本有关，不假定默认 fork。
- `join()` 不返回业务结果；原生 Process 检查 `exitcode`，池任务通过 Future 收取结果或异常。
- `cancel_futures=True` 只取消尚未开始的任务；`wait=False` 不是强制结束工作者。

### 组合示例（Combined Example）
```python
from concurrent.futures import ProcessPoolExecutor
def cube(x: int) -> int:
    return x ** 3

# 真正启动进程池的代码需放在 if __name__ == "__main__" 保护下
# with ProcessPoolExecutor() as pool:
#     print(list(pool.map(cube, [1, 2, 3])))
# 下行只演示顺序计算结果，不验证多进程执行。
print([cube(x) for x in [1, 2, 3]])
# 期望输出:
# [1, 8, 27]
```
## asyncio 协程（Asyncio Coroutines）
协程在等待 I/O 时主动让出控制权；不要在事件循环中执行阻塞调用。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|运行入口|`asyncio.run(main())`|创建事件循环并返回 main 的结果|
|创建任务|`asyncio.create_task(coro)`|返回已调度 Task|
|并发等待|`await asyncio.gather(*aws)`|按输入顺序返回结果列表|
|按完成等待|`asyncio.as_completed(aws)`|返回可等待对象迭代器|
|超时上下文|`async with asyncio.timeout(seconds): ...`|Python 3.11+；取消当前任务并在上下文外转为 TimeoutError，在外层捕获|
|休眠让权|`await asyncio.sleep(delay)`|暂停当前任务并返回 None|
|异步队列|`asyncio.Queue(maxsize=0)`|用于同一事件循环；不支持跨线程直接操作，0 表示不限容量|
|异步锁|`asyncio.Lock()`|返回事件循环内互斥锁|
|异步并发名额|`asyncio.Semaphore(value=3)`|在 `async with semaphore` 内限制同时运行数，不限制每秒次数|
|取消任务|`task.cancel()`|请求取消并返回布尔值|
|转移阻塞调用|`await asyncio.to_thread(fn, *args)`|在线程执行并返回结果|

### 参数与边界（Parameters and Boundaries）
- `asyncio.run` 用于脚本顶层；当前线程已有运行中的事件循环时通常直接 `await main()`。
- `await` 不保证每次都实际让权；同步阻塞仍会卡住事件循环。
- 取消等待 `to_thread` 不会强制停止已经执行的线程函数。

### 组合示例（Combined Example）
```python
import asyncio
async def work(x: int) -> int:
    await asyncio.sleep(0)
    return x * 2

async def main() -> None:
    print(await asyncio.gather(*(work(x) for x in range(3))))

asyncio.run(main())
# 期望输出:
# [0, 2, 4]
```
### 失败、取消与排队边界（Failure, Cancellation, and Queuing）

- `gather` 默认向调用者传播第一个异常，其他任务不因此自动取消；需要全批停止时，保留 Task 引用，取消未完成者并等待收尾。
- `return_exceptions=True` 把异常放入结果列表，不表示失败变成成功；必须逐项分类。
- `task.cancel()` 是请求，随后 `await` 才能观察任务结束；清理放在 `finally`，不要吞掉取消异常。
- `wait_for` 包住整批才能把等待名额计入预算；取消清理可能让实际返回超过期限。
- 信号量不限制已创建 Task 总数；大量输入使用固定 worker 与有界队列。
- `TaskGroup` 与 `asyncio.timeout` 需要 Python 3.11+；任务组也不撤销远端副作用。

完整收尾示例：[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/01-Python并发：任务、共享状态与收尾#8. 名额有限还不够：把排队与收尾一起管理|并发名额、任务创建失败与取消收尾]]。

## HTTP 客户端（HTTP Clients）
请求必须设置连接和读取超时；状态码、内容类型和响应体共同决定是否成功。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|GET 请求|`requests.get(url, params=params, timeout=(3.05, 30))`|返回 Response，有网络副作用|
|POST JSON|`requests.post(url, json=payload, timeout=30)`|返回 Response，有网络副作用|
|复用会话|`requests.Session()`|返回连接复用会话|
|状态检查|`response.raise_for_status()`|4xx/5xx 抛 HTTPError，否则返回 None|
|解析 JSON|`response.json()`|返回 Python 对象；非法 JSON 抛解码异常|
|流式下载|`requests.get(url, stream=True, timeout=...)`|Response 按块读取，必须关闭|
|异步客户端|`httpx.AsyncClient(timeout=...)`|返回异步客户端上下文|
|异步请求|`await client.get(url)`|返回 httpx.Response|
|请求头|`headers={'Authorization': f'Bearer {token}'}`|随请求发送；令牌不得写入日志或 Git|
|重试|`urllib3.util.Retry(...)`|定义可重试状态、次数和退避策略|

### 参数与边界（Parameters and Boundaries）
- **输入检查（Input Validation）**：先确认类型、形状、编码、空值与取值范围。
- **副作用（Side Effect）**：区分返回新对象、原地修改与外部状态变更。
- **失败处理（Failure Handling）**：捕获具体异常并保留足够上下文，不用空的 `except` 吞掉错误。

### 组合示例（Combined Example）
```python
import os, requests

url = "https://api.example.com/items"
token = os.environ["API_TOKEN"]
response = requests.get(url, headers={"Authorization": f"Bearer {token}"}, timeout=(3.05, 30))
response.raise_for_status()
data = response.json()
# 网络请求有外部副作用，输出取决于服务端。
```
## Socket 与协议边界（Sockets and Protocol Boundaries）
Socket 是字节流或数据报接口；应用层必须自行定义消息边界、编码和最大尺寸。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|创建 TCP socket|`socket.socket(socket.AF_INET, socket.SOCK_STREAM)`|返回 socket|
|设置超时|`sock.settimeout(seconds)`|原地设置，返回 None|
|连接服务端|`sock.connect((host, port))`|建立连接，返回 None|
|发送完整缓冲|`sock.sendall(data)`|发送 bytes，成功返回 None|
|接收字节|`sock.recv(bufsize)`|最多返回 bufsize 字节；TCP 且 bufsize > 0 时，空 bytes 表示接收方向 EOF|
|绑定地址|`sock.bind((host, port))`|绑定本地地址，返回 None|
|监听|`sock.listen(backlog)`|进入监听状态，返回 None|
|接受连接|`sock.accept()`|返回 (connection, address)|
|主机名解析|`socket.getaddrinfo(host, port)`|返回候选地址列表|
|客户端 TLS 包装|`ssl.create_default_context().wrap_socket(sock, server_hostname=host)`|默认验证证书链与主机名；失败抛异常，不应关闭验证来绕过|

### 参数与边界（Parameters and Boundaries）
- `accept` 返回的新连接才用于收发；监听 socket 继续接受连接。
- `sendall` 成功只说明数据交给发送路径，不证明对端已处理；一次发送不对应一次接收。
- TCP EOF 可能是对方关闭发送方向，不能据此推断双向连接全部关闭；UDP 可以收到合法空数据报。

### 组合示例（Combined Example）
```python
import socket
left, right = socket.socketpair()
try:
    left.settimeout(2)
    right.settimeout(2)
    left.sendall("你好".encode("utf-8"))
    # 本例双方事先约定消息恰好 6 字节；不是靠 recv 次数判断完整。
    data = bytearray()
    while len(data) < 6:
        chunk = right.recv(6 - len(data))
        if not chunk:
            raise EOFError("消息尚未收齐")
        data.extend(chunk)
    print(data.decode("utf-8"))
finally:
    left.close(); right.close()
# 期望输出:
# 你好
```

这是固定长度、本机小消息的接口示例，未在本次执行；2 秒是每次阻塞操作的超时，不是整个循环的总期限。变长消息需长度字段等分帧协议、最大长度和共享总截止时间，见 Socket 讲义。
## 队列、背压与可靠性（Queues, Backpressure, and Reliability）
有限队列形成背压；生产者、消费者与关闭信号必须有明确协议。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|线程安全队列|`queue.Queue(maxsize=n)`|返回有界或无界队列|
|加入任务|`q.put(item, timeout=seconds)`|入队，满且超时抛 Full|
|读取任务|`q.get(timeout=seconds)`|移除并返回，空且超时抛 Empty|
|任务完成|`q.task_done()`|减少未完成计数，错误调用抛 ValueError|
|等待计数归零|`q.join()`|等待 put 增加的未完成计数被 task_done 抵消；不等于队空或业务成功|
|异步入队|`await async_q.put(item)`|队满时挂起|
|异步出队|`await async_q.get()`|队空时挂起|
|完成回调|`future.add_done_callback(fn)`|注册 Future 完成回调|
|池 Future 检查异常|`future.exception(timeout=seconds)`|concurrent.futures：未完成则等待，超时抛 TimeoutError；完成返回异常或 None|
|异步 Future 检查异常|`future.exception()`|asyncio：未完成抛 InvalidStateError，不接受 timeout；通常先 await|
|取消池中未开始任务|`future.cancel()`|concurrent.futures：已开始不能取消；这与 Task.cancel 的协作取消不同|

### 参数与边界（Parameters and Boundaries）
- `maxsize > 0` 才形成容量上限；`qsize()` 是观察值，不应用来替代带超时的 get/put。
- 每次成功 get 配一次 task_done，处理失败应另行记录；确认计数并不能证明业务成功。
- 两类 Future 取消后调用 exception 都会抛各自的 CancelledError；result 会转抛任务异常，exception 返回异常对象。完成回调接收 Future，不能当作新的任务结果。

### 组合示例（Combined Example）
```python
from queue import Queue
q: Queue[int | None] = Queue(maxsize=2)
q.put(1); q.put(2)
print(q.get(), q.qsize())
q.task_done()
# 现在还有第二项未领取、未确认，不能在这里等待 join。
print(q.get())
q.task_done()
q.join()
# 期望输出（单线程示例）:
# 1 1
# 2
# 状态变化：两次 put 对应两次 task_done，join 返回。
```
## 高频工作模式（Common Workflows）
- **最小闭环（Minimum Loop）**：先用最小输入跑通读取、转换、验证与输出，再替换真实数据。
- **组合优先（Composition First）**：把解析、业务逻辑和 I/O 分层，便于单元测试和复用。
- **可观测性（Observability）**：在边界处记录输入规模、关键参数、耗时和异常，不记录凭据。
- **可复现性（Reproducibility）**：固定随机种子、依赖版本和配置，并保存数据与模型版本。
## 常见错误与排查（Common Errors and Troubleshooting）
- **类型或形状不匹配**：先打印 `type`、`dtype`、`shape`，再检查广播、索引和设备。
- **隐式修改**：链式操作前确认是否原地修改；必要时显式复制并写测试。
- **边界遗漏**：至少覆盖空输入、单元素、重复值、极端值和非法参数。
- **版本漂移**：遇到弃用警告时查询当前官方迁移说明，不长期屏蔽警告。
## 相关详细笔记（Detailed Notes）
- [[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/00-并发与HTTP可靠通信知识笔记|并发与通信：概念参考]]
- [[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/01-Python并发：任务、共享状态与收尾|并发任务、共享状态与收尾讲义]]
- [[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/02-Socket：从字节流恢复消息|Socket 消息完整性讲义]]
- [[Notes/软件工程（Software Engineering）/工程基础与测试（Engineering Foundations and Testing）/工程起步与可复现执行/01-换一台机器仍能运行：文件、Git与GPU环境#4. 路径对了，还要确认谁在执行 Python|Python环境与重建]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python数据表达与控制流/00-Python数据表达与控制流知识笔记|Python数据表达与控制流]]、[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/00-Python对象、数据与资源知识笔记|Python函数、资源与状态]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/01-异常与资源生命周期|异常与资源生命周期]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/00-Python对象、数据与资源知识笔记|Python对象、数据与资源知识笔记]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/对象协议与组合设计/00-Python对象协议与组合设计知识笔记|Python对象协议与组合设计知识笔记]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/文本模式与正则表达式/00-文本模式与正则表达式知识笔记|文本模式与正则表达式知识笔记]]
- [[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/00-并发与HTTP可靠通信知识笔记|并发与HTTP可靠通信知识笔记]]
- [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/网页数据采集/01-从响应到可信记录]]
- [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/网页数据采集/02-从页面结构到字段契约|HTML、CSS 与 DOM 页面结构]]
- [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/网页数据采集/02-从页面结构到字段契约]]
- [[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/03-HTTP客户端：会话、重试与完整下载|HTTP 请求、会话与合规采集]]
- [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/网页数据采集/03-浏览器自动化与页面状态]]
- [[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/00-SQL与Redis存储知识笔记|SQL 与 MySQL 持久化]]、[[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/03-Redis：从重复读取到缓存一致性|Redis 缓存、去重与队列]]
- [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/网页数据采集/04-Scrapy请求流与数据管线|Scrapy 核心工作流与扩展]]、[[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/网页数据采集/05-共享采集队列与崩溃恢复|Scrapy-Redis 分布式抓取]]
- [[Notes/计算机科学（Computer Science）/安全基础（Security Foundations）/协议表示与密码机制/00-协议表示与密码机制知识笔记|授权协议分析、编码与密码学基础]]
## 官方参考（Official References）
- [执行器与池 Future](https://docs.python.org/3/library/concurrent.futures.html)
- [asyncio Future 与池 Future 的区别](https://docs.python.org/3/library/asyncio-future.html)
- [Socket 接口](https://docs.python.org/3/library/socket.html)
- [Python 3 文档](https://docs.python.org/3/)
