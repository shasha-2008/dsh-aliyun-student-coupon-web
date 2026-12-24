# dsh-aliyun-student-coupon-web

DSH（DeepSeek Harness）**网页版 / 桌面版**插件：在侧栏左下角的页脚显示阿里云
**300 元学生认证抵扣金（学生券）**的余额、已用金额、到期时间与下次可领时间。
点卡片可手动刷新；鼠标停在卡片上能看到每张券的明细。

数据来自阿里云 BSS OpenAPI 只读接口（`DescribeCoupon` 优先，`QueryCashCoupons` 回退），
凭据只在本机用于签名，浏览器拿不到 AccessKey。

---

## 绑定步骤（一共 3 步）

> 已经有能用的 RAM 用户、也知道它的 AccessKey？直接跳到 **第 2 步**。
> 没有用户或不知道 AccessKey 的，从第 1 步开始。

### 第 1 步：创建一个只读 RAM 用户，拿到 AccessKey

1. 电脑浏览器打开 **https://ram.console.aliyun.com/users**，登录你的阿里云账号。
2. 点 **「创建用户」**，进入「创建用户」页面。
3. 在「**用户信息**」这一块填：
   - **登录名称**（必填）：在输入框最前面、`@` 的前面填一个名字，比如 `dsh-coupon`。
     后面那串 `@xxxx.onaliyun.com` 是你账号的默认域，**不用改**。
     名字可以用英文、数字、下划线 `_`、连字符 `-`、点号 `.`。
   - 显示名称（可选）：随便填，比如「阿里云学生券插件」。
   - 安全手机 / 安全邮箱：可以留空（不去控制台登录就用不到）。
   - 下面那个「+ 添加用户」**不用点**（那是再建第二个用户用的）。
4. 往下找到「**访问配置**」这一块：
   - **不要勾**「使用控制台访问」
   - **勾上**「使用永久 AccessKey 访问」
   - 勾上之后，下面会出现 AccessKey 的提示：勾选最下面的
     **「我确认必须创建 AccessKey」**
   - 点 **「确定」**，按提示完成安全验证（短信验证码等）。
5. 验证通过后，页面会显示两行 **AccessKey 信息**：
   - **AccessKey ID**（`LTAI` 开头）
   - **AccessKey Secret**（**只显示这一次**）
   用鼠标把这两行**一起选中**，按 `Ctrl + C` 复制（或者分别复制）。
   *没有看到这个弹窗？回到用户列表 → 点刚创建的用户名 → 顶部「**凭证管理**」→
   AccessKey 区域 →「**创建 AccessKey**」，流程一样。*
6. **给这个用户授权**（不授权会提示没有读取权限）：
   - 回到用户列表，点刚创建的用户名；
   - 点顶部的「**权限管理**」标签 → **「新增授权」**；
   - 在策略搜索框输入 **`AliyunBSSReadOnlyAccess`**，勾选它 → 确定；
   - 等 1 分钟左右生效。
   - 如果搜不到这个策略，就新建一个**自定义策略**，内容见下，再把自定义策略授权给这个用户：

     ```json
     {
       "Version": "1",
       "Statement": [
         { "Effect": "Allow", "Action": ["bss:DescribeCoupon", "bss:DescribeCoupons"], "Resource": ["*"] }
       ]
     }
     ```

> 不要用阿里云主账号自己的 AccessKey。为插件单独建一个只读 RAM 用户，以后要停用直接删掉它就行。

### 第 2 步：在 DSH 的卡片里粘贴

1. 回到 DSH 的窗口。
2. 看**左侧栏最下面**（「设置」按钮附近），有一张 **「阿里云学生券」** 的卡片。
3. 还没绑定时，卡片里会有一个输入框和两个按钮：
   - **「从剪贴板粘贴」**：点它，插件会自动读你刚才复制的内容并识别
   - 或者把复制的两行内容**直接粘进输入框**，再点 **「保存并绑定」**
   粘贴内容**格式随意**：带 `AccessKey ID:` / `AccessKey Secret:` 标签的两行、纯两行文本、JSON 都能识别。
