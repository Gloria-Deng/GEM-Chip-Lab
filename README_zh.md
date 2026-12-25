<p align="right">
  <a href="README.md">
    <img src="https://img.shields.io/badge/Language-English-blue?style=for-the-badge" alt="Switch to English">
  </a>
</p>

# GEM芯实验室

GEM芯实验室是一套可以离线使用的中文数字电路与 RISC-V 互动课程。从点亮一盏灯开始，逐步接出加法器、编写汇编程序，再逐拍观察指令如何通过五级流水线。

**[在线体验 GEM芯实验室](https://gloria-deng.github.io/GEM-Chip-Lab/)** · [进入自由沙盒](https://gloria-deng.github.io/GEM-Chip-Lab/#sandbox) · [下载离线版](https://github.com/Gloria-Deng/GEM-Chip-Lab/archive/refs/heads/main.zip)

### 电路接线

拨动输入开关，沿着导线观察逻辑门和输出灯的变化。

![电路沙盒中的逻辑门、接线和输出灯](assets/screenshots/circuit.png)

### 五级流水线

运行一段 RISC-V 程序后，用时间表查看每条指令在哪一拍取指、执行和写回。

![运行 RISC-V 程序后显示的五级流水线时间表](assets/screenshots/pipeline.png)

## 离线学习

1. 在 GitHub 仓库首页选择 **Code → Download ZIP**，解压整个文件夹。
2. 用 Edge 或 Chrome 打开文件夹中的 `index.html`，选择 **开始第一关**。无需安装依赖或启动服务器。
3. 学习进度保存在当前浏览器中。更换浏览器或设备前，可在 **学习手册** 中导出进度，再到新环境导入。

## 课程内容

| 单元 | 可以动手做什么 |
| --- | --- |
| 从灯到数字 | 拨动开关，用点卡拼出二进制数。 |
| 组合逻辑、时钟与状态 | 拖放逻辑门并接线，搭建加法器和译码器，观察时钟与寄存器。 |
| 第一颗处理器与 RISC-V | 从机器码读到汇编，单步运行程序，观察寄存器和内存。 |
| 流水线、缓存与性能 | 跟随指令走过五级流水线，比较转发、分支和缓存对耗时的影响。 |
| 走进开源处理器 | 结合 Ibex 与香山的设计，练习指令发射与按序提交。 |

顶部的 **自由沙盒** 可直接进入电路搭建或 RISC-V 程序实验。汇编编辑器中，`Shift+Enter` 单步执行，`Ctrl+Enter` 运行到结束。

## 源码目录

| 位置 | 内容 |
| --- | --- |
| [engine/](engine/) | RV32I 汇编与执行、逻辑门运算、流水线排程与缓存计算 |
| [lessons/](lessons/) | 课程顺序、题目、示例、接线练习与提示 |
| [ui/](ui/) | 学习地图、实验台、接线画布、流水线时间表与自由沙盒 |
| [assets/](assets/) | 样式、图片、界面截图，以及供浏览器直接加载的脚本 |
| [index.html](index.html) | 在线与离线使用同一入口 |

## 修改源码

课程从 `lessons/beginner-course.js` 组装，页面从 `ui/app.js` 启动。各模块用 `import` / `export` 声明依赖。修改 JavaScript 后，在仓库根目录执行以下命令（首次安装开发依赖时需要 Node.js 和 npm）。

```sh
npm ci
npm run build
```

将源码与重新生成的 `assets/gem-lab.js` 一起提交。GitHub Pages 从 `main` 分支根目录发布。下载仓库的学习者可以直接打开 `index.html`。

## 开源许可

本项目使用 [MIT 许可证](LICENSE)。
