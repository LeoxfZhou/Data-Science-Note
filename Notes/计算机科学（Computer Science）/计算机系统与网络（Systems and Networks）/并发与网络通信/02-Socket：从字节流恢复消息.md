---
status: promoted
title: Socket：从字节流恢复消息
tags:
  - Python
  - 网络通信
---
# Socket：从字节流恢复消息

你写了两个程序：客户端发送“你好”，服务端读到后回复“ACK:你好”。难点不只是让两端连上，而是：**服务端怎样知道已经收齐一句话，而不是只收到了半个汉字或两句话拼在一起？**

本篇沿这次往返走：找到服务端 → 建立连接 → 发出字节 → 恢复消息边界 → 解码 → 返回回执。只需会函数、`bytes`和`with`；本地验证借用一个工作线程，不要求先精通全部并发模型。写普通HTTP应用通常优先使用成熟客户端，不需要自己重写Socket协议。

## 1. 先找到对方：地址、端口与两种Socket

**套接字（Socket）**是程序操作网络端点的接口。IP地址用于定位网络接口，端口号帮助操作系统把数据交给相应服务端点；不是每个应用在所有机器上都有一个固定端口。

我们的服务端先在本机某个端口等候。客户端连接成功后，服务端有两个不同对象：

- **监听Socket**：像接待台，继续接收新的连接。
- **已连接Socket**：代表与这一个客户端的通信通道，业务字节在它上面收发。

`accept()`返回第二个对象和对方地址，不会把监听对象变成某一个客户的专用通道。TCP连接由两端IP、两端端口及传输协议区分，因此同一个监听端口可以接入多个客户端。

> [!example]- 双端Socket与端口
> ![[Attachments/Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/02-Socket：从字节流恢复消息/02-Socket：从字节流恢复消息-1742548401491.png]]
>
> 沿“客户端进程→自己的Socket→服务端地址与端口→服务端Socket”看两端，连接中的字节可双向传输。图来自原并发与网络笔记；图中`rece()`应为Python API `recv()`，私有地址和应用端口只是示意，不能据此推断微信使用固定端口。

本地例子用`AF_INET`表示IPv4地址族，`SOCK_STREAM`表示流式套接字，默认使用TCP。服务端与客户端的实际顺序是：

|服务端|客户端|
|---|---|
|创建Socket，`bind((host, port))`绑定地址|准备服务地址|
|`listen(backlog)`进入监听|`create_connection((host, port), timeout=...)`连接|
|`accept()`得到已连接Socket|连接成功后编码、发送消息|
|按协议读消息、返回响应|按协议读响应、解码|
|关闭此连接，之后可继续接新连接|关闭连接|

`listen(5)`主要关系到尚未被应用接受的连接队列，不是“最多只能同时服务5个人”。多连接处理还需要循环`accept()`，再交给工作线程、进程、选择器或异步框架。`SO_REUSEADDR`用于地址复用的具体语义受操作系统影响，不是任意端口冲突的万能修复。

## 2. 连接成功以后，为什么还不知道一句话在哪里结束

**传输控制协议（Transmission Control Protocol，TCP）**提供有序的字节流。它不把应用的每一次发送调用保存成独立消息：

```text
# 示意，不是可执行代码：
sendall(b"hello")
sendall(b"world")
# 接收可能是 b"helloworld"，也可能是 b"hel" 后接 b"loworld"。
# 结果：字节次序不变，recv调用的分界不等于send调用的分界。
```

`recv(1024)`的1024是这一次最多读取的字节数，不是“等够1024才返回”，也不是“读一条消息”。`send()`可能只交出部分字节；`sendall()`持续发送直到全部交给系统或发生异常，也不代表服务端应用已经处理成功。

这对中文更重要：“你好”的UTF-8编码有6字节。如果一次接收只拿到“你”的前2字节，立即解码就可能报错。不是中文不能传，而是**必须先按协议收齐消息，再按双方约定的编码解释字节**。

让双方约定消息边界，称为**分帧（Framing）**。常见选择包括固定长度、带转义和长度上限的分隔符、长度前缀，或以连接关闭作为结束；实际工程通常直接使用已有协议及解析库。关闭分界不适合在同一连接里持续收发多条独立消息。

