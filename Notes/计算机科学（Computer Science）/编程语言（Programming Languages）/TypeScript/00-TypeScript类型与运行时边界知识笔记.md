---
title: TypeScript类型与运行时边界知识笔记
tags: [typescript, programming, type-system]
---
# TypeScript类型与运行时边界知识笔记

TypeScript在JavaScript之上增加静态类型检查 (Static Type Checking)。它根据程序、声明与配置推断允许的操作，帮助在执行前发现传错参数、漏处理状态等问题；执行时仍遵守JavaScript的值、对象和异步机制。类型系统不是网络输入验证器，也不是对全部程序正确性的证明。

最少前置是函数参数/返回值、对象属性、数组、模块和Promise；必要语言解释见 [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/JavaScript/00-JavaScript语言与异步知识笔记|JavaScript知识笔记]]。本篇覆盖结构类型、联合与缩窄、泛型、常用类型变换、声明及编译配置。顺序学习见 [[01-从外部数据到可信的业务类型]]、[[02-泛型与模块怎样保留类型关系]]；操作查询见 [[Notes/01-操作速查/09-前端开发（Frontend Development）/04-TypeScript类型与配置速查|TypeScript速查]]。

本文以现代TypeScript（5.0及以上所支持的相关核心语法）和`strict: true`为解释基线，额外配置会明确注明；升级时仍须读取项目锁定版本与配置。例子中的“预期类型错误”是静态合同说明，不等于已用本机编译器逐块运行。类型注解使用小写`string`、`number`、`boolean`，不以包装对象类型`String`等代替原始值。

## 1. 检查、转换和执行是不同阶段

类型擦除 (Type Erasure) 表示接口、类型别名、注解、类型断言等不会成为运行时检查代码。JavaScript表达式、函数调用、条件判断则会执行；class本身仍有运行时构造函数。某些TypeScript语法如普通enum或参数属性需要生成额外JavaScript，不能概括为“所有TS扩展都只删除文字”。

```ts
type Registration = { count: number };
const raw: unknown = { count: "2" };
const trusted = raw as Registration;
console.log(typeof trusted.count);
// 输出: string
// 结果: as让检查器按Registration看待值，但没有把字符串转换成数值。
```

静态类型`number`也包含NaN、Infinity和小数，不能表达“1到20的整数”这个完整业务合同。要保证合同，需要真正执行条件检查。JavaScript可变别名、不准确的声明、any和断言都可能让静态描述与真实值不一致；严格配置减少风险，却不保证不存在运行时异常。

类型检查器、构建器和运行时可能由不同工具负责。`tsc --noEmit`只检查不输出文件；某些构建工具只去掉类型并转译，并不完成语义类型检查。Node支持部分可擦除TS语法的直接执行，也不因此成为类型检查器。

## 2. 注解、推断和字面量

类型注解 (Type Annotation) 用冒号写在变量、参数或返回值旁，表达允许值的范围；类型推断 (Type Inference) 根据初始化、上下文与控制流得出类型。局部明显值可推断，公共函数边界宜写清合同，不必每个临时变量都重复注解。

```ts
function total(cents: number, count: number): number {
  return cents * count;
}
const result = total(3000, 2);
console.log(result);
// 输出: 6000
// 结果: result推断为number；若改为total("3000", 2)，预期类型检查报错。
// 边界: 两个number仍未保证有限、整数或安全范围，需要业务校验。
```

`let mode = "idle"`通常拓宽为string，因为变量可重新赋值；`const mode = "idle"`可保留字面量类型`"idle"`。但`const config = { mode: "idle" }`的属性仍可变，mode通常拓宽为string；const没有自动深冻结对象。

`as const`把相应字面量表达式保留为更具体的字面量/只读属性/只读元组类型，不会调用Object.freeze，也不能追回一个早已拓宽变量的原始字面量。`satisfies`检查表达式满足目标约束，同时保留有用的具体类型信息；它也参与上下文类型处理，不应笼统说完全不影响推断。

