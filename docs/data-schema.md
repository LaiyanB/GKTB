# 广东省高考志愿填报指南 · 数据结构

## 标准化后的核心字段

```ts
interface AdmissionRecord {
  year: number
  subject: 'physics' | 'history'

  school: string
  school_code?: string

  major_group: string
  major?: string

  min_score: number
  min_rank: number

  plan_count?: number

  city?: string
  province?: string

  school_type?: '公办' | '民办' | '中外合作'

  tuition?: string

  remarks?: string
}
```

---

## 当前已有数据

### 学费（tuition）

- 来源：2021–2024 年《广东省普通高校招生专业目录（物理版）》，由 `scripts/backfill-mulu.mjs`
  按「年份 + 院校 + 专业组 + 专业」回填到 `data/normalized/admissions.json` 的 `tuition` 字段。
- 年度：`tuition` 字段属于该条记录的 `year`；专业组明细按最新年度展示。
- 单位：`元/学年`；原值可能是「5000元/学年」这样的单值或「88000~95000元/学年」这样的区间。
- 未知：空值、`待定` 等一律标「待核实」，**不能当 0 元纳入学费上限的预算内结果**。

### 专业录取线

- data/raw/广东_专业分数线_2021.xlsx
- data/raw/广东_专业分数线_2022.xlsx
- data/raw/2023年广东物理类本科批录取分数线.xlsx
- data/raw/2023年广东历史类本科批录取分数线.xlsx
- data/raw/20250608-广东2024专业录取分数线（本科）.xlsx

### 一分一段表

- data/raw/广东2022年的一分一段表.xlsx
- data/raw/广东2023年的一分一段表.xlsx
- data/raw/广东2024年的一分一段表.xlsx

### 科类人数

#### 物理类

| 年份 | 人数 |
| --- | --- |
| 2021 | 337988 |
| 2022 | 399216 |
| 2023 | 409604 |
| 2024 | 450961 |
| 2025 | 440208 |

#### 历史类

| 年份 | 人数 |
| --- | --- |
| 2021 | 269209 |
| 2022 | 272196 |
| 2023 | 289685 |
| 2024 | 269024 |
| 2025 | 292200 |

---

## 第一阶段目标

统一所有 Excel 字段，输出：

```text
/data/normalized/admissions.json
```

供前端直接读取。

---

## 后续补充字段

- 校区
- 招生人数
- 是否服从调剂
- 专业限制
- 选科要求
- 城市标签
- 热度指数
- 就业方向
