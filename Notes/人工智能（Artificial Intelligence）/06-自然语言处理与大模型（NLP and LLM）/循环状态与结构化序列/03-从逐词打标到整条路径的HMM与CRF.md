---
title: 从逐词打标到整条路径的HMM与CRF
status: promoted
batch: 2026-10-19-23-循环状态与结构化序列
---
# 从逐词打标到整条路径的HMM与CRF

按概念查阅：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/循环状态与结构化序列/00-HMM与CRF序列标注知识笔记|HMM与CRF序列标注知识笔记]]。本篇保留逐步推导与完整计算示例。

给“小明、在、北京、工作”找人名和地点，我们希望得到`B-PER、O、B-LOC、O`。若每个位置各选自己的最高分标签，却得到`O、I-PER、B-LOC、O`，第二个标签就像在说“这里仍在人名内部”，但前面根本没有开启人名。局部判断看起来各有分数，连起来却不成立。

本篇要解决的是：怎样把“这个词像哪种标签”和“相邻标签能否接得上”一起计算。先用概率表看清整条路径，再区分两个任务——汇总所有可能路径，或只找最好的那条。最后把这种路径计算接到神经网络输出上，不让它替代输入理解。

## 1. 先把标签规则说清，再讨论哪个分数更高

序列标注（Sequence Labeling）为输入每个有效位置分配一个标签。记观测为$x=(x_1,\ldots,x_T)$，标签为$y=(y_1,\ldots,y_T)$；两者有效长度相同，Padding不是新的词，也没有真实标签。观测可以是词或字；后面的神经模型还会把原文变成上下文表示。

实体识别常用BIO：B表示实体开头（Begin），I表示实体内部（Inside），O表示实体之外（Outside）；PER、LOC分别区分人名和地点。在本篇采用的严格IOB2约定中，每个实体必须从B开始，I-X只能跟在同类型的B-X或I-X之后。因此START→I-PER、O→I-PER、B-PER→I-LOC都不合法；相邻两个B-PER则可以表示两个独立人名。

这不是所有标注体系都唯一采用的规则。BIO变体、BIOES、BILOU各有自己的边界约定，必须先确认数据采用哪一种，不能用错规则把真实答案排除。

现在有两种需求：**偏好**合法搭配，或**禁止**非法搭配。学到较低的转移分数只是偏好，遇到很高的局部分数仍可能选出非法结果。真正硬约束（Hard Constraint）要从候选空间排除该转移，数学上可记为负无穷；一个很小但有限的分数仍不是绝对不可能。

## 2. HMM先问：一条隐藏路径怎样产生眼前的观测

隐马尔可夫模型（Hidden Markov Model，HMM）把标签看作隐藏状态：我们看见词，却不知道它的词性或实体标签。这里“隐藏”是说推断时未知，不是训练时永远不许提供标签；监督训练完全可以给出正确路径。

为了让概率容易看懂，先换一个小例子：看见某人三天依次`walk、shop、clean`，推断三天是Rainy还是Sunny。活动是观测，天气是隐藏状态。这是教学模型，不声称真实天气只由前一天决定，也不是用两种天气直接做人名识别。

模型保存三张表：

|参数|形状|回答的问题|
|---|---|---|
|初始概率$\pi$|$(K,)$|第一天是哪种状态？|
|转移概率$A$|$(K,K)$|前一状态是$i$，当前变成$j$的概率？|
|离散发射概率$B$|$(K,V)$|状态$j$出现时，产生哪种观测？|

$K$是状态数，$V$是观测种类数。$\pi$整体和为1；$A$每个前驱行、$B$每个状态行都非负且和为1。本文转移方向固定为$A_{ij}=P(y_t=j\mid y_{t-1}=i)$，不能把行列颠倒后还用同一个公式。

这三表对应两项简化：

$$
P(y_t\mid y_{1:t-1})=P(y_t\mid y_{t-1}),\qquad
P(x_t\mid y_{1:T},x_{\ne t})=P(x_t\mid y_t).
$$

前者是一阶马尔可夫假设（First-order Markov Assumption）：状态只直接依赖前一状态；后者是发射的条件独立假设：给定当前状态后，当前观测不再直接依赖其他观测和状态。文本常不完全符合这种简化，计算方便不代表假设总是合适。

