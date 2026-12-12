---
title: 并发与HTTP可靠通信知识笔记
tags:
  - Python
  - concurrency
  - HTTP
---
# 并发与HTTP可靠通信知识笔记

本篇独立整理执行模型、共享状态、任务生命周期、HTTP合同与失败恢复。前置是Python函数、对象、异常和资源上下文；不要求先写过网络服务。代码按各块说明运行，不访问真实服务。逐步学习入口：[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/01-Python并发：任务、共享状态与收尾|并发讲义]]、[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/03-HTTP客户端：会话、重试与完整下载|HTTP讲义]]；需要理解字节与消息为何不同，再读[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/02-Socket：从字节流恢复消息|Socket讲义]]。

本篇覆盖基础并发与可靠客户端；Socket部分整理端点、分帧、超时、UDP与TLS的基础机制；完整本机往返代码由配套Socket讲义展开，不在概念笔记重复整个服务程序。数据库幂等、完整任务系统和公共网络服务部署也有独立职责。

## 1. 并发、并行与执行模型

并发 (Concurrency) 指多个任务在一段时间内都推进，可能交错执行；并行 (Parallelism) 指同一时刻有多个执行单元工作。重叠网络等待能减少串行空等，不会让服务端处理单次请求本身变快。是否加速需比较完整耗时，包含调度、通信、排队和收尾。

进程 (Process) 通常有独立地址空间和资源边界；同一进程内的线程 (Thread) 共享内存，各有执行上下文，通常由操作系统调度；协程 (Coroutine) 保存可暂停和恢复的执行状态，asyncio的任务由事件循环 (Event Loop) 协作调度。不是“进程只能并行、线程只能并发”。

|任务形态|可评估方案|必须承担的成本或条件|
|---|---|---|
|只有同步接口的I/O等待|有限线程池|共享对象安全、底层超时、线程收尾|
|大量可await的网络等待|协程与受控并发|异步调用链、连接与任务容量、取消|
|纯Python CPU重计算|进程池或独立服务|启动、导入、序列化、数据搬运和内存|
|原生数组/GPU运算|按底层库与设备行为选择|原生线程、设备队列、传输和同步|

启用全局解释器锁 (Global Interpreter Lock, GIL) 的常规CPython，同一解释器内通常不能有多个线程同时执行Python字节码；I/O和部分原生扩展可释放GIL，可选自由线程构建又有不同兼容条件。因此不能说Python没有线程，或所有线程永远不能并行。GIL也不是保护业务读改写的锁，不保证某线程完整执行整个函数才切换。

