帮我写一段markdown文本，用于验证markdown各种语法，表格、公式、代码块语法高亮、mermaid尤其要包含在内。直接输出markdown文本内容，不要使用```markdown 在外层再包裹

# Markdown 语法全功能测试示例

本文档旨在全面测试 Markdown 的各种语法特性，涵盖基础排版、表格、数学公式、多语言代码高亮及 Mermaid 图表渲染。

## 一、基础语法测试

### 标题与文本样式
- **粗体文本** 和 *斜体文本* 以及 ~~删除线~~ 和 `行内代码`。
- 支持多级标题：`### 三级标题` → `#### 四级` → `##### 五级` → `###### 六级`。

### 列表与引用
- 无序列表项 1
  - 嵌套子项 A
  - 嵌套子项 B
1. 有序列表第一项
2. 有序列表第二项
   1. 嵌套有序 1

> 这是一段引用文本。
> 引用中可以包含 **粗体** 和 `代码`。

### 链接与图片
- [访问示例链接](https://example.com)
- ![示例图标](https://upload.wikimedia.org/wikipedia/commons/4/48/Markdown-mark.svg)

---

## 二、表格语法测试

| 左对齐列 | 居中对齐列 | 右对齐列 |
| :--- | :---: | ---: |
| 单元格 1 | 单元格 2 | 单元格 3 |
| 数据 A | 100 | 99.5% |
| 数据 B | 200 | 101.2% |

---

## 三、数学公式测试

行内公式示例：质能方程 $E = mc^2$ 和 欧拉公式 $e^{i\pi} + 1 = 0$。

独立公式示例（块级）：
$$
\int_{-\infty}^{\infty} e^{-x^2} dx = \sqrt{\pi}
$$

多行公式与矩阵：
$$
\begin{aligned}
\frac{\partial u}{\partial t} &= \alpha \nabla^2 u \\
\mathbf{A} &= \begin{pmatrix} a_{11} & a_{12} \\ a_{21} & a_{22} \end{pmatrix}, \quad
\det(\mathbf{A}) = a_{11}a_{22} - a_{12}a_{21}
\end{aligned}
$$

---

## 四、代码块语法高亮测试

### Python
```python
def fibonacci(n: int) -> list[int]:
    """生成斐波那契数列"""
    fib = [0, 1]
    for _ in range(2, n):
        fib.append(fib[-1] + fib[-2])
    return fib[:n]

print(fibonacci(10))
```

### JavaScript
```javascript
// 异步请求与解构赋值
async function fetchData(url) {
  const { data, status } = await fetch(url).then(res => res.json());
  console.log(`Status: ${status}`);
  return data;
}
```

### SQL
```sql
SELECT u.name, COUNT(o.id) AS order_count
FROM users u
LEFT JOIN orders o ON u.id = o.user_id
GROUP BY u.name
HAVING order_count > 5
ORDER BY order_count DESC;
```

### Bash / Shell
```bash
#!/bin/bash
# 查找并替换文件中的字符串
find . -name "*.txt" -type f -exec sed -i 's/old/new/g' {} +
echo "替换完成！"
```

### YAML
```yaml
database:
  host: localhost
  port: 5432
  credentials:
    username: admin
    password: secret123
```

---

## 五、Mermaid 图表展示测试

### 流程图 (Flowchart)
```mermaid
graph TD
    A[开始] --> B{条件判断?}
    B -->|是| C[执行操作 A]
    B -->|否| D[执行操作 B]
    C --> E[结束]
    D --> E
```

### 时序图 (Sequence Diagram)
```mermaid
sequenceDiagram
    participant User
    participant API
    participant DB
    User->>API: POST /login
    API->>DB: 验证用户凭证
    DB-->>API: 返回结果
    alt 登录成功
        API-->>User: 返回 Token
    else 登录失败
        API-->>User: 返回错误信息
    end
```

### 甘特图 (Gantt Chart)
```mermaid
gantt
    title 项目开发计划
    dateFormat  YYYY-MM-DD
    section 需求
    需求分析          :done,    des1, 2023-10-01, 2023-10-05
    原型设计          :active,  des2, 2023-10-06, 2023-10-10
    section 开发
    前端开发          :         des3, after des2, 10d
    后端开发          :         des4, after des2, 12d
    section 测试
    集成测试          :         des5, after des3, 5d
```

### 类图 (Class Diagram)
```mermaid
classDiagram
    class Animal {
        +String name
        +int age
        +makeSound() void
    }
    class Dog {
        +String breed
        +fetch() void
    }
    class Cat {
        +boolean indoor
        +purr() void
    }
    Animal <|-- Dog
    Animal <|-- Cat
```

### 状态图 (State Diagram)
```mermaid
stateDiagram-v2
    [*] --> 待机
    待机 --> 运行中 : 启动
    运行中 --> 暂停 : 暂停键
    运行中 --> 待机 : 停止
    暂停 --> 运行中 : 继续
    暂停 --> 待机 : 强制退出
```

### 饼图 (Pie Chart)
```mermaid
pie showData
    title 技术栈使用占比
    "Vue.js" : 40
    "React" : 35
    "Angular" : 15
    "Svelte" : 10
```

---
*注：将以上内容直接粘贴至支持标准 Markdown 及 Mermaid/MathJax 的编辑器（如 Typora、Obsidian、GitHub、Notion 等）即可预览完整效果。*