要算某条候选天气路径怎样产生三天活动，就沿“初始→发射→转移→发射……”相乘：

$$
P(x,y)=\pi_{y_1}B_{y_1}(x_1)
\prod_{t=2}^{T}A_{y_{t-1},y_t}B_{y_t}(x_t).
$$

这叫联合概率：同时描述状态路径和观测。HMM是生成式模型（Generative Model），因为它定义状态如何转移并产生观测，不是只给定原文以后为标签打分。固定同一观测$x$后，最大化$P(x,y)$与最大化$P(y\mid x)$有相同最佳路径，因为分母$P(x)$对所有候选路径相同。

## 3. 同一张路径网，为什么有时求和、有时取最大

两种天气、三天共有$2^3=8$条路径。我们可以枚举，但长度为$T$、状态数为$K$时会变成$K^T$条。动态规划（Dynamic Programming）的想法是：许多前缀到达同一个当前状态，未来转移只需要知道这个状态，不必把每条前缀分别展开下去。

### 想知道整段观测有多可能：合并所有前缀

前向算法（Forward Algorithm）令$\alpha_t(j)$表示“看到前$t$个观测，且当前停在$j$”的总概率。第一天还没有前驱：

$$
\alpha_1(j)=\pi_jB_j(x_1).
$$

第二天要到达$j$，前一天可能来自任何$i$；把所有来源都算进去：

$$
\alpha_t(j)=B_j(x_t)\sum_i\alpha_{t-1}(i)A_{ij},\qquad
P(x)=\sum_j\alpha_T(j).
$$

这里求和是因为问题问“所有可能解释合起来有多大概率”，不是选一个最喜欢的解释。

### 想知道最佳隐藏路径：每个终点留下最好的前缀

维特比算法（Viterbi Algorithm）为每个当前状态保留最高分前缀。用对数表示乘积，令$\delta_t(j)$为该最佳前缀的联合对数概率：

$$
\delta_1(j)=\log\pi_j+\log B_j(x_1),
$$
$$
\delta_t(j)=\log B_j(x_t)+\max_i[\delta_{t-1}(i)+\log A_{ij}].
$$

同时保存取得最大值的前驱$\psi_t(j)$。最后选最大$\delta_T$的终点，再沿这些前驱指针倒走，才能恢复整条路径。只保存分数，无法知道之前经过了哪里。

为什么每个终点只留一个前缀就够？在这个一阶模型里，两个前缀如果以同一状态结束，任何相同后缀给它们增加的分数一样；原来较差的前缀不可能通过同一个后缀反超。因此Viterbi对这个模型是精确算法，不是贪心，也不是笼统的“近似”。它为每个状态留一条，不是每一步全局只留一条。

两种递推都需约$O(TK^2)$计算；滚动分数用$O(K)$内存，恢复路径还需约$O(TK)$前驱记录。结构更复杂或额外依赖整段标签历史时，这个状态摘要可能不再足够，不能直接套用相同递推。

> [!question] 理解检查
> 把前向算法的求和换成最大值，能否更快地近似得到同一个“观测总概率”？

> [!answer]- 参考答案
> 换完已经改变了计算目标：只剩最佳路径的联合概率，其他路径的概率被丢掉。它可以用于解码，但不是原总概率的精确计算；两者在这一链上本来都有动态规划，不必为求总概率擅自换目标。

## 4. 用三天活动把总概率和最佳路径同时算出来

下面用固定概率表复现前面的天气例。`safe_log(0)`返回负无穷，表示不可能事件；负概率或非有限概率不合法。本例拒绝空序列、未知观测和没有可行路径的输入，不暗中替用户猜测未知词概率。