## 3. 先告诉对方长度，再交付内容

我们选长度前缀：每条消息先放4字节长度，再放正文。`struct.pack("!I", size)`把长度写成网络字节序（大端）的4字节无符号整数；`unpack`恢复它。这里长度算的是**编码后的字节数**，不是Python字符串的字符数。

```python
import struct

payload = "你好".encode("utf-8")
frame = struct.pack("!I", len(payload)) + payload
print(len(payload))                     # 输出: 6
print(frame[:4].hex())                   # 输出: 00000006
print(struct.unpack("!I", frame[:4])[0])  # 输出: 6
print(frame[4:].decode("utf-8"))          # 输出: 你好
```

接收方先收齐4字节，再解析长度，检查上限，然后收齐正文。**长度本身来自对端，也不能相信**：如果声明一万亿字节而你一直等，就可能耗尽资源。4字节字段最多表达$2^{32}-1$，但应用可以并且应该选择小得多的允许上限。

这里有两个独立约束：消息最多有多大、消息最多等多久。只限制大小，对端仍可以一个字节隔很久才发；只限制每次读取的等待时间，也可能被不断到来的零碎字节延长整条消息时间。

> [!question] 理解检查
> 把`recv(4)`的结果直接交给`unpack`，能可靠得到长度吗？

> [!answer]- 参考答案
> 不能，长度头本身也可能分多次到达。必须先循环收齐4字节；提前遇到关闭则报告不完整，而不是解析缺损头。

## 4. 让一次本地往返真正走通

下面是完整、仅本机的协议验证，不是公网服务模板。它只接一个连接、一条请求、一条响应，使用系统分配的临时端口。`recv_exact`解决“收齐”；`recv_frame`解决“按长度拆帧”；`decode`最后才解决“字节变文字”。

**截止时间（Deadline）**用单调时钟`monotonic()`计算，不受系统时钟校准影响。一次收帧中的头和正文共享同一截止时间，每次读取只使用剩余额度；它不是整个客户端业务的总预算。

```python
import socket
import struct
from time import monotonic
from concurrent.futures import ThreadPoolExecutor

MAX_SIZE = 1_000_000

def recv_exact(conn, size, deadline):
    chunks = []
    while size:
        remaining_time = deadline - monotonic()
        if remaining_time <= 0:
            raise TimeoutError("frame deadline exceeded")
        conn.settimeout(remaining_time)
        chunk = conn.recv(size)
        if not chunk:
            raise ConnectionError("connection closed before frame completed")
        chunks.append(chunk)
        size -= len(chunk)
    return b"".join(chunks)

def recv_frame(conn, timeout=2.0):
    deadline = monotonic() + timeout
    header = recv_exact(conn, 4, deadline)
    size, = struct.unpack("!I", header)
    if size > MAX_SIZE:
        raise ValueError("frame too large")
    return recv_exact(conn, size, deadline)

def send_frame(conn, payload):
    if len(payload) > MAX_SIZE:
        raise ValueError("frame too large")
    conn.settimeout(2.0)  # 前一次recv可能留下很小的剩余时间，发送前重设。
    conn.sendall(struct.pack("!I", len(payload)) + payload)

def serve_once(listener):
    conn, _ = listener.accept()
    with conn:
        # 不假设新连接继承监听Socket的超时；recv_exact会显式设置。
        text = recv_frame(conn).decode("utf-8")
        send_frame(conn, ("ACK:" + text).encode("utf-8"))

with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
    listener.settimeout(2.0)  # 客户端没连上时，accept也不能永远等。
    listener.bind(("127.0.0.1", 0))
    listener.listen(1)
    address = listener.getsockname()
    with ThreadPoolExecutor(max_workers=1) as pool:
        server = pool.submit(serve_once, listener)
        with socket.create_connection(address, timeout=2.0) as client:
            send_frame(client, "你好".encode("utf-8"))
            reply = recv_frame(client).decode("utf-8")
        server.result(timeout=3.0)  # 取得工作者异常，不只等待线程退出。
        print(reply)  # 正常输出: ACK:你好
# 副作用：短暂绑定本机临时TCP端口；上下文退出时关闭连接、监听端和线程池。
# 资源繁忙/连接或协议失败时抛异常；不是对任何机器都保证两秒完成。
```

