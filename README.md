<p align="right">
  <a href="README_zh.md">
    <img src="https://img.shields.io/badge/Language-%E4%B8%AD%E6%96%87-blue?style=for-the-badge" alt="Switch to Chinese">
  </a>
</p>

# GEM Chip Lab

GEM Chip Lab is an offline-ready Chinese interactive course for digital logic circuits and RISC-V. Starting from lighting up a single lamp, learners wire adders, write assembly programs, and watch instructions flow cycle by cycle through a five-stage pipeline.

**[Try GEM Chip Lab Online](https://gloria-deng.github.io/GEM-Chip-Lab/)** · [Open Free Sandbox](https://gloria-deng.github.io/GEM-Chip-Lab/#sandbox) · [Download Offline Version](https://github.com/Gloria-Deng/GEM-Chip-Lab/archive/refs/heads/main.zip)

### Circuit Wiring

Toggle input switches and follow the wires to observe how logic gates and output lamps respond.

![Logic gates, wires, and output lamps in the circuit sandbox](assets/screenshots/circuit.png)

### Five-Stage Pipeline

Run a RISC-V program and inspect the timeline table to see which cycle each instruction fetches, executes, and writes back.

![Five-stage pipeline timeline displayed after running a RISC-V program](assets/screenshots/pipeline.png)

## Offline Learning

1. On the GitHub repository page, select **Code → Download ZIP** and extract the entire archive.
2. Open `index.html` in Edge or Chrome and click **Start Level 1**. No dependencies or local server are required.
3. Progress is saved in the current browser. Before switching browsers or devices, export your progress from the **Study Guide** and import it in the new environment.

## Course Contents

| Unit | Hands-On Activities |
| --- | --- |
| From Lamps to Numbers | Toggle switches and compose binary numbers with dot cards. |
| Combinational Logic, Clocks & State | Drag and wire logic gates to build adders and decoders, and observe clocks and registers. |
| Your First Processor & RISC-V | Move from machine code to assembly, single-step programs, and inspect registers and memory. |
| Pipeline, Cache & Performance | Trace instructions through a five-stage pipeline and compare how forwarding, branches, and caches affect cycle counts. |
| Exploring Open-Source Processors | Practice instruction issue and in-order commit inspired by Ibex and XiangShan. |

Use **Free Sandbox** in the top bar to jump straight into circuit wiring or RISC-V assembly experiments. In the assembly editor, press `Shift+Enter` to single-step and `Ctrl+Enter` to run to completion.

## Source Directory

| Location | Contents |
| --- | --- |
| [engine/](engine/) | RV32I assembler and simulator, logic-gate evaluation, pipeline scheduling, and cache modeling |
| [lessons/](lessons/) | Course sequence, exercises, examples, wiring labs, and hints |
| [ui/](ui/) | Learning map, workbench, wiring canvas, pipeline timeline, and free sandbox |
| [assets/](assets/) | Styles, images, screenshots, and browser-ready bundled scripts |
| [index.html](index.html) | Single entry point for both online and offline use |

## Modifying the Source

The course is assembled from `lessons/beginner-course.js` and the app launches from `ui/app.js`, with modules declaring dependencies via `import` / `export`. After editing JavaScript files, run the following commands in the repository root (Node.js and npm are required for the initial install):

```sh
npm ci
npm run build
```

Commit both the source edits and the regenerated `assets/gem-lab.js`. GitHub Pages publishes directly from the root of the `main` branch, so learners who download the repository can open `index.html` directly.

## License

This project is licensed under the [MIT License](LICENSE).