```python
from math import log, exp, isfinite, isclose
from itertools import product

states = ["Rainy", "Sunny"]
start = {"Rainy": 0.6, "Sunny": 0.4}
transition = {"Rainy": {"Rainy": 0.7, "Sunny": 0.3},
              "Sunny": {"Rainy": 0.4, "Sunny": 0.6}}
emission = {"Rainy": {"walk": 0.1, "shop": 0.4, "clean": 0.5},
            "Sunny": {"walk": 0.6, "shop": 0.3, "clean": 0.1}}

def safe_log(p):
    if not isfinite(p) or not 0 <= p <= 1:
        raise ValueError("非法概率")
    return log(p) if p else float("-inf")

def logsumexp(numbers):
    maximum = max(numbers)
    if maximum == float("-inf"):
        return maximum  # 全不可能时避免-inf减-inf产生NaN
    return maximum + log(sum(exp(n - maximum) for n in numbers))

def infer_hmm(observations):
    if not observations:
        raise ValueError("本例要求至少一个观测")
    if any(x not in emission[s] for s in states for x in observations):
        raise ValueError("未知观测：先定义词表和UNK策略")
    for row in [start, *transition.values(), *emission.values()]:
        for p in row.values():
            safe_log(p)
        if not isclose(sum(row.values()), 1.0):
            raise ValueError("概率行必须归一化")
    # alpha汇总全部前缀；best只保留各终点最佳前缀。
    alpha = {s: safe_log(start[s]) + safe_log(emission[s][observations[0]]) for s in states}
    best, pointers = alpha.copy(), []
    for x in observations[1:]:
        next_alpha, next_best, pointer = {}, {}, {}
        for current in states:
            emitted = safe_log(emission[current][x])
            next_alpha[current] = emitted + logsumexp([
                alpha[previous] + safe_log(transition[previous][current]) for previous in states])
            previous = max(states, key=lambda s: best[s] + safe_log(transition[s][current]))
            next_best[current] = best[previous] + safe_log(transition[previous][current]) + emitted
            pointer[current] = previous
        alpha, best = next_alpha, next_best
        pointers.append(pointer)
    final = max(states, key=best.get)
    if best[final] == float("-inf"):
        raise ValueError("没有能产生该观测的状态路径")
    path = [final]
    for pointer in reversed(pointers):
        path.append(pointer[path[-1]])
    return list(reversed(path)), best[final], logsumexp(list(alpha.values()))

observed = ["walk", "shop", "clean"]
path, best_log, total_log = infer_hmm(observed)
print(path)                   # 输出: ['Sunny', 'Rainy', 'Rainy']
print(round(best_log, 4))      # 输出: -4.3095
print(round(exp(total_log), 6))  # 输出: 0.033612

# 仅对这个短例枚举8条路径，独立核对动态规划，而非拿算法自己验证自己。
def joint(path):
    p = start[path[0]] * emission[path[0]][observed[0]]
    for t in range(1, len(path)):
        p *= transition[path[t - 1]][path[t]] * emission[path[t]][observed[t]]
    return p
all_paths = list(product(states, repeat=len(observed)))
print(isclose(exp(total_log), sum(joint(p) for p in all_paths)))  # 输出: True
print(isclose(exp(best_log), max(joint(p) for p in all_paths)))   # 输出: True
# 结果: 总概率包含8条路径；最高分路径只是其中一条，二者不相等。
```

最佳路径联合概率约0.01344，小于总观测概率0.033612。若问“给定这些活动，最佳天气路径占多少概率”，还需相除得到约0.400；不能把联合概率直接叫后验置信度。

代码中的LogSumExp在对数域实现求和：先减最大值再指数化、求和并取对数，最后加回最大值。它保留所有项，不是偷偷换成Max。这里纯Python例按固定表闭包运行，不是支持任意数据模型的通用库。

## 5. 概率表从哪里来：有标签计数，没有标签估计

如果小语料已经标好状态路径，就统计第一状态次数、相邻状态对次数、每种状态发出各观测的次数，再分别归一化。为了不把“训练没见过”当作“永远不可能”，可加平滑，例如转移表每项计数加$\eta>0$：

$$
A_{ij}=\frac{N(i\to j)+\eta}{\sum_{j'}N(i\to j')+K\eta}.
$$

初始表与离散发射表也按各自可能取值数调整分母。未知词需要在训练与推断一致的词表/UNK策略中处理；不能推断时随手给新词加一项，却不重新归一化发射行。