从`bind`往下读：监听就绪→工作线程等连接→客户端连接→发送6字节正文及4字节头→服务端恢复文字→返回同样带头的回执→客户端恢复回执。把服务端独立运行时，保留监听、`accept`和收发逻辑；另一个程序运行客户端逻辑并填入约定地址。这里放在一个进程内只是免去手动开两个终端。

`recv_exact(..., 0, ...)`允许空正文，返回`b""`；这与对一个正长度读取请求调用`recv()`却得到`b""`不同，后者表示接收方向到达流结束。完整帧以后还可以继续读下一帧；本例选择处理一条后关闭，并非TCP只能传一条。

线程池的`result(timeout=3)`不是强杀开关。真正避免工作者无限等待的是`accept`、读取和发送自身的超时；上下文退出仍会等待工作者结束。这个实现未加入多连接服务、TLS、重连和幂等，不应直接部署。

## 5. 失败时先定位边界，不要统一重试

连接成功只说明连接建立；读取超时不能说明对端没处理。尤其已经发送一条写入指令后，响应丢失不代表可以安全再执行一次。

|观察到什么|它告诉我们什么|接着核对什么|
|---|---|---|
|`ConnectionRefusedError`|连接被明确拒绝|地址、端口、监听进程、防火墙；不能只凭异常断定唯一原因|
|`TimeoutError` / `socket.timeout`|某次连接或读写等待超时|发生阶段、剩余预算、双方是否互等|
|地址已占用的`OSError`|绑定地址不可用|其他进程、端口状态、平台复用语义|
|正长度`recv`返回`b""`|对端发送方向有序结束|当前帧是否完整；不在同一连接死循环重试|
|`ConnectionResetError`|连接被异常重置|对端及中间网络日志、协议违规|
|`BrokenPipeError`|写入已不可用的连接|关闭时机；不是所有平台都以同一异常呈现|
|`UnicodeDecodeError`|字节不能按约定解码|是否收齐、编码是否一致、是否本来就是二进制|

Python的`create_connection(..., timeout=...)`设置Socket超时，连接成功后不会自动清除，因此不能笼统说“它只管连接，后面一定无限等”。不过它也不等于整次业务的总期限：接下来仍应按阶段或总预算配置。服务端接受的新Socket也应明确设置模式，而不是猜测继承行为。

如果协议要求UTF-8，可以把底层解码异常转换成清晰的协议错误，同时保留原始原因：

```python
def decode_message(payload):
    try:
        return payload.decode("utf-8")
    except UnicodeDecodeError as error:
        raise ValueError("消息不是有效UTF-8") from error

print(decode_message("你好".encode("utf-8")))  # 输出: 你好
try:
    decode_message(b"\xff")
except ValueError as error:
    print(type(error.__cause__).__name__)  # 输出: UnicodeDecodeError
```

半关闭允许一端结束发送、继续接收。对端结束发送不自动证明应用事务成功；应依协议的回执判断。重试、去重、幂等属于业务合同，TCP的字节可靠性不能替你保证业务只执行一次。

## 6. 如果想保留消息边界，为什么不直接换UDP

**用户数据报协议（User Datagram Protocol，UDP）**使用`SOCK_DGRAM`。一次发送的数据报有边界，但它不保证送达、顺序和去重；没有TCP式的连接握手。UDP可以调用`connect`设置默认对端，也不因此获得TCP的可靠性。

下面先发`ping`，服务端取到来源地址后回送`pong:ping`。两边都设超时，避免本机数据报丢失或环境问题造成永久等待。