线程切换不以整个函数返回为边界。`sys.setswitchinterval(interval)`设置解释器线程切换的理想间隔，单位秒；长时间内部调用可能延迟切换，接下来运行哪个线程由操作系统决定。它不是实时期限，也不保证轮流执行或解决共享对象竞争；无需为了普通并发代码随意调小它。[线程切换间隔](https://docs.python.org/3/library/sys.html#sys.setswitchinterval)

进程隔离普通内存，不隔离CPU、磁盘、数据库等共享外部资源；进程间可以用队列、管道、Socket或明确共享内存通信，不必落盘。一个几毫秒任务若启动和传输成本更高，多进程可能更慢。线程池复用线程，不保证被调用的Session、数据库连接或模型对象本身支持并发。

暂停进程只停止它继续获得执行机会，不等于终止进程或释放全部内存。换页、解除对象引用、归还分配器内存与进程退出是不同操作；父子关系也不提供“子进程暂停就自动清空”的保证。不要把暂停当作已有结果已保存或资源已回收的证据。

## 2. 提交、结果、异常与生命周期

任务至少经历创建、调度、运行/等待、结束及资源回收。拿到任务对象不等于工作完成；等待超时也不等于工作停止。执行器 (Executor) 管理工作者，Future是某次提交的结果凭据，可以交回结果或异常。

|接口|实际合同|常见误解|
|---|---|---|
|Thread.start()|启动另一执行线程，同一对象不可重复启动|直接run()只是当前线程调用|
|Thread.join(timeout)|等待终止，返回None；用is_alive判断是否还活着|不会返回目标函数结果，也不自动重抛线程异常|
|Process.start()/join()|启动/等待子进程，检查exitcode或结果通道|join成功返回不证明子进程业务成功|
|executor.submit()|返回Future，工作可能尚未开始|把Future当业务值|
|concurrent.futures.Future.result(timeout)|等待后返回结果或重抛工作异常|超时后底层任务仍可能运行|
|asyncio.Future.result()/exception()|未完成即抛InvalidStateError；等待用await|与执行器Future的阻塞接口混用|

普通线程中的未捕获Python异常与原生内存破坏、进程级终止不是同一种故障。前者通常结束该线程并由`threading.excepthook`处理，不会必然杀掉所有线程；但若失败的是关键工作者，服务仍可能业务失效。原生崩溃可能影响整个进程，不能把线程异常规则当故障隔离保证。[线程异常合同](https://docs.python.org/3/library/threading.html#threading.excepthook)

执行器Future的exception(timeout)也可能等待，正常完成返回None；done()才是状态观察。add_done_callback得到Future，仍要取结果/处理异常，不宜承载长耗时操作。cancel通常只能阻止执行器中尚未开始的任务，不能强杀任意线程；shutdown(cancel_futures=True)也不终止已运行工作，wait=False不表示工作者已消失。

```python
from concurrent.futures import ThreadPoolExecutor, as_completed

def length(text):
    if not text:
        raise ValueError('empty document')
    return len(text)

with ThreadPoolExecutor(max_workers=2) as pool:
    submitted = {pool.submit(length, text): name
                 for name, text in [('A', '甲乙'), ('B', '')]}
    outcomes = {}
    for future in as_completed(submitted):
        name = submitted[future]
        try:
            outcomes[name] = future.result()
        except ValueError:
            outcomes[name] = 'failed'
print(outcomes['A'], outcomes['B'])  # 输出: 2 failed
# 状态变化: 上下文退出等待已提交工作结束；未访问网络，不证明速度收益。
```

map按输入顺序交付，as_completed按完成情况交付，因此必须保留任务身份映射，不能把第一个完成结果配给第一份资料。原始线程未捕获异常通常结束该线程并交给异常钩子，不等于join时主线程自动失败；守护线程可能在进程结束时突然停止，不适合依赖其保存资料。

进程池任务函数应在可导入模块顶层，输入/输出可传输。显式spawn会重新导入模块，需要`if __name__ == '__main__'`保护启动入口；Notebook的主模块可导入性不同。不要随意提交局部闭包、活动连接或巨大模型对象。os.cpu_count得到逻辑核数或None，不是最优worker数量或容器可用配额证明。启动、结果传输和退出状态的完整例子见[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/01-Python并发：任务、共享状态与收尾#5. 真正在计算：隔离进程与数据搬运|进程讲义]]。

## 3. 共享状态、锁、队列与背压

竞态条件 (Race Condition) 是结果依赖不受控制的交错。两个工作者都读到计数0，再各自写1，两次工作最终只计1。临界区 (Critical Section) 必须覆盖整个读—改—写；分别给读和写加锁仍可能在两次锁之间丢更新。所有修改者都必须遵守同一个同步协议。

互斥锁 (Lock) 让一次只有一个参与者进入；重入锁 (RLock) 允许同一线程嵌套获取，每次仍要对应释放。获取多把锁顺序相反可形成死锁 (Deadlock)，应统一顺序、缩短锁内工作，避免持锁等网络或同一受限池的新任务。threading.local提供线程自己的状态，不是跨线程共享结果容器；信号量限制同时进入数量，不代替保护不变量的一把互斥锁。

锁的选择有两个独立维度。**悲观并发控制 (Pessimistic Concurrency Control)** 在读取并准备修改时先取得相应资格，竞争者等待。**乐观并发控制 (Optimistic Concurrency Control)** 允许先读、先算，提交时原子核对原值或版本，冲突方重读重算。**共享锁 (Shared Lock)** 和**排他锁 (Exclusive Lock)** 则规定谁能同时进入：同一资源可有多个读者，写者需要独占。读后释放共享锁再申请排他锁，中间可能发生修改，写前须重新核对条件。

**比较并交换 (Compare-and-Swap, CAS)** 将“仍等于期望值才写入”合成一次原子操作。若值从 A 变成 B 又变回 A，单看当前值会漏掉这段历史，这就是 **ABA 问题 (ABA Problem)**。当中间变化会使原判断失效时，把值和每次修改都递增的版本一起比较；竞争激烈时反复失败会消耗处理时间。具体交错见[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/01-Python并发：任务、共享状态与收尾#3.1 计数器也可以在写回时检查|CAS 与版本]]。

同一进程里的线程可以共用一个锁对象。多个服务实例更新同一条库存，应将不变量放在[[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/02-可靠写入：事务、幂等与结构迁移#锁住哪条索引记录，哪次读取还能继续|数据库写入边界]]；若多个实例只是争抢同一个缓存重建任务，可以使用有期限的[[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/03-Redis：从重复读取到缓存一致性#释放自己的锁，不等于阻止旧工作|Redis 租约]]。

队列 (Queue) 将任务传递与处理解耦。get只表示接手，task_done表示这次交接已处理，join等待未完成计数归零而非“队列变空”。每个put包含停止哨兵都需匹配一次task_done；发生业务异常时在finally维护计数，但不能把计数归零当全部任务成功。每个工作者都应有明确退出方式。

有界队列形成背压 (Backpressure)：队满时生产者等待，下游处理不过来就不继续无限堆积。qsize只是瞬时观察，不能保证下次get/put不阻塞；带timeout的get/put分别可能抛Empty/Full。事件 (Event) 传递停止/就绪意图，不强行打断阻塞调用；工作者要在有界操作之间检查，再由join确认终止。

线程用queue.Queue与threading同步对象；同一事件循环的协程用asyncio.Queue/Lock/Event。异步同步对象不是线程安全的跨线程工具，也不替代数据库事务。锁保护本地状态，事务和幂等保护跨进程业务效果，作用范围不同。[异步同步对象](https://docs.python.org/3.13/library/asyncio-sync.html)

## 4. await、Task与事件循环

async def调用通常先得到协程对象，函数体由await或任务调度推进。await表示当前依赖未满足时等待，不保证每次都切换：已完成结果可以立即返回。create_task把协程纳入调度；先创建两个Task再分别await，它们已经可并发推进，不能仅凭两行await判断串行。

```python
import asyncio

async def compare():
    trace = []
    async def fetch(label):
        trace.append('start ' + label)
        await asyncio.sleep(0)
        trace.append('end ' + label)
        return label

    first = await fetch('A')
    second = await fetch('B')
    print(trace)
    print(first + second)
    results = await asyncio.gather(fetch('A'), fetch('B'))
    print(results)

asyncio.run(compare())
# 期望输出:
# ['start A', 'end A', 'start B', 'end B']
# AB
# ['A', 'B']
# 结果: 前两次调用顺序执行；gather调度两个协程，结果按输入顺序排列。
# 最后一行结果不单独证明谁先完成；本例不比较耗时。
```

同步Requests、time.sleep或长CPU循环直接放进async def仍占住事件循环线程；关键字不会改造内部操作。asyncio.to_thread可转交同步I/O，取消等待不强制结束那个线程，底层操作仍须自己的超时。框架可能在线程池安排同步路由，但普通函数调用不会自动获得框架的调度行为。

I/O多路复用 (I/O Multiplexing) 集中等待多个端点的就绪通知；事件循环安排相应回调/任务；协程保存恢复位置。常见链是“某Socket就绪→循环推进相应操作→结果准备好→协程从await后继续”。就绪不等于收齐业务消息；还有基于完成通知的实现，不把所有平台事件循环都叫同一个selector。selectors提供高层就绪接口，支持对象与具体实现依平台而异。[selectors文档](https://docs.python.org/3.13/library/selectors.html)

Nginx是事件驱动服务的例子，不是一个Python协程。典型结构由master读取配置并管理worker，worker处理请求；worker使用事件模型管理多个连接。进程数、连接数与线程数是不同口径，不能把整个Nginx称为单线程程序。[Nginx架构入门](https://nginx.org/en/docs/beginners_guide.html)

单线程协程也会竞态：A读old=0后await，B读old=0后await，二者各写old+1，最终1。用asyncio.Lock保护完整读改写可得到2；只锁最后写回不够。无挂起点的短本地操作不会被同一循环的另一协程插入，但仍须检查线程、回调与外部资源，不能泛化成所有共享状态安全。确定性事件门与锁实验见[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/01-Python并发：任务、共享状态与收尾#6.2 只有一个线程，为什么仍能少算一次|协程丢失更新]]。

## 5. 失败策略、取消、限额与收尾

gather默认将首个异常交给调用者，不因此自动取消其他任务；return_exceptions=True返回的列表混有异常，须逐项解释，不能作为全成功结果。TaskGroup（Python3.11+）把子任务绑定到上下文，普通子任务失败会请求取消兄弟、等待收尾并传播异常组等；不回滚外部写入，单个子任务取消和普通失败也不是同一语义。

Task.cancel是取消请求，通常在可中断等待处注入CancelledError；finally负责释放，清理后通常继续传播取消。wait_for会请求取消并等待清理，实际返回可能晚于timeout；asyncio.timeout（3.11+）也不能保证完全不让权的CPU循环准时停止。停止显示、结束本地Task、停止线程函数、撤销远端请求是四件事。

信号量 (Semaphore) 限制受控区同时在途数量，并不限制每秒次数：两个名额可以一秒内反复轮转。等待名额也计入总预算。为每项创建Task再加信号量，仍可能有百万排队Task；大输入应使用固定worker与有界队列，分别控制排队容量和执行容量。

```python
import asyncio

async def collect(values, operation, limit=2):
    if isinstance(limit, bool) or not isinstance(limit, int) or limit < 1:
        raise ValueError('limit must be a positive integer')
    semaphore = asyncio.Semaphore(limit)
    async def one(value):
        async with semaphore:
            return await operation(value)
    tasks = []
    try:
        for value in values:
            # 每创建一个Task就登记；输入迭代随后失败，也会进入同一个finally。
            tasks.append(asyncio.create_task(one(value)))
        return await asyncio.gather(*tasks)
    finally:
        for task in tasks:
            if not task.done():
                task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        # 这里只为等待收尾收集异常，不把业务失败改成成功。

async def main():
    async def work(value):
        await asyncio.sleep(0)
        return value * 2
    print(await collect([1, 2, 3], work))

asyncio.run(main())  # 输出: [2, 4, 6]
# 边界: 小输入、一次协作式取消；无限阻塞或反复取消需更高层关闭策略。
```


这里把任务创建也放进try：若values是迭代器，交出前两项后抛错，前两项已经创建Task。把整段列表推导放在try之前，会让这次异常绕过finally，失去对已创建任务的收尾。逐项登记并把迭代纳入同一作用域后，输入失败也先取消和等待已登记任务，再传播原错误。此保证仍以正常Task创建、可协作取消为前提，不承诺资源耗尽或自定义任务工厂故障下的完整恢复。

|失败位置|已创建的任务|本函数的责任|
|---|---|---|
|limit校验失败|尚未创建|直接拒绝输入|
|values迭代中途失败|前面已经登记的部分任务|取消未完成者并等待收尾，再向外传播输入错误|
|operation失败|本批已登记任务|按全批策略取消剩余任务并等待收尾|
|收尾再次被取消或操作不让权|不能仅凭进入finally认定结束|交给更上层关闭策略，不能返回伪完整成功|

这是控制流推导，不是新的线程/网络运行测试。正常结果、输入顺序、并发名额和失败传播合同保持不变。

operation是可await的单项操作，成功返回结果、失败抛异常。此实现全批失败时取消未完成工作，结果仍按输入排列；它不是完整后台任务系统。持久后台任务需要任务ID、状态保存、恢复和明确断连后是否继续；不能让未追踪Task悄悄承担可靠交付。[任务与取消](https://docs.python.org/3.13/library/asyncio-task.html)

## 6. 网络端点、字节流与消息完整性

套接字 (Socket) 是网络端点操作接口，IP定位网络接口，端口帮助系统分派到服务端点。监听Socket接收新连接，accept返回的已连接Socket承担该客户通信；监听端口不是整个服务只能有一个客户。bind决定监听范围，127.0.0.1是本机回环，0.0.0.0扩大到所有IPv4接口；可达性仍受网络策略限制。

传输控制协议 (Transmission Control Protocol, TCP) 提供有序字节流，不保留每次send的应用边界。recv(n)最多取n字节，不是恰好n也不是一条消息；send可能只发送部分，sendall循环发送到交给系统或出错，也不证明服务端业务已经成功。一次发hello、一次发world，接收可能合并或分成多次，不能把接收调用当成消息计数。

分帧 (Framing) 让双方约定长度前缀、固定长度、分隔符或关闭等边界。示例“你好”UTF-8是6字节，可先发4字节大端无符号长度6，再发正文；接收方先循环收齐4字节、检查长度上限，再收齐6字节后解码。不能按字符数作字节长度，也不能头部recv一次没收齐就直接unpack。

正长度recv得到空字节表示接收方向结束；若尚缺帧内容则是不完整，合法UTF-8半条文本也不是成功。零长度正文的合法空帧与提前断流不同。帧大小限制防大分配，总截止时间防慢速零碎发送；只有每次read超时不一定限制整帧耗时。UDP保留数据报边界但不保证送达、顺序和去重，不能因为有边界就认为更可靠。

HTTP客户端负责相应协议解析，通常不需自制Socket协议。详细收帧、同机往返、空帧/提前关闭/TLS边界保留在[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/02-Socket：从字节流恢复消息#3. 先告诉对方长度，再交付内容|Socket长度前缀]]与后续章节；本篇不把本地往返当生产部署验收。


### Socket操作、分帧与失败层次

IPv4例子用`AF_INET`，流式套接字用`SOCK_STREAM`并默认采用TCP；`SOCK_DGRAM`对应这里的UDP数据报。TCP连接按本地/远端IP与端口及传输协议区分，监听端可接入多条独立连接。

|操作|输入与产物|边界|
|---|---|---|
|bind((host, port))|将本地Socket绑定到地址|端口0可请求系统选择临时端口，实际值用getsockname读取|
|listen(backlog)|进入监听，设置等待接受队列相关参数|不是全部已连接客户的并发上限，受操作系统规则限制|
|accept()|返回新连接Socket和对端地址|业务数据走新Socket，监听Socket继续接连接|
|create_connection((host, port), timeout)|解析/尝试候选地址并返回连接|超时设置不自动消失，但不等于整个业务总预算|
|recv(n)、sendall(payload)|读最多n字节、发送全部给系统或失败|帧头也可能只收到一部分；发送成功不是应用处理回执|
|getaddrinfo(host, port, type=SOCK_STREAM)|返回地址族等候选信息|未建立连接，不能假定主机名只有一个IPv4地址|
|socketpair()|一对已连接本地Socket|流式类型同样需要分帧，不因本地通信就获得消息边界|

`SO_REUSEADDR`有平台差异，不是让任意两个服务共享地址的开关。监听Socket和接受后的Socket分别管理超时，不猜测继承行为；退出with负责关闭，关闭也不等于业务成功。

长度前缀的具体表示：

```python
import struct
payload = "你好".encode("utf-8")
frame = struct.pack("!I", len(payload)) + payload
print(len(payload), frame[:4].hex())
print(struct.unpack("!I", frame[:4])[0])
# 期望输出（按编码与整数格式推导）:
# 6 00000006
# 6
```

`!I`是4字节网络字节序无符号整数，最大$2^{32}-1$；应用上限应远小于协议字段上限。接收时先循环读齐4字节，解析并检查大小，再读正文。若头声明6而只收到3，哪怕3字节能解码成“你”，也必须报帧不完整。多次接收的长度相加才能判断剩余量，不能用一次recv的返回长度判定全部结束。

用单调时钟记录整帧deadline，每次读前计算剩余额度并据此设置超时，可避免把每次读取的完整timeout无限续期；头和正文共享额度。发送阶段应重新设定其预算，不能无意继承最后一次读取留下的极小超时。此措施仍不是进程准时返回的硬实时保证，线程池等待超时也不会强杀工作线程。

|失败观察|含义与诊断方向|
|---|---|
|ConnectionRefusedError|连接被拒绝，查地址、服务、端口与网络策略，不猜唯一原因|
|TimeoutError / socket.timeout|查连接、读取或写入阶段及剩余预算；不能据此断言远端未执行|
|地址占用的OSError|查监听者、地址状态及平台复用条件|
|正长度recv得到空字节|接收方向结束；缺帧内容则失败，不在原连接死循环等新字节|
|ConnectionResetError / BrokenPipeError|连接重置或写入方向不可用；不同平台可能呈现不同异常|
|UnicodeDecodeError|先查帧是否完整，再查编码约定；二进制负载不应当文本解码|

半关闭允许一方结束发送仍继续接收，不能把“对端不再发送”理解为整项业务已提交。请求/响应各自如何结束必须约定一致；一端按长度收完后等新请求，另一端等连接关闭，会形成协议互等。

### UDP与可信传输的独立边界

UDP的`sendto(payload, address)`发送一个数据报，`recvfrom(size)`返回数据和发送者地址。地址不等于经过认证的身份；UDP的connect只是设置默认对端等行为，不产生TCP式握手与可靠性。缓冲不足可能截断数据或产生平台相关错误，下一次读取不能恢复上一数据报丢掉的尾部。大数据报还涉及分片、丢失和负载限制，应用按需处理重排、去重与重放防护。

TCP提供有序字节流但应用定义帧；UDP保留报文边界但不保证送达、顺序与去重。传输选择必须结合交付可靠性、时效性、大小与拥塞要求，不能只看是否“有消息”。

TLS客户端通常先用`ssl.create_default_context()`准备默认验证策略，再以`context.wrap_socket(raw_socket, server_hostname=hostname)`包装连接。期望主机名参与主机名校验与适用时的SNI，不能省略后仍声称验证了正确服务。TLS负责传输保护和所配置的对端身份验证，不替代用户授权、应用分帧、限额或业务幂等。本节没有执行握手。

公开服务还须明确DNS/IPv6/代理、多连接管理、帧大小、速率/并发、日志脱敏与断线恢复；不对不可信字节执行pickle反序列化。优先用成熟协议框架，不把单机一来一回的示例视为生产模板。

## 7. HTTP请求、响应与业务合同

HTTP（Hypertext Transfer Protocol）组织客户端请求和服务端响应。方法 (Method) 表达操作语义，URL定位资源及查询参数，头 (Header) 携带内容类型和身份等元信息，体 (Body) 是提交或返回的数据。JSON只是体的一种文本编码，不是HTTP本身。API是调用合同，HTTP是访问方式之一。

GET按协议安全读取，POST常提交/创建，PUT通常整体替换指定资源，PATCH部分修改依具体语义，DELETE按协议有幂等语义。不能按是否带体决定方法；GET体的支持不宜假定。错误实现可能违反协议语义，实际恢复还依接口合同。

|观察|可推出什么|还不能推出什么|
|---|---|---|
|200/201|成功响应/资源创建，按接口解释|返回字段正确、下游任务已完成|
|202与task-17|已接受，可能仍排队|文档解析完成|
|3xx|发生重定向|最终地址和授权范围必然符合预期|
|400/401/403|输入、身份或权限有问题|原样重发会自动修好|
|404|资源不可用或未找到|必然暂时，也非所有场景永久不存在|
|429|频率或额度受限|立即重试可以缓解|
|5xx|服务/网关失败|全部是暂时故障，或重做一定安全|

收到200却是登录HTML，应拒绝；JSON能解析但items不是对象列表也不符合合同。HTTP成功取回一个status=failed的任务记录，只证明取状态成功，不证明任务成功。错误不能统一吞成空列表，否则“合法无数据”和“没拿到结果”混淆。

Requests返回Response。params进查询串，json编码JSON体，data可为表单或字节，二者不混用；content是字节但可能已解压，不等于线上原始压缩体；text按编码解释，json()解析结构。raise_for_status对4xx/5xx抛HTTPError，成功返回None，不负责字段或所有非200检查。HTTPX对非2xx抛错，成功返回Response，不能混用两家合同。[Requests接口](https://requests.readthedocs.io/en/latest/api/)；[HTTPX状态检查](https://www.python-httpx.org/quickstart/#response-status-codes)

## 8. 会话、连接池与可信传输

会话 (Session) 持久化默认头和Cookie，并复用连接池 (Connection Pool)。Cookie保存服务要求的客户端状态，池复用连接以减少建连，二者不同；携带Cookie不代表取得访问授权。Session可在上下文中关闭，流式响应要消费完或关闭才能适当释放连接；热循环每次创建全新客户端会失去预期复用。

Requests是同步客户端；HTTPX提供同步Client和异步AsyncClient，后者在网络等待时可让权。真正异步要调用可await接口，不是给Requests外层加async。跨线程共享会话需核对客户端与可变配置的并发合同，不能从有连接池推断所有状态线程安全。

HTTPS使用TLS保护传输并验证所配置服务端身份；verify=False取消身份校验，不是修复信任链。排查时间、主机名、证书链和可信CA，组织代理需受信任的配置。CA文件路径不存在可能抛OSError，不一定归入Requests的RequestException。代理改变路由，不赋予权限或保证匿名。日志不记录真实令牌、私密Cookie和凭据。

授权、接口条款和频率边界仍需遵守；robots.txt、User-Agent和能连通都不是授权证明。此处是客户端合同边界，不展开登录绕过或采集框架。[Requests会话与流式资源](https://requests.readthedocs.io/en/latest/user/advanced/)

## 9. 阶段超时、总截止与结果未知

连接超时 (Connect Timeout) 限制连接阶段；读取超时 (Read Timeout) 限制等待数据的间隔。Requests默认timeout=None不设超时，常用(connect,read)元组不等于相加后的总耗时上限。多地址尝试、重定向、不断有小块到达和重试都可能延长总时长。

HTTPX还区分写入与连接池等待超时；池等待超时可能是本客户端名额不足，不一定远端服务慢。这些阶段限制仍不自动等于端到端期限。总截止时间 (Deadline) 用单调时钟计算，需包含等名额、网络、退避及收尾；仅在调用前比较时钟不能强制中断已阻塞的同步调用。

```python
started = 100.0  # 教学单调时钟读数，不是真实墙钟时间。
deadline = started + 5.0
now = 104.0
remaining = max(0.0, deadline - now)
retry_delay = 2.0
print(remaining, retry_delay < remaining)  # 输出: 1.0 False
# 结果: 预算不足，不安排此次退避；没有实际等待，也未终止任何网络请求。
```

请求可能已创建task-17，响应却丢失；读取超时表示客户端没及时得到结果，不表示服务端回滚或没有副作用。明确确认未发送可另判断，但不能把任意连接错误或笼统Timeout都当未执行。Requests的ConnectTimeout/ReadTimeout属于requests.exceptions.Timeout，不是Python内置TimeoutError；按真实异常体系分类，JSON解码与业务校验也另处理。

## 10. 幂等、去重与有界重试

幂等 (Idempotency) 比较重复操作的预期业务效果是否与一次相同，不要求响应字节或日志数量相同。设置状态为archived可幂等，新增一条任务默认可能每次都创建。GET/PUT/DELETE等有协议幂等语义，POST可由接口额外实现，但不是自动具备。

幂等键 (Idempotency Key) 标识一次逻辑操作。首次提交和因超时重试沿用同键、同输入；新业务才用新键。它应与用户/租户、操作和输入绑定；仅添加Request ID不会自动去重。服务端要原子认领或唯一约束，同键执行中按合同等待/查询，完成后重放原结果，同键异输入拒绝。先查没有、执行业务、最后记键会被并发请求穿透；业务已成功而记录未可靠保存时，还需事务或恢复协调。保存期限过后不能保证旧键仍有效。

退避 (Backoff) 控制允许重试后的等待；指数退避逐步增大上限，抖动 (Jitter) 随机分散各客户端唤醒时间。它们减轻同步冲击，不赋予写操作幂等性，也不保证服务恢复。Retry-After可以是秒数或HTTP日期，若需等30秒而只剩5秒，不提前冲击，应结束当前预算或另行调度。

重试前依次判断：错误可能恢复吗、重做安全吗、次数和总期限还够吗、何时再试。3层各最多尝试3次，最坏放大为27次下游调用；应明确一层负责并共享预算。urllib3 Retry.total是重试次数，不是包含首次调用的attempts；需要通过适配器挂到Session，构造对象本身不发送请求。方法白名单、失败类别与Retry-After需按实际版本配置。[urllib3 Retry](https://urllib3.readthedocs.io/en/stable/reference/urllib3.util.html#urllib3.util.Retry)

```python
# 固定三次的离线机制例；已确认该操作可安全重复，TimeoutError是教学异常。
def retry_three(operation, wait):
    for attempt in range(3):
        try:
            return operation()
        except TimeoutError as error:
            if attempt == 2:
                raise RuntimeError('attempts exhausted') from error
            wait(0.25 * 2**attempt)  # 展示退避上限；真实调用还需抖动/总期限。

calls, waits = [], []
def operation():
    calls.append(1)
    if len(calls) < 3:
        raise TimeoutError('temporary')
    return 'ok'
print(retry_three(operation, waits.append))  # 输出: ok
print(len(calls), waits)  # 输出: 3 [0.25, 0.5]
# 结果: 第三次成功后不再等待；非TimeoutError立即传播；未调用真实HTTP。
```

这不是生产HTTP重试器：尚无真实Requests异常/状态、Retry-After、随机抖动、端到端截止或取消。实际客户端不能只把except改为捕获所有异常。可配置抖动及失败实验见[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/03-HTTP客户端：会话、重试与完整下载#6. 安全重做与不要扎堆：幂等、退避和抖动|重试讲义]]。失败最终保留原因与结果未知状态，不返回伪完整成功。

## 11. 流式交付、分页与完整性

stream=True延迟读取响应体，iter_content逐块产字节；块不是一条JSON、完整字符、SSE事件或模型Token。应先写同目录唯一临时文件，正常消费并完成协议/业务检查后再替换最终路径。类型、大小上限、媒体类型、最终URL和约定摘要都应在提交前核对。压缩传输的Content-Length不能总与解压后的分块长度比较。

迭代器正常结束只证明这个迭代器结束，不证明远端业务文件完整；收到半段模型输出后重发可能生成不同内容，不能直接拼接充当续传。同目录原子替换防读者看到逐步写入的半成品，不等于断电持久化，也不解决双写者竞争；成功覆盖旧目标必须符合调用者授权，失败时保留旧目标和必要诊断材料。完整示例见[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/03-HTTP客户端：会话、重试与完整下载#9. 下载结束前，不给半成品一个正式名字|下载提交边界]]。

分页游标 (Cursor) 是服务指定的继续位置，不一定可加一。若合同规定next_cursor=None才结束，游标循环、字段缺失、错误类型都应报不完整，不因已收到一些记录就返回成功。已见游标防循环，不防无限新游标；还需页数/条数/总期限预算，并把耗尽标为未完成。保留全部页面到列表占用累计内存，大数据逐页处理并记录恢复点，同时考虑重复数据、期间更新和一致性。

限并发约束同时进行的请求数，限速约束一段时间内允许发起的请求量。比如同时最多2个请求，每个恰好0.1秒结束，持续补位时理论上可达约20次/秒；这个教学估算忽略调度开销，不是实测吞吐，也不满足“最多2次/秒”的额度。需按主机、账号或接口实际配额统一调度，首次请求与重试共享限额；多个工作者各自限速不自动满足整体限额。服务端Retry-After及总任务期限仍优先约束后续请求。

## 12. 验证与排错的层次

离线传输替身 (Transport Test Double) 提供可控响应，用于稳定触发状态、媒体类型、字段错误和超时；它不验证TLS、真实连接池或服务端幂等。媒体类型按合同比较，不能让application/json-wrong通过子串判断；items是列表还不够，必要时逐项验证对象及id等字段。接口允许合法空列表时，应与异常分开。

|现象|优先确认|不能据此断言|
|---|---|---|
|主函数已返回|工作者/Task是否完成清理|所有后台工作停止|
|CPU不忙但很慢|网络、锁、队列、连接池和配额|只需更多worker|
|200但取不到items|媒体类型、JSON结构、业务状态|请求和业务都成功|
|读超时|阶段、总预算、服务端结果查询|写入没有发生|
|重复创建|稳定键、原子认领、重试层次与保存期限|加长退避可解决去重|
|文件能解码但被截短|分帧/摘要/结束协议和提交时点|编码正确就是完整|

例子验证应同时检查返回值、错误原因、调用次数、剩余任务和文件状态；代码跑通不能替代边界证明。性能要在真实负载下测，离线小例不宣称生产吞吐。后续服务端数据合同、数据库事务与部署恢复各在对应主题展开；完整Socket协议和采集框架不由本篇验收代替。