没有标签时，鲍姆—韦尔奇算法（Baum–Welch）在当前参数下估计各状态、转移可能出现的软计数，再用这些期望计数更新参数。它是期望最大化（Expectation-Maximization，EM）在HMM上的应用，常借助前向—后向计算；不是把Viterbi最佳路径硬当真值就等价完成EM。它依赖初始化，可能收敛到局部解，不保证全局最优或唯一参数。部分标签需要相应限制/部分监督估计，不能直接当全标签数据计数。

这也说明HMM的限制：为了描述“哪个状态会产生这个词”，它要估计发射分布；但我们做标签任务时，常常只关心“给定这整句话，哪条标签路径好”，还想用当前词、邻词和复杂上下文。下一步就转向直接建模这个条件关系。

## 6. 不必解释句子怎样产生：直接比较标签路径

回到“小明 / 在 / 北京 / 工作”。我们已经看见整句话，任务不是生成这句话，而是在候选标签路径中选出合适的一条。条件随机场（Conditional Random Field，CRF）直接建立这种条件分布：给定输入$x$，不同标签路径$y$分别有多大概率，即$P(y\mid x)$。本篇讲的是**线性链CRF**：路径分数由每个位置和相邻标签对的局部项相加，因此可以动态规划；这不限制输入特征只能看一个词。

可以先让一个上下文编码器读完整句。它在“北京”这个位置给各标签打分：比如更支持`B-LOC`，不太支持`B-PER`。这叫发射分数（Emission Score），记为$E_{t,j}$，表示位置$t$取标签$j$的支持程度。它与HMM的发射概率不同：**它不负责回答“某状态生成北京的概率”，只是路径总分的一部分。**

还需要第二种分数：相邻标签搭配得好不好。例如`B-LOC → I-LOC`可以接续同一个地点实体，`O → I-LOC`在这里采用的严格IOB2规则下不合法。转移分数$A_{ij}$负责前一标签$i$到当前标签$j$的相邻关系；CRF里的$A$不再是第2节HMM的概率表，允许负数，也不要求每行和为1。学到的低分仅表示不偏好，不等于硬性禁止。

### 先给一条完整路径计分

一条路径要经历“从句首进入首标签、逐位置打分、相邻标签转移、从末标签结束”。分别用起始分数$b_j$和结束分数$e_j$描述两端，得到：

$$
s(x,y)=b_{y_1}+\sum_{t=1}^{T}E_{t,y_t}
+\sum_{t=2}^{T}A_{y_{t-1},y_t}+e_{y_T}.
$$

$E$形状为$(T,K)$，$A$为$(K,K)$，$b,e$各有$K$项；$T$是有效长度，$K$是标签数。本篇统一规定$A$的行是前标签、列是后标签。START/STOP只是边界角色，不需要把它们输出成实体标签。不同实现的转移矩阵可能恰好转置，复制公式或代码前先核对方向。

为了算清机制，把句子缩短成两个位置，标签也暂时只留`O`和`B-X`：这不是完整实体任务，而是保留原理的教学数字。两位置的发射分数分别为`[1.2, 0.3]`与`[0.1, 1.1]`，转移分数为：

|前标签 → 后标签|O|B-X|
|---|---:|---:|
|O|0.2|0.5|
|B-X|0.4|-0.3|

暂令起始、结束分数全为0。路径`O → B-X`的分数是$1.2+0.5+1.1=2.8$；`O → O`则是$1.2+0.2+0.1=1.5$。计算一直在加“位置支持”和“相邻搭配”，不是在逐词挑最大值后再补救。

### 分数不是概率：要让所有路径一起竞争

现在能找最高分路径了，但训练还需要知道：正确路径相对于所有其他路径占多少份额？先把分数指数化变成非负权重，再除以所有路径权重之和：

$$
Z(x)=\sum_{y'\in\mathcal{Y}(x)}\exp s(x,y'),\qquad
P(y\mid x)=\frac{\exp s(x,y)}{Z(x)}.
$$

$Z(x)$叫分区函数（Partition Function），作用就是归一化分母；$\mathcal{Y}(x)$是这条输入允许的标签路径集合。没有硬约束时它含$K^T$条路径；有硬约束时只能计入合法路径。这里“全局”指完整路径一起归一化，不代表标签之间存在任意距离的直接连接。