```python
import socket

with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as server:
    server.settimeout(1.0)
    server.bind(("127.0.0.1", 0))
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as client:
        client.settimeout(1.0)
        client.sendto(b"ping", server.getsockname())
        payload, client_address = server.recvfrom(1024)
        server.sendto(b"pong:" + payload, client_address)
        reply, _ = client.recvfrom(1024)
    print(reply)  # 正常输出: b'pong:ping'
# 副作用：本机临时UDP端口往返，无公网访问；失败时可能抛超时等异常。
```

`recvfrom`同时给出数据和发送者地址；地址本身不等于已认证身份。接收缓冲过小会导致数据报截断或平台相关错误，不能像TCP那样指望下一次读取自动接上被丢掉的尾巴。大数据报还涉及IP分片、丢包和有效负载上限。

TCP适合作为可靠有序传输的起点；UDP常用于发现、遥测或重视时效性的应用，但若需要可靠交付、重放防护和顺序，就必须由上层协议承担。不要仅因“有消息边界”便认定UDP更好。

## 7. 从本机例子走到真实服务，还缺什么

本机往返只证明协议机制，不证明服务安全、可扩展或具备生产可靠性。

- **监听范围**：`127.0.0.1`只监听回环；`0.0.0.0`是所有IPv4接口，扩大暴露面，实际可达性仍受路由与防火墙控制。
- **加密与身份**：使用TLS及证书、主机名验证，不自制加密。TLS保护传输并验证所配置的对端身份，应用仍须认证用户、判断权限。
- **输入与资源**：限制帧大小、连接数、并发、速率及期限，校验字段；不对不可信字节直接`pickle.loads`。日志应脱敏，错误响应不要泄露内部堆栈。
- **网络环境**：真实主机涉及DNS、IPv4/IPv6、多地址候选与代理。`create_connection`可处理地址解析和多候选尝试，不应假设任何主机名都只有一个IPv4地址。
- **工程职责**：断线恢复、应用回执、幂等、监控和关闭协议需明确。通常选择成熟HTTP、WebSocket或RPC实现，而不是把本篇示例扩成自制公共协议栈。

如果需要自己选择地址，`socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)`返回候选地址及相应地址族等信息，再按候选创建、连接；它不是已建立的连接。`socketpair()`则创建一对已经连接的本地Socket，适合本地通信，但流式Socket仍不保留每次发送的消息边界，不能因为没有公网就假设一次`recv`能收齐。

TLS包装接在TCP连接之后：客户端先用`ssl.create_default_context()`建立默认的服务端身份验证策略，再用`context.wrap_socket(raw_socket, server_hostname=hostname)`包装连接。`server_hostname`提供期望的服务名称，用于主机名校验及适用时的SNI；不能省掉它后仍宣称已经正确验证了目标主机。包装后的对象负责加解密，但你仍须按应用协议恢复消息；本篇本机示例未执行TLS握手。

> [!question] 综合检查
> 对端声明正文6字节，实际只发3字节就关闭；你收到的3字节恰好能解码成“你”。能把“你”当作完整成功结果吗？

> [!answer]- 参考答案
> 不能。字符编码合法不代表消息完整，帧合同仍缺3字节。应报告提前关闭，不返回截短的成功消息。

> [!question] 综合检查
> 客户端已经收到完整回执，服务端仍继续等下一条消息；客户端却也继续等服务端关闭，为什么可能卡住？

> [!answer]- 参考答案
> 两端的结束协议不一致：一方按长度完成消息后等新请求，另一方按关闭判定结束。应统一长连接的分帧/请求次序或关闭约定；加超时只能止住无限等待，不能修正协议职责。

## 参考资料

- [Python Socket接口](https://docs.python.org/3/library/socket.html)：创建连接、超时、收发与平台边界。
- [Socket Programming HOWTO](https://docs.python.org/3/howto/sockets.html)：字节流、消息长度与连接关闭。
- [struct二进制格式](https://docs.python.org/3/library/struct.html)：`!I`的字节序及整数布局。
- [Python TLS客户端上下文](https://docs.python.org/3/library/ssl.html#ssl.SSLContext.wrap_socket)：证书与主机名验证。

系统整理与概念查阅：[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/00-并发与HTTP可靠通信知识笔记|并发与HTTP可靠通信知识笔记]]。