4. 浏览器如果弹出「允许读取剪贴板」，点**允许**。
5. 卡片出现 **`¥2xx.xx`** 这样的余额，就绑定成功了。

### 第 3 步：成功了

- 标题：`阿里云学生券`，右边是余额 `¥2xx.xx`
- 下面：`面值 ¥300.00 · 已用 ¥xx.xx`
- 再下面：`到期 2027-11-29（剩 xxx 天）`
- 最后：`下次可领 2027-11-29 之后`
- 侧栏折叠时：只显示余额数字

> 如果卡片上提示错误，点下方的 **「重新绑定 AccessKey」** 会再出现粘贴框，用新的内容重新绑定即可。

---

## 没成功？对照这里

| 看到什么 | 怎么办 |
| --- | --- |
| 左侧没有卡片 | 插件页确认 `dsh-aliyun-student-coupon-web` 是启用状态，再按 `F5` 刷新页面 |
| 想找创建用户/授权页面 | 打开 https://ram.console.aliyun.com/users → 「创建用户」；授权在用户详情的「权限管理」标签里 |
| 「没识别出 AccessKey」 | 确认复制的内容里有 `LTAI…` 开头的 ID 和 30 位左右的 Secret，重新复制一次再粘贴 |
| 「从剪贴板读取失败」 | 在浏览器地址栏左侧允许剪贴板权限；或者把内容直接粘进输入框再点「保存并绑定」 |
| 「AccessKey 格式不正确」 | ID 或 Secret 没复制全；重新复制 |
| 「AccessKey ID 不存在」 | ID 复制错了，重新从 RAM 控制台复制 |
| 「AccessKey Secret 不正确」 | Secret 复制错了或不全，重新创建一个 AccessKey 再试 |
| 「没有读取优惠券的权限」 | 按第 1 步第 6 点给这个 RAM 用户授权 `AliyunBSSReadOnlyAccess`，等 1 分钟后点卡片重试 |
| 「连不上阿里云」 | 检查电脑网络，稍后再点卡片 |
| 「这个账号下没查到优惠券」 | 确认用的账号是领过 300 元学生券的那个 |

---

## 备选方法：手动写配置文件

如果上面的粘贴框用不了，就把同样的两个值写进这个文件：

| 系统 | 路径 |
| --- | --- |
| Windows | `C:\Users\<你的用户名>\.dsh\aliyun-coupon.json` |
| macOS | `/Users/<你的用户名>/.dsh/aliyun-coupon.json` |
| Linux | `~/.dsh/aliyun-coupon.json` |

Windows：按 `Win + R` → 输入 `cmd` → 回车，粘贴：

```bat
mkdir "%USERPROFILE%\.dsh"
notepad "%USERPROFILE%\.dsh\aliyun-coupon.json"
```

记事本问是否新建文件，点「是」；把下面内容粘进去并换成你的值，`Ctrl + S` 保存后关闭：

```json
{
  "akId": "LTAI…",
  "akSecret": "…"
}
```

回到 DSH 点一下卡片即可（不用重启 DSH）。
macOS / Linux 的写法见上一版教程：用 `cat > ~/.dsh/aliyun-coupon.json <<'EOF' … EOF` 写入同样内容。

---

## 其他

- 自动刷新：每 10 分钟一次；页面开着时每 60 秒也会取一次缓存数据。
  可在插件配置里用 `refreshMinutes` 调整（1–1440，单位分钟）。
- 换 AccessKey：点卡片上的「重新绑定 AccessKey」→ 粘贴新内容 → 保存。
- 想用临时凭据（STS）：粘贴内容里带上 `stsToken` 也能识别，或文件里加 `"stsToken": "…"`。
- 凭据只保存在本机 `~/.dsh/aliyun-coupon.json`，浏览器只会拿到金额和掩码后的 AccessKey ID。
  不要把 Secret 发到聊天里或提交到 GitHub。
- 查询结果缓存到 `~/.dsh/aliyun-coupon-cache.json`（不含凭据）。
- 卸载：在插件页卸载，或 `dsh plugin --profile web remove dsh-aliyun-student-coupon-web`。