四条路径`OO、OB、BO、BB`的分数依次是$1.5,2.8,0.8,1.1$。最高分2.8既不是概率，也不表示有280%的把握。其概率是$\exp(2.8-\log Z)$，约0.629。

如果真值路径是`OB`，负对数似然（Negative Log-Likelihood，NLL）损失为：

$$
\mathcal L=-\log P(y^{\mathrm{gold}}\mid x)
=\log Z(x)-s(x,y^{\mathrm{gold}}).
$$

本例$\log Z\approx3.264$，所以损失约0.464。降低损失要提高真值相对于竞争路径的份额；把所有路径分数同时加100并不会改善概率。这也解释了为什么不能只最大化真值分数而省略分母。真实训练时，损失的梯度同时更新发射分数的产生者与可学习转移参数；下面先验证损失的计算，不声称完成训练。

> [!question] 理解检查
> 如果给每条完整路径都加相同常数，解码结果和CRF概率会变化吗？如果只把某个标签的转移分数调高呢？

> [!answer]- 参考答案
> 前者不变：排序不变，指数化的公共倍数在分子分母中抵消。后者通常会变：只有使用该转移的路径得分提高，不再是所有路径一起平移。

## 7. 路径太多算不完：同一张递推表，分清求和与取最大

两个位置可以列出四条路径，真实句子却不能枚举$K^T$种组合。好消息是，第3节“按末标签合并前缀”的办法仍然适用：未来需要知道的是当前末标签，而不是这条前缀的全部历史。训练和解码共用这层结构，但聚合方式不同。

训练要保留所有路径的权重。令$\alpha_t(j)$表示“到位置$t$、以$j$结尾的所有前缀权重之和的对数”。先进入第一标签，再递推，最后补上结束分数：

$$
\alpha_1(j)=b_j+E_{1,j},\qquad
\alpha_t(j)=E_{t,j}+\operatorname{LSE}_i[\alpha_{t-1}(i)+A_{ij}],
$$

$$
\log Z=\operatorname{LSE}_j[\alpha_T(j)+e_j].
$$

LSE是LogSumExp：$\operatorname{LSE}(z)=m+\log\sum_i\exp(z_i-m)$，其中$m=\max_i z_i$。减去最大值防止指数溢出，但其他路径仍参与求和。若所有输入都是$-\infty$，结果定义为$-\infty$，不能直接做$-\infty-(-\infty)$而得到NaN。

解码则只需一个赢家：把上面的LSE换成Max，另存最佳前驱，再从末尾回溯。**在线性链分数结构下，Viterbi求最佳路径是精确算法，不是Beam Search那样的剪枝近似；但是用Max代替训练中的LSE，就改变了损失。** 时间都是$O(TK^2)$；分区计算可只保留$O(K)$滚动分数，恢复最佳路径还要$O(TK)$前驱记录。

下面用纯Python同时做枚举和动态规划。输入是`emissions[T][K]`、`transitions[K][K]`及两端分数；返回最佳标签ID路径、最佳路径分数和`log Z`。它处理单条非空序列，不含批量、自动求导或优化器；只接受有限分数和表示不可能的`-inf`，拒绝NaN与正无穷。记住先看入口处的两位置数据，再顺着两个滚动数组读循环。