```ts
type Page = "home" | "help";
const routes = {
  home: "/",
  help: "/help"
} as const satisfies Record<Page, string>;
const home: "/" = routes.home;
console.log(home);
// 输出: /
// 结果: 配置满足所需键与字符串值；home保留字面量类型，不是运行时路由注册。
```

## 3. 结构类型与对象合同

结构类型 (Structural Typing) 按所需成员的结构判断兼容，不要求显式声明实现了某个接口。目标要求id和count，来源只要有兼容成员就可能赋给它；额外成员不会因赋值自动被删除。

```ts
interface Registration { id: string; count: number }
const detailed = { id: "a", count: 2, source: "web" };
const registration: Registration = detailed;
console.log(registration === detailed, detailed.source);
// 输出: true web
// 结果: 建立兼容视图，没有复制对象或删除source。
```

直接把新对象字面量赋给目标类型时，额外属性检查 (Excess Property Checking) 有助于发现拼错的键。这不是要求所有结构类型绝对精确相等，也不是用中间变量“绕过错误”就获得了有效输入验证。真正需要剔除外部多余字段，应在解析边界构造新对象。

`interface`适合描述可扩展的对象合同，支持声明合并；`type`可描述对象、联合、元组等更多形式，别名不通过同名声明合并。两者都不是运行时值，不能写`value instanceof MyInterface`。类同时提供实例类型和运行时构造函数；带private/protected等成员的兼容还涉及成员来源，不能只背“字段多的一定能赋给字段少的”。

### 可选、只读与索引

`note?: string`允许属性缺席，读取仍可能得到undefined。开启`exactOptionalPropertyTypes`后，“属性缺席”不自动等于“显式写入undefined”；若两者都允许，应写`note?: string | undefined`。`note: string | undefined`则要求键存在，只允许其值为undefined。函数可选参数与可选属性不是同一规则的机械替换。

`readonly`限制通过当前类型视图写入，不深冻结对象，也不能阻止另一个可变别名修改。`ReadonlyArray<T>`禁止通过该数组接口push等修改，但元素为对象时，其内部字段未必只读。

```ts
const mutable = { count: 2 };
const view: Readonly<{ count: number }> = mutable;
mutable.count = 3;
console.log(view.count);
// 输出: 3
// 结果: readonly提供静态写入限制，未创建不可变运行时副本。
```

数组`T[]`表示多个同类元素，元组`[string, number]`表达位置与类型关系。普通数组长度可变，下标可能越界；开启`noUncheckedIndexedAccess`后，不保证存在的索引读取包含undefined。字典索引签名/`Record<string,T>`同样不能证明任意运行时键真实存在。该选项与exactOptionalPropertyTypes不由strict自动全部涵盖，要按需要独立开启。

## 4. unknown、any、never和void

|类型|表达的职责|误用边界|
|---|---|---|
|unknown|可以接收未知值，使用前需缩窄|不会自动检查数据，只迫使调用代码建立证据|
|any|放宽许多检查并传播不确定性|能让错误调用检查通过；应限定在必要互操作边界|
|never|没有可能值，常见于穷尽后的分支或永不正常返回|不是undefined；不能用断言假造穷尽性|
|void|调用方不依赖返回值的函数合同|并不总表示实现绝无返回值；回调返回结果可能被忽略|
|null/undefined|明确空值/缺失值|strictNullChecks开启时需在合同中明确允许|

例如将一个返回数字的函数赋给`() => void`回调类型，可以表示调用方忽略结果；不能反过来要求调用方把void当数字使用。声明了`: void`的具体函数体与这种函数兼容场景也要分别理解。

## 5. 联合、缩窄与状态建模

联合类型 (Union Type) `A | B`表示值可能属于A或B；只有对所有可能成员都合法的操作，才能未经判断直接使用。交叉类型 (Intersection Type) `A & B`要求同时满足双方约束，冲突成员可能变为never，绝非对象展开的“后者覆盖前者”。

