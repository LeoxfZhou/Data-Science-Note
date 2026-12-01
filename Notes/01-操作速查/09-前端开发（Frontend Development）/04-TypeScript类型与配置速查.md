---
title: TypeScript类型与配置速查
tags: [typescript, operations-reference]
---
# TypeScript类型与配置速查

用于查询类型写法、边界和项目检查入口，完整机制见 [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/TypeScript/00-TypeScript类型与运行时边界知识笔记|TypeScript知识笔记]]。以现代TS、strict开启为前提；额外检查选项另列，不把所有版本默认值混为一谈。

## 类型与边界

|功能|实际写法|返回值与状态变化|
|---|---|---|
|原始值注解|`const count: number = 2`|建立数值静态合同；不保证整数、有限或业务范围|
|对象合同|`type Row = { id: string; count: number }`|定义类型，运行时没有Row对象|
|可扩展对象接口|`interface Row { id: string }`|定义结构；可声明合并，不生成构造函数|
|可选属性|`note?: string`|可缺席；读取可能为undefined，写入规则受exactOptionalPropertyTypes影响|
|键必须存在但值可缺|`note: string \| undefined`|要求提供note键，值允许undefined|
|只读属性|`readonly id: string`|限制当前视图写入，不阻止可变别名或深层修改|
|数组|`Array<Row>`或`Row[]`|元素合同；长度不保证非零|
|只读数组|`readonly Row[]`|不能通过该视图push；Row内部字段不自动只读|
|元组|`readonly [string, number]`|固定位置合同；readonly不生成冻结操作|
|外部未知值|`const raw: unknown = input`|使用前需要缩窄；不自动验证|
|宽松互操作|`value: any`|削弱检查且可能传播；局限使用范围，不当默认修复|
|联合状态|`type Mode = 'idle' \| 'loading'`|允许其中一种，不生成运行时枚举|
|同时满足|`type Both = A & B`|交叉约束；冲突字段可能为never，不是后值覆盖|
|类型断言|`value as Row`|改变检查器视图，不检查、不转换、不删除字段|
|非空断言|`value!`|移除静态null/undefined可能性，不增加运行时保护|
|字面量固定|`{ mode: 'idle' } as const`|保留字面量与只读结构类型，不调用Object.freeze|
|配置满足约束|`config satisfies Contract`|静态验证表达式约束并保留具体类型信息，不验证外部JSON|

```ts
const mutable = { count: 2 };
const view: Readonly<{ count: number }> = mutable;
mutable.count = 3;
console.log(view.count);
// 输出: 3
// 结果: readonly并非运行时冻结；共享对象仍被另一个可变视图修改。
```

## 缩窄与泛型

|功能|实际写法|返回值与状态变化|
|---|---|---|
|排除空值|`value !== null && value !== undefined`|保留合法0、false、空串；不是真假筛选|
|确定原始类型|`typeof value === 'string'`|分支内可用字符串操作；object需另排除null|
|检查属性|`'id' in record`|查自身和原型；还需检查record.id的值类型|
|检查类实例|`value instanceof ClassName`|需要真实构造函数；interface不可用，跨realm等有边界|
|自定义守卫|`function isRow(x: unknown): x is Row`|true分支采信谓词；实现必须验证完整合同|
|穷尽状态|`const missing: never = state`|未覆盖联合成员时预期报错；不是运行时验证器|
|关联输入输出|`function first<T>(xs: readonly T[]): T \| undefined`|定义函数合同，返回元素类型或缺失；必须另有实现|
|泛型约束|`T extends { id: string }`|允许内部读id，但T可能还要求其他字段|
|键联合|`keyof Row`|类型层得到允许键，不生成Object.keys结果|
|按键取类型|`Row['count']`或`T[K]`|类型层取得字段类型，不读取运行时字段|
|从值取类型|`type Config = typeof config`|类型层复用已有值的静态形状|
|选择字段|`Pick<Row, 'id'>`|静态视图，不从真实对象删除其他键|
|排除字段|`Omit<Row, 'id'>`|静态视图，不是数据脱敏函数|
|可选化|`Partial<Row>`|浅层成员可选，不补默认值或定义完整Patch业务语义|
|映射键值|`Record<'home' \| 'help', string>`|限定键集合；Record<string,V>不保证任意字符串键存在|
|函数结果类型|`ReturnType<typeof fn>`|不调用fn；重载提取按编译器规则，非运行时重载选择|
|异步结果类型|`Awaited<ReturnType<typeof fn>>`|描述await后类型，不执行或等待操作|

