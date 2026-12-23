# dsh-aliyun-student-coupon-web

DSH（DeepSeek Harness）**网页版 / 桌面版**插件：在侧栏左下角的页脚显示阿里云
**300 元学生认证抵扣金（学生券）**的余额、已用金额、到期时间与下次可领时间。
点卡片可手动刷新；鼠标停在卡片上能看到每张券的明细。

数据来自阿里云 BSS OpenAPI 只读接口（`DescribeCoupon` 优先，`QueryCashCoupons` 回退），
凭据只在本机用于签名，浏览器拿不到 AccessKey。

---

## 零、先搞懂要做什么

整个绑定只要三步：

1. 在阿里云网页上拿到一对 **只读的** AccessKey（两个字符串：`akId` 和 `akSecret`）
2. 把这两个值写进电脑上的一个小文件 `~/.dsh/aliyun-coupon.json`
3. 回到 DSH，点一下侧栏里的「阿里云学生券」卡片

不用改 DSH 设置，不用在对话里发任何东西。

---

## 一、准备 AccessKey（在阿里云网页操作，约 3 分钟）

1. 浏览器打开 <https://ram.console.aliyun.com/users>，登录你的阿里云账号。
2. 点「**创建用户**」：
   - 登录名称：随意，比如 `dsh-coupon`
   - 访问方式：勾选「**使用永久 AccessKey 访问**」（有的版本叫「OpenAPI 调用访问」）
   - 点确定
3. 创建完成后，页面会显示一次 **AccessKey ID** 和 **AccessKey Secret**。
   两个都复制下来存好：AccessKey Secret **只显示这一次**，关掉就再也看不到了。
4. 给这个用户授权（只读就够）：
   - 在用户列表点刚建的 `dsh-coupon` → 「**新增授权**」
   - 搜索并勾选系统策略 **AliyunBSSReadOnlyAccess** → 确认
   - 如果列表里没有这个策略，就新建自定义策略，内容如下：

     ```json
     {
       "Version": "1",
       "Statement": [
         { "Effect": "Allow", "Action": ["bss:DescribeCoupon", "bss:DescribeCoupons"], "Resource": ["*"] }
       ]
     }
     ```

   - 把自定义策略授权给 `dsh-coupon` 用户。

> 不要用阿里云主账号自己的 AccessKey。新建一个只读 RAM 用户，泄露了也能一键删掉。

---

## 二、把两个值写进电脑上的配置文件（只做一次）

要保存的文件名固定为 **`aliyun-coupon.json`**，放在**当前电脑用户**主目录下的 `.dsh` 文件夹里：

| 系统 | 完整路径 |
| --- | --- |
| Windows | `C:\Users\<你的用户名>\.dsh\aliyun-coupon.json` |
| macOS | `/Users/<你的用户名>/.dsh/aliyun-coupon.json` |
| Linux | `~/.dsh/aliyun-coupon.json` |

文件内容（把两处 `…` 换成第 3 步复制的值）：

```json
{
  "akId": "LTAI…",
  "akSecret": "…"
}
```

写这个文件时注意：

- 引号必须是**英文双引号** `"`，不要中文引号。
- 最后一行**不要**逗号。
- 别存成 `aliyun-coupon.json.txt`（记事本有时会偷偷加 `.txt`）。
- 这两串值就是你的钥匙：不要发到聊天里、不要截图、不要提交到 GitHub。

### Windows 怎么做（二选一）

**方法 A：记事本**

按 `Win + R` 打开「运行」，输入 `cmd` 回车，在黑色窗口里逐行执行：

```bat
mkdir "%USERPROFILE%\.dsh"
notepad "%USERPROFILE%\.dsh\aliyun-coupon.json"
```

记事本会问「找不到文件，是否创建」，点「是」，把上面的 JSON 粘进去，
保存（Ctrl+S）后关闭窗口。

**方法 B：PowerShell**

