---
title: Python并发：任务、共享状态与收尾
status: promoted
---
# Python并发：任务、共享状态与收尾

要为三份资料读取内容、计算摘要，再把结果交给下一步。顺序程序会读完第一份才开始第二份；如果大部分时间在等磁盘或网络，CPU就在等。能不能让第一份等待时，第二份先开始？

可以，但“同时开始”只是半个问题。还要知道每份资料的结果属于谁、哪份失败了，以及用户不等以后还有没有任务在后台运行。本篇沿这个任务走完：**选择执行方式 → 提交任务 → 保护共享状态 → 汇总结果 → 处理失败与停止 → 收回资源**。

前置只需要会定义函数、使用列表和`try/finally`。先理解线程池的小例子，再深入线程、进程和协程；不要求先掌握网络协议。代码按普通Python脚本阅读，TaskGroup等明确标注Python 3.11+。示例不访问真实文档服务。

## 1. 等待很多与计算很多，需要不同的执行方式

**并发（Concurrency）**是多个任务在一段时间内都在推进；**并行（Parallelism）**是同一时刻确实有多个执行单元工作。一个人在等水烧开时切菜，是交错推进；两个人分别烧水、切菜，才有同时工作。类比只帮助理解时间关系，程序还必须处理内存和调度规则。

读取远端资料主要等响应，多个等待可以重叠；纯Python循环计算主要占CPU，没有大量等待可利用。先看瓶颈，再选方式：

|执行方式|谁推进任务|状态如何共享|适合当前什么问题|
|---|---|---|---|
|线程（Thread）|操作系统调度，同一进程内多条执行线|通常共享进程内存|现有库只有同步I/O接口，想重叠等待|
|进程（Process）|独立进程，可分配到不同CPU核|普通对象不自动共享，需通信或明确共享内存|纯Python重计算，且收益足以覆盖启动与传输成本|
|协程（Coroutine）与事件循环（Event Loop）|循环在可挂起的等待点安排其他任务|同一循环上的任务通常共享一个线程|调用链支持异步I/O，需要管理大量等待|

常规启用**全局解释器锁（Global Interpreter Lock，GIL）**的CPython，同一解释器内通常不能由多个线程同时执行Python字节码。但I/O等待与某些释放GIL的本地扩展不同，不能说“线程永远没有并行”。可选自由线程构建也有不同条件；去掉GIL仍不意味着业务共享状态没有竞争。

