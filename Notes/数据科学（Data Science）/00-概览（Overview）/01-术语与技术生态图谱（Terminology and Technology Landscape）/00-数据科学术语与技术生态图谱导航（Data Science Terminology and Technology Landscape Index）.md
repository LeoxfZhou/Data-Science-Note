---
title: 数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）
aliases:
  - 数据科学术语导航
  - Data Science Terminology Landscape
tags:
  - notes1.0/published
  - c-teacher/1.0
  - data-science/terminology
status: published
c_teacher_version: "1.0"
detail_level: layered
created: 2026-09-21
updated: 2026-11-20
---
# 数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）
## 0. 这套图谱解决什么问题（Purpose）

看到 `LangChain`、`MCP`、`Reranker`、`vLLM` 或 `Argon2` 时，真正困难的通常不是背拼写，而是判断：它属于哪一层、解决什么问题、前后连接什么、能不能被另一种东西替代。

这套图谱既供初次认识技术，也供学过后恢复记忆。先用场景认识功能，再看主要部件、执行步骤和简化真实代码；示例省略项会明确注明。它不是要求你背诵的完整 API 手册。

这套图谱专门回答：
- **它是什么**：概念、算法、模型、库、框架、协议、平台、运行时、服务、数据库还是基础设施。
- **它为什么存在**：没有它时，实际工作会遇到什么问题。
- **它怎样进入工作流**：接收什么，产生什么状态或输出，交给谁。
- **它不负责什么**：避免把框架、模型、协议和平台混为一谈。
- **它和谁容易混淆**：面试与工作沟通中最常见的错误边界。

> [!tip] 大白话理解（Plain-language Intuition）
> 速查表像“工具说明书”，告诉你按钮怎么按；术语图谱像“工厂平面图”，告诉你每台机器放在哪里、吃什么原料、把半成品交给谁。

## 1. 术语解释深度（Explanation Tiers）

|级别|适用对象|阅读目标|
|---|---|---|
|核心高频|面试常问、工程链关键、容易误用|能用场景和数据流完整解释，并说出边界|
|工作常用|项目中经常看到但不是整条链核心|知道职责、输入输出、上下游和关键限制|
|了解即可|低频变体、特定平台名或补充概念|看到时知道大致功能和所属层|

详细并不等于把所有 API 搬进来。核心术语会讲清“为什么需要、怎么流动、哪里会错”；核心调用与必要参数会用简化代码帮助回忆；完整函数清单、参数表和安装命令继续查速查表或专题正文。

## 2. 建议阅读路线（Recommended Route）

已有 Python 与基础训练经验时，可以按下面的 NLP/LLM 系统顺序阅读；基础不足先用第 6 节的 12～15 号入口补齐相应概念。求职者以阶段路线为准，不必按文件编号通读：

```text
01 全域职责地图
→ 02 任务与语料
→ 03 Token、Tokenizer 与 Embedding
→ 04 模型、训练与微调
→ 05 推理、量化与运行时
→ 06 RAG、检索与重排序
→ 07 Agent、工作流与 MCP
→ 08 服务、部署与可观测性
→ 09 认证、密码与应用安全
→ 10 常用系统架构链
→ 11 易混淆术语对照
```

如果正在排错，可以直接从 `10` 找到完整链路，再回到对应术语文件确认边界。

## 3. 各文件职责（File Responsibilities）

