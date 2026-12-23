# dsh-aliyun-student-coupon-web

DSH 网页版 / 桌面版（Harness Web UI）插件：在**侧栏页脚**显示阿里云 300 元学生认证抵扣金的
余额、已用额度、到期时间和下次可领时间。点卡片可手动刷新。

数据来自阿里云 BSS OpenAPI 只读接口（`DescribeCoupon` 优先，`QueryCashCoupons` 回退），
凭据只在宿主机上用于签名，浏览器拿不到 AccessKey。

## 安装

- 在 DSH 的插件页（设置 › 插件）里添加包名 `dsh-aliyun-student-coupon-web`，或
- 命令行：`dsh plugin --profile web add dsh-aliyun-student-coupon-web`
- 本地目录：把本目录放到任意位置，用插件管理添加该目录路径。

装完后侧栏左下角（页脚）会出现一张小卡片；折叠侧栏时只显示余额数字。

## 配置 AccessKey（一次）

和手机版共用同一个配置文件 `~/.dsh/aliyun-coupon.json`：

```json
{
  "akId": "LTAI…",
  "akSecret": "…"
}
```

需要两个只读权限：`bss:DescribeCoupon`、`bss:DescribeCoupons`（或系统策略 `AliyunBSSReadOnlyAccess`）。
也可以用环境变量 `ALIBABA_CLOUD_ACCESS_KEY_ID` / `ALIBABA_CLOUD_ACCESS_KEY_SECRET` 等。

配置后点击卡片刷新即可；未配置时卡片会提示该文件路径。

## 说明

- 识别 300 元学生券的规则：面额 ≈ 300 元优先，其次备注/类型里带「学生 / 高校 / 校园 / 云工开物 / student / campus / edu」。
  找不到时显示当前全部可用券并提示。
- 自动刷新间隔 10 分钟（可在插件配置里用 `refreshMinutes` 调整，1–1440）。
- 结果缓存在 `~/.dsh/aliyun-coupon-cache.json`（与手机版共用，不含凭据）。
- 路由只接受本机回环请求（拒绝反代转发和跨站请求）。

## 卸载

插件页里停用/卸载，或 `dsh plugin --profile web remove dsh-aliyun-student-coupon-web`。