GIL还容易被误解成“线程A的函数全部执行完，线程B才开始”。实际上，两段长函数可以交替推进，只是启用GIL时不能据此得到多核Python字节码并行。`sys.setswitchinterval(interval)`控制以秒为单位的理想切换间隔，不是每隔固定时间必换线程；长时间内部调用可延迟切换，操作系统决定后续调度。调小这个值不把读改写变成原子操作，也不保证更快。[官方接口说明](https://docs.python.org/3/library/sys.html#sys.setswitchinterval)

进程也不是免费加速器。一个只计算几毫秒的任务，如果花更多时间启动进程、序列化和复制输入，反而更慢。协程更不会把一个长计算自动分到多核。比较性能时看完整处理流程，而不是只比较函数内部时间。

## 2. 先把任务交出去，再有依据地收回结果

**执行器（Executor）**管理一组工作者；**Future**是某次提交的结果凭据。提交后可以先继续安排别的任务，再通过凭据取得结果或异常。它不是已经算好的返回值。

```python
from concurrent.futures import ThreadPoolExecutor

def summarize_length(text):
    return len(text)  # 这里用短文本代替已读取的资料，不模拟网络成功。

texts = ["甲乙", "甲乙丙", "甲"]
with ThreadPoolExecutor(max_workers=2) as pool:
    results = list(pool.map(summarize_length, texts))
print(results)  # 输出: [2, 3, 1]，map按输入顺序交付结果。
# 状态变化: 离开with时等待已提交工作收尾并关闭执行器。
```

此处计算很小，**只证明提交和结果顺序，不证明线程有速度收益**。`max_workers=2`限制工作线程数量，不代表输入数量只能为2。

想让先完成的资料先进入下游，可以用`submit()`逐项提交，再用`as_completed()`取得已完成的Future。必须保存Future与资料身份的对应关系，否则完成顺序一变，就可能把结果配给错误资料。

```python
from concurrent.futures import ThreadPoolExecutor, as_completed

def summarize_length(text):
    if not text:
        raise ValueError("empty document")
    return len(text)

with ThreadPoolExecutor(max_workers=2) as pool:
    submitted = {
        pool.submit(summarize_length, text): doc_id
        for doc_id, text in [("A", "甲乙"), ("B", "")]
    }
    outcomes = {}
    for future in as_completed(submitted):
        doc_id = submitted[future]
        try:
            outcomes[doc_id] = {"length": future.result()}
        except ValueError:
            outcomes[doc_id] = {"error": "empty document"}
print(outcomes["A"], outcomes["B"])
# 输出: {'length': 2} {'error': 'empty document'}
# 完成顺序不固定；按身份读取使最终解释不依赖调度顺序。
```

`result(timeout=...)`等待结果，工作函数抛错时在这里重新抛出。`exception(timeout=...)`取得工作异常对象；正常完成返回`None`。对`concurrent.futures.Future`，两者在未完成时都可能等待，不能把`exception()`当作无阻塞的状态查询；先看`done()`或明确设置等待边界。

还有另一种`asyncio.Future`：它的`result()`和`exception()`在未完成时直接抛`InvalidStateError`，等待应使用`await`。名称相似不等于接口语义相同：

```python
import asyncio
from concurrent.futures import Future, TimeoutError as FutureTimeout

pending = Future()
try:
    pending.exception(timeout=0)
except FutureTimeout:
    print("线程池Future还没有结果")  # 输出: 线程池Future还没有结果

async def inspect_pending():
    pending_async = asyncio.get_running_loop().create_future()
    try:
        pending_async.exception()
    except asyncio.InvalidStateError:
        print("asyncio Future还没有结果")
    finally:
        pending_async.cancel()  # 本例没有真正工作，只结束测试用状态对象。

asyncio.run(inspect_pending())
# 输出: asyncio Future还没有结果
# 普通脚本入口；已有事件循环的Notebook里用 await inspect_pending()。
```

`add_done_callback(fn)`可在完成后触发处理，回调收到Future而不是直接收到业务结果。回调也要处理异常，不应把耗时工作全部塞进它。`cancel()`对执行器Future通常只能取消尚未开始的任务；返回`False`不代表任务完成，也可能已经运行。

> [!question] 理解检查
> 等待Future两秒后超时，能否立即删除工作者仍在使用的临时文件？

> [!answer]- 参考答案
> 不能。超时只结束这次等待，工作可能仍在运行。先确认底层工作结束或完成可靠的停止协议，才能回收它仍依赖的资源。

## 3. 两个工作者都改同一个值，怎样避免互相覆盖

线程共享对象方便，但共享并不等于更新安全。假设计数器为0，A读到0，B也读到0，二者都写回1，完成两份资料后却只计了一份。这叫**竞态条件（Race Condition）**：结果依赖不受控制的执行交错。

需要保护的是“读取—计算—写回”这一组必须一起成立的操作，即**临界区（Critical Section）**。只锁住最后赋值而放任前面的读取交错，仍可能出错。

```python
from concurrent.futures import ThreadPoolExecutor
from threading import Lock

lock = Lock()
state = {"finished": 0}

def mark_finished(_):
    with lock:
        state["finished"] += 1

with ThreadPoolExecutor(max_workers=2) as pool:
    list(pool.map(mark_finished, range(4)))
print(state["finished"])  # 输出: 4
# 状态变化: 每次完整的读改写在同一把锁保护下执行。
```

GIL不是这把业务锁，不能依赖某版本恰巧没有复现竞争来证明安全。锁也有代价：范围过大，会让线程轮流做本可并发的工作；持锁调用慢网络，还会把等待扩散给其他线程。

`Lock`不允许同一线程重复获取而不释放；确实需要同一线程嵌套获取时可以用**重入锁（RLock）**，每次获取仍应配对释放。两把锁以相反顺序获取可能形成**死锁（Deadlock）**：A持有甲等乙，B持有乙等甲。统一锁顺序、缩小临界区，并避免持锁等待另一个同池任务。

`threading.local()`给每个线程提供独立属性，适合线程自己的上下文；不是跨线程共享结果的容器。`threading.Semaphore(n)`限制同时进入某区域的数量，不能替代保护一次读改写的互斥锁。

### 3.1 计数器也可以在写回时检查

上例让线程先取得独占资格再读计数，这属于**悲观并发控制 (Pessimistic Concurrency Control)**。同一个计数也可以采用**乐观并发控制 (Optimistic Concurrency Control)**：计算时允许别人修改，只在写回时验证依据。**比较并交换 (Compare-and-Swap, CAS)** 接收共享位置、期望旧值和拟写新值。比较与条件写入必须由一个原子操作完成，分开写成 Python 的判断和赋值会重新打开竞争窗口。

```mermaid
flowchart TD
    R["A、B 都读到完成数 0，各算出 1"] --> A["A 比较 0 并写 1，成功"]
    A --> B["B 期望 0，实际为 1，写入失败"]
    B --> C["B 重读 1，重新算出 2"]
    C --> D["B 比较 1 并写 2，成功"]
```
图 1　两份资料各完成一次。B 第一次失败没有改变计数；重试时要用新读数重新计算。

如果这个位置保存的是“当前空闲的数据缓冲区”，只比值还可能遇到 **ABA 问题 (ABA Problem)**。线程记住缓冲区 A 的引用后暂停，别人取走 A、换上 B、又放回已改写内容的 A。原引用仍匹配，原先依据内容做出的判断却已过时。可把引用与版本作为一个整体比较，例如 Java 的 `AtomicStampedReference` 同时核对引用和标记。每次变更都须更新标记，并避免旧观察仍有效期间标记回绕。单纯累计完成数只关心当前数值时，未必需要追踪这段历史。

例如 Java 的原子整数 (AtomicInteger) 提供 `compareAndSet(expected, update)`：当前值等于 `expected` 才写入 `update` 并返回 `true`。下面按图中次序交错两次调用，可观察到竞争失败后保留了哪一个值：

```java
// 可在 JShell 中逐行执行；用固定调用顺序重现图中的旧读数。
var finished = new java.util.concurrent.atomic.AtomicInteger(0);
int a = finished.get(), b = finished.get();
System.out.println(finished.compareAndSet(a, a + 1)); // 输出: true
System.out.println(finished.compareAndSet(b, b + 1)); // 输出: false
System.out.println(finished.incrementAndGet());       // 输出: 2
```

最后一次原子加一直接按当前位置更新。在必须自行重算的 CAS 循环中，高争用会使许多线程不断失败重试；一次重算只应处理能安全重复的计算，把发通知等副作用留到更新成功以后。

### 3.2 在 Java 服务里，先找出大家拿的是哪把锁

把同一段共享计数逻辑移到 Java，`synchronized` 保护的是指定对象的**监视器 (Monitor)**。实例同步方法使用当前实例，静态同步方法使用声明类的 `Class` 对象，同步块使用括号里的对象。若每个请求都新建一个锁对象，两名工作者仍可同时修改同一计数。对同一监视器解锁后，随后取得它的线程也能看到之前受保护的写入。

同一线程持锁调用另一个使用同一监视器的方法时，可重入意味着持有次数从 1 到 2；内层退出后回到 1，外层退出才释放。`synchronized` 在正常返回与异常退出时都会释放本层持有。显式可重入锁 `ReentrantLock` 还支持限时尝试和可中断等待；只有获取成功才进入受保护区域，并在 `finally` 中解锁。若很多线程只是读取一份很少更新的配置，可以改用读写锁 (Read-Write Lock)：读锁之间兼容，写锁排他。Java 的 `ReentrantReadWriteLock` 不支持持读锁直接升级为写锁，须释放读锁、取得写锁、重新检查配置。写者可先获读锁再释放写锁，完成降级。[Java 读写锁合同](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/locks/ReentrantReadWriteLock.html)

还要区分两种“升级”。读者申请写权限改变的是访问资格；HotSpot 所说的**锁膨胀 (Lock Inflation)** 改变的是实现。无争用时可走轻量级快速路径，需要管理竞争和等待时可转入重量级监视器。较早的 HotSpot 还用偏向锁 (Biased Locking) 降低同一线程重复进入的开销，JDK 15 起默认禁用偏向锁。业务正确性依赖同一监视器的互斥与可见性，无需假设每次都经历固定升级序列。[OpenJDK JEP 374](https://openjdk.org/jeps/374)

若两名工作者分属不同进程，即便使用同名字段也各有一把锁。真正共享的对象若是数据库行，用[[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/02-可靠写入：事务、幂等与结构迁移#锁住哪条索引记录，哪次读取还能继续|锁定读或条件更新]]；若是一个待重建的缓存键，见[[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/03-Redis：从重复读取到缓存一致性#释放自己的锁，不等于阻止旧工作|跨实例的租约与旧写入]]。

## 4. 不让所有工作者抢数据：用队列交接任务

我们可以把资料放入**队列（Queue）**，工作者每次取一份。队列负责安全交接，但还需要回答两个问题：任务何时算结束？工作者何时退出？

`get()`把任务从队列取走，只表示有人接手；`task_done()`通知该任务处理结束。`join()`等的是未完成任务计数归零，不只是容器变空。任务已经取出、仍在处理中时，容器可能空了，`join()`仍应等待。

```python
from queue import Queue
from threading import Thread

jobs = Queue(maxsize=2)
STOP = object()  # 同一进程的身份哨兵，不与合法任务混淆。
results = []
errors = []

def worker():
    while True:
        item = jobs.get()
        try:
            if item is STOP:
                return
            try:
                results.append(item * item)
            except Exception as exc:
                # 本例选择逐项记录后继续，避免工作者退出导致后续任务无人处理。
                errors.append(type(exc).__name__)
        finally:
            jobs.task_done()  # 普通任务和STOP都对应一次put。

thread = Thread(target=worker)
thread.start()
for value in [2, 3, 4]:
    jobs.put(value)
jobs.put(STOP)
jobs.join()
thread.join()
print(results, errors)  # 输出: [4, 9, 16] []
# 单工作者按FIFO处理；多工作者的结果完成顺序可能不同。
```

`maxsize=2`让生产者在队满时等待，形成**背压（Backpressure）**：下游来不及处理，上游不再无限灌入。`put(timeout=...)`等待超时抛`Full`，`get(timeout=...)`抛`Empty`；`qsize()`只是瞬间观察，不能据此保证下一次操作不阻塞。

这个离线闭环不处理永远不返回的业务函数。真实I/O仍需超时；致命失败策略还须决定剩余任务如何退回、取消或记错，不能以`task_done()`把失败包装成成功。多工作者时要给每个工作者明确退出信号，不能只发一个STOP后等所有人退出。

**事件（Event）**是停止意图或就绪状态的通知：一方`set()`，另一方`is_set()`或`wait(timeout)`观察。它不会强行打断正在阻塞的网络函数。需要优雅退出时，让工作者在有界工作间检查事件，再由主线程`join()`确认结束。

直接使用`Thread(target=fn, args=(value,), kwargs={...})`时，`start()`才启动；`run()`只是当前线程普通调用，且同一个Thread不能重复start。`join(timeout)`返回`None`，要用`is_alive()`判断是否仍在执行。线程的未捕获异常不会因join自动在主线程重抛；需要结果通道或Future。守护线程（Daemon Thread）可能随进程退出被突然停止，不能依赖它完成保存与资源清理。

下面把“执行者结束”与“结果通道”分开：两个线程通过安全队列交回消息，主线程先等待，再读取。`args`是位置参数元组，单参数也需尾逗号；`kwargs`是关键字参数字典。

```python
from queue import Queue
from threading import Thread

messages = Queue()

def work(name, count):
    for index in range(count):
        messages.put(f"{name}:{index + 1}")

a = Thread(target=work, args=("A", 2), name="worker-a")
b = Thread(target=work, kwargs={"name": "B", "count": 2}, name="worker-b")
a.start()
b.start()
a.join()
b.join()
print(sorted(messages.get() for _ in range(4)))
# 输出: ['A:1', 'A:2', 'B:1', 'B:2']
# 排序稳定展示，不证明A先完成；实际业务应按任务身份而非排序猜配对。
```

假设资料A由一个普通Thread处理，遇到未捕获的ValueError；资料B在另一线程处理。A线程会结束并进入线程异常钩子，B不因此必然停止，主线程join也不会自动重抛A的异常。若A恰好负责关键队列消费，进程虽然还活着，业务却可能不再推进。原生扩展崩溃或进程级终止可能扩大故障范围；要检查任务结果与服务健康，不能只检查进程存在。[Thread异常规则](https://docs.python.org/3/library/threading.html#threading.excepthook)

## 5. 真正在计算：隔离进程与数据搬运

如果任务是大量纯Python计算，多个进程可以利用多核。代价是它们不再共享普通字典：主进程修改自己的字典，子进程不会自动看到后来的值。

**序列化（Serialization）**把对象编码为可传输形式。进程池需要可传输的输入、结果和可导入的工作函数；不要把本地闭包、活动连接或任意模型对象随意交给它。

```python
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context

def count_primes(limit):
    count = 0
    for value in range(2, limit):
        if all(value % divisor for divisor in range(2, int(value ** 0.5) + 1)):
            count += 1
    return count

if __name__ == "__main__":
    # 保存成.py脚本运行。spawn重新导入模块，入口保护避免递归创建进程。
    with ProcessPoolExecutor(max_workers=2, mp_context=get_context("spawn")) as pool:
        counts = list(pool.map(count_primes, [1000, 1200, 1400]))
    print(counts)  # 输出: [168, 196, 222]
    # 只验证进程计算结果；输入很小，不据此宣称多进程更快。
```

显式指定`spawn`使教学不依赖平台默认启动方式；Python版本和操作系统的默认值可能不同。Notebook/交互环境的主模块可导入性也不同，不能保证复制这个入口就能启动。

直接`Process`同样是start后执行、join等待，但还应检查`exitcode`；join不自动把子进程异常变成父进程异常。传递数据可用`multiprocessing.Queue`或`Pipe`，明确共享标量可用`Value`，大型数组可研究共享内存；后者减少复制，但需要同步和生命周期管理。

```python
from multiprocessing import get_context

def square(value):
    print(value * value)

if __name__ == "__main__":
    context = get_context("spawn")
    process = context.Process(target=square, args=(4,))
    process.start()
    process.join()
    if process.exitcode != 0:
        raise RuntimeError(f"child failed: {process.exitcode}")
# 保存为.py脚本运行；正常输出: 16（由子进程打印）。
# 父进程检查退出状态，但没有从join取得数值16。
```

`os.cpu_count()`返回逻辑CPU数或`None`，不是本任务的最优worker数，更不保证容器配额等于整机CPU。`shutdown(wait=True)`是收尾，不是强杀运行任务；进程池任务内部再等待同一池的新任务可能死锁。先控制任务粒度、序列化体积和工作者数，再测完整耗时。

`shutdown(cancel_futures=True)`可以取消尚未开始的排队Future，不会终止已经运行的任务；`wait=False`也只是本次调用不等待，不等于工作者立即消失。释放执行器与停止业务工作必须分开理解。

暂停子进程也不是释放内存的方法。若子进程已分配一块缓冲，停止调度仅让它暂时不执行，缓冲仍属于其地址空间；操作系统换页、应用释放引用和进程终止各有不同条件。恢复后往往还需要原状态，不能把“挂起”当成“任务已结束、内存已清空”。

## 6. 在等待点交还控制权：协程与事件循环

线程让操作系统安排执行线；协程则把“现在可以等”显式交给事件循环。`async def`定义协程函数，调用它先得到可推进的协程对象；`await`等待结果，`create_task()`把协程调度为Task。

```python
import asyncio

async def read_length(text):
    await asyncio.sleep(0)  # 明确让出一次控制权，代替可挂起的I/O。
    return len(text)

async def main():
    results = await asyncio.gather(read_length("甲乙"), read_length("甲"))
    print(results)  # 输出: [2, 1]，按传入顺序返回，不是完成顺序。

asyncio.run(main())
# 不联网；实际网络客户端须使用可await的异步接口。
```

`await`不保证每次都切走，例如等待一个已经完成的结果可直接继续。`time.sleep()`、同步Requests调用或长CPU循环会占住当前线程；放进async函数、再await外层函数，都不会自动改变内部行为。

刚才两个长度都很快算完，看不出“完成顺序”和“结果顺序”的差别。现在让A必须等B完成后才能结束。**异步事件（asyncio.Event）**保存一个通知状态：`wait()`等待通知，`set()`发出通知；它用于同一事件循环中的协程协调，不是跨线程通知工具。

```python
import asyncio

async def main():
    b_finished = asyncio.Event()
    completion_order = []

    async def read_a():
        await b_finished.wait()  # 不靠sleep猜调度；B通知后A才有资格完成。
        completion_order.append("A")
        return "A"

    async def read_b():
        completion_order.append("B")
        b_finished.set()
        return "B"  # set到return之间没有挂起点，B先结束。

    results = await asyncio.gather(read_a(), read_b())
    print(completion_order)  # 输出: ['B', 'A']
    print(results)           # 输出: ['A', 'B']

asyncio.run(main())
```

输入位置决定结果列表的位置，不决定完成时间。因此可以用结果位置对应原始文档；若要谁先完成就先处理，才改用适合异步任务的`asyncio.as_completed()`，不要把线程池版本直接混进来。

无法立即替换的同步I/O可以用`await asyncio.to_thread(fn, ...)`移到线程；这样循环能继续调度，但取消等待并不强制终止底层线程。重计算还是要评估进程或独立服务。FastAPI对同步路由的安排不等于普通函数调用也自动进线程池，详见[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/01-FastAPI：从请求到可信的数据契约#7. 能正确处理一个请求，还要避免它堵住别人|框架的异步边界]]。

下面只验证“同步函数交给另一线程执行、结果交回协程”，不做吞吐测试。`get_ident()`取得当前线程标识，用来比较执行位置；不需要背具体编号。

```python
import asyncio
from threading import get_ident
from time import sleep

def blocking_read():
    sleep(0.01)  # 模拟一个无法await的短阻塞调用，不访问网络或磁盘。
    return "done", get_ident()

async def main():
    loop_thread = get_ident()
    try:
        result, worker_thread = await asyncio.wait_for(
            asyncio.to_thread(blocking_read), timeout=1.0
        )
    except asyncio.TimeoutError:
        print("timed out")  # 输出模式: 超时分支；不代表底层线程已停止。
    else:
        print(result)                         # 正常输出: done
        print(worker_thread != loop_thread)   # 正常输出: True

asyncio.run(main())
```

机器繁忙时仍可能超时，不能把1秒当作操作系统的调度保证。本例正常返回只能证明线程转交成功；取消包装任务、停止线程函数、撤销远端操作是三个不同目标。真正的同步网络调用仍须在其自身配置连接与读取超时。

### 6.1 同样写两个await，任务是否已经一起开始

`await read_a()`完成后才执行`await read_b()`，意味着B尚未开始时A已经结束。A等待期间可以让**其他已经调度的任务**工作，但不会自动把下一行B提前执行。与之不同，先创建A、B两个Task，再依次await它们，两者已经都被调度，不能仅凭后面写了两个await就断言串行。

下面先观察顺序执行的记录，再用一扇明确的“放行门”观察并发：两个任务都开始后才放行。这里复用异步Event作门，用异步队列 (asyncio.Queue) 报告“我已经开始”，不靠比较几毫秒耗时猜测是否并发。

```python
import asyncio

async def compare_orders():
    trace = []

    async def sequential_read(label):
        trace.append('start ' + label)
        await asyncio.sleep(0)
        trace.append('end ' + label)
        return label

    first = await sequential_read('A')
    second = await sequential_read('B')
    print(trace)
    print(first + second)

    release = asyncio.Event()
    ready = asyncio.Queue()

    async def concurrent_read(label):
        ready.put_nowait(label)  # 仅报告已开始，不表示资料读取完成。
        await release.wait()
        return label

    tasks = [asyncio.create_task(concurrent_read(label)) for label in ['A', 'B']]
    try:
        started = [await ready.get(), await ready.get()]
        print(sorted(started), all(not task.done() for task in tasks))
        release.set()  # 已有两个任务等待，才允许结束。
        print(await asyncio.gather(*tasks))
    finally:
        for task in tasks:
            if not task.done():
                task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

asyncio.run(compare_orders())
# 期望输出:
# ['start A', 'end A', 'start B', 'end B']
# AB
# ['A', 'B'] True
# ['A', 'B']
```

并发部分的True说明观察时A、B都已开始却都未结束；最后列表按提交顺序，不是证明A一定先完成。此例只证明任务生命周期重叠，不测网络提速。ready只传两条状态消息，读取后不使用queue.join，因此无需task_done计数；生产任务队列若要join收尾，仍须配对计数。

[协程等待与任务调度](https://docs.python.org/3.13/library/asyncio-task.html#coroutines)的区别是：await等待当前依赖，Task将协程纳入调度；是否并发还要看任务何时创建、内部能否让权。

### 6.2 只有一个线程，为什么仍能少算一次

线程版计数器可能在读改写之间切换，协程也可能在await处出现同一种业务交错。设两份文档都要把finished加1：A先读0，等待；B也读0，等待；它们各自按旧值算出1并写回。最终1，虽然两个任务都正常返回。

|步骤|A的局部old|B的局部old|共享finished|
|---|---:|---:|---:|
|初始|未读|未读|0|
|A读取后挂起|0|未读|0|
|B读取|0|0|0|
|任一先写回|0|0|1|
|另一任务再写回|0|0|1|

用Event让两个任务都读完才允许写，稳定复现丢失更新；这不是期待操作系统“偶尔碰巧”切到某处。

```python
import asyncio

async def lost_update():
    state = {'finished': 0}
    readers = 0
    both_read = asyncio.Event()

    async def one():
        nonlocal readers
        old = state['finished']
        readers += 1  # 这两行之间无挂起点，同一循环中不被另一协程插入。
        if readers == 2:
            both_read.set()
        await both_read.wait()
        state['finished'] = old + 1

    await asyncio.gather(one(), one())
    return state['finished']

async def protected_update():
    state = {'finished': 0}
    lock = asyncio.Lock()

    async def one():
        async with lock:
            old = state['finished']
            await asyncio.sleep(0)  # 故意保留挂起点，观察另一修改者仍进不来。
            state['finished'] = old + 1

    await asyncio.gather(one(), one())
    return state['finished']

async def main():
    print(await lost_update(), await protected_update())

asyncio.run(main())
# 输出: 1 2
# 结果: 两个任务均结束；没有锁时丢失更新，锁保护完整读改写后得到2。
```

修正必须把读取、计算和写回放在同一个临界区；只锁最后赋值，两个old仍可能都为0。不能把上例both_read屏障原样塞进锁内：第一个持锁任务等第二个读完，第二个却在等锁，会互相等待。

这里为了演示故意在锁内sleep(0)，真实计数通常应缩短临界区，不持锁等待慢网络；若业务结果依赖一次外部查询，应重新设计状态检查与提交，而非盲目把长流程全部锁住。所有修改者须遵守同一把锁。asyncio.Lock只协调同一事件循环内使用它的协程，不保护另一个线程、进程或另一台服务的数据库写入。[异步同步对象](https://docs.python.org/3.13/library/asyncio-sync.html)

> [!question] 把锁去掉，但保留“只有一个事件循环线程”，能否保证余额扣减一定正确？
>
> [!answer]- 展开答案
> 不能。关键是整个业务读改写之间有没有可交错的等待或其他写入者，而不是线程数量本身。跨进程或数据库资源还需相应事务/并发控制，不能用一个本地asyncio.Lock代替。

### 6.3 谁通知数据就绪，谁决定继续执行

I/O多路复用 (I/O Multiplexing) 让程序集中等待多个端点的就绪通知，例如哪些Socket目前可读；它不等于协程，也不直接执行你的业务函数。事件循环 (Event Loop) 管理就绪回调和任务；协程保存“刚才执行到哪里、局部状态是什么”。

```text
多个连接等待数据
    → I/O机制报告某个连接就绪
    → 事件循环安排相应操作继续
    → 等待结果准备好，相应协程从await之后恢复
```

这是常见就绪模型的职责图，不是所有平台事件循环内部实现都使用同一个选择器；还有基于完成通知的实现。Python的selectors为可支持的平台提供高层就绪等待接口，并按平台选实现。可读也不代表已经收齐一整条业务消息，后续仍须按协议解析、处理结束或错误。[selectors接口](https://docs.python.org/3.13/library/selectors.html)

用Nginx作对照，可以看清三个层次：master进程负责配置与worker管理，worker进程实际处理请求，worker内部利用事件模型等待和推进连接。一个worker能管理多个连接，并不表示整个服务只有一个线程，更不表示Nginx就是Python的async协程。多个worker、事件通知和业务处理可以同时存在。[Nginx官方结构说明](https://nginx.org/en/docs/beginners_guide.html)

因此连接数不必等于线程数；但连接、缓冲和任务状态仍占内存，不能把“单线程能管理多个等待”推成无限容量。线程池复用工作线程，也不保证同步库的共享Session、数据库连接或模型状态可以安全并发使用。进程隔离普通内存，却仍竞争磁盘、数据库和CPU等外部资源；隔离不是业务冲突的自动解决方案。

## 7. 一个任务失败以后，其他任务怎么办

`gather`默认把第一个异常交给调用者，却不会因此取消其他任务。`return_exceptions=True`把异常放进结果列表，也不意味着失败变成成功。先决定业务策略：

- **允许部分成功**：逐项记录身份、结果或错误，下游知道哪些资料缺失。
- **必须全批成功**：一项失败就请求停止其他任务，等待它们释放资源，再报告整批失败。

Python 3.11+的**任务组（TaskGroup）**把子任务生命周期绑定到一段上下文。普通子任务异常会触发取消其他任务，退出时等待收尾，再以异常组等方式交付失败。它不回滚已发生的远端写入；单个子任务的取消与普通失败也不是同一种情况。

```python
import asyncio

async def read_length(text):
    await asyncio.sleep(0)
    if not text:
        raise ValueError("empty document")
    return len(text)

async def collect(texts):
    async with asyncio.TaskGroup() as group:
        tasks = [group.create_task(read_length(text)) for text in texts]
    # 只有任务组正常退出才走到这里；保留输入次序。
    return [task.result() for task in tasks]

print(asyncio.run(collect(["甲乙", "甲"])))  # 输出: [2, 1]
# collect(["甲", ""])会失败，不返回一个伪完整结果列表。
# Python 3.11+；本段没有向远端发出操作。
```

`task.cancel()`是请求取消，通常在下一个可中断等待处注入`CancelledError`；之后仍要等待任务真正结束。资源清理放在`finally`，处理后不要随意吞掉取消异常。`wait_for()`会请求取消被等待的任务并等待取消收尾，所以实际返回时间可能超过给定期限；它不是任意计算的强制终止器。

`asyncio.timeout()`（3.11+）约束上下文中的等待，并在上下文外提供TimeoutError；不能用它保证一个完全不让权的CPU循环准时停止。一次请求超时也不能证明服务器没有完成写入。

## 8. 名额有限还不够：把排队与收尾一起管理

**信号量（Semaphore）**像有限的通行证，限制同时进入受控区的任务数。请求完成后名额归还，但一秒内可以反复使用，所以并发上限不等于每秒速率。

```python
import asyncio

async def collect(values, operation, limit=2):
    if isinstance(limit, bool) or not isinstance(limit, int) or limit < 1:
        raise ValueError("limit must be a positive integer")
    semaphore = asyncio.Semaphore(limit)

    async def one(value):
        async with semaphore:
            return await operation(value)

    # 小输入用显式Task引用展示生命周期；大输入不能无限创建Task。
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
        # 此处收集异常是为了等待收尾，不把业务失败当成成功。

async def main():
    active = 0
    peak = 0

    async def read_length(text):
        nonlocal active, peak
        active += 1
        peak = max(peak, active)
        try:
            await asyncio.sleep(0)
            return len(text)
        finally:
            active -= 1  # 可观察收尾，不只猜测“结果出来就全部结束了”。

    values = await asyncio.wait_for(
        collect(["甲", "甲乙", "甲乙丙"], read_length), timeout=1
    )
    print(values)  # 输出: [1, 2, 3]
    print(peak <= 2, active == 0)  # 输出: True True

asyncio.run(main())
# 最多2个任务进入受控区；总预算包住collect，包含等待名额。
# 示例用于一次取消的协作式任务；反复取消/不配合取消的外部调用需额外设计。
```


这里把任务创建也放进try：若values是迭代器，交出前两项后抛错，前两项已经创建Task。把整段列表推导放在try之前，会让这次异常绕过finally，失去对已创建任务的收尾。逐项登记并把迭代纳入同一作用域后，输入失败也先取消和等待已登记任务，再传播原错误。此保证仍以正常Task创建、可协作取消为前提，不承诺资源耗尽或自定义任务工厂故障下的完整恢复。

|失败位置|已创建的任务|本函数的责任|
|---|---|---|
|limit校验失败|尚未创建|直接拒绝输入|
|values迭代中途失败|前面已经登记的部分任务|取消未完成者并等待收尾，再向外传播输入错误|
|operation失败|本批已登记任务|按全批策略取消剩余任务并等待收尾|
|收尾再次被取消或操作不让权|不能仅凭进入finally认定结束|交给更上层关闭策略，不能返回伪完整成功|

这是控制流推导，不是新的线程/网络运行测试。正常结果、输入顺序、并发名额和失败传播合同保持不变。

`operation`是接收一项输入的异步函数，成功返回一项结果，失败抛异常。把它作为参数，是为了让相同的并发控制既能用于读取资料，也能用离线失败函数验证收尾；并不是省略了真实请求必须配置的超时。

信号量没有限制`tasks`列表大小。输入有百万项时，仍会先创建百万Task。应改用固定数量worker配合**有界异步队列（asyncio.Queue）**，让生产者在队满时等待；异步队列用于同一事件循环，不是线程间队列。异步锁也是协程之间的互斥，不应当成跨线程锁。

还要区分：等待名额、实际I/O、取消清理分别花多少时间。客户端断开后只停止显示文字，不一定停止上游模型计算或计费；能否取消取决于实际协议。持久后台任务允许断连后继续，但必须显式设计任务ID和恢复，而不是把一个async函数当作可靠任务系统。进一步见[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/04-服务保护：从超时未知到有界恢复#8. 槽位满了，别把等待藏进无限协程|服务准入与背压]]。

## 9. 现在怎样判断一个并发程序真的完成了

不要只看“主函数返回”。沿任务逐项核对：

1. 每个输入是否拥有明确结果或失败状态，结果身份有没有因完成顺序错配？
2. 每个启动的线程、进程或Task是否有可追踪的结束方式？
3. 超时后哪些工作仍在运行？取消是否已经被观察并完成清理？
4. 锁、队列、连接和文件是否被释放？队列计数是否与实际交接一致？
5. 排队和并发是否有界？下游限速是否被误当作并发数？

卡住时先定位等待点：join等谁、Future等谁、锁在谁手里、队列谁负责消费。CPU没有跑满不一定需要更多worker，可能正在等网络、锁或配额；CPU跑满也不自动证明需要无限进程。

> [!question] 综合迁移
> 三个资料任务中一个报错，主协程捕获gather异常后返回“失败”。为什么服务的连接数还可能不下降？

> [!answer]- 参考答案
> 其他任务可能还在运行或等待，连接没有释放。要按业务选择保留并追踪部分任务，或取消并等待它们收尾；只捕获第一个异常不是完整关闭协议。

> [!question] 综合迁移
> 把并发上限从3改到30后反而更慢，先检查什么？

> [!answer]- 参考答案
> 看下游限流、连接池等待、CPU与内存、锁竞争和任务排队。更多同时在途的工作可能争用同一瓶颈，不能仅因没有提速就继续增加并发。

## 依据与深入入口

- [线程与同步对象](https://docs.python.org/3/library/threading.html)。
- [线程/进程执行器与Future](https://docs.python.org/3/library/concurrent.futures.html)。
- [多进程与启动方式](https://docs.python.org/3/library/multiprocessing.html)。
- [协程、任务组与取消](https://docs.python.org/3/library/asyncio-task.html)。
- [asyncio Future](https://docs.python.org/3/library/asyncio-future.html)。
- [队列与完成计数](https://docs.python.org/3/library/queue.html)。

系统整理与概念查阅：[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/00-并发与HTTP可靠通信知识笔记|并发与HTTP可靠通信知识笔记]]。