```python
from itertools import product
from math import exp, log, isclose, isfinite

NEG_INF = float('-inf')

def lse(values):
    m = max(values)
    return m if m == NEG_INF else m + log(sum(exp(v - m) for v in values))

def infer_crf(emissions, transitions, start, stop):
    k = len(start)
    if not emissions or k == 0:
        raise ValueError('Need a nonempty sequence and label set')
    rows = list(emissions) + list(transitions)
    if len(stop) != k or len(transitions) != k or any(len(r) != k for r in rows):
        raise ValueError('Score dimensions disagree')
    values = list(start) + list(stop) + [v for r in rows for v in r]
    if any(not isfinite(v) and v != NEG_INF for v in values):
        raise ValueError('NaN and positive infinity are not scores')

    # 起点已包含第一位置发射；不要在循环中重复加第一位置。
    alpha = [start[j] + emissions[0][j] for j in range(k)]
    best = alpha.copy()
    pointers = []
    for row in emissions[1:]:
        next_alpha, next_best, previous = [], [], []
        for j in range(k):
            # 相同终点j：训练保留所有前驱；解码只留下最佳前驱。
            next_alpha.append(row[j] + lse([alpha[i] + transitions[i][j] for i in range(k)]))
            i = max(range(k), key=lambda i: best[i] + transitions[i][j])
            next_best.append(row[j] + best[i] + transitions[i][j])
            previous.append(i)
        alpha, best = next_alpha, next_best
        pointers.append(previous)

    terminal = [best[j] + stop[j] for j in range(k)]
    last = max(range(k), key=lambda j: terminal[j])
    if terminal[last] == NEG_INF:
        raise ValueError('No legal complete path')
    path = [last]
    for previous in reversed(pointers):
        path.append(previous[path[-1]])
    path.reverse()
    return path, terminal[last], lse([alpha[j] + stop[j] for j in range(k)])

def score_path(path, emissions, transitions, start, stop):
    # 教学枚举器只接收本例生成的、长度与标签ID均合法的路径。
    score = start[path[0]] + stop[path[-1]]
    score += sum(row[j] for row, j in zip(emissions, path))
    score += sum(transitions[a][b] for a, b in zip(path, path[1:]))
    return score

labels = ['O', 'B-X']
emissions = [[1.2, 0.3], [0.1, 1.1]]
transitions = [[0.2, 0.5], [0.4, -0.3]]  # 行=前标签，列=后标签
start, stop = [0.0, 0.0], [0.0, 0.0]
paths = list(product(range(2), repeat=2))
scores = [score_path(p, emissions, transitions, start, stop) for p in paths]
path, best_score, log_z = infer_crf(emissions, transitions, start, stop)
assert isclose(best_score, max(scores))
assert isclose(log_z, lse(scores))  # 分区函数也与枚举相符，不能只测最佳路径。
gold_score = score_path((0, 1), emissions, transitions, start, stop)
print([round(s, 1) for s in scores])  # 输出: [1.5, 2.8, 0.8, 1.1]
print([labels[j] for j in path])     # 输出: ['O', 'B-X']
print(round(log_z, 3))              # 输出: 3.264
print(round(log_z - gold_score, 3)) # 输出: 0.464
print(round(exp(gold_score - log_z), 3))  # 输出: 0.629
```

枚举在这里是一个小型“答案检查器”：它慢但容易逐条核对，用来检查动态规划有没有漏起点、终点或转移方向。不是正式推断时两种算法都跑一遍。若约束删掉所有完整路径，应报告“无合法路径”，不能返回一串默认标签冒充成功。

## 8. 把句子接进来：编码器提供证据，CRF比较路径

刚才的发射分数是手填的。真实任务中，我们要让句子决定这些分数：Token ID先查词向量，再经过双向LSTM或Transformer得到上下文表示，最后用一个线性层把每个位置映射成$K$个标签分数。CRF不代替阅读句子的编码器，它是在输出端协调标签路径。

```mermaid
flowchart TD
    A[Token ID：B × L] --> B[Embedding与上下文编码器]
    B --> C[上下文表示：B × L × H]
    C --> D[Linear：H到K]
    D --> E[发射分数：B × L × K]
    E --> F[训练：log Z 减真值路径分数]
    E --> G[推断：Viterbi与回溯]
    M[有效长度或Mask] --> F
    M --> G
    T[起始、相邻转移、结束分数] --> F
    T --> G
    F --> H[损失反向传播到编码器和可学习路径参数]
    G --> I[每条样本的有效标签路径]
```

图中的$B$是批量大小，$L$是填充后的最大长度，$H$是编码器输出宽度。训练还输入`tags (B,L)`，即真实标签ID；`mask (B,L)`为布尔有效位置。损失可以逐样本输出`(B,)`，也可以按样本或有效Token归约成标量，比较实验时要固定归约定义。解码通常输出变长列表，不应凭空补出与Padding等长的实体路径。

为什么通常不先对发射分数做Softmax？CRF要把发射、转移合成完整路径分数后归一化；把Softmax概率直接作为加法分数，会改变模型。逐位置LogSoftmax只是从每位置减去所有路径共享的常数，在固定有效长度及一致路径集合下会抵消，但这步并非必要，不能与“把概率相加”等同。