类型缩窄 (Narrowing) 根据运行时判断和控制流，减少当前位置可能的类型。常用依据包括typeof、非空检查、字面量比较、in、instanceof、提前返回。`typeof null`为object，必须单独排除；in会查原型链且不保证属性值类型；真假判断会把合法的0和空串排除，不能总拿来代替空值检查。

```ts
function label(value: string | number | null): string {
  if (value === null) return "未填写";
  if (typeof value === "number") return value.toFixed(0);
  return value.trim();
}
console.log(label(0), label(null), label(" 共读 "));
// 输出: 0 未填写 共读
// 结果: 每个分支使用该类型真实支持的操作，未把0当成缺失。
```

可辨识联合 (Discriminated Union) 用共同字段的不同字面量关联各状态的专属数据。它比“status任意字符串＋所有字段可选”更能表达成功必有data、失败必有message的合同。

```ts
type State =
  | { status: "idle" }
  | { status: "success"; count: number }
  | { status: "failure"; message: string };
function render(state: State): string {
  switch (state.status) {
    case "idle": return "等待报名";
    case "success": return `已确认${state.count}人`;
    case "failure": return state.message;
    default: {
      const unreachable: never = state;
      throw new Error(`未知状态：${String(unreachable)}`);
    }
  }
}
console.log(render({ status: "success", count: 2 }));
// 输出: 已确认2人
// 结果: 增加新状态但遗漏分支时，never赋值预期产生类型错误。
```

穷尽检查 (Exhaustiveness Checking) 约束的是声明的联合。若外部不可信数据被断言为State，运行时仍可能进入默认分支；throw在这里是真实保护，never只是静态证据。

自定义类型谓词 (Type Predicate) 如`value is Registration`告诉检查器：函数返回true后可按该类型使用。检查器不会证明谓词实现检查了全部字段。只查id却声称count也有效，是错误的合同；复杂输入也可选择返回验证后的新对象，减少信任未验证成员。

## 6. 泛型保留关系而非凭空制造数据

泛型 (Generics) 用类型参数表示输入、输出或成员之间的关系。例如`first<T>(items: readonly T[]): T | undefined`保留元素类型，同时承认空数组。写成any会丢失关系；写成不带来源的`parse<T>(text): T`也不会自动产生T的运行时解析器。

```ts
function first<T>(items: readonly T[]): T | undefined {
  return items[0];
}
const title = first(["共读", "讨论"]);
const empty = first<number>([]);
console.log(title, empty);
// 输出: 共读 undefined
// 结果: title为string或undefined；显式number只约束空数组元素类型，不制造元素。
```

约束`T extends { id: string }`只允许T至少提供id，并使函数内部能安全读取id；返回值若声明T，就必须保留具体T所需的其他成员，不能随意返回只有id的对象。泛型通常应在多个位置建立关系，只出现一次且不影响其他合同的类型参数往往没有必要。

`keyof T`产生允许键的联合，`T[K]`取得相应属性类型，类型位置的`typeof value`从已知值取得静态类型；它们都不在运行时遍历对象。

```ts
function getProperty<T, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key];
}
const registration = { id: "a", count: 2 };
const count = getProperty(registration, "count");
console.log(count);
// 输出: 2
// 结果: count推断为number；改传不存在的"total"预期产生类型错误。
```

函数兼容应按“调用方可能传什么、实现能否接住、返回值是否满足调用方”判断。strictFunctionTypes下，接收更窄参数的函数不能普遍替代需要接收更宽参数的函数；方法签名存在兼容性例外，不把简单口诀当完整规则。允许忽略多余参数不等于允许实现索取调用方没有保证提供的必需参数。

## 7. 常用类型变换及其限度

|工具|用途|不会做的事|
|---|---|---|
|`Pick<T,K>` / `Omit<T,K>`|选择/排除字段的静态视图|不会从真实对象删除字段|
|`Partial<T>` / `Required<T>`|把成员改为可选/必需|不会补默认值或验证完整性；通常是浅层变换|
|`Readonly<T>`|限制属性写入|不会深冻结运行时对象|
|`Record<K,V>`|表达一组键到值的映射|不会自动生成键或保证任意字符串键存在|
|`ReturnType<F>` / `Parameters<F>`|提取函数返回值/参数元组|不会执行函数；重载信息的提取有规则限制|
|`Awaited<T>`|描述await后的结果类型|不会实际等待或发起操作|
|`Extract<T,U>` / `Exclude<T,U>`|按兼容关系筛选联合成员|不是运行时数组filter|

