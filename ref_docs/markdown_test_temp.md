# Markdown 语法验证文档

## 一、基础排版与文本格式
这是**粗体**文本、*斜体*文本、***粗斜体***文本以及~~删除线~~文本。支持`行内代码`与上标（如 H~2~O）和下标（如 E=mc^2^）。

> 这是一个引用块（Blockquote），支持多行文本。
> 可以在引用中插入 **加粗**、*斜体* 或 [超链接](https://example.com "示例链接")。

### 列表
- 无序列表项一
- 无序列表项二
  - 嵌套子项 A
  - 嵌套子项 B
1. 有序列表项一
2. 有序列表项二
- [ ] 待办事项：未勾选
- [x] 已完成任务：已勾选

---

## 二、表格语法
| 左对齐列 | 居中对齐列 | 右对齐列 | 说明 |
| :--- | :---: | ---: | :--- |
| 单元格 A1 | B1 | C1 | 默认样式 |
| 单元格 A2 | B2 | C2 | 支持跨行/合并需扩展语法 |
| 单元格 A3 | B3 | C3 | 可嵌入 `代码` 或 **粗体** |

---

## 三、数学公式
行内公式示例：质能方程 $E = mc^2$ 与二次求根公式 $x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}$。

独立公式示例：
$$
\int_{-\infty}^{\infty} e^{-x^2} dx = \sqrt{\pi}
$$
$$
\sum_{i=1}^{n} i = \frac{n(n+1)}{2}, \quad \prod_{k=1}^{m} x_k = x_1 \cdot x_2 \cdots x_m
$$

---

## 四、代码块与语法高亮

**Python**
```python
def fibonacci(n: int) -> list[int]:
    """生成斐波那契数列"""
    seq = [0, 1]
    while len(seq) < n:
        seq.append(seq[-1] + seq[-2])
    return seq[:n]

print(fibonacci(10))
```

**JavaScript**
```javascript
const debounce = (fn, delay) => {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
};

// 使用示例
const handleResize = debounce(() => console.log('窗口大小已改变'), 300);
window.addEventListener('resize', handleResize);
```

**HTML / CSS**
```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <style>
    .card {
      padding: 1rem;
      border-radius: 8px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
    }
    .card:hover { transform: translateY(-2px); transition: 0.3s; }
  </style>
</head>
<body>
  <div class="card">语法高亮验证卡片</div>
</body>
</html>
```

---

## 五、Mermaid 图表（重点验证）

**流程图 (Flowchart)**
```mermaid
graph TD
    Start([开始]) --> Input[输入参数]
    Input --> Check{参数合法?}
    Check -- 是 --> Process[执行核心逻辑]
    Check -- 否 --> Error[返回错误提示]
    Process --> Save[持久化存储]
    Error --> End([结束])
    Save --> End
```

**时序图 (Sequence Diagram)**
```mermaid
sequenceDiagram
    participant Client as 客户端
    participant API as 网关服务
    participant DB as 数据库
    Client->>API: POST /api/data
    API->>API: 身份鉴权 & 限流检查
    API->>DB: INSERT INTO records
    DB-->>API: 返回影响行数
    API-->>Client: 201 Created
```

**甘特图 (Gantt Chart)**
```mermaid
gantt
    title 项目里程碑计划
    dateFormat  YYYY-MM-DD
    axisFormat  %m/%d
    
    section 需求阶段
    需求调研与分析       :done,    req1, 2023-11-01, 5d
    原型设计评审         :active,  req2, after req1, 3d
    
    section 开发阶段
    前端架构搭建         :         dev1, after req2, 4d
    后端接口开发         :         dev2, after req2, 6d
    联调与单元测试       :         dev3, after dev2, 3d
    
    section 发布阶段
    预发布环境部署       :         rel1, after dev3, 2d
    正式上线             :crit,    rel2, after rel1, 1d
```

---

## 六、其他常用语法
- **水平分割线**：---
- **脚注**：Markdown 支持[^1]与[^2]标记。
- **任务列表**：与复选框联动，适合做待办清单。
- **自定义属性/类名**（部分解析器支持）：`{.custom-class #custom-id}`

[^1]: 这是第一个脚注说明。
[^2]: 这是第二个脚注说明，用于验证多脚注渲染。