传统CRF也可以用人工特征，例如词形、词窗口、词典命中，构造依赖$x$和相邻标签的局部得分；神经CRF只是换了一种得分产生方式。编码器可以读取整句话，不代表输出CRF已经显式建模所有远距离标签对；相邻标签结构的限制仍在。

## 9. 补齐长度和合法性：零发射不等于不存在的位置

### Padding必须停止整条路径，不是只清零一项

假设真实句子只有两个位置，却补到四个。即使后两个位置发射分数为0，算法若继续递推，仍会多加两次转移，并把STOP接在第四个位置。于是你预测的是另一条长度为4的路径，不再是原问题。

单条教学代码可以先按有效长度裁切`emissions[:length]`再推断。批量实现则在无效时间步保留上一步动态规划状态，真值路径也不加无效发射/转移，最终从**最后有效标签**接STOP；解码时按各自长度回溯。这里默认Mask是“若干True后全为False”的连续前缀，全Padding样本在入口拒绝。如果Mask中间有洞，必须先明确它代表删掉Token还是缺失标签，不能按普通尾部Padding处理。

### 学会不喜欢，不等于绝对禁止

若严格要求IOB2合法，禁止`START → I-X`、`O → I-X`以及跨类型的`B-PER → I-LOC`，应把非法路径从允许集合排除，或在相关得分处施加不可训练绕过的$-\infty$掩码。有限的`-10000`只是极强惩罚：如果其他分数足够大，数学上仍可能被抵消，不能宣称无条件保证合法。

本文采用训练分区、真值检查和推断共享同一允许集合的约定：先检查真值合法，再在归一化与解码中应用同一约束。只在解码时约束也是一种另外的设计，但训练仍给非法路径分配概率质量，不能声称它与受约束似然训练完全相同。BIOES/BILOU的结束和接续规则又不同，不能直接沿用本篇IOB2表。

硬约束也可能让某个中间标签不可达。计算时须保护全$-\infty$的分支；神经自动求导实现还要检查这类分支的梯度，不能仅凭前向数值没报错就认为训练稳定。真值被禁止或没有任何合法完整路径时应先诊断数据与约束，不用一个极小常数掩盖冲突。

### 子词标签不能直接把-100当合法ID

一个词可能拆成多个子词。如果评测以词为单位，可以从各词选取首子词表示（或聚合子词表示），先还原一条连续的词级序列，再送CRF。另一种方案是为全部子词定义一致标签，并在输出后按明确规则还原词/实体。选择哪种方案都要同时确定有效长度、真值和评测坐标。

普通交叉熵常把`-100`用作忽略标签，但CRF实现可能先用标签ID索引分数，再应用Mask；负数可能越界或错误索引。中间的非首子词也不是尾部Padding，不能随手挖空Mask。必须核对所用库的索引顺序与Mask约定，或先构造干净的词级输入。部分标签未知是部分监督问题，要对兼容路径求和，不等于任意忽略几个位置。

> [!question] 理解检查
> 两位置数据后追加一个零发射的Padding位置，为什么最佳路径和损失仍可能变化？把它的真值设为-100能自动解决吗？

> [!answer]- 参考答案
> 第三个位置仍引入转移、候选标签及结束位置，改变最佳路径与分区函数。-100只在具体接口明确支持时才是忽略标记，不能代替CRF的长度/Mask处理；还可能在取分数时被当成错误索引。

## 10. 标签都差不多对，实体为什么仍然错：评估与排查

回到“小明 / 在 / 北京 / 工作”。如果绝大多数词都是`O`，一个只会预测`O`的系统也可能有高Token准确率，却找不出任何人名或地点。实体级评测应把路径解成`(开始位置, 结束位置, 类型)`集合，只有边界与类型同时正确才算命中。

例如真值有两个人名/地点实体，系统预测三个实体，其中两个与真值完全相同，那么精确率$P=2/3$，召回率$R=2/2=1$，$F_1=2PR/(P+R)=0.8$。若把“北京大学”的机构边界缩成“北京”，即使部分Token相同，也不是精确Span匹配。先固定词/字符/子词坐标、区间端点含义、非法BIO处理和零分母约定，再比较实体级F1。