映射类型 (Mapped Type) 可逐键构造类型，例如`{ [K in keyof T]?: T[K] }`；条件类型 (Conditional Type) `T extends U ? X : Y`根据类型关系选择结果，泛型裸参数作用于联合时可能分配到成员。此处只要求能阅读常见库合同，不展开递归类型体操。复杂变换若隐藏业务意义，应优先保留明确字段和可理解的名称。

## 8. 模块、声明与配置

`import type`明确只导入类型，不产生运行时加载；需要构造函数、常量等值时用正常导入。`declare`和`.d.ts`描述环境承诺提供的实现，不生成实现、不加载模块、不修复真实API差异。错误的声明可让检查通过而运行失败，声明版本应匹配真实依赖。

不为每个库都安装`@types`：先看库是否自带声明、框架/构建器是否提供声明。给图片写`declare module '*.png'`只解决检查器如何看待导入值，真实构建器仍须会处理图片；paths别名同样不是运行时自动重写路径。

tsconfig明确项目输入及检查/输出策略。以下为**已有打包器负责输出的浏览器项目**配置示例，不能原样当Node服务配置；JSONC允许注释。

```jsonc
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "verbatimModuleSyntax": true,
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noEmit": true
  },
  "include": ["src"]
}
// 结果: 检查src的浏览器代码，使用打包器解析假设，不由tsc输出JavaScript。
```

target影响输出语法及默认库选择；lib决定可见API声明，都不会安装polyfill。module/moduleResolution必须符合真实运行或打包环境；Node通常应按项目版本选择NodeNext等相应模式，而不是为了消除报错随意改成Bundler。noEmit表示不输出；若让tsc输出且要求有错不生成，设置noEmitOnError。rootDir影响输出布局，不是筛选全部输入的开关，输入还受include/files及依赖引用影响。

运行项目已安装的检查器时用`tsc -p tsconfig.json --noEmit`，不要再混入单个源文件参数；用`--showConfig`核对最终配置。命令是否从本地解析、是否可能下载工具由包管理器决定，已有项目优先用锁定依赖的脚本，不把裸`npx`当无网络保证。

## 9. 验证策略

静态检查用于函数合同、分支穷尽、字段和泛型关系；运行测试用于解析逻辑、异常、计算与副作用；集成测试用于真实接口和工具链。三者不能相互替代。`@ts-expect-error`适合明确的负例，并会在预期错误消失时提醒；`@ts-ignore`会更无条件地压制下一行错误，不用它掩盖未理解的问题。

教学例子区分静态预期和真实运行。升级TypeScript可能增加strict诊断；先确认版本、有效配置和声明来源，再判断是业务错误、声明失配还是新检查，不先关闭strict。浏览器/Node、打包器、声明和检查器应作为一个组合验证。

## 参考

- [日常类型](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html)、[缩窄](https://www.typescriptlang.org/docs/handbook/2/narrowing.html)、[泛型](https://www.typescriptlang.org/docs/handbook/2/generics.html)。
- [strict](https://www.typescriptlang.org/tsconfig/strict.html)、[索引访问检查](https://www.typescriptlang.org/tsconfig/noUncheckedIndexedAccess.html)、[精确可选属性](https://www.typescriptlang.org/tsconfig/exactOptionalPropertyTypes.html)、[模块配置选择](https://www.typescriptlang.org/docs/handbook/modules/guides/choosing-compiler-options.html)。
- [Node的TypeScript执行边界](https://nodejs.org/api/typescript.html)。核验日期2026-12-01；文档持续更新，不据第三方文章的版本标题宣称本机拥有同版本编译器。