|编号|主题|最适合解决的问题|
|---|---|---|
|`01`|[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/01-数据科学全域术语分类与工作流（Data Science Terminology Map and Workflow）\|01-数据科学全域术语分类与工作流（Data Science Terminology Map and Workflow）]]|陌生术语属于哪一层|
|`02`|[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/02-NLP 任务、语料与文本预处理术语（NLP Tasks, Corpora, and Text Preprocessing）\|02-NLP 任务、语料与文本预处理术语（NLP Tasks, Corpora, and Text Preprocessing）]]|任务、数据、标签和清洗如何衔接|
|`03`|[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/03-文本表示、分词与嵌入术语（Text Representation, Tokenization, and Embeddings）\|03-文本表示、分词与嵌入术语（Text Representation, Tokenization, and Embeddings）]]|文字怎样变成模型能处理的编号或向量|
|`04`|[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/04-NLP 模型、训练、微调与评估术语（NLP Models, Training, Fine-tuning, and Evaluation）\|04-NLP 模型、训练、微调与评估术语（NLP Models, Training, Fine-tuning, and Evaluation）]]|模型怎样学习、适配和被验收|
|`05`|[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/05-大语言模型推理、量化与运行时术语（LLM Inference, Quantization, and Runtimes）\|05-大语言模型推理、量化与运行时术语（LLM Inference, Quantization, and Runtimes）]]|训练好的模型怎样高效地产生结果|
|`06`|[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/06-RAG、知识库、向量检索与重排序术语（RAG, Knowledge Bases, Vector Retrieval, and Reranking）\|06-RAG、知识库、向量检索与重排序术语（RAG, Knowledge Bases, Vector Retrieval, and Reranking）]]|外部知识怎样被找回并交给模型|
|`07`|[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/07-Agent、工作流、LangChain、LangGraph 与 MCP 术语（Agents, Workflows, LangChain, LangGraph, and MCP）\|07-Agent、工作流、LangChain、LangGraph 与 MCP 术语（Agents, Workflows, LangChain, LangGraph, and MCP）]]|模型怎样参与选择步骤并调用外部能力|
|`08`|[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/08-NLP 应用服务、部署与可观测性术语（NLP Application Serving, Deployment, and Observability）\|08-NLP 应用服务、部署与可观测性术语（NLP Application Serving, Deployment, and Observability）]]|能力怎样稳定地对外提供并排错|
|`09`|[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/09-认证、授权、密码与应用安全术语（Authentication, Authorization, Passwords, and Application Security）\|09-认证、授权、密码与应用安全术语（Authentication, Authorization, Passwords, and Application Security）]]|怎样证明身份、控制权限并保护凭据|
|`10`|[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/10-常用 NLP 与 AI 系统架构链路（Common NLP and AI System Architecture Flows）\|10-常用 NLP 与 AI 系统架构链路（Common NLP and AI System Architecture Flows）]]|多个术语在真实项目里怎样串起来|
|`11`|[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/11-易混淆术语对照（Confusable Terms Comparison）\|11-易混淆术语对照（Confusable Terms Comparison）]]|相似名词究竟差在哪里|

## 4. 图谱、专题正文与速查表的分工（Division of Responsibilities）

- **术语与技术生态图谱**：按系统职责认识概念和工具，比较易混淆名称，了解上下游；此处的“图谱”是概念参考，不是交互学习地图应用。
- **00知识笔记**：按概念完整整理机制、条件、公式和边界，可独立查阅；不要求读者先读术语图谱才能理解定义。
- **01起的教学讲义**：通过具体问题、过程与例子逐步教会，同样自包含；一份知识笔记可以对应多篇讲义。
- **操作速查**：从[[Notes/01-操作速查/00-操作速查入口|集中操作入口]]查安装、API、参数、命令、返回值与排错，不按每条知识线另建一套。
- **学习导航**：[[Notes/00-学习导航/学习地图/使用说明|交互学习地图]]展示主题关系；[[Work/00-导航（Overview）/01-学习路线与项目自检（Learning Routes and Project Checks）|学习路线与项目自检]]帮助选择学习次序和实践任务。

术语对照不复制整篇专题推导；两层正文为独立阅读保留必要定义与例子。相同事实保持一致，局部变化同步受影响的位置，不要求为了避免重复而删去知识笔记或讲义的必要解释。

## 5. 面对陌生术语时的五问（Five Questions）

1. 它保存数据、执行计算、组织流程，还是规定通信？
2. 它接收什么输入，输出什么或保存什么状态？
3. 它位于客户端、应用、模型、存储还是基础设施层？
4. 把它替换掉，哪一层会发生变化？
5. 它最容易被误认为哪种东西，二者边界是什么？

能回答这五问，通常就已经掌握了术语在系统中的大概作用；更细的实现再进入正式专题。

## 6. 基础与工程复习入口（Foundation and Engineering Recall）

- [[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/12-Python、环境、数据处理与测试（Python, Environments, Data Processing, and Testing）|Python、环境、数据处理与测试（Python, Environments, Data Processing, and Testing）]]。
- [[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/13-PyTorch、训练与实验复现（PyTorch, Training, and Reproducibility）|PyTorch、训练与实验复现（PyTorch, Training, and Reproducibility）]]。
- [[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/14-FastAPI、SQL、pgvector 与 Redis（FastAPI, SQL, pgvector, and Redis）|FastAPI、SQL、pgvector 与 Redis（FastAPI, SQL, pgvector, and Redis）]]。
- [[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/15-数学、视觉与扩展技术（Mathematics, Vision, and Extended Technologies）|数学、视觉与扩展技术（Mathematics, Vision, and Extended Technologies）]]。

求职阅读顺序由 [[Work/02-求职与面试（Career and Interviews）/01-求职知识需求（Job Knowledge Requirements）/00-大模型应用工程师学习与求职路线图（LLM Application Engineer Learning and Career Roadmap）|学习与求职路线图]] 维护；按阶段进入需求页，再跳到图谱的具体小节。编号是检索顺序，不代表必须从 00 连续背到 15。
