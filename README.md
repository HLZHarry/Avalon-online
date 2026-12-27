# 阿瓦隆（线上发牌版）

6 到 10 人，手机浏览器打开就能玩，语音用 Discord。没有第三方依赖，只需要 Node 18 以上。

## 本地运行

    node server.js        # 打开 http://localhost:3000
    node test/sim.js      # 规则自动测试

## 放到网上（Render）

1. 在 GitHub 新建一个仓库，把这个文件夹里的所有文件传上去，`public` 和 `test` 要保持为文件夹。
2. 在 render.com 用 GitHub 登录，选 New > Blueprint，选中这个仓库，确认部署。`render.yaml` 已经写好配置。
3. 部署完会得到一个 `https://….onrender.com` 网址，发给朋友。

## 要知道的

- 房间存在内存里。服务器重启、休眠或重新部署，进行中的游戏会丢失。
- 只能开一个服务器实例，不要开多实例扩容。
- 掉线后重新打开网页会自动回到座位。换了浏览器的话，用原来的名字加入同一个房间号即可（没有密码，适合朋友之间玩）。

## 文件

- `game.js`：规则和身份信息过滤
- `server.js`：网页服务和实时推送
- `public/index.html`：全部界面