`Win + 搜索` 输入「PowerShell」打开，粘贴下面整段（先换成你的值）：

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\.dsh" | Out-Null
@'
{
  "akId": "LTAI…",
  "akSecret": "…"
}
'@ | Set-Content -Encoding UTF8 "$env:USERPROFILE\.dsh\aliyun-coupon.json"
```

> `%USERPROFILE%` 就是 `C:\Users\<你的用户名>`，不用手动改。

### macOS / Linux 怎么做

打开「终端」（macOS：启动台 › 其他 › 终端），执行：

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

---

## 三、在 DSH 里让它生效

1. 打开 DSH 网页版 / 桌面版，看**左侧栏最下面**（「设置」附近）：
   应该有一张叫「**阿里云学生券**」的小卡片。
2. **点一下这张卡片** = 立刻重新查询。也可以等它自动刷新（最多 10 分钟）。
3. 看到余额数字就绑定成功了。

> 如果没找到卡片：打开 DSH 的插件页，确认 `dsh-aliyun-student-coupon-web` 是启用状态，
> 然后刷新页面。侧栏折叠时卡片只显示一个数字。

---

## 四、成功之后应该看到什么

侧栏页脚大概是这个样子的卡片：

- 标题「阿里云学生券」，右边是余额 `¥210.xx`
- 一条进度条（已用比例）
- `面值 ¥300.00 · 已用 ¥89.xx`
- `到期 2027-11-29（剩 341 天）`
- `下次可领 2027-11-29 之后`
- 鼠标停在卡片上：每张券的明细
- 侧栏折叠时：只显示余额数字

---

## 五、没成功？对照这里

| 看到什么 | 原因 | 怎么办 |
| --- | --- | --- |
| 侧栏没有卡片 | 插件未启用或页面没刷新 | 插件页确认已启用；刷新页面（F5） |
| 卡片显示「未配置 AccessKey」 | 没找到配置文件 | 检查路径和文件名：`%USERPROFILE%\.dsh\aliyun-coupon.json`（Windows）或 `~/.dsh/aliyun-coupon.json` |
| 提示「配置文件不是合法 JSON」 | 格式写错了 | 用英文双引号；最后一行别带逗号；内容必须是 `{ "akId": "…", "akSecret": "…" }` |
| 「AccessKey ID 不存在」 | ID 复制错了 | 从 RAM 控制台重新复制；别多带空格 |
| 「AccessKey Secret 不正确」 | Secret 不对或不全 | Secret 只在创建时显示一次；重新创建一个 AccessKey，旧的删掉 |
| 「没有读取优惠券的权限」 | 该 RAM 用户没授权 | 给它授权 `AliyunBSSReadOnlyAccess`，或按第一节的自定义策略授权；等约 1 分钟再点卡片 |
| 「连不上阿里云」 | 网络问题 | 稍后再点卡片；确认电脑能上网 |
| 「这个账号下没查到优惠券」 | 这个账号确实没有券 | 确认用的是领过 300 元学生券的那个阿里云账号 |
| 「没找到 300 元学生券，显示当前可用券」 | 券的面额/名称对不上 | 卡片会改为显示全部可用券，仍可正常使用 |

小提示：改完配置文件后**不用重启 DSH**，点一下卡片就会重新读取。

---

## 六、其他

- 自动刷新：每 10 分钟一次；页面开着时每 60 秒也会取一次缓存数据。
  可在插件配置里用 `refreshMinutes` 调整（1–1440，单位分钟）。
- 数据来源：阿里云 BSS OpenAPI 只读接口；本机直接请求，不经过第三方。
- 凭据只在宿主机上给请求签名，浏览器只会拿到金额和掩码后的 AccessKey ID。
- 查询结果缓存到 `~/.dsh/aliyun-coupon-cache.json`（不含凭据）。
- 换 AccessKey：按第二节改同一个文件，再点一下卡片。
- 想用临时凭据（STS）：文件里再加一个 `"stsToken": "…"` 字段。
- 配置里的可选字段：`"endpoint": "business.aliyuncs.com"`（只接受 `*.aliyuncs.com`）。
- 卸载：在插件页卸载，或 `dsh plugin --profile web remove dsh-aliyun-student-coupon-web`。