```ts
function property<T, K extends keyof T>(record: T, key: K): T[K] {
  return record[key];
}
const count = property({ id: "a", count: 2 }, "count");
console.log(count);
// 输出: 2
// 结果: count为number；不存在的键在检查阶段应被拒绝。
```

## 模块与配置

|功能|实际写法|返回值与状态变化|
|---|---|---|
|纯类型导入|`import type { Row } from './model'`|擦除类型导入；路径形式仍须符合实际工具链|
|值导入|`import { save } from './store'`|需要真实实现被加载，不能只靠声明|
|外部声明|`declare function save(): void`|仅描述函数存在，不生成它；缺实现会运行失败|
|声明文件|`model.d.ts`|提供静态合同；版本需匹配真实库，不自动安装库|
|严格检查|`"strict": true`|启用一组检查；升级可能增加诊断，不代表全部可选检查都开启|
|数组/字典缺失风险|`"noUncheckedIndexedAccess": true`|不保证存在的索引类型含undefined；仍需运行时处理|
|精确可选属性|`"exactOptionalPropertyTypes": true`|缺席不自动允许显式undefined；需strictNullChecks|
|输出语法|`"target": "ES2022"`|影响tsc输出及默认库选择；不安装polyfill|
|API声明集合|`"lib": ["ES2022", "DOM"]`|提供可见声明，不创造实际API|
|打包器项目|`"module": "ESNext", "moduleResolution": "Bundler"`|采用打包器解析假设；不保证Node直接运行输出|
|Node项目|按真实环境选配`"module": "NodeNext"`及对应解析|检查Node模块边界；仍需文件扩展名/package模式一致|
|保留值导入语义|`"verbatimModuleSyntax": true`|明确type导入可擦除，普通值导入需符合模块环境|
|只检查|`"noEmit": true`|不生成JS或声明产物；不执行代码|
|报错阻止输出|`"noEmitOnError": true`|适用于由tsc输出的工作流；不能替其他构建器设门槛|
|项目入口范围|`"include": ["src"]`|选择入口集合；被导入的依赖仍可能进入程序|
|输出目录形状|`"rootDir": "src", "outDir": "dist"`|控制输出布局，不用rootDir过滤全部输入|
|路径别名|`"paths": { "@/*": ["./src/*"] }`|影响类型解析；运行时/打包器仍需对应支持，不自动重写所有导入|

```sh
# 前提: 已有项目已锁定并安装TypeScript；不自动下载依赖。
./node_modules/.bin/tsc --version
./node_modules/.bin/tsc -p tsconfig.json --showConfig
./node_modules/.bin/tsc -p tsconfig.json --noEmit
# 结果: 输出版本、有效配置及诊断；最后一步只检查类型，不验证运行时数据。
```

## 诊断顺序

|现象|实际检查|返回值与状态变化|
|---|---|---|
|编辑器与命令行不同|核对工作区TS版本、-p配置、extends和有效include|先统一检查条件，再修业务代码|
|JSON声明了类型仍报错|从unknown执行字段和范围检查，拒绝错误路径|得到经过验证的业务对象；as不完成此步骤|
|数组元素可能undefined|确认下标边界、空数组合同及检查选项|处理缺失或定义非空输入，不默认加!|
|泛型不能返回最小对象|检查返回T是否保留调用者的额外成员|改实现或缩小返回承诺，而非双重断言|
|额外属性赋值报错|检查是否新鲜字面量、拼写和目标合同|不是所有对象都要求完全相同键集合|
|声明存在但运行找不到|检查真实实现、包版本、模块模式和构建资源处理|补齐真实依赖关系，不只增加declare|
|build通过但类型错误|确认构建器是否只转译、CI是否独立执行类型检查|分别验证输出与静态合同|
|新API检查通过但环境不存在|核对lib与真实运行时及polyfill策略|声明可见不等于API可用|

## 使用边界

类型系统不验证权限、数据库事务或远端行为。客户端与服务端各自守住输入边界；never穷尽检查、readonly、Pick和泛型均不能替代运行时验证或数据清洗。

不把Node直接执行.ts文件等同tsc语义检查；不为解决单个诊断默认关闭strict或添加any。类型复杂度增加时，优先保留清晰的业务合同和可测试解析函数。