调试时从第一处错误往后走，而不是一上来增大网络：

|现象|先检查什么|为什么|
|---|---|---|
|损失NaN或无穷|发射是否有限、全不可达分支、真值是否被禁止、是否有空样本|归一化无定义或真值概率为0，不能靠调学习率修好约束错误|
|标签数量比原词数长|有效长度、子词还原、回溯长度与STOP位置|把填充或子词当作真实词，会直接改坏实体边界|
|出现非法IOB2路径|转移矩阵方向、START约束、是否真硬约束、训练/推断设计|仅学习到负转移分数不保证合法|
|Token准确率高但实体F1低|O类占比、边界、类型和评测坐标|局部标签正确率不是完整实体召回率|
|HMM遇到新词全变不可能|UNK、平滑、概率行归一化|零发射可能把所有状态路径消掉|

## 11. 什么时候值得用CRF：让对照实验回答

HMM显式描述状态怎样转移并生成观测，适合作为理解生成假设、监督计数或隐状态学习的基线；它不一定在小数据上自动胜过其他模型。独立Softmax给每个位置一个标签分布，再逐位置取最大；即使用了强上下文编码器，输出层也没有显式相邻转移约束。CRF把这些位置组织为整条条件标签路径，代价是训练和解码的动态规划，以及更细的长度/约束工程。

把差异写成概率：HMM建模$P(x,y)$；独立分类使用$\prod_t P(y_t\mid x)$，这里各位置可以共享读取整句的编码器，但输出分布按位置分解；线性链CRF建模按路径归一化的$P(y\mid x)$。神经CRF仍属于第三种，只是用编码器产生上下文相关的局部分数。

因此“加CRF必然提升F1”不成立。若编码器已提供很强的线索、标签依赖收益小或延迟要求严格，独立分类可能更合适；如果相邻标签兼容性重要，才值得实测CRF。需要直接建模远距离标签关系时，也不能把一阶线性链当万能答案。

实践按两个层次验收：

1. **概率与路径层**：用少量带标签序列计数估计HMM，保留UNK和平滑；用短输入枚举全部路径，分别对照Forward总概率和Viterbi最优路径。CRF也用本篇小例校验真值分数、分区与最优路径，另测长度1、非零START/STOP、非法转移和Padding。
2. **真实标注层**：固定训练/验证/测试拆分、编码器、词或子词对齐和评测协议，对比“编码器+独立Softmax”与“同编码器+CRF”。记录实体级P/R/F1、推断延迟和典型边界错误；先在小批上检查损失、梯度与输出长度，再做完整训练。验证集选型，测试集只做最终报告，不把教学小表结果当真实任务效果。

> [!question] 综合迁移
> 一个系统的Viterbi路径已与枚举一致，是否足以宣布CRF训练正确？还需要哪两类证据？

> [!answer]- 参考答案
> 不足。还要验证训练分区函数与真值计分（包括Mask、起止分数和约束），以及神经训练中的梯度/参数更新。Max正确不能证明LogSumExp正确，纯Python得分正确也不能证明自动求导实现正确。

到这里应能分清三个结果：HMM Forward得到输入的总概率；CRF前向得到路径权重的归一化分母；Viterbi得到最佳路径。它们可能使用相似递推结构，但回答的不是同一个问题。

## 参考资料

- Rabiner（1989），*A Tutorial on Hidden Markov Models and Selected Applications in Speech Recognition*：HMM三类基本问题与递推。
- Lafferty、McCallum、Pereira（2001），*Conditional Random Fields: Probabilistic Models for Segmenting and Labeling Sequence Data*：条件随机场建模。
- [PyTorch：Bi-LSTM CRF教学实现](https://docs.pytorch.org/tutorials/beginner/nlp/advanced_tutorial.html)：参照路径计分、前向、Viterbi与神经发射接口。该示例的转移矩阵使用“到标签、从标签”的方向，与本文相反；其中有限负数约束不能作为任意分数下的硬保证。本文代码为独立教学实现，不是对该教程完整训练的运行验证。
