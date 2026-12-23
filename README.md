# dsh-aliyun-student-coupon-web

DSH（DeepSeek Harness）**网页版 / 桌面版**插件：在侧栏左下角的页脚显示阿里云
**300 元学生认证抵扣金（学生券）**的余额、已用金额、到期时间与下次可领时间。
点卡片可手动刷新；鼠标停在卡片上能看到每张券的明细。

数据来自阿里云 BSS OpenAPI 只读接口（`DescribeCoupon` 优先，`QueryCashCoupons` 回退），
凭据只在本机用于签名，浏览器拿不到 AccessKey。

---

## 怎么绑定（按顺序做，一共 3 步）

需要准备：一个已经领过 300 元学生券的阿里云账号（用电脑浏览器操作）。

### 第 1 步：拿到两个值

1. 在电脑浏览器打开 **https://ram.console.aliyun.com/users**，登录你的阿里云账号。
2. 点你之前建好的那个用户（名字是 `balance-watch` 的那个）。
   *如果还没有用户：点「创建用户」→ 登录名称随便填（如 `dsh-coupon`）→ 勾选「使用永久 AccessKey 访问」→ 创建，然后点「权限管理 → 新增授权」，选 `AliyunBSSReadOnlyAccess`。*
3. 点页面上方的 **「凭证管理」** → **「创建 AccessKey」**。
4. 按提示勾选确认 →「继续创建」→ 完成安全验证。
5. 页面上会出现两行：
   - **AccessKey ID**（以 `LTAI` 开头）
   - **AccessKey Secret**（只显示这一次）

   两个都复制下来。

> 你手机上如果已经在用这个账号的 AccessKey，电脑上可以继续用同一对。
> Secret 忘记了就再新建一个（每个用户最多 2 个），旧的可以删掉。

### 第 2 步：拼成一行，复制到剪贴板

1. 按键盘上的 `Win + R`，输入 **`notepad`**，按回车，打开记事本。
2. 把下面这段文字粘贴进去，把两处中文说明换成第 1 步复制到的值：

   ```text
   {"akId":"把 AccessKey ID 粘到这里","akSecret":"把 AccessKey Secret 粘到这里"}
   ```

3. 检查一下：引号是**英文**双引号 `"`，两边是 `{ }`，中间是英文逗号，不要多出空格或换行。
4. 全选（`Ctrl + A`）→ 复制（`Ctrl + C`）。现在剪贴板里就是这段文字。
5. 记事本不用保存，直接关掉。

（macOS：打开「文本编辑」→ 菜单「格式 → 制作纯文本」→ 粘贴、检查、`Cmd + A`、`Cmd + C`。）

### 第 3 步：回 DSH 点一下卡片

1. 回到 DSH 的窗口。
2. 看**左侧栏最下面**（「设置」按钮附近），有一张写着 **「阿里云学生券」** 的小卡片。
3. **用鼠标点这张卡片一下**（如果卡片显示「未配置 AccessKey」，插件会读剪贴板并保存；如果已经绑好，点一下就是刷新）。
4. 浏览器如果弹出「允许读取剪贴板」，点**允许**。
5. 卡片出现 **`¥2xx.xx`** 这样的数字，就绑定成功了。

> 卡片半天没有变化：按一下 `F5` 刷新页面（桌面版可以按 `Ctrl + R`，或关掉窗口重新打开），
> 再点一下卡片。

---

## 成功后应该看到什么

- 标题：`阿里云学生券`，右边是余额 `¥2xx.xx`
- 下面：`面值 ¥300.00 · 已用 ¥xx.xx`
- 再下面：`到期 2027-11-29（剩 xxx 天）`
- 最后：`下次可领 2027-11-29 之后`
- 鼠标停在卡片上：每张券的明细
- 侧栏折叠时：只显示余额数字

---

## 没成功？对照这里

| 看到什么 | 怎么办 |
| --- | --- |
| 左侧没有卡片 | 插件页确认 `dsh-aliyun-student-coupon-web` 是启用状态，再按 `F5` 刷新 |
| 提示「剪贴板里没有 AccessKey JSON」 | 回到第 2 步：把 `{"akId":"…","akSecret":"…"}` 这一整行重新复制一次 |
| 提示「从剪贴板读取失败」 | 在浏览器地址栏左侧允许剪贴板权限；或者用下面的「备选方法」写文件 |
| 「AccessKey ID 不存在」 | ID 复制错了，重新从 RAM 控制台复制 |
| 「AccessKey Secret 不正确」 | Secret 复制错了或不全，重新创建一个 AccessKey 再试 |
| 「没有读取优惠券的权限」 | 给这个 RAM 用户授权 `AliyunBSSReadOnlyAccess`，等 1 分钟后点卡片重试 |
| 「连不上阿里云」 | 检查电脑网络，稍后再点卡片 |
| 「这个账号下没查到优惠券」 | 确认用的账号是领过 300 元学生券的那个 |

---

## 备选方法：手动写配置文件

如果剪贴板录入不行，就把同样的两个值写进这个文件：

| 系统 | 路径 |
| --- | --- |
| Windows | `C:\Users\<你的用户名>\.dsh\aliyun-coupon.json` |
| macOS | `/Users/<你的用户名>/.dsh/aliyun-coupon.json` |
| Linux | `~/.dsh/aliyun-coupon.json` |

### Windows

按 `Win + R` → 输入 `cmd` → 回车，在黑色窗口粘贴：

```bat
mkdir "%USERPROFILE%\.dsh"
notepad "%USERPROFILE%\.dsh\aliyun-coupon.json"
```

记事本问是否新建文件，点「是」；把第 2 步那行 JSON 粘贴进去，`Ctrl + S` 保存后关闭；
回到 DSH 点一下卡片。

### macOS / Linux

打开终端，执行：

```sh
mkdir -p ~/.dsh
cat > ~/.dsh/aliyun-coupon.json <<'EOF'
{
  "akId": "LTAI…",
  "akSecret": "…"
}
EOF
chmod 600 ~/.dsh/aliyun-coupon.json
```

然后回到 DSH 点一下卡片。改完文件**不用重启 DSH**。

---

## 其他

- 自动刷新：每 10 分钟一次；页面开着时每 60 秒也会取一次缓存数据。
  可在插件配置里用 `refreshMinutes` 调整（1–1440，单位分钟）。
- 换 AccessKey：再复制一次新的 JSON 到剪贴板 → 点卡片上出现的「从剪贴板重新录入 AK」。
- 想用临时凭据（STS）：剪贴板 JSON 里再加一个 `"stsToken": "…"` 字段。
- 凭据只保存在本机 `~/.dsh/aliyun-coupon.json`，浏览器只会拿到金额和掩码后的 AccessKey ID。
  不要把这串 JSON 发到聊天里或提交到 GitHub。
- 查询结果缓存到 `~/.dsh/aliyun-coupon-cache.json`（不含凭据）。
- 卸载：在插件页卸载，或 `dsh plugin --profile web remove dsh-aliyun-student-coupon-web`。
